const { test } = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load-typescript.cjs");
const { marketingQuery } = load("lib/content/editorial.ts");
test("retrieval retains the campaign and concrete audience alongside the edit", () => {
  assert.equal(
    marketingQuery(" Choose a plan ", null, "New studios", "Make it shorter"),
    "Choose a plan\nNew studios\nMake it shorter",
  );
  assert.ok(marketingQuery("  ", undefined).includes("brand voice"));
});
test("selected-field edits preserve unrelated text and share editorial guidance", async (t) => {
  const previous = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "fixture";
  t.after(() => {
    if (previous === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previous;
  });
  const draft = {
    platform: "INSTAGRAM",
    postDate: "2027-01-01",
    postType: "Reel",
    category: "Clothing",
    hook: "Old",
    script: "Keep this",
    caption: "Keep me",
    contentIdea: "Dress",
    cta: "See it",
    hashtags: "#Dress",
  };
  const brief = { ...draft, format: "Reel", version: 2 };
  t.mock.method(global, "fetch", async (url, opts) => {
    const { instructions } = JSON.parse(opts.body);
    assert.match(instructions, /one vivid thought/);
    assert.match(instructions, /search phrase/);
    const text = JSON.stringify({
      ...draft,
      hook: "Room for your keys",
      caption: "Changed",
      script: "Changed",
    });
    return Response.json({
      output: [{ type: "message", content: [{ type: "output_text", text }] }],
    });
  });
  const api = load("lib/openai.ts");
  const context = {
    clientName: "Sample",
    platform: "INSTAGRAM",
    businessSummary: "Dress with pockets",
  };
  const edited = await api.regeneratePost({
    ...context,
    currentPost: draft,
    fields: ["hook"],
  });
  assert.deepEqual(edited, { ...draft, hook: "Room for your keys" });
  const revised = await api.developCreativeBrief({
    ...context,
    brief,
    kind: "brief",
    field: "hook",
  });
  assert.deepEqual(revised, { ...brief, hook: "Room for your keys" });
});

const { criteria, qualitySchema, applyQualityFlags } = load(
  "lib/content/creativeQuality.ts",
);
const posts = ["first", "second"].map((caption, i) => ({
  brief: { caption },
  platform: "INSTAGRAM",
  contentUnit: i + 1,
}));
const assessments = posts.map((_, i) => ({
  id: String(i),
  ...Object.fromEntries(Object.keys(criteria).map((key) => [key, "pass"])),
}));
test("all seven criteria are required, with item-specific review warnings", () => {
  assert.equal(qualitySchema.items.required.length, 8);
  const checked = applyQualityFlags(
    posts,
    [{ ...assessments[1], factualAccuracy: "needs_review" }, assessments[0]],
    [],
  );
  assert.equal(checked[0], posts[0]);
  assert.match(checked[1].brief.reviewWarnings[0], /factual accuracy/);
  assert.equal(checked[1].brief.caption, "second");
});
test("incomplete, duplicate or unsupported assessments keep drafts visible with warnings", () => {
  for (const items of [
    null,
    [],
    [assessments[0], assessments[0]],
    [{ ...assessments[0], originality: "revised" }, assessments[1]],
  ]) {
    const checked = applyQualityFlags(posts, items, []);
    assert.ok(checked[0].brief.reviewWarnings.length);
    assert.equal(checked[0].brief.caption, "first");
  }
});
test("a revised assessment needs a change to the matching item", () => {
  const items = [
    { ...assessments[0], brandAlignment: "revised" },
    assessments[1],
  ];
  const changes = [
    { id: "0", changes: [{ field: "caption", value: "first" }] },
  ];
  assert.equal(applyQualityFlags(posts, items, changes)[0], posts[0]);
  assert.ok(
    applyQualityFlags(posts, items, [{ ...changes[0], id: "1" }])[0].brief
      .reviewWarnings,
  );
});
test("the copy check catches a repeated visual opener even after model approval", () => {
  const repeated = {
    platform: "INSTAGRAM",
    contentUnit: 1,
    brief: {
      format: "Reel",
      hook: "Here's the plan.",
      caption: "Here's the plan.\n\nMore detail.",
    },
  };
  const [checked] = applyQualityFlags([repeated], [assessments[0]], []);
  assert.match(checked.brief.reviewWarnings[0], /visual hook/);
  assert.equal(checked.brief.caption, repeated.brief.caption);
});
