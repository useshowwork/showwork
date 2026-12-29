import { recordChannelConnected } from "@/lib/workspaceNotifications";
import { hasCalendarPermission } from "@/lib/calendarPermissions";
import { calendarFeatureGate } from "@/lib/calendarPermissions";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getCurrentCreator } from "@/lib/auth";
import { db } from "@/lib/db";
import { canAccessCalendarById, getCalendarRole } from "@/lib/calendarPermissions";
import { exchangeWhatsAppSignupCode, whatsappEmbeddedSignupConfig, validateWhatsAppConnection, whatsappConfigured, whatsappRequest } from "@/lib/socialMessaging/whatsapp";
import { encryptWhatsAppToken, whatsappTokenEncryptionConfigured } from "@/lib/socialMessaging/whatsappCredentials";
import { whatsappSyncPublicFields } from "@/lib/socialMessaging/whatsappCoexistence";
import { revokeMetaConnections } from "@/lib/socialMessaging/metaConnectionLifecycle";
import { lockMetaAuthorization } from "@/lib/metaBusinessCallbacks";
import { isSameRequestOrigin } from "@/lib/requestOrigin";

export const maxDuration = 60;
type Context = { params: Promise<{ id: string }> };
const publicFields = { id: true, accountName: true, username: true, status: true, connectedAt: true,
  platformAccountId: true, whatsappBusinessAccountId: true, messagingWebhookError: true, accessTokenExpiresAt: true, whatsappSync: { select: whatsappSyncPublicFields } } as const;
