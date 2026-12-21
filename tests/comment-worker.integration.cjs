const assert = require("node:assert/strict");
const { test } = require("node:test");
const { load } = require("./helpers/load-typescript.cjs");
const { PrismaClient } = require("@prisma/client");
const { startOwnershipCluster } = require("./helpers/ownership-cluster.cjs");
test("isolated PostgreSQL scheduled comment workflow", async (t) => {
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
  const sql = require("node:fs").readFileSync(
    "prisma/migrations/202612210003_comment_events/migration.sql",
    "utf8",
  );
  await cluster.pool.query(sql.slice(sql.indexOf("CREATE FUNCTION")));
  const original = process.env;
  const model = original.COMMENT_SYNTHETIC_MODEL === "1";
  process.env = {
    NODE_ENV: "test",
    OPENAI_API_KEY: model ? original.OPENAI_API_KEY : "synthetic",
    META_COMMENTS_ENABLED: "true",
    INSTAGRAM_LOGIN_PREVIEW_CREATOR_IDS: "owner",
  };
  t.after(() => {
    process.env = original;
  });
  const updatedAt = new Date();
  const tag = crypto.randomUUID();
  process.env.INSTAGRAM_LOGIN_PREVIEW_CREATOR_IDS = tag;
  const owner = await db.creator.create({
    data: {
      id: tag,
      email: tag + "@example.invalid",
      passwordHash: "disabled",
    },
  });
  const calendar = await db.socialCalendar.create({
    data: {
      managerId: owner.id,
      clientName: "Sample studio",
      slug: tag,
      passwordHash: "disabled",
      updatedAt,
    },
  });
  const calendarId = calendar.id;
  const c = await db.socialConnection.create({
    data: {
      calendarId,
      platform: "INSTAGRAM",
      platformAccountId: tag,
      accessToken: "fake",
      tokenScopes:
        "instagram_business_basic,instagram_business_manage_comments",
      status: "CONNECTED",
      updatedAt,
    },
  });
  const post = "fixture";
  await db.socialAccountPost.create({
    data: {
      platformPostId: post,
      socialConnectionId: c.id,
      publishedAt: updatedAt,
      caption: "Cedar studio membership",
      updatedAt,
    },
  });
  const evidence = "Cedar studio membership costs USD 42 per month.";
  await db.calendarBusinessDocument.create({
    data: { calendarId, originalName: "plans.txt", extractedText: evidence },
  });
  const config = load("lib/socialComments/automation.ts").defaults();
  config.workspace.mode = "Smart";
  await db.commentPolicy.create({
    data: {
      calendarId,
      config,
      actor: owner.id,
      changedAt: new Date(Date.now() - 5000),
    },
  });
  const sent = [],
    seen = [];
  const entries = [
    [
      "monthly",
      "What will that set me back each month?",
      "ENQUIRY",
      "Cedar costs USD 42 a month.",
    ],
    [
      "same",
      "What's the monthly cost?",
      "ENQUIRY",
      "Cedar costs USD 42 a month.",
    ],
    [
      "wrong",
      "Any annual discount?",
      "ENQUIRY",
      "Annual membership is USD 999.",
    ],
    [
      "buy",
      "I want your service",
      "PURCHASE_INTENT",
      "Cedar membership is USD 42 per month.",
    ],
    ["complaint", "Terrible experience", "COMPLAINT", ""],
    ["spam", "Buy followers", "SPAM", ""],
    ["private", "My password is abc123", "OTHER", ""],
    ["unknown", "Do you repair cars?", "ENQUIRY", ""],
  ];
  const threads = entries.map(([id, text]) => ({
    id,
    text,
    at: new Date().toISOString(),
    author: "customer",
    authorId: id,
    replies: [],
  }));
  const prior = await db.socialPostComment.create({
    data: {
      socialConnectionId: c.id,
      platformPostId: post,
      providerCommentId: "before",
      text: "Cedar please",
      commentedAt: new Date(Date.now() - 10000),
      replies: [],
    },
  });
  await db.commentContact.create({
    data: {
      commentId: prior.id,
      identity: JSON.stringify([
        calendarId,
        c.platform,
        c.platformAccountId,
        "monthly",
      ]),
    },
  });
  const mocks = {
    "@/lib/db": { db },
    "@/lib/contentWorkspaceUsage": {
      workspaceAiOwnerSelect: { id: true },
      consumeCalendarAiGeneration: async () => ({ allowed: true }),
    },
    "@/lib/contentWorkspacePolicy": { isFreeWorkspaceTrial: () => false },
    "@/lib/calendarPermissions": {
      getCalendarAccess: async () => ({ packagePlan: "GROWTH" }),
      canUseCalendarFeature: async () => true,
      hasCalendarPermission: async () => true,
    },
    "@/lib/openai": {
      verifyCommentAnswers: async ({ drafts }) =>
        new Set(drafts.map((d) => d.id)),
      analyzePublicPostComments: async (input) => {
        seen.push(input);
        return input.comments.map(({ id, text }) => {
          const [, , intent, reply] = entries.find((e) => e[1] === text);
          return {
            id,
            reply,
            intent,
            sentiment: "NEUTRAL",
            safeToSend: !!reply,
            evidence: reply ? evidence : "",
            topic: "membership",
          };
        });
      },
    },
    "./meta": {
      commentProviderReady: () => true,
      readMetaCommentThreads: async () => ({ threads, complete: false }),
      hasMetaCommentReplies: async () => false,
      replyToMetaComment: async (_, id, text) => {
        sent.push(id);
        return { id, text };
      },
    },
  };
  if (model) {
    const ai = load("lib/openai.ts", { "@/lib/db": { db } });
    mocks["@/lib/openai"] = {
      verifyCommentAnswers: ai.verifyCommentAnswers,
      analyzePublicPostComments: async (input) => {
        seen.push(input);
        return ai.analyzePublicPostComments(input);
      },
    };
  }
  const { processCommentAutomation: run } = load(
    "lib/socialComments/worker.ts",
    mocks,
  );
  const { commentEvents } = load("lib/socialComments/events.ts", mocks);
  const controller = new AbortController();
  const reader = commentEvents(
    calendarId,
    ["INSTAGRAM"],
    controller.signal,
  ).body.getReader();
  t.after(() => controller.abort());
  const next = async () =>
    new TextDecoder().decode((await reader.read()).value);
  assert.match(await next(), /retry/);
  const before = await next();
  assert.match(before, /^data: [0-9a-f]{64}\n\n$/);
  assert.deepEqual(await run(), { checked: 1, failed: 0 });
  assert.equal(seen.length, 0);
  assert.equal(sent.length, 0);
  const after = await next();
  assert.notEqual(before, after);
  assert.match(after, /^data: [0-9a-f]{64}\n\n$/);
  controller.abort();
  assert.ok((await reader.read()).done);
  await db.commentPoll.updateMany({ data: { nextAt: new Date(0) } });
  await db.commentPolicy.update({
    where: { calendarId },
    data: {
      config: { ...config, paused: true },
      changedAt: new Date(Date.now() - 5000),
    },
  });
  process.env.COMMENT_AI_APPROVED_PLATFORMS = "INSTAGRAM";
  assert.deepEqual(await run(), { checked: 1, failed: 0 });
  assert.equal(seen.length, 0);
  assert.equal(sent.length, 0);
  await db.commentPolicy.update({
    where: { calendarId },
    data: { config, changedAt: new Date(Date.now() - 5000) },
  });
  await db.commentPoll.updateMany({ data: { nextAt: new Date(0) } });
  process.env.COMMENT_AI_APPROVED_PLATFORMS = "INSTAGRAM";
  const runs = await Promise.all([run(), run()]);
  assert.equal(
    runs.reduce((n, r) => n + r.checked, 0),
    1,
  );
  assert.ok(seen[0].knowledge.includes(evidence));
  assert.equal(seen[0].comments[0].history[0].customer, "Cedar please");
  assert.ok(seen[0].comments.every((c) => !c.history.length || c.id === "0"));
  assert.ok(!JSON.stringify(seen).includes("abc123"));
  if (!model) assert.deepEqual(sent, ["monthly"]);
  const activities = await db.commentActivity.findMany({
    include: { comment: true },
  });
  if (model) {
    console.log(
      activities.map((a) => [
        a.comment.providerCommentId,
        a.action,
        a.reason,
        a.response,
      ]),
    );
    assert.ok(sent.includes("monthly") || sent.includes("same"));
    assert.ok(sent.every((id) => ["monthly", "same"].includes(id)));
    return;
  }
  const reviewed = await db.socialPostComment.findFirstOrThrow({
    where: { providerCommentId: "same" },
  });
  assert.equal(
    await db.workspaceNotification.count({
      where: { calendarId, eventKey: "comment-review-" + reviewed.id },
    }),
    1,
  );
  const has = (id, action) =>
    activities.some(
      (a) => a.comment.providerCommentId === id && a.action === action,
    );
  for (const id of ["private", "wrong", "complaint", "same", "unknown"])
    assert.ok(has(id, "Review"), id);
  assert.ok(has("buy", "Suggest"));
  assert.ok(has("spam", "Ignore"));
  assert.equal(
    activities.find((a) => a.action === "Sent").response,
    entries[0][3],
  );
  await db.commentPoll.updateMany({ data: { nextAt: new Date(0) } });
  await run();
  assert.deepEqual(sent, ["monthly"]);
  async function phase(mode, id, answer, delay = 0) {
    config.workspace.mode = mode;
    config.workspace.delay = delay;
    await db.commentPolicy.update({
      where: { calendarId },
      data: {
        config,
        revision: { increment: 1 },
        changedAt: new Date(Date.now() - 1000),
      },
    });
    entries.push([id, id + " I want your service", "PURCHASE_INTENT", answer]);
    threads.splice(0, threads.length, {
      id,
      authorId: id,
      author: "new",
      text: entries.at(-1)[1],
      at: new Date().toISOString(),
      replies: [],
    });
    await db.commentPoll.updateMany({ data: { nextAt: new Date(0) } });
    await run();
  }
  await phase("Manual", "manual", "Cedar is USD 42 per month.");
  assert.deepEqual(sent, ["monthly"]);
  await phase("Full", "full", "Cedar is USD 42 per month.");
  assert.deepEqual(sent, ["monthly", "full"]);
  await phase("Full", "later", "Cedar costs USD 42 monthly.", 1);
  assert.deepEqual(sent, ["monthly", "full"]);
  await db.calendarBusinessDocument.updateMany({
    data: { extractedText: "New fees pending." },
  });
  await db.commentPolicy.update({
    where: { calendarId },
    data: { changedAt: new Date(Date.now() - 180000) },
  });
  threads[0].at = new Date(Date.now() - 120000).toISOString();
  await db.commentPoll.updateMany({ data: { nextAt: new Date(0) } });
  await run();
  assert.deepEqual(sent, ["monthly", "full"]);
  assert.ok(
    await db.commentActivity.findFirst({
      where: { reason: { contains: "Business Knowledge changed" } },
    }),
  );
});
