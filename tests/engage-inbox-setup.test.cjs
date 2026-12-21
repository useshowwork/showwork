const { test } = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load-typescript.cjs");
const { defaultFollowUpPolicy } = load("lib/socialMessaging/followUpPolicy.ts");
const { defaultResponsePolicy } = load("lib/socialMessaging/responsePolicy.ts");
const { normalizeReplyProfile } = load("lib/socialMessaging/replyProfile.ts");

function fixture(allowed = true, original = {}) {
  let settings = { calendarId: "workspace", setupCompletedAt: null, ...original };
  let saves = 0;
  const tx = {
    socialInboxSettings: {
      upsert: async ({ update }) => { saves++; return settings = { ...settings, ...update }; },
      updateMany: async ({ data }) => { settings = { ...settings, ...data }; },
      findUniqueOrThrow: async () => settings,
    },
    socialLeadMessage: { groupBy: async () => [], updateMany: async () => ({ count: 0 }) },
    inboxFollowUp: { updateMany: async () => ({ count: 0 }) },
  };
  const route = load("app/api/calendars/[id]/inbox/settings/route.ts", {
    "@/lib/auth": { getCurrentCreator: async () => ({ id: "manager" }) },
    "@/lib/calendarPermissions": { hasCalendarPermission: async () => allowed, calendarFeatureGate: async () => null },
    "@/lib/db": { db: { socialCalendar: { findUnique: async () => ({ managerId: "manager" }) }, $transaction: async callback => callback(tx) } },
  });
  const input = { aiAutoReplyEnabled: false, clientAccessEnabled: true, aiAutoReplyInstructions: "", aiReplyProfile: normalizeReplyProfile({}),
    responsePolicy: defaultResponsePolicy, followUpPolicy: defaultFollowUpPolicy };
  const save = body => route.POST(new Request("https://showwork.test/settings", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...input, ...body }),
  }), { params: Promise.resolve({ id: "workspace" }) });
  return { save, saves: () => saves };
}

test("ordinary settings changes do not complete mandatory inbox setup", async () => {
  const response = await fixture().save({});
  assert.equal(response.status, 200);
  assert.equal((await response.json()).setupCompletedAt, null);
});

test("completion requires a manager and an explicit payment decision", async () => {
  const missing = fixture();
  assert.equal((await missing.save({ completeSetup: true })).status, 400);
  assert.equal((await missing.save({ completeSetup: true, paymentChoice: "approved" })).status, 400);
  assert.equal(missing.saves(), 0);
  assert.equal((await fixture(false).save({ completeSetup: true, paymentChoice: "team" })).status, 404);
});

test("team-managed payment details are a valid choice and completion is persisted once", async () => {
  const f = fixture();
  const first = await f.save({ completeSetup: true, paymentChoice: "team" });
  const second = await f.save({ completeSetup: true, paymentChoice: "team" });
  assert.equal(first.status, 200);
  const completed = await first.json();
  assert.ok(completed.setupCompletedAt);
  assert.equal(completed.aiAutoReplyEnabled, false);
  assert.equal((await second.json()).setupCompletedAt, completed.setupCompletedAt);
});

test("the setup opens on Business Knowledge and lists saved documents before offering to upload more", () => {
  const { createElement } = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const Setup = load("components/calendars/EngageInboxSetup.tsx", {
    "next/navigation": { useRouter: () => ({ refresh() {} }) },
    "./KnowledgeIndexStatus": { __esModule: true, default: () => null },
  }).default;
  const props = {
    calendarId: "workspace",
    settings: { aiAutoReplyEnabled: false, aiReplyProfile: normalizeReplyProfile({}) },
    autoRepliesAccess: true, saving: false, error: "", onComplete: async () => {},
  };
  const knowledge = { aiActive: true, businessSummary: null, summaryUpdatedAt: null, documents: [] };
  const empty = renderToStaticMarkup(createElement(Setup, { ...props, knowledge }));
  assert.match(empty, /Step 1 of 7/);
  assert.match(empty, /<button type="button"[^>]*aria-label="Close inbox setup"/);
  assert.match(empty, /Upload documents or price lists/);
  assert.doesNotMatch(empty, /name="inbox-payment"/);
  const populated = renderToStaticMarkup(createElement(Setup, {
    ...props, knowledge: { ...knowledge, documents: [{ id: "product-doc", originalName: "Product catalogue.pdf", createdAt: "2026-12-14T08:00:00.000Z" }] },
  }));
  assert.match(populated, /Product catalogue\.pdf[\s\S]*Need to add more\?[\s\S]*Add more documents/);
  assert.ok(populated.indexOf("Business payment details") < populated.indexOf("Automatic replies"));
});

test("the workspace inbox renders required setup before conversations load", () => {
  const { createElement } = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const Inbox = load("components/calendars/SocialLeadInbox.tsx", {
    "./EngageInboxSetup": { __esModule: true, default: () => createElement("span", null, "Required inbox setup") },
  }).default;
  const props = { calendarId: "workspace", isManager: true, engage: false };
  const settings = { setupCompletedAt: null };
  const render = (initialSetupSettings, overrides) =>
    renderToStaticMarkup(createElement(Inbox, { ...props, initialSetupSettings, ...overrides }));
  assert.match(render(settings), /Required inbox setup/);
  assert.doesNotMatch(render({ setupCompletedAt: "2026-12-14T08:00:00.000Z" }), /Required inbox setup/);
  assert.doesNotMatch(render(settings, { clientMode: true }), /Required inbox setup/);
});

test("the final setup step offers channel connections to authorized managers", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const render = (canManageChannels, accounts = []) => {
    let stateIndex = 0;
    const Setup = load("components/calendars/EngageInboxSetup.tsx", {
      react: { ...React, useState: initial => React.useState(stateIndex++ === 0 ? 6 : initial) },
      "next/navigation": { useRouter: () => ({ refresh() {} }) },
    }).default;
    return renderToStaticMarkup(React.createElement(Setup, {
      calendarId: "workspace",
      settings: { aiAutoReplyEnabled: false, aiReplyProfile: normalizeReplyProfile({}) },
      autoRepliesAccess: true, canManageChannels, accounts,
    }));
  };
  const allowed = render(true);
  assert.match(allowed, /aria-label="Connect Instagram in a new tab"/);
  assert.match(allowed, /aria-label="Connect Facebook in a new tab"/);
  assert.match(allowed, /aria-label="Connect WhatsApp in a new tab"/);
  assert.match(allowed, /Finish setup/);
  const instagramConnected = render(true, [{ platform: "INSTAGRAM", status: "CONNECTED", messagingAvailable: true }]);
  assert.doesNotMatch(instagramConnected, /aria-label="Connect Instagram in a new tab"/);
  assert.match(instagramConnected, /Connected<\/span>/);
  assert.doesNotMatch(render(false), /target="_blank"/);
});
