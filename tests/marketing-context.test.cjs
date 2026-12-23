const { test } = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load-typescript.cjs");
const { publicationContext, repeatsHook, writeDistinctCopy } = load(
  "lib/content/marketContext.ts",
);
const { marketingResearch } = load("lib/knowledge/marketingResearch.ts");
test("local publishing days are calendar dates, with no assumed holiday or market", () => {
  const context = publicationContext(
    ["2026-12-25", "2026-12-25", "2027-02-30"],
    Array(30).fill({
      platform: "INSTAGRAM",
      hook: "Old",
      idea: "Prior",
      caption: "Previous",
    }),
  );
  assert.deepEqual(
    context.publication.map((p) => [p.contentUnit, p.weekday]),
    [
      [1, "Friday"],
      [2, "Friday"],
    ],
  );
  assert.equal(context.previousMessaging.length, 20);
  assert.doesNotMatch(JSON.stringify(context), /Christmas/);
});
test("marketing separates dated research from experiments and verifies URLs against the run", () => {
  const sources = [
    "https://example.test/report",
    "https://blocked.test/news",
  ].map((url) => ({ url }));
  const row = {
    learning: "Verified observation",
    evidenceDate: "2026-12-12",
    sourceUrls: [sources[0].url],
    application: "Never use this hypothesis as a fact",
  };
  const findings = [
    { id: "ok" },
    { id: "old", evidenceDate: "2024-03-01" },
    { id: "future", evidenceDate: "2027-01-01" },
    { id: "excluded" },
    { id: "negative" },
    { id: "undated", evidenceDate: "unknown" },
    { id: "fake", sourceUrls: ["https://other.test/"] },
    { id: "blocked", sourceUrls: [sources[1].url] },
  ].map((f) => ({ ...row, ...f }));
  const text = marketingResearch(
    { findings, sources },
    ["excluded"],
    ["blocked.test"],
    { negative: { verdict: "incorrect" } },
    new Date("2026-12-22"),
  );
  const rows = JSON.parse(text.split("\n").at(-1));
  assert.deepEqual(
    rows.map((r) => r.id),
    ["ok", "old"],
  );
  assert.equal(rows[0].currentThrough, "2027-01-11");
  assert.equal(rows[1].scope, "historical only");
  assert.doesNotMatch(text, /Never use this/);
  assert.equal(marketingResearch({ findings }, [], [], null), "");
});
test("edits read other posts in the same workspace only", async () => {
  let query;
  const { recentContentMemory } = load("lib/content/creativeGeneration.ts", {
    "@/lib/db": {
      db: {
        calendarPost: {
          findMany: async (q) => {
            query = q;
            return [];
          },
        },
      },
    },
  });
  await recentContentMemory("workspace", "editing");
  assert.deepEqual(query.where, {
    calendarId: "workspace",
    deletedAt: null,
    id: { not: "editing" },
  });
});
test("opening checks detect punctuation changes and allow a complementary sentence", async () => {
  const hook = "Where did the client leave feedback?";
  assert.ok(
    repeatsHook(hook, "WHERE did the client leave feedback! Look here."),
  );
  assert.ok(
    !repeatsHook(
      hook,
      "The designer found three versions in the shared folder.",
    ),
  );
  const calls = [];
  const result = await writeDistinctCopy(
    async (correction) => {
      calls.push(correction);
      return {
        hook,
        caption: correction ? "The designer found three versions." : hook,
      };
    },
    (v) => v,
  );
  assert.equal(calls.length, 2);
  assert.equal(result.hook, hook);
  await assert.rejects(
    writeDistinctCopy(
      async () => ({ hook, caption: hook }),
      (v) => v,
    ),
    /still repeats/,
  );
});

