import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { disconnectInstagramLogin, eraseInstagramLoginData } from "@/lib/instagramLoginConnection";
import { appUrl } from "@/lib/url";

function matches(value: string, expected: Buffer) {
  const buffer = Buffer.from(value, "base64url");
  return buffer.length === expected.length && timingSafeEqual(buffer, expected);
}

function verifyRequest(value: string, secret: string) {
  const [signature, payload, extra] = value.split(".");
  if (extra !== undefined || !/^[A-Za-z0-9_-]{43}$/.test(signature ?? "") || !/^[A-Za-z0-9_-]{1,8192}$/.test(payload ?? "")) return null;
  if (!matches(signature, createHmac("sha256", secret).update(payload).digest())) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (data.algorithm !== "HMAC-SHA256" || !Number.isSafeInteger(data.issued_at) ||
      data.issued_at <= 0 || data.issued_at > Math.floor(Date.now() / 1000) + 60 ||
      typeof data.user_id !== "string" || !/^\d+$/.test(data.user_id)) return null;
    return { userId: data.user_id as string, cutoff: new Date((data.issued_at + 1) * 1000) };
  } catch {
    return null;
  }
}

const noStore = { "Cache-Control": "no-store" };
function receiptSignature(secret: string, reference: string) {
  return createHmac("sha256", secret).update(`instagram-deletion-receipt:${reference}`).digest();
}

export async function processInstagramLoginCallback(request: Request, kind: "deauthorize" | "data-deletion") {
  const reject = (error: string, status: number) => Response.json({ error }, { status, headers: noStore });
  const secret = process.env.INSTAGRAM_LOGIN_APP_SECRET;
  if (!secret || (kind === "data-deletion" && !appUrl())) return reject("Instagram Login is unavailable.", 503);

  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) {
    return reject("Expected a signed form request.", 400);
  }
  const body = await request.text();
  if (body.length > 10000) return reject("Invalid signed request.", 400);
  const value = new URLSearchParams(body).get("signed_request") ?? "";
  const event = verifyRequest(value, secret);
  if (!event) return reject("Invalid signed request.", 403);

  await db.$transaction(async tx => {
    await disconnectInstagramLogin(tx, {
      authorizedAt: { lt: event.cutoff },
      OR: [{ subjectId: event.userId }, { subjectId: null, accountId: event.userId }],
    });
    if (kind === "data-deletion") await eraseInstagramLoginData(tx, event.userId, event.cutoff);
  });
  if (kind === "deauthorize") return new Response(null, { status: 200, headers: noStore });

  const reference = createHmac("sha256", secret).update(`instagram-deletion:${value}`).digest("base64url");
  const confirmation = `${reference}.${receiptSignature(secret, reference).toString("base64url")}`;
  const url = new URL("/api/calendars/instagram/login-data-deletion", appUrl());
  url.searchParams.set("confirmation", confirmation);
  return Response.json({ url: url.href, confirmation_code: confirmation }, { headers: noStore });
}

export function instagramLoginDeletionStatus(request: Request) {
  const secret = process.env.INSTAGRAM_LOGIN_APP_SECRET;
  const confirmation = new URL(request.url).searchParams.get("confirmation") ?? "";
  const [reference, signature] = confirmation.split(".");
  if (!secret || !/^[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/.test(confirmation) ||
    !matches(signature, receiptSignature(secret, reference))) {
    return new Response("Instagram deletion confirmation was not found.", { status: 404, headers: noStore });
  }
  return new Response("Your Showwork Instagram Login data deletion request is complete.", { headers: noStore });
}
