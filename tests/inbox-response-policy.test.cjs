const { test } = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load-typescript.cjs");
const { businessResponseStage, defaultResponsePolicy, parseResponsePolicy } = load("lib/socialMessaging/responsePolicy.ts");

test("unanswered inbox messages are overdue at ten business minutes", () => {
  const received = new Date("2026-12-14T08:00:00Z");
  const stage = minutes => businessResponseStage(received, new Date(received.getTime() + minutes * 60_000), null);
  assert.deepEqual([9, 10, 29, 30, 59, 60].map(stage), [0, 1, 1, 2, 2, 3]);
});

test("response deadlines carry unused minutes across a weekend", () => {
  const received = new Date("2026-12-11T15:55:00Z");
  assert.equal(businessResponseStage(received, new Date("2026-12-14T08:04:00Z"), null), 0);
  assert.equal(businessResponseStage(received, new Date("2026-12-14T08:05:00Z"), null), 1);
});

test("response policy validates time zone, working hours and increasing deadlines", () => {
  assert.deepEqual(parseResponsePolicy(defaultResponsePolicy), defaultResponsePolicy);
  for (const invalid of [{ timezone: "Invalid/Zone" }, { days: [] }, { opens: "18:00" }, { thresholds: [10, 5, 30] }]) {
    assert.equal(parseResponsePolicy({ ...defaultResponsePolicy, ...invalid }), null);
  }
});
