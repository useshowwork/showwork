import { isAdminEmail } from "@/lib/admin";
import { getCurrentCreator } from "@/lib/auth";
import { db } from "@/lib/db";
import { isSameRequestOrigin } from "@/lib/requestOrigin";

const headers = { "Cache-Control": "no-store" };
const json = (data: object, status = 200) => Response.json(data, { status, headers });

export async function GET() {
  const actor = await getCurrentCreator();
  if (!actor || !isAdminEmail(actor.email)) return json({ error: "Forbidden." }, 403);
  const requests = await db.metaDataRequest.findMany({
    where: { status: "PENDING_REVIEW" }, orderBy: { receivedAt: "asc" }, take: 100,
    select: { id: true, appId: true, subjectId: true, platforms: true, kind: true, requestedAt: true, receivedAt: true },
  });
  return json({ requests });
}

export async function POST(request: import("next/server").NextRequest) {
  if (!isSameRequestOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  const actor = await getCurrentCreator();
  if (!actor || !isAdminEmail(actor.email)) return json({ error: "Forbidden." }, 403);
  const body = await request.json().catch(() => null);
  const { id, status, retentionReason, verified } = body ?? {};
  if (body?.action === "ERASE_WHATSAPP_INBOX") {
    const { calendarId, connectionId, phoneNumberId, participantId } = body;
    if (verified !== true || typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id) ||
        typeof calendarId !== "string" || typeof connectionId !== "string" ||
        typeof phoneNumberId !== "string" || !/^\d{5,30}$/.test(phoneNumberId) ||
        (participantId !== null && (typeof participantId !== "string" || !/^\d{5,15}$/.test(participantId)))) {
      return json({ error: "Provide a verified workspace, connection, phone ID and participant scope." }, 400);
    }
    const result = await db.$transaction(async tx => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "MetaDataRequest" WHERE id = ${id} AND kind = 'DELETE'
          AND status = 'PENDING_REVIEW' AND 'WHATSAPP' = ANY(platforms) FOR UPDATE`;
      if (!locked.length) return null;
      const deletion = await tx.metaDataRequest.findUniqueOrThrow({ where: { id }, select: { appId: true, requestedAt: true } });
      if (deletion.appId !== process.env.WHATSAPP_APP_ID) return null;
      const cutoff = new Date(deletion.requestedAt.getTime() + 1000);
      const claim = await tx.socialConnection.updateMany({
        where: { id: connectionId, calendarId, platformAccountId: phoneNumberId, platform: "WHATSAPP",
          status: "DISCONNECTED", accessToken: null,
          AND: [
            { OR: [{ metaAuthorizationAppId: deletion.appId }, { metaAuthorizationAppId: null }] },
            { OR: [{ metaAuthorizedAt: { lt: cutoff } }, { metaAuthorizedAt: null, connectedAt: { lt: cutoff } }] },
          ] },
        data: participantId === null ? { metaAuthorizationSubjectId: null, accountName: null, username: null } : { accessToken: null },
      });
      if (!claim.count) return null;
      const threads = { calendarId, socialConnectionId: connectionId, platform: "WHATSAPP" as const,
        ...(participantId ? { participantPlatformId: participantId } : {}) };
      await tx.calendarLead.deleteMany({ where: { calendarId, socialConversation: threads } });
      const { count } = await tx.socialLeadConversation.deleteMany({ where: threads });
      if (participantId === null) await tx.whatsAppCoexistenceSync.deleteMany({ where: { connectionId } });
      return { conversationsErased: count };
    });
    return result ? json(result) : json({ error: "The reviewed deletion or safely disconnected WhatsApp connection did not match." }, 409);
  }
  if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id) || verified !== true ||
      !["COMPLETED", "NO_DATA", "RETAINED"].includes(status) ||
      (status === "RETAINED" && !["LEGAL", "SECURITY", "ACCOUNTING"].includes(retentionReason))) {
    return json({ error: "Record a verified review outcome and any applicable retention reason." }, 400);
  }
  // This records a completed human review. It never interprets an app-scoped
  // subject ID as a WhatsApp end-customer ID or a shared business asset ID.
  const result = await db.$transaction(async tx => {
    const record = await tx.metaDataRequest.findFirst({
      where: { id, status: "PENDING_REVIEW" },
      select: { kind: true, appId: true, subjectId: true, requestedAt: true, platforms: true },
    });
    if (!record) return false;
    const result = await tx.metaDataRequest.updateMany({
      where: { id, status: "PENDING_REVIEW" },
      data: { status, retentionReason: status === "RETAINED" ? retentionReason : null,
        subjectId: null, resolvedBy: actor.id, resolvedAt: new Date() },
    });
    if (!result.count) return false;
    if (record.kind === "DELETE" && status === "COMPLETED" && record.subjectId) {
      await tx.socialConnection.updateMany({
        where: { metaAuthorizationAppId: record.appId, metaAuthorizationSubjectId: record.subjectId,
          metaAuthorizedAt: { lt: new Date(record.requestedAt.getTime() + 1000) }, status: "DISCONNECTED",
          platform: { in: record.platforms.filter(value => value === "FACEBOOK" || value === "WHATSAPP") } },
        data: { metaAuthorizationSubjectId: null },
      });
    }
    return true;
  });
  return result ? json({ ok: true }) : json({ error: "Request was already reviewed or does not exist." }, 409);
}