test("individual caption editing retries a duplicate with the same date, history, and locked hook", async (t) => {
  const key = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "fixture";
  t.after(() => {
    if (key === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = key;
  });
  const hook = "A new way to sketch";
  const brief = { hook, format: "Reel", caption: "Starting with a cup." };
  const inputs = [];
  t.mock.method(global, "fetch", async (url, options) => {
    const body = JSON.parse(options.body);
    assert.match(body.instructions, /seasonal angle/);
    inputs.push(JSON.parse(body.input));
    const text = JSON.stringify({
      text: inputs.length === 1 ? hook : "Start with the curve of the handle.",
    });
    return Response.json({
      output: [{ type: "message", content: [{ type: "output_text", text }] }],
    });
  });
  const api = load("lib/openai.ts");
  const result = await api.developCreativeBrief({
    postDate: "2027-01-09",
    recentContent: [
      {
        platform: "INSTAGRAM",
        hook: "Earlier hook",
        idea: "Earlier topic",
        caption: "Earlier copy",
      },
    ],
    kind: "caption",
    businessSummary: "Art workshops",
    platform: "INSTAGRAM",
    brief,
  });
  assert.equal(result, "Start with the curve of the handle.");
  assert.equal(inputs.length, 2);
  assert.equal(inputs[1].publication[0].weekday, "Saturday");
  assert.equal(inputs[1].previousMessaging[0].hook, "Earlier hook");
  assert.equal(inputs[1].brief.hook, hook);
});

test("verified Nigerian holidays stay scoped to exact local publication dates and market evidence", () => {
  const dates = [
    "2026-12-25",
    "2026-12-26",
    "2026-12-28",
    "2027-01-01",
    "2027-12-25",
  ];
  const slots = publicationContext(
    dates,
    [],
    "Audience in Lagos, Nigeria",
  ).publication;
  assert.deepEqual(
    slots.map((slot) => slot.occasions?.[0]?.occasion),
    [
      "Christmas Day",
      undefined,
      "Boxing Day public holiday (observed)",
      "New Year's Day",
      undefined,
    ],
  );
  assert.match(
    slots[0].occasions[0].source,
    /^https:\/\/radionigeria\.frcn\.gov\.ng\//,
  );
  assert.ok(
    publicationContext(dates, [], "Accra, Ghana").publication.every(
      (slot) => !slot.occasions,
    ),
  );
});

test("month and quarter boundaries cover every day across leap and ordinary years", () => {
  for (const year of [2027, 2028, 2031]) {
    const dates = [];
    for (
      let d = Date.UTC(year, 0, 1);
      d < Date.UTC(year + 1, 0, 1);
      d += 86400000
    )
      dates.push(new Date(d).toISOString().slice(0, 10));
    const slots = publicationContext(dates).publication;
    const withFlag = (flag) =>
      slots
        .filter((s) => s.boundaries?.includes(flag))
        .map((s) => s.date.slice(5));
    assert.equal(withFlag("month start").length, 12);
    assert.equal(withFlag("month end").length, 12);
    assert.equal(withFlag("month end")[1], year === 2028 ? "02-29" : "02-28");
    assert.deepEqual(withFlag("quarter start"), [
      "01-01",
      "04-01",
      "07-01",
      "10-01",
    ]);
    assert.deepEqual(withFlag("quarter end"), [
      "03-31",
      "06-30",
      "09-30",
      "12-31",
    ]);
    assert.equal(withFlag("new year period").length, 7);
    assert.equal(withFlag("year end period").length, 7);
    assert.deepEqual([...new Set(slots.map((s) => s.quarter))], [1, 2, 3, 4]);
  }
});
test("late December and early January stay in separate quarters without inventing a holiday", () => {
  const { publication: p } = publicationContext(
    ["2031-12-31", "2032-01-01"],
    [],
    "Nairobi, Kenya",
  );
  assert.deepEqual(
    p.map((s) => s.quarter),
    [4, 1],
  );
  assert.ok(p.every((s) => s.boundaries.length === 3 && !s.occasions));
});
test("movable holidays do not leak across years or between regions", () => {
  const events = (market, dates, campaign) =>
    publicationContext(dates, [], market, campaign).publication.map(
      (s) => s.occasions?.[0]?.occasion,
    );
  assert.deepEqual(
    events("Singapore", [
      "2026-02-17",
      "2027-02-17",
      "2027-02-06",
      "2028-02-06",
    ]),
    ["Chinese New Year", undefined, "Chinese New Year", undefined],
  );
  assert.deepEqual(events("Scotland", ["2026-04-03", "2027-03-26"]), [
    "Good Friday",
    "Good Friday",
  ]);
  assert.deepEqual(events("England", ["2026-08-03", "2026-08-31"]), [
    undefined,
    "Summer bank holiday",
  ]);
  assert.deepEqual(
    events("England", ["2026-08-03", "2026-08-31"], "Audience in Scotland"),
    ["Summer bank holiday", undefined],
  );
  assert.deepEqual(events("New South Wales, Australia", ["2026-08-31"]), [
    undefined,
  ]);
  assert.deepEqual(events("New England, USA", ["2026-08-31"]), [undefined]);
  assert.deepEqual(
    events("Paris\nEXTERNAL RESEARCH — Singapore", ["2027-02-06"]),
    [undefined],
  );
});
test("commercial and awareness dates carry sources and imply no customer behaviour", () => {
  const { publication: p } = publicationContext(
    ["2026-11-27", "2027-11-26", "2028-11-26", "2031-04-23"],
    [],
    "United States",
  );
  assert.deepEqual(
    p.map((s) => s.occasions?.[0]?.occasion),
    ["Black Friday", "Black Friday", undefined, "World Book and Copyright Day"],
  );
  for (const o of p.flatMap((s) => s.occasions || []))
    assert.match(o.source, /^https:\/\//);
  assert.doesNotMatch(JSON.stringify(p), /demand|discount|payday/i);
});

test("business dates cross years without treating research metadata as events", () => {
  const profile =
    "Launch 2030-01-04. Last event 2029-12-28. Invalid 2029-12-32. Old 2027-12-31. EXTERNAL RESEARCH — published 2029-12-31";
  const [a, b] = publicationContext(
    ["2029-12-31", "2030-06-30"],
    [],
    profile,
  ).publication;
  assert.deepEqual(a.nearbyBusinessDates, [
    { date: "2029-12-28", daysUntil: -3 },
    { date: "2030-01-04", daysUntil: 4 },
  ]);
  assert.equal(b.nearbyBusinessDates, undefined);
});
