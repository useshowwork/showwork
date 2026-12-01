import { hasTikTokCommentAccess } from "@/lib/socialComments/tiktok";
import type { SocialPlatform } from "@prisma/client";
import { type NextRequest, NextResponse } from "next/server";
import { getCurrentCreator } from "@/lib/auth";
import { hasCalendarPermission, canUseCalendarFeature } from "@/lib/calendarPermissions";
import { canPreviewWorkspaceComments, hasMetaCommentAccess } from "@/lib/metaCommentScopes";
import { db } from "@/lib/db";
import { sendSocialPostComment, syncSocialPostComments } from "@/lib/socialComments/service";
import { isSameRequestOrigin } from "@/lib/requestOrigin";

export const maxDuration = 300;
type Context = { params: Promise<{ id: string }> };
const noStore = { "Cache-Control": "no-store, private" };

function commentPlatforms(): SocialPlatform[] {
  return process.env.TIKTOK_COMMENTS_ENABLED === "true" ? ["FACEBOOK", "INSTAGRAM", "TIKTOK"] : ["FACEBOOK", "INSTAGRAM"];
}

export async function GET(request: NextRequest, context: Context) {
  const actor = await getCurrentCreator();
  const { id: calendarId } = await context.params;
  if (!actor || !(await canPreviewWorkspaceComments(calendarId, actor.id)) || !(await hasCalendarPermission(actor.id, calendarId, "analytics.view"))) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const platform = request.nextUrl.searchParams.get("platform");
  const supported = commentPlatforms();
  const platforms = supported.includes(platform as SocialPlatform) ? [platform as SocialPlatform] : supported;
  const scope = { calendarId, platform: { in: [...platforms] } };
  const [connections, published, imported, canManage, canReply, canSync] = await Promise.all([
    db.socialConnection.findMany({ where: scope, select: { id: true, platform: true, status: true, tokenScopes: true, tikTokMessagingBusinessId: true, tikTokMessagingScopes: true } }),
    db.publishedSocialPost.findMany({
      where: { ...scope, status: "PUBLISHED", platformPostId: { not: null }, calendarPost: { deletedAt: null } },
      select: { id: true, platform: true, platformPostId: true, socialConnectionId: true, publishedAt: true, permalink: true, calendarPost: { select: { id: true, caption: true, commentAutoReplySince: true } } },
      orderBy: { publishedAt: "desc" }, take: 30,
    }),
    db.socialAccountPost.findMany({
      where: { connection: scope },
      select: { id: true, socialConnectionId: true, platformPostId: true, caption: true, publishedAt: true, permalink: true, commentAutoReplySince: true, connection: { select: { platform: true } } },
      orderBy: { publishedAt: "desc" }, take: 30,
    }),
    hasCalendarPermission(actor.id, calendarId, "publishing.manage"),
    hasCalendarPermission(actor.id, calendarId, "inbox.reply"),
    hasCalendarPermission(actor.id, calendarId, "analytics.manage"),
  ]);
  const key = (connection: string, post: string | null) => JSON.stringify([connection, post]);
  const posts = new Map(imported.map(post => [key(post.socialConnectionId, post.platformPostId), {
    id: post.id, platform: post.connection.platform, platformPostId: post.platformPostId as string | null,
    socialConnectionId: post.socialConnectionId, caption: post.caption,
    publishedAt: post.publishedAt as Date | null, permalink: post.permalink, calendarPostId: null as string | null, autoReply: !!post.commentAutoReplySince,
  }]));
  for (const post of published) posts.set(key(post.socialConnectionId, post.platformPostId), {
    id: post.id, platform: post.platform, platformPostId: post.platformPostId,
    socialConnectionId: post.socialConnectionId, caption: post.calendarPost.caption, publishedAt: post.publishedAt, permalink: post.permalink,
    calendarPostId: post.calendarPost.id, autoReply: !!post.calendarPost.commentAutoReplySince,
  });
  const selected = [...posts.values()].sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0)).slice(0, 30);
  const comments = await db.socialPostComment.findMany({
    where: { OR: selected.flatMap(post => post.platformPostId ? [{ socialConnectionId: post.socialConnectionId, platformPostId: post.platformPostId }] : []) },
    select: { id: true, socialConnectionId: true, platformPostId: true, author: true, text: true, commentedAt: true, replies: true, sentReply: true, sentiment: true, intent: true, topic: true, suggestedReply: true, requiresReview: true, sendState: true },
    orderBy: { commentedAt: "desc" }, take: 500,
  });
  const byPost = new Map<string, typeof comments>();
  for (const comment of comments) {
    const source = key(comment.socialConnectionId, comment.platformPostId);
    const rows = byPost.get(source) ?? [];
    rows.push(comment);
    byPost.set(source, rows);
  }
  return NextResponse.json({
    configured: true, tikTokEnabled: supported.includes("TIKTOK"),
    channels: connections.map(connection => ({ platform: connection.platform, available: connection.status === "CONNECTED" && (connection.platform === "TIKTOK" ? hasTikTokCommentAccess(connection) : hasMetaCommentAccess(connection)) })),
    canManage, canReply, canSync, posts: selected.map(post => ({
      ...post, comments: byPost.get(key(post.socialConnectionId, post.platformPostId)) ?? [],
    })),
  }, { headers: noStore });
}

