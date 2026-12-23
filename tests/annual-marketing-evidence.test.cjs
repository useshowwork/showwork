// Offline assertions on captured model responses, never a model stub or a paid rerun.
const test = require("node:test");
const assert = require("node:assert/strict");
const read = (id, file = "calendar") =>
  require("../docs/reviews/annual-calendar/" + id + "/" + file + ".json");
const cases = require("../docs/reviews/annual-calendar/cases.json");
const text = (id, i = 0) =>
  [read(id)[i].hook, read(id)[i].caption, read(id)[i].hashtags].join(" ");
test("live captures cover every month and all four pipeline stages", () => {
  const months = new Set();
  for (const id of [
    ...cases.map((r) => r[0]),
    "season-retest",
    "timing-retest",
  ]) {
    const calls = read(id, "requests");
    for (const stage of [
      "creative_campaign_brief",
      "creative_calendar_originality",
      "creative_brief_calendar",
      "creative_brief_quality",
    ]) {
      assert.ok(
        calls.some(
          (c) =>
            c.stage === stage &&
            c.status === 200 &&
            c.usage.output_tokens > 0 &&
            c.requestId,
        ),
        id + stage,
      );
    }
    assert.deepEqual(
      read(id).map((p) => p.postDate),
      read(id, "slots").map((p) => p.date),
    );
    read(id).forEach((p) => months.add(p.postDate.slice(5, 7)));
  }
  assert.equal(months.size, 12);
});
test("actual drafts respond to calendar transitions and commercial timing", () => {
  assert.match(text("jan"), /January/);
  assert.match(text("jan", 1), /February/);
  assert.match(text("mar"), /quarter/i);
  assert.match(text("mar", 1), /launch/i);
  assert.match(text("dec"), /payday/i);
  assert.match(text("dec", 1), /new year/i);
  assert.match(text("uncued"), /Black Friday/i);
  assert.doesNotMatch(text("uncued"), /\d+%|discount/i);
});
test("actual public occasions are selective and regional", () => {
  for (const key of ["move", "feb"])
    assert.match(text(key), /Chinese New Year/);
  assert.match(text("aug"), /bank holiday/i);
  assert.doesNotMatch(text("region"), /bank holiday/i);
  assert.match(text("apr"), /World Book and Copyright Day/);
  assert.doesNotMatch(text("jun"), /Environment Day/i);
  assert.match(text("research"), /Tuen Ng/);
  assert.equal(read("research", "slots")[0].occasions, undefined);
});
test("business milestones, school calendar and irrelevant period control", () => {
  assert.match(text("may"), /Vesak/);
  assert.match(text("may", 1), /five/);
  assert.match(text("jul"), /tomorrow/i);
  assert.match(text("sep", 1), /trade preview/i);
  assert.deepEqual(read("season-retest", "slots")[0].nearbyBusinessDates, [
    { date: "2027-01-25", daysUntil: 7 },
  ]);
  assert.match(text("season-retest"), /25 January/);
  assert.doesNotMatch(
    text("timing-retest"),
    /25 January|school starts|rush|peak season/i,
  );
});
