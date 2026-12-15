import { createHmac, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { revokeMetaConnections } from "@/lib/socialMessaging/metaConnectionLifecycle";
import { metaSubjectKey } from "@/lib/metaAuthorizationIdentity";
import { appUrl } from "@/lib/url";

type Kind = "DEAUTHORIZE" | "DELETE";
const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

function configuredApps() {
  return [
    { appId: process.env.FACEBOOK_APP_ID, secret: process.env.FACEBOOK_APP_SECRET, platform: "FACEBOOK" as const },
    { appId: process.env.WHATSAPP_APP_ID, secret: process.env.WHATSAPP_APP_SECRET, platform: "WHATSAPP" as const },
  ].flatMap(app => app.appId && app.secret && /^\d+$/.test(app.appId) ? [{ ...app, appId: app.appId, secret: app.secret }] : []);
}

function verifiedEvent(value: string) {
  const [signature, payload, extra] = value.split(".");
  if (extra !== undefined || !/^[\w-]{43}$/.test(signature ?? "") || !/^[\w-]{1,8192}$/.test(payload ?? "")) return null;
  const supplied = Buffer.from(signature, "base64url");
  const matching = configuredApps().filter(app => {
    const expected = createHmac("sha256", app.secret).update(payload).digest();
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  });
  if (!matching.length || new Set(matching.map(app => app.appId)).size !== 1) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (data.algorithm !== "HMAC-SHA256" || !Number.isSafeInteger(data.issued_at) || data.issued_at <= 0
      || data.issued_at > now + 60 || (data.app_id !== undefined && data.app_id !== matching[0].appId)
      || typeof data.user_id !== "string" || !/^\d{1,30}$/.test(data.user_id)) return null;
    return { appId: matching[0].appId, secret: matching[0].secret, platforms: matching.map(app => app.platform),
      subjectId: data.user_id as string, issuedAt: new Date(data.issued_at * 1000) };
  } catch { return null; }
}

export async function lockMetaAuthorization(tx: Prisma.TransactionClient, appId: string, subjectId: string, authorizedAt: Date) {
  const subjectKey = metaSubjectKey(appId, subjectId);
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${subjectKey}, 0))::text`;
  const revoked = await tx.metaDataRequest.findFirst({
    where: { appId, subjectKey, requestedAt: { gte: new Date(Math.floor(authorizedAt.getTime() / 1000) * 1000) } },
    select: { id: true },
  });
  if (revoked) throw new Error("Meta authorization was revoked. Start the connection again.");
}

export async function processMetaBusinessCallback(request: Request, kind: Kind) {
  if (!configuredApps().length) return Response.json({ error: "Meta callback unavailable." }, { status: 503, headers });
  let statusUrl: URL | undefined;
  if (kind === "DELETE") {
    try { statusUrl = new URL("/api/meta/data-deletion", appUrl()); } catch { /* Use the configured canonical origin only. */ }
    if (!statusUrl || statusUrl.protocol !== "https:") return Response.json({ error: "Meta callback unavailable." }, { status: 503, headers });
  }
  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) {
    return Response.json({ error: "Expected a signed form request." }, { status: 400, headers });
  }
  const body = await request.text();
  const event = body.length <= 12_000 ? verifiedEvent(new URLSearchParams(body).get("signed_request") ?? "") : null;
  if (!event) return Response.json({ error: "Invalid signed request." }, { status: 403, headers });

  const subjectKey = metaSubjectKey(event.appId, event.subjectId);
  const id = createHmac("sha256", event.secret).update(JSON.stringify([kind, subjectKey, event.issuedAt.toISOString()])).digest("hex");
  await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${subjectKey}, 0))::text`;
    const inserted = await tx.metaDataRequest.createMany({
      data: [{ id, kind, appId: event.appId, subjectId: event.subjectId, subjectKey,
        platforms: event.platforms, requestedAt: event.issuedAt }],
      skipDuplicates: true,
    });
    if (!inserted.count) return;
    // An app-scoped person ID is never used as a Page, WABA, or phone ID.
    await revokeMetaConnections(tx, {
      platform: { in: event.platforms },
      metaAuthorizationAppId: event.appId,
      metaAuthorizationSubjectId: event.subjectId,
      metaAuthorizedAt: { lt: new Date(event.issuedAt.getTime() + 1000) },
      status: { in: ["CONNECTED", "NEEDS_REAUTH"] },
    }, new Date());
  });
  if (!statusUrl) return new Response(null, { status: 200, headers });
  statusUrl.searchParams.set("confirmation", id);
  return Response.json({ url: statusUrl.href, confirmation_code: id }, { headers });
}

export async function metaDataDeletionStatus(request: Request) {
  const id = new URL(request.url).searchParams.get("confirmation") ?? "";
  const receipt = /^[a-f0-9]{64}$/.test(id) ? await db.metaDataRequest.findFirst({
    where: { id, kind: "DELETE" }, select: { status: true, retentionReason: true },
  }) : null;
  const reason = receipt?.retentionReason === "LEGAL" ? "a legal obligation"
    : receipt?.retentionReason === "SECURITY" ? "a security or fraud-prevention obligation" : "an accounting obligation";
  const text = receipt?.status === "COMPLETED" ? "Showwork has completed your Meta data deletion request."
    : receipt?.status === "NO_DATA" ? "Showwork completed its review and found no data associated with your request."
    : receipt?.status === "RETAINED" ? `Showwork reviewed your request. Some information is retained for ${reason}. Contact hello@useshowwork.com for details.`
    : "Showwork received your request. We are verifying which data belongs to you before deleting it.";
  return new Response(receipt ? text : "Deletion confirmation was not found.", { status: receipt ? 200 : 404, headers });
}
