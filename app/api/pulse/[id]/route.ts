import { db } from "@/lib/db";
import { isSameRequestOrigin } from "@/lib/requestOrigin";
import { type Survey, validAnswers } from "@/lib/intelligence/pulse";
import { cityKey, countries } from "@/lib/intelligence/profile";
import { seal } from "@/lib/intelligence/jobs";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
type Context = { params: Promise<{ id: string }> };
const json = (v: object, status = 200) =>
  Response.json(v, {
    status,
    headers: { "Cache-Control": "private,no-store" },
  });
const hash = (x: string) => createHash("sha256").update(x).digest("hex");
const sign = (x: string) =>
  createHmac("sha256", process.env.PULSE_SIGNING_KEY!).update(x).digest("hex");
const active = `SELECT s.id,title,questions,target,ends::text FROM intelligence.survey s
 JOIN intelligence.policy p ON p.source='consumer' AND p.enabled AND p.expires>now()
 WHERE s.id=$1 AND published AND target->>'audience'='public' AND current_date BETWEEN starts AND ends`;
export async function GET(req: NextRequest, ctx: Context) {
  const { id } = await ctx.params;
  if ((process.env.PULSE_SIGNING_KEY || "").length < 32) return json({}, 404);
  const [survey] = await db.$queryRawUnsafe<Survey[]>(active, id);
  if (!survey) return json({}, 404);
  if (req.nextUrl.searchParams.has("qr")) {
    const url = new URL(
      "/pulse/" + encodeURIComponent(id),
      process.env.NODE_ENV === "development"
        ? "http://localhost:3000"
        : process.env.NEXT_PUBLIC_APP_URL,
    );
    const png = await require("qrcode").toBuffer(url.href, { width: 768 });
    return new Response(new Uint8Array(png), {
      headers: {
        "Content-Type": "image/png",
        "Content-Disposition": "attachment; filename=pulse.png",
        "Cache-Control": "no-store",
      },
    });
  }
  const issued = Date.now();
  return json({ survey, issued, proof: sign(id + ":" + issued) });
}
export async function POST(req: NextRequest, ctx: Context) {
  const { id } = await ctx.params;
  if (
    !isSameRequestOrigin(req) ||
    (process.env.PULSE_SIGNING_KEY || "").length < 32 ||
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    return json({}, 403);
  const size = Number(req.headers.get("content-length"));
  if (!size || size > 32768) return json({}, 413);
  const v = await req.json().catch(() => null);
  if (!v) return json({}, 400);
  if (v.withdraw) {
    if (!/^[a-f0-9]{64}$/.test(v.withdraw)) return json({}, 400);
    await db.$transaction(async (tx) => {
      const n =
        await tx.$executeRaw`DELETE FROM intelligence.response WHERE survey=${id} AND receipt=${hash(v.withdraw)}`;
      if (n)
        await tx.$executeRaw`INSERT INTO intelligence.audit(actor,action,reference) VALUES('anonymous','consumer.withdraw',${id})`;
    });
    return json({ ok: true });
  }
  if (
    v.consent !== true ||
    v.website ||
    !Number.isSafeInteger(v.issued) ||
    Date.now() - v.issued < 2000 ||
    Date.now() - v.issued > 3600000 ||
    v.proof !== sign(id + ":" + v.issued) ||
    typeof v.device !== "string" ||
    !/^[a-f0-9-]{36}$/.test(v.device)
  )
    return json(
      { error: "Refresh the survey, review the notice and try again." },
      400,
    );
  const ip =
    process.env.PULSE_TRUST_PROXY === "true"
      ? req.headers.get("x-real-ip")
      : null;
  const bucket = sign(
    id + ":" + (ip || "shared") + ":" + Math.floor(Date.now() / 60000),
  );
  const [rate] = await db.$queryRaw<
    { hits: number }[]
  >`INSERT INTO intelligence.throttle VALUES(${bucket},1,now()+interval '2 minutes') ON CONFLICT(bucket) DO UPDATE SET hits=intelligence.throttle.hits+1 RETURNING hits`;
  if (rate.hits > (ip ? 6 : 100))
    return json({ error: "Please wait before trying again." }, 429);
  return db.$transaction(async (tx) => {
    const [s] = await tx.$queryRawUnsafe<Survey[]>(
      active + " FOR UPDATE OF s FOR SHARE OF p",
      id,
    );
    if (!s) return json({}, 404);
    const country = s.target.country || v.country,
      city = s.target.city || cityKey(typeof v.city === "string" ? v.city : "");
    if (
      !Object.hasOwn(countries, country) ||
      !city ||
      !validAnswers(s.questions, v.answers) ||
      !v.answers.some((x: string | string[]) => x.length)
    )
      return json({ error: "Check your location and required answers." }, 400);
    const [counts] = await tx.$queryRaw<
      { n: number }[]
    >`SELECT count(*)::int n FROM intelligence.response WHERE survey=${id}`;
    if (counts.n >= (s.target.limit || 100000))
      return json({ error: "This study has reached its response limit." }, 409);
    const receipt = randomBytes(32).toString("hex");
    const answers = v.answers.map((x: unknown, i: number) =>
      typeof x === "string" && x
        ? {
            ciphertext: seal(Buffer.from(x), JSON.stringify([id, i])).toString(
              "base64",
            ),
          }
        : x,
    );
    const saved =
      await tx.$executeRaw`INSERT INTO intelligence.response(survey,receipt,participant,answers,country,city,industry,version,synthetic)
 VALUES(${id},${hash(receipt)},${sign(id + ":" + v.device)},${JSON.stringify(answers)}::jsonb,${country},${city},${s.target.industry || "other"},1,current_database()='showwork_development') ON CONFLICT DO NOTHING`;
    if (!saved)
      return json(
        { error: "A response was already recorded on this browser." },
        409,
      );
    await tx.$executeRaw`INSERT INTO intelligence.audit(actor,action,reference) VALUES('anonymous','consumer.consent.v1',${id})`;
    return json({ receipt });
  });
}
