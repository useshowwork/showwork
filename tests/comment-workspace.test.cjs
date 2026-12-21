const test = require("node:test"),
  assert = require("node:assert/strict");
const { load } = require("./helpers/load-typescript.cjs");
const { startOwnershipCluster } = require("./helpers/ownership-cluster.cjs");
const { PrismaClient } = require("@prisma/client");
test("reply performance keeps uncertain delivery, resolved threads and missing first response times distinct", () => {
  const { responseStats, trends } = load("lib/socialComments/metrics.ts");
  assert.equal(responseStats([]).mean, null);
  const rows = ["Unanswered", "Resolved", "Replied", "Unconfirmed"].map(
    (status, i) => ({
      at: "2026-12-02T12:00:00Z",
      status,
      state: i === 3 ? "UNKNOWN" : "NONE",
      answeredAt: i === 2 ? "2026-12-02T12:10:00Z" : null,
    }),
  );
  assert.deepEqual(responseStats(rows), {
    total: 4,
    open: 1,
    answered: 1,
    mean: 600000,
    unknown: 1,
    rate: null,
    timed: 1,
  });
  assert.equal(responseStats(rows.slice(0, 3)).rate, 100 / 3);
  assert.deepEqual(
    trends(rows, "2026-12-01", "2026-12-03").map((b) => b.value),
    [0, 4, 0],
  );
});
test("recent imported posts are included and duplicate IDs do not consume slots", () => {
  const { postOrder } = load("lib/socialComments/policy.ts");
  const linked = Array.from({ length: 8 }, (_, i) => ({
    platformPostId: String(i),
    publishedAt: new Date(10 - i),
  }));
  assert.deepEqual(
    postOrder(linked, [
      linked[0],
      { platformPostId: "direct", publishedAt: new Date(20) },
    ]),
    ["direct", "0", "1", "2", "3", "4", "5", "6"],
  );
});
test("Meta moderation enforces provider, permission and response checks", async (t) => {
  const { moderateMeta } = load("lib/socialComments/meta.ts");
  const c = {
    platform: "FACEBOOK",
    status: "CONNECTED",
    accessToken: "synthetic",
    tokenScopes:
      "pages_read_engagement pages_read_user_content pages_manage_engagement",
  };
  const requests = [];
  t.mock.method(global, "fetch", async (url, init) => {
    requests.push([url.pathname, init.method, init.body?.toString()]);
    return Response.json({ success: requests.length < 4 });
  });
  await moderateMeta(c, "123", "hide");
  await moderateMeta(c, "123", "like");
  await moderateMeta(c, "123", "delete");
  assert.equal(requests[0][2], "is_hidden=true");
  assert.match(requests[1][0], /123\/likes$/);
  assert.equal(requests[2][1], "DELETE");
  await assert.rejects(
    moderateMeta(
      { ...c, platform: "INSTAGRAM", tokenScopes: "instagram_manage_comments" },
      "123",
      "like",
    ),
  );
  await assert.rejects(
    moderateMeta({ ...c, tokenScopes: "" }, "123", "delete"),
  );
  await assert.rejects(moderateMeta(c, "123", "unhide"));
  assert.equal(requests.length, 4);
});
test("real comment API scopes private notes and leads, deduplicates simultaneous conversions and rejects foreign assignments", async (t) => {
  const cluster = await startOwnershipCluster();
  const db = new PrismaClient({
    datasourceUrl:
      "postgresql://synthetic_owner@localhost/postgres?host=" +
      encodeURIComponent(cluster.socketDirectory),
  });
  try {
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
    await db.creator.create({
      data: {
        id: "owner",
        name: "Owner",
        email: "team@example.invalid",
        passwordHash: "unused",
      },
    });
    for (const calendarId of ["one", "two"]) {
      await db.socialCalendar.create({
        data: {
          id: calendarId,
          managerId: "owner",
          slug: calendarId,
          clientName: calendarId,
          passwordHash: "unused",
        },
      });
      await db.socialConnection.create({
        data: {
          id: calendarId,
          calendarId,
          platformAccountId: calendarId,
          platform: "FACEBOOK",
          status: "CONNECTED",
          accessToken: "never-return-this",
        },
      });
      await db.socialAccountPost.create({
        data: {
          socialConnectionId: calendarId,
          platformPostId: "123",
          publishedAt: new Date(),
        },
      });
      await db.socialPostComment.create({
        data: {
          id: calendarId,
          socialConnectionId: calendarId,
          platformPostId: "123",
          providerCommentId: "555",
          text: "How much?",
          author: "Marie",
          commentedAt: new Date(),
          replies: [
            {
              id: "a",
              authorId: "visitor",
              text: "Interested too",
              at: new Date().toISOString(),
            },
          ],
        },
      });
    }
    let permissions = new Set([
      "analytics.view",
      "inbox.view",
      "inbox.reply",
      "leads.view",
      "leads.manage",
    ]);
    const mocks = {
      "@/lib/db": { db },
      "@/lib/auth": { getCurrentCreator: async () => ({ id: "owner" }) },
      "@/lib/metaCommentScopes": {
        canPreviewWorkspaceComments: async () => true,
        canPreviewMetaComments: () => true,
      },
      "@/lib/calendarPermissions": {
        getCalendarAccess: async () => ({ packagePlan: "GROWTH" }),
        canUseCalendarFeature: async () => true,
        hasCalendarPermission: async (a, c, p) =>
          a === "owner" && c === "one" && permissions.has(p),
      },
      "@/lib/r2": {},
      "@/lib/openai": {},
      "@/lib/contentWorkspaceUsage": {},
      "@/lib/requestOrigin": { isSameRequestOrigin: () => true },
      "@/lib/socialComments/service": {
        publicCommentProviderReady: () => true,
      },
      "./service": { publicCommentProviderReady: () => true },
    };
    const route = load(
      "app/api/calendars/[id]/reporting/comments/route.ts",
      mocks,
    );
    const get = async (view = "inbox") =>
      route.GET(
        { nextUrl: new URL("http://localhost/?view=" + view) },
        { params: { id: "one" } },
      );
    const post = (action, extra = {}) =>
      route.POST(
        { json: async () => ({ action, commentId: "one", ...extra }) },
        { params: { id: "one" } },
      );
    assert.equal(
      (await post("note", { commentId: "two", text: "x" })).status,
      404,
    );
    assert.equal((await post("assign", { member: "not-team" })).status, 400);
    assert.equal((await post("assign", { member: "owner" })).status, 200);
    assert.equal((await post("note", { text: "Private note" })).status, 200);
    await db.commentContact.create({
      data: { commentId: "one", identity: "verified" },
    });
    await db.socialPostComment.create({
      data: {
        id: "another",
        socialConnectionId: "one",
        platformPostId: "123",
        providerCommentId: "556",
        text: "Can I buy?",
        commentedAt: new Date(1),
        replies: [],
        contact: { create: { identity: "verified" } },
      },
    });
    await Promise.all([post("lead"), post("lead")]);
    await post("lead", { commentId: "another" });
    assert.equal(await db.calendarLead.count(), 1);
    await db.socialPostComment.delete({ where: { id: "another" } });
    const inbox = await (await get()).json();
    assert.equal(inbox.posts.length, 1);
    assert.equal(inbox.posts[0].comments[0].status, "Unanswered");
    assert.equal(inbox.posts[0].comments[0].lead.name, "Marie");
    assert.equal(inbox.posts[0].comments[0].notes[0].body, "Private note");
    assert.ok(!JSON.stringify(inbox).includes("never-return-this"));
    const config = load("lib/socialComments/automation.ts").defaults();
    const payload = {
      confirm: true,
      revision: 0,
      scope: "workspace",
      key: "",
      profile: { ...config.workspace, mode: "Smart", limit: 1 },
    };
    assert.equal((await post("policy", payload)).status, 403);
    permissions.add("publishing.manage");
    assert.equal((await post("policy", payload)).status, 200);
    assert.equal((await post("policy", payload)).status, 409);
    assert.equal(
      (
        await post("policy", {
          ...payload,
          revision: 1,
          scope: "accounts",
          key: "two",
        })
      ).status,
      400,
    );
    const settings = await db.commentPolicy.findUnique({
      where: { calendarId: "one" },
    });
    const { reserve } = load("lib/socialComments/dispatch.ts", {
      ...mocks,
      "./policy": { commentAI: () => true },
    });
    const c = await db.socialConnection.findUnique({ where: { id: "one" } });
    const pending = await db.socialPostComment.update({
      where: { id: "one" },
      data: {
        assignedTo: null,
        commentedAt: new Date(+settings.changedAt + 1),
        intent: "ENQUIRY",
        autoReplyAllowed: true,
        knowledgeVersion: load("lib/knowledge/retrieval.ts").sourceFingerprint(
          [],
        ),
        suggestedReply: "Verified answer",
        sendState: "SENDING",
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    await db.socialPostComment.update({
      where: { id: "one" },
      data: { assignedTo: "owner" },
    });
    assert.equal(await reserve(c, pending, 1, 1), false);
    await db.socialPostComment.update({
      where: { id: "one" },
      data: { assignedTo: null },
    });
    await db.socialConnection.update({
      where: { id: "one" },
      data: { status: "DISCONNECTED" },
    });
    assert.equal(await reserve(c, pending, 1, 1), false);
    await db.socialConnection.update({
      where: { id: "one" },
      data: { status: "CONNECTED" },
    });
    assert.ok(await reserve(c, pending, 1, 1));
    assert.equal(await reserve(c, pending, 1, 1), false);
    assert.equal((await post("pause")).status, 200);
    assert.equal(await reserve(c, pending, 1, 1), false);
    await db.socialPostComment.update({
      where: { id: "one" },
      data: { sendState: "NONE" },
    });
    assert.ok((await (await get()).json()).config.paused);
    assert.equal((await post("takeover")).status, 200);
    assert.equal((await post("resume")).status, 200);
    assert.equal((await post("resolve")).status, 200);
    permissions = new Set(["analytics.view"]);
    assert.equal((await get()).status, 403);
    assert.equal((await post("note", { text: "x" })).status, 403);
    const analytics = await (await get("analytics")).json();
    assert.equal(analytics.posts[0].comments[0].status, "Resolved");
    assert.ok(!JSON.stringify(analytics).includes("Private note"));
    assert.ok(!JSON.stringify(analytics).includes("Marie"));
  } finally {
    await db.$disconnect();
    await cluster.close();
  }
});

test("comment AI requires both an approved supported platform and a configured key", (t) => {
  const { commentAI } = load("lib/socialComments/policy.ts");
  for (const name of ["OPENAI_API_KEY", "COMMENT_AI_APPROVED_PLATFORMS"]) {
    const previous = process.env[name];
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
  process.env.OPENAI_API_KEY = "test-only";
  delete process.env.COMMENT_AI_APPROVED_PLATFORMS;
  assert.equal(commentAI("FACEBOOK"), false);
  process.env.COMMENT_AI_APPROVED_PLATFORMS = "INSTAGRAM, FACEBOOK ,UNKNOWN";
  assert.equal(commentAI("INSTAGRAM"), true);
  assert.equal(commentAI("FACEBOOK"), true);
  assert.equal(commentAI("UNKNOWN"), false);
  assert.equal(commentAI("TIKTOK"), false);
  delete process.env.OPENAI_API_KEY;
  assert.equal(commentAI("INSTAGRAM"), false);
});

test("automation migration preserves existing workspace and comment rows", async () => {
  const cluster = await startOwnershipCluster();
  try {
    const pool = cluster.pool;
    await pool.query(
      'CREATE TABLE "SocialConnection"(id text primary key); CREATE TABLE "CalendarLead"(id text primary key); CREATE TABLE "SocialAccountPost"(id text primary key); CREATE TABLE "SocialCalendar"(id text primary key); CREATE TABLE "SocialPostComment"(id text primary key); INSERT INTO "SocialCalendar" VALUES (\'one\'); INSERT INTO "SocialPostComment" VALUES (\'comment\')',
    );
    for (const folder of [
      "202612200001_comment_workspace",
      "202612210001_comment_automation",
      "202612210002_comment_worker",
      "202612210003_comment_events",
    ]) {
      await pool.query(
        require("node:fs").readFileSync(
          "prisma/migrations/" + folder + "/migration.sql",
          "utf8",
        ),
      );
    }
    assert.equal((await pool.query('SELECT * FROM "CommentPoll"')).rowCount, 0);
    assert.equal(
      (await pool.query('SELECT * FROM "CommentPolicy"')).rowCount,
      0,
    );
    assert.equal(
      (await pool.query('SELECT * FROM "SocialPostComment"')).rowCount,
      1,
    );
    assert.equal(
      (await pool.query('SELECT * FROM "SocialCalendar"')).rowCount,
      1,
    );
  } finally {
    await cluster.close();
  }
});
