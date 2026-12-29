import { type NextRequest, NextResponse } from "next/server";
import { getCurrentCreator } from "@/lib/auth";
import { hasCalendarPermission } from "@/lib/calendarPermissions";
import { db } from "@/lib/db";
import { activateInstagramLogin, disconnectInstagramLogin } from "@/lib/instagramLoginConnection";
import { instagramLoginScopeMarker, hasInstagramScope } from "@/lib/instagramLoginScopes";
import { canPreviewWorkspaceComments, hasMetaCommentAccess } from "@/lib/metaCommentScopes";
import { subscribeMetaCommentAccount, subscribeMetaMessagingAccount } from "@/lib/socialMessaging/meta";
import { publishingIntegrationInstalled } from "@/lib/publishing/applicationBoundary";
import { canPreviewInstagramLogin } from "@/lib/instagramDirectLogin";
import { isSameRequestOrigin } from "@/lib/requestOrigin";

async function account(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
  const { id: calendarId } = await params;
  const actor = await getCurrentCreator();
  if (!actor) return reply({ error: "Sign in to continue." }, 401);
  if (!canPreviewInstagramLogin(actor.id) || !(await hasCalendarPermission(actor.id, calendarId, "channels.manage"))) {
    return reply({ error: "Instagram Login preview is unavailable." }, 403);
  }
  if (request.method === "GET") {
    const attempt = request.nextUrl.searchParams.get("attempt");
    const row = await db.instagramLoginConnection.findFirst({
      where: attempt
        ? { id: attempt, calendarId, slot: "PENDING", actorId: actor.id, confirmBy: { gt: new Date() } }
        : { calendarId, slot: "ACTIVE" },
      select: { username: true, tokenExpiresAt: true, accountId: true, tokenScopes: true },
    });
    if (attempt && !row) return reply({ error: "This attempt expired. Start again from Instagram Login." }, 409);
    const connection = !attempt && row ? await db.socialConnection.findFirst({
      where: { calendarId, platform: "INSTAGRAM", platformAccountId: row.accountId, status: "CONNECTED", tokenScopes: { contains: instagramLoginScopeMarker } },
      select: { messagingWebhookSubscribedAt: true },
    }) : null;
    return reply({
      username: row?.username ?? null, expired: !!row && row.tokenExpiresAt <= new Date(), active: !!connection,
      publishing: hasInstagramScope(row?.tokenScopes, "instagram_business_content_publish"),
      messaging: !!connection?.messagingWebhookSubscribedAt,
      insights: hasInstagramScope(row?.tokenScopes, "instagram_business_manage_insights"),
    });
  }

  if (!isSameRequestOrigin(request)) return reply({ error: "Invalid request origin." }, 403);
  const body = await request.json().catch(() => null);
  if (body?.action === "disconnect") {
    await db.$transaction(tx => disconnectInstagramLogin(tx, { calendarId }));
    return reply({ username: null });
  }
  if (typeof body?.attempt !== "string" || !["confirm", "cancel"].includes(body?.action)) {
    return reply({ error: "Choose whether to connect this account." }, 400);
  }
  const where = { id: body.attempt as string, calendarId, slot: "PENDING", actorId: actor.id, confirmBy: { gt: new Date() } };
  const result = await db.$transaction(async tx => {
    const pending = await tx.instagramLoginConnection.findFirst({ where });
    if (!pending || !(await tx.instagramLoginConnection.deleteMany({ where })).count) return null;
    if (body.action === "cancel") return { cancelled: true as const };
    // Canonical publishing hosts require versioned account binding before activation.
    if (publishingIntegrationInstalled()) return { unavailable: true as const };
    const connection = await activateInstagramLogin(tx, pending);
    if (!connection) return { blocked: true as const };
    const { username, accountId, subjectId, authorizedAt, accessToken, tokenExpiresAt, tokenScopes, actorId } = pending;
    const data = { username, accountId, subjectId, authorizedAt, accessToken, tokenExpiresAt, tokenScopes, actorId };
    await tx.instagramLoginConnection.upsert({
      where: { calendarId_slot: { calendarId, slot: "ACTIVE" } },
      create: { calendarId, slot: "ACTIVE", ...data },
      update: data,
    });
    return { username, connection };

  });
  if (!result) return reply({ error: "This attempt expired. Start again from Instagram Login." }, 409);
  if ("cancelled" in result) return reply({ cancelled: true });
  if ("unavailable" in result) return reply({ error: "Instagram Login features are unavailable in this publishing mode." }, 409);
  if ("blocked" in result) return reply({ error: "Instagram Login could not be activated while another Instagram connection or publish is active. Your current connection was kept." }, 409);
  const { connection } = result;
  let messaging = false;
  if (connection?.accessToken && hasInstagramScope(connection.tokenScopes, "instagram_business_manage_messages")) {
    try {
      await subscribeMetaMessagingAccount(connection.platformAccountId, connection.accessToken, "INSTAGRAM", true);
      messaging = true;
    } catch {
      console.warn("Instagram Login webhook subscription failed.");
    }
    await db.socialConnection.updateMany({
      where: { id: connection.id, status: "CONNECTED", accessToken: connection.accessToken, tokenScopes: { contains: instagramLoginScopeMarker } },
      data: { messagingWebhookSubscribedAt: messaging ? new Date() : null, messagingWebhookError: messaging ? null : "Reconnect Instagram Login to enable message delivery." },
    }).catch(() => { messaging = false; });
  }
  if (await canPreviewWorkspaceComments(calendarId, actor.id).catch(() => false) && connection?.accessToken && hasMetaCommentAccess(connection)) {
    await subscribeMetaCommentAccount(connection.platformAccountId, connection.accessToken, "INSTAGRAM", true, messaging)
      .catch(() => console.warn("Instagram Login comment webhook subscription deferred."));
  }
  if (connection) {
    try {
      const { enqueueReportingSync } = await import("@/lib/reporting/jobs");
      await enqueueReportingSync(calendarId, "connected");
    } catch { console.warn("Instagram Login reporting sync deferred."); }
  }
  return reply({
    username: result.username, active: !!connection, messaging,
    publishing: hasInstagramScope(connection?.tokenScopes, "instagram_business_content_publish"),
    insights: hasInstagramScope(connection?.tokenScopes, "instagram_business_manage_insights"),
  });
}

export const GET = account;
export const POST = account;
