const { test } = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load-typescript.cjs");
const { classifyFollowUp, defaultFollowUpPolicy, parseFollowUpPolicy, optsOutOfFollowUps } = load("lib/socialMessaging/followUpPolicy.ts");
const { nextFollowUpTime, scheduleFollowUp } = load("lib/socialMessaging/followUpSchedule.ts");

test("follow-up settings default to off and disallow triggers that require a status integration", () => {
  assert.equal(defaultFollowUpPolicy.enabled, false);
  assert.equal(parseFollowUpPolicy({ ...defaultFollowUpPolicy, enabled: true, enquiries: [] }), null);
  for (const kind of ["payment", "booking"]) assert.equal(parseFollowUpPolicy({ ...defaultFollowUpPolicy, enquiries: [kind] }), null);
  assert.equal(parseFollowUpPolicy({ ...defaultFollowUpPolicy, maxPerEnquiry: 3 }).maxPerEnquiry, 3);
});

test("certain sales enquiries qualify after a relevant reply; blocked intents override AI classification", () => {
  assert.equal(classifyFollowUp("How much does it cost?", "It costs ₦45,000."), "pricing");
  assert.equal(classifyFollowUp("Please send me a quote", "Your quote is NGN 45,000."), "quotation");
  assert.equal(classifyFollowUp("How much does it cost?", "I can’t verify the price."), null);
  for (const text of ["Please stop messaging me", "I already paid", "I’m not interested", "I want a refund", "I will get back to you later"]) {
    assert.equal(classifyFollowUp(text, "It costs ₦45,000.", "interest"), null, text);
  }
  assert.equal(classifyFollowUp("How much does it cost?", "It costs ₦45,000.", null), null);
  assert.equal(optsOutOfFollowUps("Please stop messaging me."), true);
  assert.equal(optsOutOfFollowUps("Could you stop the delivery?"), false);
});

test("business-hour timers defer across a weekend", () => {
  const fridayAfterHours = new Date("2026-12-11T16:30:00Z");
  assert.equal(nextFollowUpTime(fridayAfterHours, true, null).toISOString(), "2026-12-14T08:00:00.000Z");
  assert.equal(nextFollowUpTime(fridayAfterHours, false, null), fridayAfterHours);
});

test("confirmed replies schedule only once per inbound and within the standard channel window", async () => {
  const inserted = new Map();
  const received = new Date("2026-12-14T09:00:00Z");
  const sentAt = new Date("2026-12-14T09:01:00Z");
  const preferences = { ...defaultFollowUpPolicy, enabled: true };
  const thread = { platform: "INSTAGRAM", calendar: { inboxSettings: { followUpPolicy: preferences } }, aiControlVersion: 3, leadStatus: "NEW" };
  const tx = {
    socialLeadConversation: { findUnique: async () => thread },
    socialLeadMessage: { findFirst: async () => ({ id: "in", text: "What is the price?", platformCreatedAt: received }) },
    inboxFollowUp: { createMany: async ({ data, skipDuplicates }) => {
      assert.equal(skipDuplicates, true);
      for (const record of data) if (!inserted.has(record.id)) inserted.set(record.id, record);
    } },
  };
  const input = { conversationId: "thread", replyMessageId: "reply", sentAt, replyStartedAt: sentAt, text: "The price is ₦45,000.", human: false, anchorMessageId: "in" };
  await scheduleFollowUp(tx, input);
  await scheduleFollowUp(tx, { ...input, replyMessageId: "second-reply" });
  assert.equal(inserted.size, 1);
  const [job] = inserted.values();
  assert.equal(job.dueAt.toISOString(), "2026-12-14T11:01:00.000Z");
  assert.equal(job.replyMessageId, "reply");
  inserted.clear();
  preferences.delayHours = 24;
  await scheduleFollowUp(tx, input);
  assert.equal(inserted.size, 0);
});

test("the worker sends one follow-up for a due job and refuses stale or opted-out conversations", async () => {
  for (const scenario of ["eligible", "new-message", "opt-out", "already-sent", "resolved"]) {
    const now = Date.now();
    const job = { id: "job", conversationId: "thread", step: 1, state: "PENDING", kind: "pricing", dueAt: new Date(now - 1000),
      anchorMessageId: "in", replyMessageId: "out", controlVersion: 3 };
    const thread = { id: "thread", calendarId: "workspace", platform: "INSTAGRAM", aiControlVersion: 3,
      connection: { status: "CONNECTED" }, followUpOptedOutAt: scenario === "opt-out" ? new Date() : null,
      resolvedAt: scenario === "resolved" ? new Date() : null,
      calendar: { inboxSettings: { followUpPolicy: { ...defaultFollowUpPolicy, enabled: true, businessHoursOnly: false } } } };
    let sends = 0;
    const db = {
      inboxFollowUp: {
        findMany: async () => job.state === "PENDING" ? [job] : [],
        findUnique: async () => ({ ...job, conversation: thread }),
        updateMany: async ({ where, data }) => {
          if (where.state !== job.state) return { count: 0 };
          Object.assign(job, data);
          return { count: 1 };
        },
      },
      socialLeadMessage: { findFirst: async ({ where }) => where.direction === "OUTBOUND" ? { id: "out" } :
        { id: scenario === "new-message" ? "new" : "in", platformCreatedAt: new Date(now - 10000) } },
    };
    const { processInboxFollowUps } = load("lib/socialMessaging/followUps.ts", {
      "@/lib/db": { db },
      "@/lib/calendarPermissions": { canUseCalendarFeature: async () => true },
      "./outbound": {
        findInboxSend: async () => scenario === "already-sent" ? { state: "SENT" } : null,
        sendDurableInboxReply: async input => {
          assert.equal(input.isFollowUp, true);
          assert.equal(await input.beforeSend(), true);
          await input.send();
          return { state: "SENT" };
        },
      },
      "./registry": { supportsMessaging: () => true, sendSocialInboxMessage: async () => { sends++; return "remote"; } },
    });
    await processInboxFollowUps();
    await processInboxFollowUps();
    assert.equal(sends, scenario === "eligible" ? 1 : 0, scenario);
    assert.equal(job.state, ["eligible", "already-sent"].includes(scenario) ? "SENT" : "SKIPPED", scenario);
  }
});
