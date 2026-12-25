const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

const exportsObject = {};

const source = ts.transpileModule(
  fs.readFileSync(
    "lib/subscriptionCancellationPolicy.ts", "utf8"
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }
).outputText;

new Function("exports", source)(exportsObject);

const {
  cancellationAccessState,
  retainsPaidSubscriptionAccess,
} = exportsObject;

const now = new Date("2026-12-25T08:00:00Z");

const cancelledAt = new Date(
  "2026-12-24T08:00:00Z"
);

const future = new Date(
  "2027-01-15T00:00:00Z"
);

test("uncancelled subscriptions retain existing access rules", () => {
  const lifecycle = {
    cancelledAt: null,
    paidUntil: null,
  };

  assert.equal(
    cancellationAccessState(lifecycle, now),
    "NOT_CANCELLED"
  );

  assert.equal(
    retainsPaidSubscriptionAccess(true, lifecycle, now),
    true
  );
});

test("cancelled monthly subscription retains paid remainder", () => {
  const lifecycle = {
    cancelledAt,
    paidUntil: future,
  };

  assert.equal(
    cancellationAccessState(lifecycle, now),
    "PAID_REMAINDER"
  );

  assert.equal(
    retainsPaidSubscriptionAccess(true, lifecycle, now),
    true
  );
});

test("annual subscriptions retain their verified remaining period", () => {
  const lifecycle = {
    cancelledAt,
    paidUntil: new Date("2027-11-25T00:00:00Z"),
  };

  assert.equal(
    retainsPaidSubscriptionAccess(true, lifecycle, now),
    true
  );
});

test("access expires at the exact paid-period boundary", () => {
  const lifecycle = {
    cancelledAt,
    paidUntil: now,
  };

  assert.equal(
    cancellationAccessState(lifecycle, now),
    "EXPIRED"
  );

  assert.equal(
    retainsPaidSubscriptionAccess(true, lifecycle, now),
    false
  );
});

test("expired subscriptions cannot retain paid access", () => {
  assert.equal(
    retainsPaidSubscriptionAccess(true, {
      cancelledAt,
      paidUntil: new Date("2026-12-24T23:59:59Z"),
    }, now),
    false
  );
});

test("missing payment evidence requires reconciliation", () => {
  assert.equal(
    cancellationAccessState({
      cancelledAt,
      paidUntil: null,
    }, now),
    "REVIEW_REQUIRED"
  );
});

test("invalid expiry cannot grant paid access", () => {
  assert.equal(
    retainsPaidSubscriptionAccess(true, {
      cancelledAt,
      paidUntil: new Date("invalid"),
    }, now),
    false
  );
});

test("cancellation cannot create a new paid entitlement", () => {
  assert.equal(
    retainsPaidSubscriptionAccess(false, {
      cancelledAt,
      paidUntil: future,
    }, now),
    false
  );
});

test("future cancellation timestamp requires review", () => {
  assert.equal(
    cancellationAccessState({
      cancelledAt: future,
      paidUntil: future,
    }, now),
    "REVIEW_REQUIRED"
  );
});
