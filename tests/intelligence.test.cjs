const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { load } = require("./helpers/load-typescript.cjs");
const { profile, countries, industries } = load("lib/intelligence/profile.ts");
const { defaults, filter, summary, permitted } = load(
  "lib/intelligence/catalog.ts",
);
const { report, formats, render, blocks, safe } = load(
  "lib/intelligence/render.ts",
);
const { validSurvey, validAnswers } = load("lib/intelligence/pulse.ts");
const f = defaults();
const rows = [
  {
    label: "2026-01",
    value: 2,
    sample: 36,
    median: 1,
    p75: 3,
    coverage: "observed",
    asOf: "2026-02-01",
  },
  {
    label: "2026-02",
    value: 3,
    sample: 35,
    median: 2,
    p75: 4,
    coverage: "observed",
    asOf: "2026-03-01",
  },
];
test("profile covers ISO codes, local industries and city aliases", () => {
  assert.equal(Object.keys(countries).length, 249);
  assert.ok(Object.keys(industries).length > 75);
  const p = { industry: "64-fin", country: "NG", city: " PortHarcourt " };
  assert.equal(profile(p).city, "port harcourt");
  for (const bad of [
    { country: "XX" },
    { city: "1!?" },
    { industry: "__proto__" },
    { businessId: "abc" },
    { country: undefined },
  ])
    assert.equal(profile({ ...p, ...bad }), null);
});
test("source and metric deny by default for all secondary uses", () => {
  for (const source of [
    "facebook",
    "instagram",
    "tiktok",
    "whatsapp",
    "unknown",
  ])
    for (const scope of ["internal", "cross-business", "commercial"])
      assert.equal(permitted(source, "content", scope), false);
  assert.equal(permitted("workflow", "pulse", "cross-business"), false);
  assert.equal(permitted("workflow", "ai", "commercial"), false);
  for (const change of [
    { metric: "reach" },
    { country: ["XX"] },
    { by: "id" },
    { to: "2020-13" },
    { from: "2000-01" },
  ])
    assert.throws(() => filter({ ...f, ...change }));
  assert.match(summary(rows, { ...f, by: "month" }), /50.0%/);
  assert.match(summary([], f), /No eligible/);
});
test("surveys validate closed choices", () => {
  const questions = [{ type: "Yes or no", title: "Use AI?", options: [] }];
  assert.ok(
    validSurvey({
      title: "Pulse",
      questions,
      starts: "2026-01-01",
      ends: "2026-02-02",
      target: { industry: "", city: "", country: "" },
    }),
  );
  assert.ok(validAnswers(questions, [["Yes"]]));
  assert.ok(!validAnswers(questions, [["Yes", "No"]]));
  assert.ok(!validAnswers(questions, [["private text"]]));
});
test("assistant restricted queries, local classifier and report validation", async () => {
  const { interpret } = load("lib/intelligence/assistant.ts");
  await assert.rejects(() => interpret("Show Instagram reach", f));
  if (process.env.INTELLIGENCE_AI_ENABLED !== "true")
    assert.equal(
      (await interpret("Compare approval times by industry", f)).filters.metric,
      "approval",
    );
  assert.throws(() =>
    report(
      { title: "x", blocks: ["hidden"], description: "", commentary: "" },
      f,
    ),
  );
});
test("admin allowlist alone cannot grant intelligence access", async () => {
  const { rights } = load("lib/intelligence/auth.ts", {
    "@/lib/admin": { isAdminEmail: (x) => x === "valid@sample.test" },
  });
  const old = process.env.INTELLIGENCE_ACCESS;
  try {
    process.env.INTELLIGENCE_ACCESS =
      '{"valid@sample.test":["export"],"external":["view"]}';
    assert.deepEqual(rights("valid@sample.test"), []);
    assert.deepEqual(rights("external"), []);
  } finally {
    if (old === undefined) delete process.env.INTELLIGENCE_ACCESS;
    else process.env.INTELLIGENCE_ACCESS = old;
  }
});
for (const format of formats)
  test(format + " export is a usable internal file", async () => {
    const r = report(
      { title: "=123", blocks, description: "test", commentary: "note" },
      f,
    );
    assert.equal(safe(" +test"), "' +test");
    await assert.rejects(() => render(format, r, []));
    const b = await render(format, r, rows);
    if (format === "CSV") assert.match(b.toString(), /'=123/);
    if (format === "XLSX")
      assert.equal(require("xlsx").read(b).SheetNames.length, 2);
    if (format === "PDF") assert.equal(b.toString().slice(0, 4), "%PDF");
    if (format === "PNG")
      assert.ok((await require("sharp")(b).metadata()).width >= 2000);
    if (format === "SVG") assert.match(b.toString(), /n=36/);
  });
test("background exports are authenticated and bound to their job", () => {
  const { seal, openFile } = load("lib/intelligence/jobs.ts", {
    "@/lib/db": {},
  });
  process.env.INTELLIGENCE_EXPORT_KEY = require("node:crypto")
    .randomBytes(32)
    .toString("base64");
  const data = seal(Buffer.from("report"), "a");
  assert.equal(openFile(data, "a").toString(), "report");
  assert.throws(() => openFile(data, "b"));
});
test("Nigerian fashion brief resolves exact geography, metrics and period", async () => {
  const { interpret } = load("lib/intelligence/assistant.ts");
  const { filters } = await interpret(
    "Prepare a Nigerian fashion industry report for Lagos and Abuja 2025",
    f,
  );
  assert.deepEqual(filters.industry, ["14"]);
  assert.deepEqual(filters.country, ["NG"]);
  assert.equal(filters.by, "city");
  assert.equal(filters.from, "2025-01");
  assert.equal(filters.to, "2025-12");
  assert.ok(filters.additional.includes("approval"));
  const { filters: n } = await interpret(
    "Compare AI adoption in Nigeria and Ghana",
    f,
  );
  assert.deepEqual(n.country, ["GH", "NG"]);
});
test("TOTP verifies the RFC test vector, binds the session and expires", async () => {
  const { elevated, elevate } = load("lib/intelligence/stepUp.ts");
  const actor = { id: "u", email: "test@example.org" };
  const old = process.env.JWT_SECRET;
  process.env.INTELLIGENCE_TOTP_KEYS = JSON.stringify({
    [actor.email]: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
  });
  process.env.JWT_SECRET = "only for testing";
  const db = { $queryRaw: async () => [{ n: 0 }], $executeRaw: async () => 1 };
  try {
    const token = await elevate(db, actor, "session", "287082", 59000);
    assert.ok(token);
    assert.equal(elevated(actor, "session", token, 60000), true);
    assert.equal(elevated(actor, "other", token, 60000), false);
    assert.equal(elevated(actor, "session", token, 1e6), false);
    assert.equal(await elevate(db, actor, "session", "000000", 59000), null);
  } finally {
    delete process.env.INTELLIGENCE_TOTP_KEYS;
    if (old) process.env.JWT_SECRET = old;
    else delete process.env.JWT_SECRET;
  }
});

test("Pulse branching rejects hidden values, invalid ranges and future dependencies", () => {
  const { validSurvey, validAnswers } = load("lib/intelligence/pulse.ts");
  const questions = [
    { type: "Yes or no", title: "Interested?", options: [] },
    {
      type: "Rating",
      title: "Rate",
      required: true,
      options: [],
      when: { index: 0, choice: "Yes" },
    },
    {
      type: "Single choice",
      title: "Type",
      options: ["A", "B"],
      required: false,
    },
  ];
  const s = {
    questions,
    title: "Demo",
    target: {
      industry: "",
      city: "",
      country: "",
      audience: "public",
      repeat: 7,
      limit: 100,
    },
    starts: "2026-01-01",
    ends: "2026-01-06",
  };
  assert.ok(validSurvey(s));
  assert.ok(validAnswers(questions, [["No"], [], []]));
  assert.ok(!validAnswers(questions, [["No"], ["4"], []]));
  assert.ok(!validAnswers(questions, [["Yes"], [], []]));
  assert.ok(validAnswers(questions, [["Yes"], ["4"], []]));
  assert.ok(!validSurvey({ ...s, target: { ...s.target, limit: -1 } }));
  assert.ok(!validSurvey({ ...s, ends: "2026-01-09" }));
  questions[1].when.index = 2;
  assert.ok(!validSurvey(s));
});

test("network briefs compare only like series and never infer missing monthly observations", () => {
  const { decisionBrief } = load("lib/intelligence/social.ts");
  const period = { ...f, metric: "followers", by: "month" };
  const row = (label, value, sample = 50) => ({ label, value, sample });
  const data = [
    row("2026-01 · Instagram", 100),
    row("2026-02 · Instagram", 125),
    row("2026-03 · Instagram", 150),
    row("2026-04 · Instagram", 900),
    row("2026-03 · Facebook", 33),
    row("2026-02 · Facebook", 55, 28),
    row("2026-01 · Facebook", 0),
  ];
  const [ig, fb] = decisionBrief(data, period, new Date("2026-04-05"));
  assert.equal(ig.index, 150);
  assert.match(ig.lead, /20% increase/);
  assert.match(ig.observed, /consecutive/);
  assert.equal(fb.index, undefined);
  assert.doesNotMatch(fb.lead, /%/);
  assert.equal(fb.rows.length, 2);
  assert.equal(ig.top.value, 150);
});
test("consumer studies separate questions, locations, ties and purchase evidence", () => {
  const { decisionBrief, programmes } = load("lib/intelligence/social.ts");
  const rows = [
    "NG · Survey / Q1 Price / Cost",
    "NG · Survey / Q1 Price / Trust",
    "NG · Survey / Q2 Brand / A",
    "GH · Survey / Q1 Price / Trust",
  ].map((label) => ({ label, sample: 60, value: 60 }));
  const briefs = decisionBrief(rows, {
    ...f,
    metric: "consumer",
    by: "country",
  });
  assert.equal(briefs.length, 3);
  assert.equal(briefs[0].lead, "Joint leaders");
  assert.match(briefs[0].limit, /not verified/);
  for (const [
    title,
    audience,
    topic,
    repeat,
    question,
    ...options
  ] of programmes) {
    assert.ok(
      validSurvey({
        title,
        starts: "2026-04-01",
        ends: "2026-04-14",
        target: {
          industry: "",
          country: "",
          city: "",
          audience,
          topic,
          repeat,
        },
        questions: [
          { title: question, type: "Single choice", options, required: true },
        ],
      }),
      title,
    );
  }
});
test("social measures remain purpose restricted and use explicit assistant terms", async () => {
  const { interpret } = load("lib/intelligence/assistant.ts");
  for (const [word, metric] of [
    ["views", "observedViews"],
    ["reach", "observedReach"],
    ["interactions", "observedInteractions"],
  ]) {
    assert.equal(permitted("social", metric, "commercial"), false);
    assert.equal(permitted("workflow", metric, "cross-business"), false);
    if (process.env.INTELLIGENCE_AI_ENABLED !== "true")
      assert.equal(
        (await interpret("Compare observed " + word + " by industry", f))
          .filters.metric,
        metric,
      );
  }
  if (process.env.INTELLIGENCE_AI_ENABLED !== "true") {
    for (const phrase of ["published posts", "publishing activity"]) {
      const { filters } = await interpret("Compare " + phrase + " by industry", f);
      assert.equal(filters.metric, "published");
      assert.deepEqual(filters.additional || [], []);
    }
  }
  await assert.rejects(() => interpret("Show Instagram reach", f));
  await assert.rejects(() =>
    interpret("Compare engagement rate by industry", f),
  );
});
