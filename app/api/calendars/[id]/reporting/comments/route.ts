import { linkCommentLead } from "@/lib/socialComments/leads";
import {
  validProfile,
  type Configuration,
} from "@/lib/socialComments/automation";
import { sendPreviewReply } from "@/lib/socialComments/manualPreview";
import { isSensitiveMessage } from "@/lib/socialMessaging/safety";
import {
  commentWorkspace,
  responders,
  platformsFor,
} from "@/lib/socialComments/workspace";
import {
  publicCommentProviderReady,
  suggestPublicReply,
} from "@/lib/socialComments/service";
import { moderateMeta } from "@/lib/socialComments/meta";
import { categories, sentiments, commentAI } from "@/lib/socialComments/policy";
import { commentRecommendations } from "@/lib/openai";
import { consumeCalendarAiGeneration } from "@/lib/contentWorkspaceUsage";
import { type NextRequest, NextResponse } from "next/server";
import { getCurrentCreator } from "@/lib/auth";
import {
  hasCalendarPermission,
  canUseCalendarFeature,
} from "@/lib/calendarPermissions";
import { canPreviewWorkspaceComments } from "@/lib/metaCommentScopes";
import { db } from "@/lib/db";
import {
  sendSocialPostComment,
  syncSocialPostComments,
} from "@/lib/socialComments/service";
import { isSameRequestOrigin } from "@/lib/requestOrigin";

export const maxDuration = 300;
type Context = { params: Promise<{ id: string }> };
const noStore = { "Cache-Control": "no-store, private" };

function validRange(q: URLSearchParams) {
  return ["from", "to"].every(
    (key) => !q.get(key) || Number.isFinite(Date.parse(q.get(key)!)),
  );
}
export async function GET(request: NextRequest, context: Context) {
  const actor = await getCurrentCreator();
  const { id } = await context.params;
  const manage = request.nextUrl.searchParams.get("view") === "inbox";
  if (
    !actor ||
    !(await canPreviewWorkspaceComments(id, actor.id)) ||
    !(await hasCalendarPermission(
      actor.id,
      id,
      manage ? "inbox.view" : "analytics.view",
    )) ||
    (manage && !(await canUseCalendarFeature(id, "socialInbox")))
  )
    return NextResponse.json(
      { error: "Comment access unavailable." },
      { status: 403 },
    );
  if (request.nextUrl.searchParams.get("stream") === "1") {
    if (
      !manage ||
      process.env.SHOWWORK_SHARED_DATA_URL ||
      process.env.SHOWWORK_READ_ONLY === "true"
    )
      return NextResponse.json(
        { error: "Stream unavailable." },
        { status: 403 },
      );
    const { commentEvents } = await import("@/lib/socialComments/events");
    return commentEvents(id, await platformsFor(actor.id, id), request.signal);
  }
  if (!validRange(request.nextUrl.searchParams))
    return NextResponse.json({ error: "Check dates." }, { status: 400 });
  return NextResponse.json(
    await commentWorkspace(actor.id, id, manage, request.nextUrl.searchParams),
    { headers: noStore },
  );
}

