const assert = require("node:assert/strict");
const { test } = require("node:test");
const { load } = require("./helpers/load-typescript.cjs");
const { PrismaClient } = require("@prisma/client");
const { startOwnershipCluster } = require("./helpers/ownership-cluster.cjs");
test("isolated Engage handover, notification, model and allowance", async (t) => {
  const cluster = await startOwnershipCluster();
  const db = new PrismaClient({
    datasourceUrl:
      "postgresql://synthetic_owner@localhost/postgres?host=" +
      encodeURIComponent(cluster.socketDirectory),
  });
  t.after(async () => {
    await db.$disconnect();
    await cluster.close();
  });
  await cluster.pool.query(
    require("node:child_process").execFileSync(
      "node_modules/.bin/prisma",
      [
        "migrate",
        "diff",
        "--from-empty",
        "--to-schema-datamodel",
        "prisma/schema.prisma",
        "--script",
      ],
      { encoding: "utf8" },
    ),
  );
  await cluster.pool.query('DROP TABLE "EngageAiUsage","EngageModelSetting"');
  await cluster.pool.query(
    require("node:fs").readFileSync(
      "prisma/migrations/202612210004_engage_usage/migration.sql",
      "utf8",
    ),
  );
  const cache = new Map();
  const get = (file) =>
    load("lib/" + file + ".ts", { "@/lib/db": { db } }, cache);
  const { withNativeApplicationContext } = get(
    "publishing/nativeApplicationContext",
  );
  const { requiredHandoffReason, handoffSocialConversation } = get(
    "socialMessaging/handoff",
  );
  const { deliverHandoffNotifications } = get(
    "socialMessaging/handoffNotifications",
  );
  const { engageRequest } = get("socialMessaging/engageModel");
  const { consumeCalendarAiGeneration } = get("contentWorkspaceUsage");
  const { canUseContentWorkspaceFeature } = get("contentWorkspacePolicy");
  const member = (email) =>
    db.creator.create({
      data: {
        email,
        passwordHash: "disabled",
        contentWorkspacePlan: "ENGAGE",
        contentWorkspaceBillingStatus: "ACTIVE",
      },
    });
  const owner = await member("owner@example.invalid"),
    staff = await member("staff@example.invalid");
  const { id: calendarId } = await db.socialCalendar.create({
    data: {
      managerId: owner.id,
      slug: "sample",
      clientName: "Sample",
      passwordHash: "disabled",
      updatedAt: new Date(),
      collaborators: { create: { creatorId: staff.id, role: "INBOX_AGENT" } },
    },
  });
  let sent = [];
  delete process.env.OPENAI_REPLY_MODEL;
  for (const platform of ["INSTAGRAM", "WHATSAPP", "FACEBOOK"]) {
    const text = "I need a human";
    const thread = await db.socialLeadConversation.create({
      data: {
        calendarId,
        platform,
        providerConversationId: platform,
        participantPlatformId: "test",
        messages: {
          create: { direction: "INBOUND", text, platformCreatedAt: new Date() },
        },
      },
    });
    const reason = requiredHandoffReason(text);
    assert.ok(reason);
    const transfer = () =>
      handoffSocialConversation(thread.id, reason, thread.aiControlVersion);
    assert.equal((await transfer()).count, 1);
    assert.equal((await transfer()).count, 0);
    const updated = await db.socialLeadConversation.findUniqueOrThrow({
      where: { id: thread.id },
    });
    assert.ok(updated.aiPausedAt && updated.waitingSince);
    const request = await engageRequest(calendarId, platform, "automatic");
    assert.equal(request.model, "gpt-4.1");
    await request.onUsage(200, 300, {
      input_tokens: 100,
      input_tokens_details: { cached_tokens: 50 },
      output_tokens: 10,
    });
  }
  const scoped = () =>
    withNativeApplicationContext(
      {
        database: db,
        billingFetch: () => {
          throw Error("no network");
        },
        notify: async (payload, key) => {
          sent.push({ payload, key });
          return { data: { id: key }, error: null };
        },
      },
      deliverHandoffNotifications,
    );
  await scoped();
  await scoped();
  assert.equal(new Set(sent.map((s) => s.key)).size, 6);
  assert.equal(sent.length, 6);
  for (const person of [owner, staff])
    assert.equal(
      sent.filter(
        (s) =>
          s.payload.to === person.email && s.payload.html.includes(calendarId),
      ).length,
      3,
    );
  assert.equal(
    await db.inboxHandoffNotification.count({
      where: { sentAt: { not: null } },
    }),
    6,
  );
  await db.engageModelSetting.create({
    data: { id: "default", model: "gpt-4.1-mini" },
  });
  const mini = await engageRequest(calendarId, "FACEBOOK", "draft");
  assert.equal(mini.model, "gpt-4.1-mini");
  await mini.onUsage(200, 100, { input_tokens: 100, output_tokens: 10 });
  const totals = await db.engageAiUsage.aggregate({
    where: { calendarId },
    _sum: { costNanoUsd: true, latencyMs: true, inputTokens: true },
  });
  assert.deepEqual(totals._sum, {
    costNanoUsd: 671000n,
    latencyMs: 1000,
    inputTokens: 400,
  });
  assert.equal(canUseContentWorkspaceFeature(owner, "aiAutoReplies"), true);
  assert.equal(
    canUseContentWorkspaceFeature(
      { ...owner, contentWorkspacePlan: "STUDIO" },
      "aiAutoReplies",
    ),
    false,
  );
  assert.equal(
    canUseContentWorkspaceFeature(
      { ...owner, contentWorkspaceBillingStatus: "OFFLINE" },
      "aiInboxReplies",
    ),
    false,
  );
  const quota = await consumeCalendarAiGeneration(calendarId);
  assert.equal(quota.limit, 1000);
  await db.contentWorkspaceUsage.update({
    where: { creatorId: owner.id },
    data: { aiGenerationsUsed: 999 },
  });
  const race = await Promise.all([
    consumeCalendarAiGeneration(calendarId),
    consumeCalendarAiGeneration(calendarId),
  ]);
  assert.equal(race.filter((q) => q.allowed).length, 1);
});
