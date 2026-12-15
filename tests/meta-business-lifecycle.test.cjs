const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");
const { load } = require("./helpers/load-typescript.cjs");
const { NextRequest } = require("next/server");

function fixture() {
  const records = new Map(), revoked = [], locks = [];
  const store = {
    createMany: async ({ data, skipDuplicates }) => {
      assert.equal(skipDuplicates, true);
      if (records.has(data[0].id)) return { count: 0 };
      records.set(data[0].id, data[0]);
      return { count: 1 };
    },
    findFirst: async ({ where }) => where.id ? records.get(where.id) : [...records.values()].find(request =>
      request.appId === where.appId && request.subjectKey === where.subjectKey && request.requestedAt >= where.requestedAt.gte),
  };
  const tx = { metaDataRequest: store, $queryRaw: async (_sql, key) => locks.push(key) };
  const db = { metaDataRequest: store, $transaction: async callback => callback(tx) };
  const api = load("lib/metaBusinessCallbacks.ts", {
    "@/lib/db": { db },
    "@/lib/url": { appUrl: () => "https://showwork.test" },
    "@/lib/socialMessaging/metaConnectionLifecycle": { revokeMetaConnections: async (_tx, where) => revoked.push(where) },
  });
  return { api, records, revoked, locks };
}

function request(secret, fields = {}) {
  const payload = Buffer.from(JSON.stringify({ algorithm: "HMAC-SHA256", issued_at: Math.floor(Date.now() / 1000),
    user_id: "123456", ...fields })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return new Request("https://attacker.test/api/meta/data-deletion", { method: "POST",
    body: new URLSearchParams({ signed_request: `${signature}.${payload}` }) });
}

function config(t, shared = false) {
  const values = { FACEBOOK_APP_ID: "11111", FACEBOOK_APP_SECRET: "facebook-test-secret",
    WHATSAPP_APP_ID: shared ? "11111" : "22222", WHATSAPP_APP_SECRET: shared ? "facebook-test-secret" : "whatsapp-test-secret" };
  const previous = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
  Object.assign(process.env, values);
  t.after(() => { for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  } });
}

test("Meta rejects bad signatures, foreign app identifiers, and future events before writing", async t => {
  config(t);
  const { api, records, revoked } = fixture();
  for (const req of [request("invalid"), request("facebook-test-secret", { app_id: "22222" }),
    request("facebook-test-secret", { issued_at: Math.floor(Date.now() / 1000) + 120 })]) {
    assert.equal((await api.processMetaBusinessCallback(req, "DELETE")).status, 403);
  }
  assert.equal(records.size, 0);
  assert.equal(revoked.length, 0);
});

test("signed Facebook deauthorization matches only the verified app subject and fences stale reauthorization", async t => {
  config(t);
  const { api, revoked, records, locks } = fixture();
  const seconds = Math.floor(Date.now() / 1000);
  assert.equal((await api.processMetaBusinessCallback(request("facebook-test-secret", { issued_at: seconds }), "DEAUTHORIZE")).status, 200);
  assert.deepEqual(revoked[0], { platform: { in: ["FACEBOOK"] }, metaAuthorizationAppId: "11111", metaAuthorizationSubjectId: "123456",
    metaAuthorizedAt: { lt: new Date((seconds + 1) * 1000) }, status: { in: ["CONNECTED", "NEEDS_REAUTH"] } });
  await api.processMetaBusinessCallback(request("facebook-test-secret", { issued_at: seconds }), "DEAUTHORIZE");
  assert.equal(records.size, 1);
  assert.equal(revoked.length, 1);
  await assert.rejects(api.lockMetaAuthorization({ $queryRaw: async (_, key) => locks.push(key),
    metaDataRequest: { findFirst: async () => ({ id: "revocation" }) } }, "11111", "123456", new Date(seconds * 1000)), /revoked/);
  assert.equal(locks[0], locks.at(-1));
});

test("signed WhatsApp deletion returns a canonical receipt and waits for verified review", async t => {
  config(t);
  const { api, revoked, records } = fixture();
  const response = await api.processMetaBusinessCallback(request("whatsapp-test-secret"), "DELETE");
  const receipt = await response.json();
  assert.match(receipt.confirmation_code, /^[a-f0-9]{64}$/);
  assert.equal(new URL(receipt.url).origin, "https://showwork.test");
  assert.equal(new URL(receipt.url).searchParams.get("confirmation"), receipt.confirmation_code);
  assert.deepEqual(revoked[0].platform, { in: ["WHATSAPP"] });
  assert.equal(revoked[0].metaAuthorizationSubjectId, "123456");
  assert.equal(revoked[0].whatsappBusinessAccountId, undefined);
  assert.match(await (await api.metaDataDeletionStatus(new Request(receipt.url))).text(), /verifying/);
  Object.assign(records.get(receipt.confirmation_code), { status: "RETAINED", retentionReason: "LEGAL" });
  assert.match(await (await api.metaDataDeletionStatus(new Request(receipt.url))).text(), /legal obligation/);
  assert.equal((await api.metaDataDeletionStatus(new Request("https://showwork.test/api/meta/data-deletion?confirmation=123456"))).status, 404);
});

