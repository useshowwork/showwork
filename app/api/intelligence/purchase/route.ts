import { db } from "@/lib/db";
import { createHmac, timingSafeEqual } from "node:crypto";
// Dedicated per-business keys. Only an approved merchant system can attest to settlement.
export async function POST(req: Request) {
  const reject = () => new Response(null, { status: 403 });
  const timestamp = req.headers.get("x-pulse-time") || "",
    signature = req.headers.get("x-pulse-signature") || "";
  const size = Number(req.headers.get("content-length"));
  if (
    !size ||
    size > 4096 ||
    !/^\d{13}$/.test(timestamp) ||
    Math.abs(Date.now() - Number(timestamp)) > 300000 ||
    !/^([a-f0-9]{64})$/.test(signature)
  )
    return reject();
  const raw = await req.text();
  let v, keys;
  try {
    v = JSON.parse(raw);
    keys = JSON.parse(process.env.INTELLIGENCE_MERCHANT_KEYS || "{}");
  } catch {
    return reject();
  }
  if (
    !v ||
    !["settled", "withdrawn", "refunded"].includes(v.status) ||
    ![v.business, v.provider, v.reference, v.consent].every(
      (x) => typeof x === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(x),
    )
  )
    return reject();
  const key = keys?.[v.provider]?.[v.business];
  if (
    typeof key !== "string" ||
    key.length < 32 ||
    !timingSafeEqual(
      createHmac("sha256", key)
        .update(timestamp + "." + raw)
        .digest(),
      Buffer.from(signature, "hex"),
    )
  )
    return reject();
  const hash = (x: string) =>
    createHmac("sha256", process.env.PULSE_SIGNING_KEY!)
      .update(JSON.stringify([v.provider, v.business, x]))
      .digest("hex");
  if ((process.env.PULSE_SIGNING_KEY || "").length < 32) return reject();
  const ref = hash(v.reference);
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ref}))`;
    if (v.status !== "settled") {
      await tx.$executeRaw`DELETE FROM intelligence.purchase WHERE reference=${ref}`;
      await tx.$executeRaw`INSERT INTO intelligence.audit(actor,action,reference) VALUES('merchant','purchase.withdraw',${ref})`;
      return new Response(null, { status: 204 });
    }
    if (!Number.isFinite(Date.parse(v.occurred))) return reject();
    const ok =
      await tx.$executeRaw`INSERT INTO intelligence.purchase(reference,business,provider,occurred,consent)
 SELECT ${ref},b.id,r.provider,${new Date(v.occurred)},${hash(v.consent)} FROM intelligence.business b
 JOIN intelligence.participation g ON g.business=b.id AND g.purpose='consumer'
 JOIN intelligence.policy p ON p.source='consumer' AND p.enabled AND p.expires>now()
 JOIN intelligence.rights r ON r.provider=${v.provider} AND r.metric='purchase' AND r.purpose='benchmark' AND r.expires>now()
 WHERE b.id=${v.business} AND b.verified AND ${new Date(v.occurred)} BETWEEN greatest(g.granted,r.approved,now()-interval '90 days') AND now()
 AND NOT EXISTS(SELECT FROM intelligence.audit WHERE action='purchase.withdraw' AND reference=${ref}) ON CONFLICT DO NOTHING`;
    if (!ok) return reject();
    await tx.$executeRaw`INSERT INTO intelligence.audit(actor,action,reference) VALUES('merchant','purchase.settled',${ref})`;
    return new Response(null, { status: 204 });
  });
}