export async function POST(request: NextRequest, context: Context) {
  const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });
  const actor = await getCurrentCreator();
  const { id: calendarId } = await context.params;
  if (!actor || !isSameRequestOrigin(request)) return reply({ error: "Unauthorized." }, 403);
  if (!(await canPreviewWorkspaceComments(calendarId, actor.id))) return reply({ error: "Comment access is not enabled yet." }, 409);
  const body = await request.json().catch(() => null);
  if (body?.action === "auto-reply") {
    if (!(await hasCalendarPermission(actor.id, calendarId, "publishing.manage"))) return reply({ error: "Publishing access is required." }, 403);
    if (typeof body.enabled !== "boolean" || typeof body.postId !== "string") return reply({ error: "Select a post and reply setting." }, 400);
    if (body.enabled && !(await canUseCalendarFeature(calendarId, "aiAutoReplies"))) return reply({ error: "Automatic replies are not available on this workspace plan." }, 403);
    if (body.imported === true) {
      const post = await db.socialAccountPost.findFirst({
        where: { id: body.postId, connection: { calendarId, platform: { in: commentPlatforms() } } },
        select: { socialConnectionId: true, platformPostId: true, commentAutoReplySince: true },
      });
      if (!post) return reply({ error: "Post not found." }, 404);
      const linked = await db.publishedSocialPost.findFirst({
        where: { calendarId, socialConnectionId: post.socialConnectionId, platformPostId: post.platformPostId, status: "PUBLISHED", calendarPost: { deletedAt: null } },
        select: { id: true },
      });
      if (linked) return reply({ error: "Refresh the post and use its Showwork reply setting." }, 409);
      const since = body.enabled ? post.commentAutoReplySince ?? new Date() : null;
      const updated = await db.socialAccountPost.updateMany({
        where: { id: body.postId, socialConnectionId: post.socialConnectionId, commentAutoReplySince: post.commentAutoReplySince },
        data: { commentAutoReplySince: since },
      });
      return updated.count ? reply({ enabled: body.enabled, since }) : reply({ error: "The reply setting changed. Refresh and try again." }, 409);
    }
    const post = await db.calendarPost.findFirst({ where: { id: body.postId, calendarId, deletedAt: null, platform: { in: commentPlatforms() } }, select: { commentAutoReplySince: true } });
    if (!post) return reply({ error: "Post not found." }, 404);
    const since = body.enabled ? post.commentAutoReplySince ?? new Date() : null;
    // This setting is independent of the publishing content revision.
    const updated = await db.$executeRaw`UPDATE "CalendarPost" SET "commentAutoReplySince" = ${since}
      WHERE id = ${body.postId} AND "calendarId" = ${calendarId} AND "deletedAt" IS NULL
      AND "commentAutoReplySince" IS NOT DISTINCT FROM ${post.commentAutoReplySince}`;
    return updated ? reply({ enabled: body.enabled, since }) : reply({ error: "The reply setting changed. Refresh and try again." }, 409);
  }
  if (body?.action === "sync") {
    if (!(await hasCalendarPermission(actor.id, calendarId, "analytics.manage"))) return reply({ error: "Reporting access is required." }, 403);
    const connections = await db.socialConnection.findMany({ where: { calendarId, status: "CONNECTED", platform: { in: commentPlatforms() } }, take: 8 });
    const results = await Promise.all(connections.map(connection => syncSocialPostComments(connection, typeof body.platformPostId === "string" ? body.platformPostId : undefined)));
    return reply({ synced: results.reduce((total, item) => total + item.synced, 0), failed: results.reduce((total, item) => total + item.failed, 0) });
  }
  if (body?.action !== "reply" || typeof body.commentId !== "string" || typeof body.text !== "string" || !body.text.trim() || body.text.length > 1000) {
    return reply({ error: "Enter a reply of up to 1,000 characters." }, 400);
  }
  if (!(await hasCalendarPermission(actor.id, calendarId, "inbox.reply"))) return reply({ error: "Reply access is required." }, 403);
  const comment = await db.socialPostComment.findFirst({ where: { id: body.commentId, connection: { calendarId } }, include: { connection: true } });
  if (!comment) return reply({ error: "Comment not found." }, 404);
  try {
    await sendSocialPostComment(comment, comment.connection, body.text.trim());
    return reply({ ok: true });
  } catch (error) {
    return reply({ error: error instanceof Error ? error.message : "Could not send reply." }, 409);
  }
}
