const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const vm = require("node:vm");

function loadPaystack(response) {
  const requests = [];
  const exports = {};

  const source = fs.readFileSync("lib/paystack.ts", "utf8");

  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;

  const mockFetch = async (url, options) => {
    requests.push({ url, options });
    const body = Array.isArray(response.body) ? response.body.shift() : response.body;
    return {
      ok: response.ok !== false,
      status: response.ok === false ? 400 : 200,
      json: async () => body,
    };
  };

  vm.runInNewContext(compiled, {
    exports,
    require(name) {
      if (name === "./publishing/nativeApplicationContext") {
        return { nativeBillingFetch: mockFetch };
      }
      if (name === "node:crypto") return require(name);
      throw new Error("Unexpected dependency: " + name);
    },
    process: {
      env: { PAYSTACK_SECRET_KEY: "synthetic-test-key" },
    },
    AbortSignal,
    console,
  });

  return { api: exports, requests };
}

function subscription(overrides = {}) {
  return {
    status: true,
    data: {
      subscription_code: "SUB_test",
      customer: { customer_code: "CUS_test" },
      email_token: "synthetic-token",
      ...overrides,
    },
  };
}

test("recovers token for exact owned subscription", async () => {
  const { api, requests } = loadPaystack({
    body: subscription(),
  });

  assert.equal(
    await api.recoverCancellationToken("SUB_test", "CUS_test"),
    "synthetic-token"
  );

  assert.equal(requests.length, 1);
  assert.equal(
    requests[0].url,
    "https://api.paystack.co/subscription/SUB_test"
  );
});

test("rejects another customer's subscription", async () => {
  const { api } = loadPaystack({
    body: subscription({
      customer: { customer_code: "CUS_other" },
    }),
  });

  await assert.rejects(
    api.recoverCancellationToken("SUB_test", "CUS_test"),
    /could not be verified/
  );
});

test("rejects mismatched subscription code", async () => {
  const { api } = loadPaystack({
    body: subscription({
      subscription_code: "SUB_other",
    }),
  });

  await assert.rejects(
    api.recoverCancellationToken("SUB_test", "CUS_test")
  );
});

test("rejects missing customer code before network access", async () => {
  const { api, requests } = loadPaystack({
    body: subscription(),
  });

  await assert.rejects(
    api.recoverCancellationToken("SUB_test", "")
  );

  assert.equal(requests.length, 0);
});

test("rejects missing recovered token", async () => {
  const { api } = loadPaystack({
    body: subscription({ email_token: "" }),
  });

  await assert.rejects(
    api.recoverCancellationToken("SUB_test", "CUS_test")
  );
});

test("rejects provider lookup failure", async () => {
  const { api } = loadPaystack({
    ok: false,
    body: { status: false },
  });

  await assert.rejects(
    api.recoverCancellationToken("SUB_test", "CUS_test")
  );
});

test("HTTP success without cancellation confirmation fails", async () => {
  const { api } = loadPaystack({
    body: { status: false },
  });

  await assert.rejects(
    api.cancelSubscription("SUB_test", "synthetic-token"),
    /did not confirm/
  );
});

test("confirmed cancellation sends exact code and token", async () => {
  const { api, requests } = loadPaystack({
    body: { status: true },
  });

  await api.cancelSubscription("SUB_test", "synthetic-token");

  assert.equal(requests.length, 1);
  assert.equal(
    requests[0].url,
    "https://api.paystack.co/subscription/disable"
  );
  assert.equal(requests[0].options.method, "POST");

  assert.deepEqual(
    JSON.parse(requests[0].options.body),
    {
      code: "SUB_test",
      token: "synthetic-token",
    }
  );
});

test("disabling preserves the verified date even if Paystack clears it", async () => {
  const date = "2099-04-04T13:00:00.000Z";
  const {api, requests} = loadPaystack({body: [
    subscription({status:"active", next_payment_date:date}),
    {status:true}, subscription({status:"non-renewing"}),
  ]});
  const result = await api.confirmRecurringCancellation("SUB_test","CUS_test",{renewsAt:null});
  assert.equal(result.endsAt.toISOString(), date);
  assert.match(requests[1].url, /subscription\/disable$/);
});

test("resume requires verified active status after enabling", async () => {
  for (const status of ["active", "non-renewing"]) {
    const {api, requests} = loadPaystack({body: [
      subscription({status:"non-renewing"}), {status:true}, subscription({status}),
    ]});
    const promise = api.resumeRecurringSubscription("SUB_test","CUS_test");
    if (status === "active") await promise;
    else await assert.rejects(promise);
    assert.match(requests[1].url, /subscription\/enable$/);
  }
});

test("a missing paid end date fails before any provider change", async () => {
  const {api, requests} = loadPaystack({body: subscription({status:"active"})});
  await assert.rejects(api.confirmRecurringCancellation("SUB_test","CUS_test",{renewsAt:null}));
  assert.equal(requests.length, 1);
});

test("an already disabled plan can recover its stored paid end date", async () => {
  const {api, requests} = loadPaystack({body: subscription({status:"non-renewing"})});
  const renewsAt = new Date(Date.now() + 86400000);
  const result = await api.confirmRecurringCancellation("SUB_test","CUS_test",{renewsAt});
  assert.equal(result.endsAt, renewsAt);
  assert.equal(requests.length, 1);
});
