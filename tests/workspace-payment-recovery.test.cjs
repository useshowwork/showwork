const { test } = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load-typescript.cjs");
const ref = "showwork_content_workspace_sub_owner_checkout";
function fixture() {
  const paid = new Date().toISOString();
  const customer = {
    id: 42,
    email: "owner@example.com",
    customer_code: "customer",
  };
  const verification = {
    status: true,
    data: {
      status: "success",
      reference: ref,
      currency: "NGN",
      amount: 441000,
      domain: "live",
      paid_at: paid,
      customer,
      plan: "plan",
    },
  };
  const sub = {
    status: "active",
    customer,
    plan: { plan_code: "plan" },
    subscription_code: "sub",
    email_token: "token",
    createdAt: paid,
    next_payment_date: new Date(Date.now() + 86400000).toISOString(),
  };
  const subscriptions = [sub],
    writes = [],
    offers = [];
  const db = {
    creator: {
      findFirst: async ({ where }) =>
        where.contentWorkspacePendingSubscriptionRef === ref && !writes.length
          ? { email: customer.email }
          : null,
      updateMany: async ({ where, data }) => {
        assert.equal(where.contentWorkspacePendingSubscriptionRef, ref);
        assert.equal(where.contentWorkspacePaystackSubscriptionCode, null);
        writes.push(data);
        return { count: 1 };
      },
    },
    billingOfferSubscription: {
      findUnique: async () => ({
        id: "offer",
        creatorId: "owner",
        product: "CONTENT_WORKSPACE",
        paystackPlanCode: "plan",
        plan: "CREATOR",
        billingCycle: "MONTHLY",
        discountedPriceNgn: 4410,
      }),
    },
  };
  const { recoverWorkspacePayment } = load("lib/workspacePaymentRecovery.ts", {
    "@/lib/db": { db },
    "@/lib/billingOfferRules": {},
    "@/lib/billingOffers": {
      resolveWorkspacePlan: async () => ({ plan: "CREATOR", cycle: "MONTHLY" }),
      recordOfferPayment: async (r, v) =>
        offers.push([r, v.data.subscription.subscription_code]),
    },
    "@/lib/paystack": {
      fetchCustomerSubscriptions: async (id) => {
        assert.equal(id, "42");
        return { data: subscriptions };
      },
    },
  });
  return {
    run: (apply = true) =>
      recoverWorkspacePayment("owner", ref, verification, apply),
    writes,
    offers,
    verification,
    subscriptions,
    sub,
  };
}
test("preview is read-only, verified recovery links subscription and replay is a no-op", async () => {
  const f = fixture();
  await f.run(false);
  assert.equal(f.writes.length + f.offers.length, 0);
  await f.run();
  await f.run();
  assert.deepEqual(f.offers, [[ref, "sub"]]);
  assert.equal(f.writes.length, 1);
  const row = f.writes[0];
  assert.equal(row.contentWorkspaceBillingStatus, "ACTIVE");
  assert.equal(row.contentWorkspacePendingSubscriptionRef, null);
  assert.equal(
    row.contentWorkspaceSubscriptionRenewsAt.toISOString(),
    f.sub.next_payment_date,
  );
});
test("non-renewing access expires at the paid boundary", async () => {
  const f = fixture();
  f.sub.status = "non-renewing";
  await f.run();
  assert.equal(f.writes[0].contentWorkspaceSubscriptionRenewsAt, null);
  assert.equal(
    f.writes[0].contentWorkspaceSubscriptionEndsAt.toISOString(),
    f.sub.next_payment_date,
  );
});
test("rejects mismatched, ambiguous, disabled, expired or incorrectly priced subscriptions", async () => {
  for (const change of [
    (f) => (f.sub.customer = {}),
    (f) => (f.sub.plan = {}),
    (f) => f.subscriptions.push(f.sub),
    (f) => (f.sub.status = "disabled"),
    (f) => (f.sub.next_payment_date = "2020-01-01"),
    (f) => (f.verification.data.amount = 100),
  ]) {
    const f = fixture();
    change(f);
    await assert.rejects(f.run());
    assert.equal(f.writes.length + f.offers.length, 0);
  }
});