test("one Meta app shared by Facebook and WhatsApp uses one signed callback without touching Instagram", async t => {
  config(t, true);
  const { api, revoked } = fixture();
  assert.equal((await api.processMetaBusinessCallback(request("facebook-test-secret"), "DEAUTHORIZE")).status, 200);
  assert.deepEqual(revoked[0].platform.in, ["FACEBOOK", "WHATSAPP"]);
});

test("Meta privacy review endpoints require staff and reject cross-origin writes", async () => {
  let admin = false;
  const api = load("app/api/admin/meta-data-requests/route.ts", {
    "@/lib/auth": { getCurrentCreator: async () => admin ? { id: "staff", email: "staff@showwork.test" } : null },
    "@/lib/admin": { isAdminEmail: email => email === "staff@showwork.test" },
    "@/lib/db": { db: { $transaction: callback => callback({
      metaDataRequest: {
        findFirst: async () => ({ kind: "DELETE", appId: "11111", subjectId: "123456",
          requestedAt: new Date("2026-12-14"), platforms: ["FACEBOOK"] }),
        updateMany: async ({ where, data }) => {
          assert.equal(where.status, "PENDING_REVIEW");
          assert.equal(data.resolvedBy, "staff");
          assert.equal(data.subjectId, null);
          return { count: 1 };
        },
      },
      socialConnection: { updateMany: async ({ where, data }) => {
        assert.equal(where.status, "DISCONNECTED");
        assert.deepEqual(where.platform.in, ["FACEBOOK"]);
        assert.equal(where.metaAuthorizationAppId, "11111");
        assert.equal(where.metaAuthorizationSubjectId, "123456");
        assert.equal(data.metaAuthorizationSubjectId, null);
      } },
    }) } },
  });
  const req = origin => new NextRequest("https://showwork.test/api/admin/meta-data-requests", {
    method: "POST", headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ id: "f".repeat(64), status: "COMPLETED", verified: true }),
  });
  assert.equal((await api.GET()).status, 403);
  assert.equal((await api.POST(req("https://showwork.test"))).status, 403);
  admin = true;
  assert.equal((await api.POST(req("https://attacker.test"))).status, 403);
  assert.equal((await api.POST(req("https://showwork.test"))).status, 200);
});

test("reviewed WhatsApp erasure is scoped to the verified disconnected channel and participant", async t => {
  config(t);
  const calls = [];
  const db = { $transaction: callback => callback({
    $queryRaw: async () => [{ id: "receipt" }],
    metaDataRequest: { findUniqueOrThrow: async () => ({ appId: "22222", requestedAt: new Date("2026-12-14T08:00:00Z") }) },
    socialConnection: { updateMany: async args => { calls.push(args); return { count: 1 }; } },
    calendarLead: { deleteMany: async args => calls.push(args) },
    socialLeadConversation: { deleteMany: async args => { calls.push(args); return { count: 1 }; } },
  }) };
  const api = load("app/api/admin/meta-data-requests/route.ts", {
    "@/lib/auth": { getCurrentCreator: async () => ({ id: "staff", email: "staff@showwork.test" }) },
    "@/lib/admin": { isAdminEmail: () => true }, "@/lib/db": { db },
  });
  const fields = { action: "ERASE_WHATSAPP_INBOX", id: "a".repeat(64), verified: true,
    calendarId: "workspace", connectionId: "channel", phoneNumberId: "12345" };
  const request = data => new NextRequest("https://showwork.test/api/admin/meta-data-requests", {
    method: "POST", headers: { origin: "https://showwork.test", "content-type": "application/json" },
    body: JSON.stringify(data),
  });
  assert.equal((await api.POST(request(fields))).status, 400, "scope must be explicit");
  const response = await api.POST(request({ ...fields, participantId: "2348000000000" }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { conversationsErased: 1 });
  assert.equal(calls[0].where.status, "DISCONNECTED");
  assert.equal(calls[0].where.platformAccountId, "12345");
  assert.equal(calls[0].where.accessToken, null);
  const target = { calendarId: "workspace", socialConnectionId: "channel", platform: "WHATSAPP", participantPlatformId: "2348000000000" };
  assert.deepEqual(calls[1].where, { calendarId: "workspace", socialConversation: target });
  assert.deepEqual(calls[2].where, target);
});

test("the production start and developer startup scripts never push a database schema", () => {
  const { scripts } = require("../package.json");
  assert.equal(scripts.prestart, undefined);
  assert.match(scripts.start, /next start/);
  assert.doesNotMatch(scripts.start + scripts.dev, /db push|migrate|prestart/);
});
