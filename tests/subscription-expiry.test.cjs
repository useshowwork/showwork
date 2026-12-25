const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

function loadProcessor() {
  const calls = [];
  let transactions = 0;

  const db = {
    $transaction: async (callback) => {
      transactions++;

      return callback({
        creator: {
          updateMany: async (query) => {
            calls.push(query);
            return { count: 1 };
          },
        },
      });
    },
  };

  const source = fs.readFileSync(
    "lib/expireCancelledSubscriptions.ts",
    "utf8"
  );

  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;

  const exports = {};

  vm.runInNewContext(compiled, {
    exports,
    Date,
    require(name) {
      if (name === "@/lib/db") return { db };
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });

  return {
    expire: exports.expireCancelledSubscriptions,
    calls,
    transactions: () => transactions,
  };
}

test("expiry requires cancellation and elapsed paid period", async () => {
  const { expire, calls } = loadProcessor();
  const now = new Date("2027-01-15T00:00:00Z");

  await expire(now);

  assert.equal(calls.length, 2);

  assert.equal(
    calls[0].where.contentWorkspaceCancelledAt.lte,
    now
  );

  assert.equal(
    calls[0].where.contentWorkspacePaidUntil.lte,
    now
  );

  assert.equal(
    calls[1].where.subscriptionCancelledAt.lte,
    now
  );

  assert.equal(
    calls[1].where.subscriptionPaidUntil.lte,
    now
  );
});

test("workspace expiry does not modify delivery or complimentary access", async () => {
  const { expire, calls } = loadProcessor();

  await expire();

  const data = calls[0].data;

  assert.equal(
    data.contentWorkspaceBillingStatus,
    "PENDING_SETUP"
  );

  assert.equal(
    data.contentWorkspaceSubscriptionRenewsAt,
    null
  );

  assert.equal(Object.keys(data).length, 2);
});

test("delivery expiry does not modify workspace access", async () => {
  const { expire, calls } = loadProcessor();

  await expire();

  const data = calls[1].data;

  assert.equal(data.subscriptionActive, false);
  assert.equal(data.subscriptionTier, "FREE");
  assert.equal(data.subscriptionRenewsAt, null);
  assert.equal(Object.keys(data).length, 3);
});

test("expiry retains subscription identifiers and cancellation history", async () => {
  const { expire, calls } = loadProcessor();

  await expire();

  for (const call of calls) {
    for (const key of Object.keys(call.data)) {
      assert.doesNotMatch(
        key,
        /Paystack|CancelledAt|PaidUntil/i
      );
    }
  }
});

test("both expiry operations run in one transaction", async () => {
  const processor = loadProcessor();

  const result = await processor.expire();

  assert.equal(processor.transactions(), 1);
  assert.equal(result.workspaceExpired, 1);
  assert.equal(result.deliveryExpired, 1);
});

test("invalid expiry timestamp cannot trigger database updates", async () => {
  const processor = loadProcessor();

  await assert.rejects(
    () => processor.expire(new Date("invalid")),
    /Invalid subscription expiry timestamp/
  );

  assert.equal(processor.calls.length, 0);
  assert.equal(processor.transactions(), 0);
});
