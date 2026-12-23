const { test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load-typescript.cjs");
const { fetchCalendar, government, reconcile } = load(
  "lib/occasions/providers.ts",
);
const { preferences } = load("lib/occasions/preferences.ts");
const { publicationContext } = load("lib/content/marketContext.ts");
const setting = {
  market: "US-CA",
  priorities: ["School"],
  exclude: ["Boxing Day"],
  publicHolidays: true,
  international: true,
};
const now = new Date(),
  year = now.getUTCFullYear(),
  date = year + "-06-05";
const official = {
  date,
  source: "https://www.example.gov/notice",
  evidenceDate: year - 1 + "-12-01",
  occasion: "Regional Day",
  kind: "public",
  status: "confirmed",
  market: "US-CA",
};
const prev = process.env.OCCASION_RESEARCH_DOMAINS;
afterEach(() => {
  if (prev === undefined) delete process.env.OCCASION_RESEARCH_DOMAINS;
  else process.env.OCCASION_RESEARCH_DOMAINS = prev;
});
function fixture(events = [], overrides = {}) {
  const row = {
    market: "US-CA",
    year,
    events,
    nextCheck: new Date(0),
    failures: 0,
    refreshedAt: new Date(),
    researchedAt: null,
    ...overrides,
  };
  const db = {
    occasionPreference: {
      findUnique: async () => ({ preferences: setting }),
      findFirst: async () => ({ calendarId: "a" }),
    },
    occasionCache: {
      findMany: async () => [row],
      findFirst: async () => (row.nextCheck <= new Date() ? { ...row } : null),
      updateMany: async ({ where, data }) => {
        if (
          (where.nextCheck && row.nextCheck > where.nextCheck.lte) ||
          (where.lease && row.lease !== where.lease)
        )
          return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
    },
  };
  const deps = { "@/lib/db": { db } };
  return {
    db,
    row,
    ...load("lib/occasions/cache.ts", deps),
    ...load("lib/occasions/context.ts", deps),
  };
}
test("preference input constrains location and free-text terms", () => {
  assert.equal(preferences({ ...setting, market: "us-ca" }).market, "US-CA");
  for (const market of ["ZZ", "xx?key", "US-CALI", "US/NY"])
    assert.throws(() => preferences({ ...setting, market }));
  assert.throws(() => preferences({ ...setting, exclude: ["x".repeat(61)] }));
});
test("official feeds isolate subdivisions and preserve substitute status", async () => {
  const rows = await fetchCalendar(
    "GB-SCT",
    year,
    async (url) => {
      assert.equal(url, government);
      return {
        scotland: {
          events: [
            { date, title: "Local Day", notes: "Substitute day" },
            { date: "2027-02-30", title: "Invalid", notes: "" },
          ],
        },
      };
    },
    "",
  );
  assert.equal(rows.length, 1);
  assert.match(rows[0].occasion, /Substitute/);
});
test("national and subdivision feeds filter cross-region records and segregate estimates", async () => {
  const base = { countryCode: "US", date, global: false, types: ["Public"] };
  const rows = await fetchCalendar(
    "US-CA",
    year,
    async (url) =>
      url.includes("nager")
        ? [
            { ...base, name: "California", counties: ["US-CA"] },
            { ...base, name: "New York", counties: ["US-NY"] },
            { ...base, name: "Estimated date", global: true },
            { ...base, name: "Eid al-Fitr", global: true },
          ]
        : {
            meta: { code: 200 },
            response: {
              holidays: [
                {
                  name: "Culture",
                  date: { iso: date },
                  type: ["Observance"],
                  states: "All",
                },
                {
                  name: "Wrong",
                  date: { iso: date },
                  type: ["Local holiday"],
                  states: [{ iso: "US-NY" }],
                },
              ],
            },
          },
    "secret-test-key",
  );
  assert.deepEqual(
    rows.map((e) => e.status),
    ["confirmed", "tentative", "tentative", "unverified"],
  );
  assert.doesNotMatch(JSON.stringify(rows), /New York|Wrong|secret-test-key/);
});
test("date conflict across feeds is withheld", () => {
  const a = { ...official, evidenceDate: undefined };
  assert.ok(
    reconcile([
      a,
      { ...a, source: "https://other.example", date: year + "-07-03" },
    ]).every((e) => e.status === "unverified"),
  );
});
test("cache lease coalesces reads and replaces dates with a corrected snapshot", async () => {
  const { row, refreshNext } = fixture([
    { ...official, date: year + "-06-01" },
  ]);
  let calls = 0;
  const load = async () => {
    calls++;
    return [official];
  };
  await Promise.all([refreshNext(load), refreshNext(load)]);
  assert.equal(calls, 1);
  assert.deepEqual(row.events, [official]);
  assert.equal(await refreshNext(load), false);
});
test("failed provider backs off and expired data never enters model context", async () => {
  const { row, refreshNext, occasionContext } = fixture(
    [{ ...official, evidenceDate: undefined }],
    { refreshedAt: new Date(0) },
  );
  await refreshNext(async () => {
    throw Error("private error");
  });
  assert.equal(row.status, "retry");
  assert.ok(row.nextCheck > now);
  assert.doesNotMatch(
    await occasionContext("a", [date], []),
    /Regional Day|private error/,
  );
});
test("targeted research is allowlisted, dated, scoped, throttled and never receives workspace text", async () => {
  process.env.OCCASION_RESEARCH_DOMAINS = JSON.stringify({
    "US-CA": ["example.gov"],
  });
  const { refreshNext, row, occasionContext } = fixture();
  let runs = 0;
  const lookup = async (...args) => {
    runs++;
    assert.deepEqual(args, ["US-CA", year, ["example.gov"]]);
    return [
      official,
      { ...official, source: "https://example.gov.evil.invalid" },
      { ...official, market: "US-NY" },
      { ...official, evidenceDate: "2099-12-01" },
    ];
  };
  await refreshNext(async () => [], lookup);
  assert.equal(row.events.length, 1);
  row.nextCheck = new Date(0);
  await refreshNext(async () => [], lookup);
  assert.equal(runs, 1);
  assert.match(await occasionContext("a", [date], []), /Regional Day/);
  assert.doesNotMatch(
    await occasionContext("a", [date], ["example.gov"]),
    /Regional Day/,
  );
});
test("fresh complete data avoids research. Unverified or excluded names cannot become planner candidates", async () => {
  process.env.OCCASION_RESEARCH_DOMAINS = JSON.stringify({
    "US-CA": ["example.gov"],
  });
  const { db, row, refreshNext, occasionContext } = fixture();
  let calls = 0;
  const publicEvent = { ...official, evidenceDate: undefined };
  await refreshNext(
    async () => [publicEvent],
    async () => {
      calls++;
      return [];
    },
  );
  assert.equal(calls, 0);
  row.events.push(
    { ...publicEvent, occasion: "Boxing Day" },
    { ...publicEvent, status: "tentative", occasion: "Uncertain" },
  );
  db.occasionPreference.findUnique = async () => ({
    preferences: { ...setting, international: false },
  });
  const context = await occasionContext("a", [date], []);
  assert.doesNotMatch(context, /Uncertain/);
  assert.deepEqual(
    publicationContext([date], [], context).publication[0].occasions.map(
      (o) => o.occasion,
    ),
    ["Regional Day"],
  );
});

test("failed revalidation cannot renew expired research", async () => {
  process.env.OCCASION_RESEARCH_DOMAINS = JSON.stringify({
    "US-CA": ["example.gov"],
  });
  const { row, refreshNext, occasionContext } = fixture([official], {
    researchedAt: new Date(0),
  });
  const fail = async () => {
    throw Error("offline");
  };
  await refreshNext(fail, fail);
  assert.equal(row.status, "retry");
  assert.doesNotMatch(await occasionContext("a", [date], []), /Regional Day/);
});
test("Calendarific quota failure preserves the primary feed and a total outage recovers on retry", async () => {
  const { row, refreshNext, occasionContext } = fixture();
  const primary = [{ countryCode: "US", date, global: true, types: ["Public"], name: "Regional Day" }];
  let outage = false;
  const load = () => fetchCalendar("US-CA", year, async (url) => {
    if (url.includes("nager") && !outage) return primary;
    if (url.includes("calendarific")) return { meta: { code: 429 } };
    throw Error("offline");
  }, "fixture-only");
  await refreshNext(load);
  assert.match(await occasionContext("a", [date], []), /Regional Day/);
  outage = true;
  row.nextCheck = new Date(0);
  await refreshNext(load);
  assert.equal(row.status, "retry");
  assert.match(await occasionContext("a", [date], []), /Regional Day/);
  assert.equal(await refreshNext(load), false);
  outage = false;
  row.nextCheck = new Date(0);
  await refreshNext(load);
  assert.equal(row.failures, 0);
  assert.equal(row.lease, null);
  assert.equal(row.status, "ready");
});
