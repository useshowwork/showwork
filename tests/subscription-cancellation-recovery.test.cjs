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
    return {
      ok: response.ok !== false,
      status: response.ok === false ? 400 : 200,
      json: async () => response.body,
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