export async function POST(request: NextRequest, context: Context) {
  const reply = (body: object, status = 200) =>
    NextResponse.json(body, { status, headers: noStore });
  const actor = await getCurrentCreator();
  const { id: calendarId } = await context.params;
  if (!actor || !isSameRequestOrigin(request))
    return reply({ error: "Unauthorized." }, 403);
  if (!(await canPreviewWorkspaceComments(calendarId, actor.id)))
    return reply({ error: "Comment access is not enabled yet." }, 409);
  const body = await request.json().catch(() => null);
  if (
    process.env.NODE_ENV === "development" &&
    (process.env.SHOWWORK_SHARED_DATA_URL ||
      process.env.SHOWWORK_READ_ONLY === "true")
  ) {
    if (
      body?.action !== "reply" ||
      request.headers.get("x-showwork-action") !== "manual-reply" ||
      !process.env.SHOWWORK_SHARED_DATA_URL ||
      process.env.SHOWWORK_READ_ONLY !== "true" ||
      !(await hasCalendarPermission(actor.id, calendarId, "inbox.view")) ||
      !(await hasCalendarPermission(actor.id, calendarId, "inbox.reply")) ||
      !(await canUseCalendarFeature(calendarId, "socialInbox"))
    )
      return reply({ error: "Action unavailable in local preview." }, 403);
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (
      !text ||
      text.length > 1000 ||
      isSensitiveMessage(text) ||
      typeof body.commentId !== "string"
    )
      return reply(
        { error: "Check the reply length and remove sensitive details." },
        400,
      );
    const feed = await commentWorkspace(
      actor.id,
      calendarId,
      true,
      new URLSearchParams(),
    );
    const post = feed.posts.find((p) =>
      p.comments.some((r) => r.id === body.commentId),
    );
    const row = post?.comments.find((r) => r.id === body.commentId);
    if (
      !post ||
      !row?.previewTarget ||
      !["Unanswered", "Replied"].includes(row.status)
    )
      return reply({ error: "Sync comments and check the reply status." }, 409);
    const connection = await db.socialConnection.findFirst({
      where: {
        id: post.channel.id,
        calendarId,
        status: "CONNECTED",
        platform: post.channel.platform,
      },
    });
    if (!connection || !publicCommentProviderReady(connection))
      return reply({ error: "Check comment permissions in Channels." }, 403);
    try {
      await sendPreviewReply(
        connection,
        post.platformPostId,
        row.previewTarget,
        row.text,
        text,
      );
      return reply({ ok: true });
    } catch (error) {
      return reply(
        {
          error:
            error instanceof Error
              ? error.message
              : "Check the original post before retrying.",
        },
        409,
      );
    }
  }
  const supported = await platformsFor(actor.id, calendarId);
  const blocked = () =>
    reply({ error: "You do not have access to this action." }, 403);
  if (body?.action === "policy" || body?.action === "pause") {
    if (
      !(await hasCalendarPermission(
        actor.id,
        calendarId,
        "publishing.manage",
      )) ||
      !(await hasCalendarPermission(actor.id, calendarId, "inbox.view"))
    )
      return blocked();
    const pause = body.action === "pause";
    if (
      !pause &&
      (body.confirm !== true ||
        !(await hasCalendarPermission(actor.id, calendarId, "inbox.reply")) ||
        !(await canUseCalendarFeature(calendarId, "socialInbox")) ||
        !(await canUseCalendarFeature(calendarId, "aiAutoReplies")))
    )
      return blocked();
    const feed = await commentWorkspace(
      actor.id,
      calendarId,
      true,
      new URLSearchParams(),
    );
    const config: Configuration = feed.config;
    if (!pause) {
      if (feed.revision !== body.revision)
        return reply({ error: "Settings changed. Reload before saving." }, 409);
      const scope = body.scope,
        key = body.key,
        profile = body.profile;
      if (
        !["workspace", "accounts", "posts"].includes(scope) ||
        typeof key !== "string" ||
        (scope === "accounts" && !feed.channels.some((c) => c.id === key)) ||
        (scope === "posts" && !feed.posts.some((p) => p.id === key)) ||
        (profile === null
          ? scope === "workspace"
          : !validProfile(profile) ||
            JSON.stringify(profile).length > 3000 ||
            (profile.assignee &&
              !feed.team.some((t) => t.id === profile.assignee)))
      )
        return reply(
          { error: "Check scope, hours, limits and assignment." },
          400,
        );
      if (scope === "workspace") config.workspace = profile;
      else {
        const map = scope === "posts" ? config.posts : config.accounts;
        if (profile === null) delete map[key];
        else map[key] = profile;
      }
    }
    config.paused = pause;
    const data = { config, actor: actor.id, changedAt: new Date() };
    if (feed.revision) {
      const saved = await db.commentPolicy.updateMany({
        where: { calendarId, revision: feed.revision },
        data: { ...data, revision: { increment: 1 } },
      });
      if (!saved.count)
        return reply({ error: "Settings changed. Reload and retry." }, 409);
    } else {
      const saved = await db.commentPolicy.createMany({
        data: [{ calendarId, ...data }],
        skipDuplicates: true,
      });
      if (!saved.count)
        return reply({ error: "Reload settings and retry." }, 409);
    }
    return reply({ ok: true });
  }
  if (body?.action === "test") {
    if (
      !(await hasCalendarPermission(actor.id, calendarId, "inbox.view")) ||
      !(await hasCalendarPermission(actor.id, calendarId, "inbox.reply")) ||
      !(await canUseCalendarFeature(calendarId, "socialInbox"))
    )
      return blocked();
    if (
      typeof body.text !== "string" ||
      !body.text.trim() ||
      body.text.length > 700
    )
      return reply({ error: "Enter a short test comment." }, 400);
    const feed = await commentWorkspace(
      actor.id,
      calendarId,
      true,
      new URLSearchParams(),
    );
    const post = feed.posts.find((p) => p.id === body.postId);
    if (!post?.channel.ai || !post.channel.available) return blocked();
    const c = await db.socialConnection.findFirst({
      where: { id: post.channel.id, calendarId, status: "CONNECTED" },
    });
    if (!c) return blocked();
    try {
      return reply({
        draft: await suggestPublicReply(
          { text: body.text, platformPostId: post.platformPostId },
          c,
        ),
      });
    } catch {
      return reply(
        {
          error:
            "No verified answer. Check Business Knowledge and your AI allowance.",
        },
        409,
      );
    }
  }
  if (body?.action === "recommend") {
    if (
      !(await hasCalendarPermission(actor.id, calendarId, "analytics.view")) ||
      !(await hasCalendarPermission(actor.id, calendarId, "analytics.manage"))
    )
      return blocked();
    const query = request.nextUrl.searchParams;
    if (!validRange(query)) return reply({ error: "Invalid dates." }, 400);
    const { posts } = await commentWorkspace(
      actor.id,
      calendarId,
      false,
      query,
    );
    const rows = posts.filter((p) => p.channel.ai).flatMap((p) => p.comments);
    if (
      !rows.length ||
      !(await canUseCalendarFeature(calendarId, "performanceRecommendations"))
    )
      return blocked();
    const counts: Record<string, number> = {
      total: rows.length,
      unanswered: rows.filter((r) => r.status === "Unanswered").length,
    };
    for (const name of [...categories, ...sentiments])
      counts[name] = rows.filter(
        (r) => r.intent === name || r.sentiment === name,
      ).length;
    if (!(await consumeCalendarAiGeneration(calendarId)).allowed)
      return reply({ error: "AI allowance exhausted." }, 429);
    try {
      return reply({
        recommendation: await commentRecommendations(counts),
        sample: rows.length,
      });
    } catch {
      return reply({ error: "Recommendations unavailable." }, 503);
    }
  }
  if (body?.action === "auto-reply") {
    if (await db.commentPolicy.findUnique({ where: { calendarId } }))
      return reply(
        { error: "Manage this post in Comments → Automation." },
        409,
      );
    if (
      !(await hasCalendarPermission(actor.id, calendarId, "publishing.manage"))
    )
      return reply({ error: "Publishing access is required." }, 403);
    if (typeof body.enabled !== "boolean" || typeof body.postId !== "string")
      return reply({ error: "Select a post and reply setting." }, 400);
    if (
      body.enabled &&
      !(await canUseCalendarFeature(calendarId, "aiAutoReplies"))
    )
      return reply(
        {
          error: "Automatic replies are not available on this workspace plan.",
        },
        403,
      );
    if (body.imported === true) {
      const post = await db.socialAccountPost.findFirst({
        where: {
          id: body.postId,
          connection: { calendarId, platform: { in: supported } },
        },
        select: {
          connection: { select: { platform: true } },
          socialConnectionId: true,
          platformPostId: true,
          commentAutoReplySince: true,
        },
      });
      if (!post) return reply({ error: "Post not found." }, 404);
      if (body.enabled && !commentAI(post.connection.platform))
        return reply(
          { error: "AI processing is disabled for this channel." },
          403,
        );
      const linked = await db.publishedSocialPost.findFirst({
        where: {
          calendarId,
          socialConnectionId: post.socialConnectionId,
          platformPostId: post.platformPostId,
          status: "PUBLISHED",
          calendarPost: { deletedAt: null },
        },
        select: { id: true },
      });
      if (linked)
        return reply(
          { error: "Refresh the post and use its Showwork reply setting." },
          409,
        );
      const since = body.enabled
        ? (post.commentAutoReplySince ?? new Date())
        : null;
      const updated = await db.socialAccountPost.updateMany({
        where: {
          id: body.postId,
          socialConnectionId: post.socialConnectionId,
          commentAutoReplySince: post.commentAutoReplySince,
        },
        data: { commentAutoReplySince: since },
      });
      return updated.count
        ? reply({ enabled: body.enabled, since })
        : reply(
            { error: "The reply setting changed. Refresh and try again." },
            409,
          );
    }
    const post = await db.calendarPost.findFirst({
      where: {
        id: body.postId,
        calendarId,
        deletedAt: null,
        platform: { in: supported },
      },
      select: { platform: true, commentAutoReplySince: true },
    });
    if (!post) return reply({ error: "Post not found." }, 404);
    if (body.enabled && !commentAI(post.platform))
      return reply(
        { error: "AI processing is disabled for this channel." },
        403,
      );
    const since = body.enabled
      ? (post.commentAutoReplySince ?? new Date())
      : null;
    // This setting is independent of the publishing content revision.
    const updated =
      await db.$executeRaw`UPDATE "CalendarPost" SET "commentAutoReplySince" = ${since}
      WHERE id = ${body.postId} AND "calendarId" = ${calendarId} AND "deletedAt" IS NULL
      AND "commentAutoReplySince" IS NOT DISTINCT FROM ${post.commentAutoReplySince}`;
    return updated
      ? reply({ enabled: body.enabled, since })
      : reply(
          { error: "The reply setting changed. Refresh and try again." },
          409,
        );
  }
  if (
    !(await hasCalendarPermission(actor.id, calendarId, "inbox.view")) ||
    !(await canUseCalendarFeature(calendarId, "socialInbox"))
  )
    return blocked();
  if (body?.action === "sync") {
    if (
      !(await hasCalendarPermission(actor.id, calendarId, "analytics.manage"))
    )
      return reply({ error: "Reporting access is required." }, 403);
    const connections = await db.socialConnection.findMany({
      where: {
        calendarId,
        status: "CONNECTED",
        platform: {
          in: supported.filter((p) => !body.platform || body.platform === p),
        },
        ...(typeof body.connectionId === "string"
          ? { id: body.connectionId }
          : {}),
      },
    });
    const results = await Promise.all(
      connections.map((connection) =>
        syncSocialPostComments(
          connection,
          typeof body.platformPostId === "string"
            ? body.platformPostId
            : undefined,
        ),
      ),
    );
    return reply({
      synced: results.reduce((total, item) => total + item.synced, 0),
      failed: results.reduce((total, item) => total + item.failed, 0),
    });
  }
  if (typeof body?.commentId !== "string")
    return reply({ error: "Select a comment." }, 400);
  const action = body.action;
  if (
    !(await hasCalendarPermission(
      actor.id,
      calendarId,
      action === "lead" ? "leads.manage" : "inbox.reply",
    ))
  )
    return blocked();
  const comment = await db.socialPostComment.findFirst({
    where: {
      id: body.commentId,
      connection: {
        calendarId,
        status: "CONNECTED",
        platform: { in: supported },
      },
    },
    include: { connection: true },
  });
  if (!comment) return reply({ error: "Comment no longer available." }, 404);
  const { id, connection } = comment;
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const invalid = () =>
    reply({ error: "Check the selected action or text." }, 400);
  if (action === "takeover" || action === "resume") {
    const take = action === "takeover";
    const updated = await db.socialPostComment.updateMany({
      where: { id, sendState: "NONE", resolvedAt: null },
      data: {
        requiresReview: take,
        assignedTo: take ? actor.id : null,
        autoReplyAllowed: false,
        ...(!take
          ? { intent: null, sentiment: null, suggestedReply: null }
          : {}),
      },
    });
    if (!updated.count)
      return reply({ error: "This conversation has already changed." }, 409);
    await db.commentActivity.create({
      data: {
        commentId: id,
        connectionId: connection.id,
        actor: actor.id,
        action,
        revision: 0,
        reason: take
          ? "Team member took over"
          : "Returned to review on next sync",
      },
    });
    return reply({ ok: true });
  }
  if (action === "lead") {
    if (!(await canUseCalendarFeature(calendarId, "leadManagement")))
      return blocked();
    const leadId = await linkCommentLead(calendarId, id, actor.id);
    return reply({ ok: !!leadId });
  }
  if (action === "note") {
    if (!text || text.length > 2000) return invalid();
    await db.postCommentNote.create({
      data: { commentId: id, actorId: actor.id, body: text },
    });
    return reply({ ok: true });
  }
  if (action === "assign") {
    if (
      body.member !== null &&
      (!(await responders(calendarId)).some((m) => m.id === body.member) ||
        !(await hasCalendarPermission(body.member, calendarId, "inbox.reply")))
    )
      return invalid();
    await db.socialPostComment.update({
      where: { id },
      data: { assignedTo: body.member },
    });
    return reply({ ok: true });
  }
  if (action === "classify") {
    if (
      !categories.includes(body.category) ||
      !sentiments.includes(body.sentiment)
    )
      return invalid();
    await db.socialPostComment.update({
      where: { id },
      data: {
        intent: body.category,
        sentiment: body.sentiment,
        autoReplyAllowed: false,
        suggestedReply: null,
      },
    });
    return reply({ ok: true });
  }
  if (action === "resolve" || action === "reopen") {
    await db.socialPostComment.update({
      where: { id },
      data: {
        resolvedAt: action === "resolve" ? new Date() : null,
        autoReplyAllowed: false,
        requiresReview: false,
      },
    });
    return reply({ ok: true });
  }
  if (!publicCommentProviderReady(connection))
    return reply(
      { error: "Reconnect this channel with comment permissions." },
      409,
    );
  if (action === "suggest") {
    if (!commentAI(connection.platform)) return blocked();
    try {
      return reply({ draft: await suggestPublicReply(comment, connection) });
    } catch {
      return reply(
        {
          error:
            "No verified suggestion available. Check Business Knowledge and AI allowance or reply manually.",
        },
        409,
      );
    }
  }
  if (["like", "unlike", "hide", "unhide", "delete"].includes(action)) {
    if (
      !(await hasCalendarPermission(
        actor.id,
        calendarId,
        "publishing.manage",
      )) ||
      connection.platform === "TIKTOK" ||
      comment.sendState === "SENDING" ||
      (connection.platform !== "FACEBOOK" &&
        ["like", "unlike"].includes(action))
    )
      return blocked();
    try {
      await moderateMeta(connection, comment.providerCommentId, action);
      if (action === "delete")
        await db.socialPostComment.deleteMany({ where: { id } });
      else
        await db.socialPostComment.update({
          where: { id },
          data: action.endsWith("like")
            ? { liked: action === "like" }
            : { hidden: action === "hide", autoReplyAllowed: false },
        });
      return reply({ ok: true });
    } catch {
      return reply(
        {
          error: "Action unconfirmed. Check the original comment and refresh.",
        },
        409,
      );
    }
  }
  if (
    action !== "reply" ||
    !text ||
    text.length > 1000 ||
    comment.resolvedAt ||
    comment.hidden
  )
    return invalid();
  try {
    await sendSocialPostComment(comment, connection, text, undefined, actor.id);
    return reply({ ok: true });
  } catch (error) {
    return reply(
      {
        error: error instanceof Error ? error.message : "Delivery unconfirmed.",
      },
      409,
    );
  }
}
