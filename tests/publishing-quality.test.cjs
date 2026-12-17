const { test } = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
function load(path) {
  const module = { exports: {} };
  const source = require("node:fs").readFileSync(path, "utf8");
  new Function(
    "module",
    "exports",
    ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
  )(module, module.exports);
  return module.exports;
}
const { instagramPlan, buildCaption } = load("lib/publishing/state.ts");
const { comparePublishing, leaders, observations } = load(
  "lib/reporting/publishingPerformance.ts",
);
const video = { id: "v", mediaType: "VIDEO", fileKey: "clip.mp4" },
  photo = { id: "p", mediaType: "PHOTO", fileKey: "cover.jpg" };
test("Reels opt into Feed by default, never photos or carousels", () => {
  assert.deepEqual(instagramPlan(null, [video], ["v"]).fields, {
    share_to_feed: true,
  });
  for (const items of [[photo], [photo, video]])
    assert.deepEqual(instagramPlan(null, items, ["p", "v"]).fields, {});
  assert.deepEqual(
    instagramPlan(
      JSON.stringify({ feed: false, frame: "0.95" }),
      [video],
      ["v"],
    ).fields,
    { share_to_feed: false, thumb_offset: 950 },
  );
});
test("custom cover is an approved asset only, not a second slide", () => {
  const plan = instagramPlan(
    JSON.stringify({
      cover: "p",
      location: "1234",
      collaborators: "@jan, sam",
    }),
    [photo, video],
    ["jpeg", "clip"],
  );
  assert.deepEqual(plan.items, [{ asset: video, url: "clip" }]);
  assert.deepEqual(plan.fields, {
    share_to_feed: true,
    cover_url: "jpeg",
    location_id: "1234",
    collaborators: ["jan", "sam"],
  });
  for (const invalid of [
    { cover: "https://bad.invalid" },
    { cover: "v" },
    { cover: "p", frame: "1" },
    { cover: "p", feed: "false" },
    { location: "-3" },
    { collaborators: "@amy,amy" },
    { cover_url: "abc" },
  ])
    assert.throws(() =>
      instagramPlan(JSON.stringify(invalid), [video, photo], ["clip", "jpeg"]),
    );
  assert.equal(
    buildCaption({
      caption: "Hello 👋\n\nNext",
      cta: "Next",
      hashtags: "#test",
      taggedAccounts: "a, @b",
    }),
    "Hello 👋\n\nNext\n\n@a @b\n\n#test",
  );
});
const post = (id, linked = false, options = {}) => ({
  id,
  linked,
  connectionId: "one",
  postType: "REELS",
  publishedAt: "2026-11-03T12:00:00",
  checkpoints: {
    24: { hours: 24, reach: linked ? 70 : 100, likes: 5, comments: 2 },
  },
  ...options,
});
test("comparison excludes missing, mismatched and unconfirmed observations", () => {
  const posts = [
    post("a", true),
    post("b"),
    post("c", false, { connectionId: "other" }),
    post("d", false, { postType: "IMAGE" }),
    post("e", false, { checkpoints: { 24: { hours: 32, reach: 60 } } }),
    post("f", false, { checkpoints: { 24: { hours: 29, reach: 70 } } }),
    post("g", false, { publishedAt: "2026-10-03T12:00:00" }),
  ];
  const rows = observations(posts, 24, "reach");
  assert.equal(rows.length, 6);
  assert.equal(
    comparePublishing(rows, new Set(["a", "c", "d", "f", "g"])).pairs.length,
    0,
  );
  assert.equal(comparePublishing(rows, new Set(["a", "b"])).pairs.length, 1);
  assert.equal(observations(posts, 72, "reach").length, 0);
  assert.equal(observations(posts, 24, "views").length, 0);
  assert.equal(observations([post("a")], 24, "rate")[0].value, 7);
});
test("independent pairs, minimum samples and material drop warning", () => {
  const rows = observations(
    Array.from({ length: 20 }, (_, i) => post(String(i), i % 2 === 0)),
    24,
    "reach",
  );
  const ids = new Set(rows.map((r) => r.id));
  assert.equal(comparePublishing(rows, ids).alert, true);
  assert.equal(comparePublishing(rows.slice(1), ids).alert, false);
  assert.equal(
    comparePublishing(
      rows.filter((r) => r.linked || r.id === "1"),
      ids,
    ).pairs.length,
    1,
  );
  assert.equal(leaders(rows, (r) => (r.linked ? "a" : "b"))[0].score, 100);
  assert.deepEqual(
    leaders(rows.slice(0, 9), (r) => (r.linked ? "a" : "b")),
    [],
  );
});
