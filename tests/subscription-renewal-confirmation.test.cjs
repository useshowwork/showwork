const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

function setup(responses) {
  const requests = [];
  const exports = {};

  const code = ts.transpileModule(
    fs.readFileSync("lib/paystack.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }
  ).outputText;

  vm.runInNewContext(code, {
    exports,
    AbortSignal,
    process: {
      env: { PAYSTACK_SECRET_KEY: "synthetic-test-key" },
    },
    require(name) {
      if (name === "node:crypto") return require(name);

      if (name === "./publishing/nativeApplicationContext") {
        return {
          nativeBillingFetch: async (url, options) => {
            requests.push({ url, options });

            const response = responses.shift();

            if (!response) {
              throw new Error("Unexpected provider request");
            }

            if (response.networkError) {
              throw new Error("Simulated network failure");
            }

            return {
              ok: response.ok !== false,
              status: response.ok === false ? 400 : 200,
              json: async () => response.body,
            };
          },
        };
      }

      throw new Error("Unexpected import: " + name);
    },
  });

  return { api: exports, requests };
}

function subscription(status, overrides = {}) {
  return {
    body: {
      status: true,
      data: {
        subscription_code: "SUB_test",
        customer: { customer_code: "CUS_test" },
        email_token: "synthetic-token",
        status,
        next_payment_date: "2027-01-15T00:00:00Z",
        ...overrides,
      },
    },
  };
}

test("active subscription becomes non-renewing", async () => {
  const { api, requests } = setup([
    subscription("active"),
    { body: { status: true } },
    subscription("non-renewing"),
  ]);

  const result = await api.confirmRecurringCancellation(
    "SUB_test", "CUS_test"
  );

  assert.equal(result.after.renewalDisabled, true);
  assert.equal(result.alreadyDisabled, false);
  assert.equal(requests.length, 3);
  assert.equal(requests[1].options.method, "POST");
});

test("already cancelled subscription requires no disable request", async () => {
  const { api, requests } = setup([
    subscription("cancelled"),
  ]);

  const result = await api.confirmRecurringCancellation(
    "SUB_test", "CUS_test"
  );

  assert.equal(result.alreadyDisabled, true);
  assert.equal(requests.length, 1);
});

test("lost cancellation response is independently reconciled", async () => {
  const { api } = setup([
    subscription("active"),
    { networkError: true },
    subscription("non-renewing"),
  ]);

  const result = await api.confirmRecurringCancellation(
    "SUB_test", "CUS_test"
  );

  assert.equal(result.after.renewalDisabled, true);
});

test("provider acknowledgement alone is insufficient", async () => {
  const { api } = setup([
    subscription("active"),
    { body: { status: true } },
    subscription("active"),
  ]);

  await assert.rejects(
    api.confirmRecurringCancellation("SUB_test", "CUS_test"),
    /not confirmed/
  );
});

test("another customer's subscription cannot be disabled", async () => {
  const { api, requests } = setup([
    subscription("active", {
      customer: { customer_code: "CUS_other" },
    }),
  ]);

  await assert.rejects(
    api.confirmRecurringCancellation("SUB_test", "CUS_test"),
    /ownership/
  );

  assert.equal(requests.length, 1);
});

test("missing cancellation token prevents disable request", async () => {
  const { api, requests } = setup([
    subscription("active", { email_token: null }),
  ]);

  await assert.rejects(
    api.confirmRecurringCancellation("SUB_test", "CUS_test"),
    /token/
  );

  assert.equal(requests.length, 1);
});

test("failed post-cancellation verification cannot report success", async () => {
  const { api } = setup([
    subscription("active"),
    { body: { status: true } },
    { ok: false, body: { status: false } },
  ]);

  await assert.rejects(
    api.confirmRecurringCancellation("SUB_test", "CUS_test"),
    /verification failed/
  );
});
