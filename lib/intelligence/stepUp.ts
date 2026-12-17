import { createHmac, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";

export const stepCookie =
  process.env.NODE_ENV === "production"
    ? "__Host-showwork-research"
    : "showwork-research";
export const stepLifetime = 15 * 60;
export function required() {
  return (
    process.env.NODE_ENV === "production" ||
    !!process.env.INTELLIGENCE_TOTP_KEYS
  );
}
function secret(email: string) {
  const value = JSON.parse(process.env.INTELLIGENCE_TOTP_KEYS || "{}")[
    email.toLowerCase()
  ];
  if (typeof value !== "string" || !/^[A-Z2-7]{32}$/.test(value))
    throw Error("Factor not provisioned");
  const bits = [...value]
    .map((c) =>
      "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
        .indexOf(c)
        .toString(2)
        .padStart(5, "0"),
    )
    .join("");
  return Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
}
type Actor = { id: string; email: string };
function sign(actor: Actor, session: string, expires: number) {
  if (!session || !process.env.JWT_SECRET) throw Error("Session unavailable");
  return createHmac("sha256", process.env.JWT_SECRET)
    .update("research-step-up-v1")
    .update(secret(actor.email))
    .update(JSON.stringify([actor.id, actor.email, session, expires]))
    .digest("hex");
}
function same(a: string, b: string) {
  return (
    Buffer.byteLength(a) === Buffer.byteLength(b) &&
    timingSafeEqual(Buffer.from(a), Buffer.from(b))
  );
}
export function elevated(
  actor: Actor,
  session: string,
  value: string,
  now = Date.now(),
) {
  try {
    const [time, signature, extra] = value.split(".");
    const expires = Number(time);
    return (
      extra === undefined &&
      expires > now &&
      expires <= now + stepLifetime * 1000 &&
      same(sign(actor, session, expires), signature)
    );
  } catch {
    return false;
  }
}
// RFC 6238, 30-second steps. Atomically consume each challenge once.
export async function elevate(
  tx: Prisma.TransactionClient,
  actor: Actor,
  session: string,
  code: unknown,
  now = Date.now(),
) {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${"research:" + actor.id}))`;
  const [count] = await tx.$queryRaw<
    { n: number }[]
  >`SELECT count(*)::int n FROM intelligence.audit WHERE actor=${actor.id} AND action='factor.attempt' AND created>now()-interval '5 minutes'`;
  if (count.n >= 5) return null;
  await tx.$executeRaw`INSERT INTO intelligence.audit(actor,action) VALUES(${actor.id},'factor.attempt')`;
  if (typeof code !== "string" || !/^\d{6}$/.test(code) || !session)
    return null;
  let key;
  try {
    key = secret(actor.email);
  } catch {
    return null;
  }
  for (const delta of [0, -1, 1]) {
    const step = Math.floor(now / 30000) + delta;
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(step));
    const digest = createHmac("sha1", key).update(counter).digest();
    const n = digest.readUInt32BE(digest[19] & 15) & 0x7fffffff;
    if (!same(String(n % 1000000).padStart(6, "0"), code)) continue;
    const consumed =
      await tx.$executeRaw`INSERT INTO intelligence.audit(actor,action,reference) VALUES(${actor.id},'factor.verified',${String(step)}) ON CONFLICT DO NOTHING`;
    if (!consumed) return null;
    const expires = now + stepLifetime * 1000;
    return expires + "." + sign(actor, session, expires);
  }
  return null;
}