async function owner(calendarId: string) {
  const creator = await getCurrentCreator();
  if (!creator) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const calendar = await db.socialCalendar.findUnique({ where: { id: calendarId }, select: { managerId: true } });
  if (!calendar || !(await hasCalendarPermission(creator.id, calendarId, "channels.manage"))) return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  return null;
}
export async function GET(_req: NextRequest, { params }: Context) {
  const { id } = await params;
  const creator = await getCurrentCreator();
  if (!creator) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await hasCalendarPermission(creator.id, id, "channels.view"))) return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  const connection = await db.socialConnection.findFirst({ where: { calendarId: id, platform: "WHATSAPP", status: { not: "DISCONNECTED" } },
    orderBy: { connectedAt: "desc" }, select: publicFields });
  const appConfigured = whatsappConfigured();
  const encryptionConfigured = whatsappTokenEncryptionConfigured();
  const configured = appConfigured && encryptionConfigured;
  const canManage = await hasCalendarPermission(creator.id, id, "channels.manage");
  const signup = configured && canManage ? whatsappEmbeddedSignupConfig() : null;
  const setupIssue = !canManage ? null : !appConfigured ? "APP_CONFIGURATION"
    : !encryptionConfigured ? "TOKEN_ENCRYPTION" : !signup ? "EMBEDDED_SIGNUP_CONFIGURATION" : null;
  return NextResponse.json({ configured, signup, setupIssue, connection }, { headers: { "Cache-Control": "private, no-store" } });
}
export async function POST(req: NextRequest, { params }: Context) {
  if (!isSameRequestOrigin(req)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const { id } = await params;
  const denied = await owner(id);
  if (denied) return denied;
  const creator = await getCurrentCreator();
  if (!(await canAccessCalendarById(id))) return NextResponse.json({ error: "This workspace is not active." }, { status: 403 });
  const featureLock = await calendarFeatureGate(id, "socialInbox");
  if (featureLock) return featureLock;
  if (!whatsappConfigured()) return NextResponse.json({ error: "Configure the WhatsApp app and webhook on the server first." }, { status: 503 });
  if (!whatsappTokenEncryptionConfigured()) return NextResponse.json({ error: "WhatsApp credential encryption is not configured on the server." }, { status: 503 });
  const raw = await req.text();
  if (Buffer.byteLength(raw) > 8192) return NextResponse.json({ error: "Connection details are too large." }, { status: 413 });
  let body: { businessAccountId?: unknown; phoneNumberId?: unknown; accessToken?: unknown; signupCode?: unknown; syncContacts?: unknown; importHistory?: unknown };
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "Invalid connection details." }, { status: 400 }); }
  const embedded = body?.signupCode !== undefined;
  if (typeof body?.businessAccountId !== "string" || typeof body.phoneNumberId !== "string"
    || (embedded ? typeof body.signupCode !== "string" || !/^\S{1,4096}$/.test(body.signupCode) : typeof body.accessToken !== "string")) {
    return NextResponse.json({ error: "WhatsApp connection details are incomplete." }, { status: 400 });
  }
  const businessAccountId = body.businessAccountId.trim();
  const phoneNumberId = body.phoneNumberId.trim();
  if (![businessAccountId, phoneNumberId].every(value => /^\d{5,30}$/.test(value))) {
    return NextResponse.json({ error: "Invalid WhatsApp Business Account or Phone Number ID." }, { status: 400 });
  }
  if (embedded && !whatsappEmbeddedSignupConfig()) return NextResponse.json({ error: "WhatsApp signup is unavailable." }, { status: 503 });
  let stage = "validation";
  try {
    const conflict = await db.socialConnection.findFirst({ where: { platform: "WHATSAPP", status: "CONNECTED", platformAccountId: phoneNumberId, calendarId: { not: id } }, select: { id: true } });
    if (conflict) return NextResponse.json({ error: "This WhatsApp number is already connected to another workspace. Disconnect it there first." }, { status: 409 });
    const metaAuthorizedAt = new Date();
    stage = embedded ? "authorization" : "validation";
    const accessToken = embedded ? await exchangeWhatsAppSignupCode(body.signupCode as string) : (body.accessToken as string).trim();
    const input = { businessAccountId, phoneNumberId, accessToken };
    stage = "validation";
    const details = await validateWhatsAppConnection(input);
    const wantsSync = embedded && (body.syncContacts === true || body.importHistory === true);
    const coexistence = wantsSync && await whatsappRequest<{ is_on_biz_app?: boolean; platform_type?: string }>(
      `${phoneNumberId}?fields=is_on_biz_app,platform_type`, accessToken,
    ).then(phone => phone.is_on_biz_app === true && phone.platform_type === "CLOUD_API", () => false);
    const encryptedToken = encryptWhatsAppToken(accessToken, { calendarId: id, platformAccountId: phoneNumberId });
    stage = "subscription";
    const subscribed = await whatsappRequest<{ success?: boolean }>(`${input.businessAccountId}/subscribed_apps`, input.accessToken, {});
    if (!subscribed.success) throw new Error("WhatsApp did not confirm the messaging subscription.");
    stage = "save";
    const connection = await db.$transaction(async tx => {
      if (details.metaAuthorizationAppId && details.metaAuthorizationSubjectId) {
        await lockMetaAuthorization(tx, details.metaAuthorizationAppId, details.metaAuthorizationSubjectId, metaAuthorizedAt);
      }
      const replaced = await tx.socialConnection.updateMany({ where: { calendarId: id, platform: "WHATSAPP", platformAccountId: { not: input.phoneNumberId }, status: { not: "DISCONNECTED" } },
        data: { status: "DISCONNECTED", accessToken: null, disconnectedAt: new Date(), messagingWebhookSubscribedAt: null } });
      if (replaced.count) await tx.whatsAppCoexistenceSync.deleteMany({
        where: { connection: { calendarId: id, platform: "WHATSAPP", status: "DISCONNECTED" } },
      });
      const existing = await tx.socialConnection.findUnique({ where: { calendarId_platform_platformAccountId: { calendarId: id, platform: "WHATSAPP", platformAccountId: input.phoneNumberId } }, select: { status: true, connectedAt: true } });
      const data = { ...details, metaAuthorizedAt, accessToken: encryptedToken, whatsappBusinessAccountId: input.businessAccountId, status: "CONNECTED" as const,
        connectedAt: existing?.status === "CONNECTED" ? existing.connectedAt : new Date(), disconnectedAt: null,
        messagingWebhookSubscribedAt: new Date(), messagingWebhookError: null };
      const connection = await tx.socialConnection.upsert({ where: { calendarId_platform_platformAccountId: { calendarId: id, platform: "WHATSAPP", platformAccountId: input.phoneNumberId } },
        create: { calendarId: id, platform: "WHATSAPP", platformAccountId: input.phoneNumberId, ...data }, update: data, select: publicFields });
      if (!coexistence) return connection;
      const created = await tx.whatsAppCoexistenceSync.createMany({
        data: [{ connectionId: connection.id, contactsStatus: body.syncContacts === true ? "QUEUED" : "OFF",
          historyStatus: body.importHistory === true ? "QUEUED" : "OFF" }], skipDuplicates: true,
      });
      return created.count ? { ...connection, whatsappSync: await tx.whatsAppCoexistenceSync.findUnique({
        where: { connectionId: connection.id }, select: whatsappSyncPublicFields,
      }) } : connection;
    });
    if (creator) await recordChannelConnected({
      calendarId: id, connectionId: connection.id, platform: "WHATSAPP", actorId: creator.id,
      connectedAt: connection.connectedAt, accountName: connection.accountName,
    }).catch(() => console.warn("WhatsApp connection notification failed", { calendarId: id }));
    return NextResponse.json({ connection, ...(wantsSync && !coexistence ? { syncUnavailable: true } : {}) });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return NextResponse.json({ error: "This WhatsApp number or workspace was connected by another request. Refresh Channels." }, { status: 409 });
    console.warn("WhatsApp setup failed", { calendarId: id, stage });
    if (stage === "authorization") return NextResponse.json({ error: "Meta could not verify this sign-in. Start Connect with Meta again in the same browser." }, { status: 400 });
    if (stage === "subscription") return NextResponse.json({ error: "Meta did not confirm WhatsApp message delivery. Check business permissions and reconnect." }, { status: 502 });
    if (stage === "save") return NextResponse.json({ error: "Could not confirm the saved WhatsApp number. Refresh Channels before retrying." }, { status: 503 });
    return NextResponse.json({ error: embedded ? "Could not activate WhatsApp. Check that your number is registered with Meta, then try Connect with Meta again." : "Could not connect WhatsApp. Check the account IDs and token permissions." }, { status: 400 });
  }
}
export async function DELETE(req: NextRequest, { params }: Context) {
  if (!isSameRequestOrigin(req)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const { id } = await params;
  const denied = await owner(id);
  if (denied) return denied;
  await db.$transaction(tx => revokeMetaConnections(tx, {
    calendarId: id, platform: "WHATSAPP", status: { in: ["CONNECTED", "NEEDS_REAUTH"] },
  }, new Date()));
  // WABA subscriptions may serve other phone numbers. Keep the provider subscription;
  // disconnected connections are excluded from ingestion and reply dispatch.
  return NextResponse.json({ ok: true });
}
