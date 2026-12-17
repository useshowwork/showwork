import { seal } from "@/lib/intelligence/jobs";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentCreator } from "@/lib/auth";
import { db } from "@/lib/db";
import { isSameRequestOrigin } from "@/lib/requestOrigin";
import { bind, businessFor } from "@/lib/intelligence/business";
import { profile } from "@/lib/intelligence/profile";
import { purposes, validAnswers, type Survey } from "@/lib/intelligence/pulse";
import type { Prisma } from "@prisma/client";
export const dynamic = "force-dynamic";
type Identity = {
  id: string;
  name: string;
  industry: string;
  country: string;
  city: string;
  participating: boolean;
};
const json = (v: unknown, status = 200) =>
  NextResponse.json(v, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
async function surveys(tx: Prisma.TransactionClient, b: string) {
  const items = await tx.$queryRaw<
    (Survey & { answered: boolean })[]
  >`SELECT s.id,title,questions,ends::text, EXISTS(SELECT FROM intelligence.answer WHERE survey=s.id AND business=x.id) answered
 FROM intelligence.survey s JOIN intelligence.business x ON x.id=${b}
 JOIN intelligence.policy p ON p.source='pulse' AND p.enabled AND p.expires>now()
 WHERE published AND coalesce(target->>'audience','business')='business'
 AND EXISTS(SELECT FROM intelligence.participation WHERE business=x.id AND purpose='pulse')
 AND current_date BETWEEN starts AND ends
 AND (target->>'industry'='' OR target->>'industry'=x.industry) AND (target->>'country'='' OR target->>'country'=x.country) AND (target->>'city'='' OR target->>'city'=x.city)
 ORDER BY ends LIMIT 20`;
  const [enabled] =
    (await tx.$queryRaw`SELECT 1 FROM intelligence.policy WHERE source='commercial' AND enabled AND expires>now()`) as unknown[];
  return items.map((x) => ({
    ...x,
    textEnabled: !!process.env.INTELLIGENCE_EXPORT_KEY,
    commercial:
      !!enabled &&
      !!process.env.INTELLIGENCE_EXPORT_KEY &&
      (process.env.INTELLIGENCE_COMMERCIAL_SURVEYS || "")
        .split(",")
        .includes(x.id),
  }));
}
export async function GET(req: NextRequest) {
  const actor = await getCurrentCreator();
  if (!actor || actor.isDeactivated) return json({}, 403);
  const calendar = req.nextUrl.searchParams.get("calendar");
  if (!calendar)
    return json(
      await db.$queryRaw`SELECT id,name,industry,country,city FROM intelligence.business WHERE owner=${actor.id} ORDER BY name LIMIT 500`,
    );
  const [b] = await db.$queryRaw<
    Identity[]
  >`SELECT b.id,name,industry,country,city,joined IS NOT NULL participating FROM intelligence.business b JOIN intelligence.binding l ON l.business=b.id JOIN "SocialCalendar" c ON c.id=l.calendar WHERE calendar=${calendar} AND b.owner=${actor.id} AND c."managerId"=b.owner`;
  const projects = b
    ? await db.$queryRaw`SELECT m.id,m.name,l.business IS NOT NULL linked FROM "ManagedProject" m LEFT JOIN intelligence.project l ON l.project=m.id WHERE m."creatorId"=${actor.id} AND (l.business IS NULL OR l.business=${b.id}) ORDER BY m."createdAt" DESC LIMIT 100`
    : [];
  return json({
    business: b,
    permissions: b
      ? await db.$queryRaw`SELECT purpose,granted,version FROM intelligence.participation WHERE business=${b.id}`
      : [],
    projects,
    surveys: b ? await surveys(db, b.id) : [],
  });
}
export async function POST(req: NextRequest) {
  const actor = await getCurrentCreator();
  if (!actor || actor.isDeactivated || !isSameRequestOrigin(req))
    return json({}, 403);
  const input = await req.json().catch(() => null);
  if (!input || typeof input.calendar !== "string") return json({}, 400);
  const { calendar, action } = input;
  return db.$transaction(async (tx) => {
    const [c] = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "SocialCalendar" WHERE id=${calendar} AND "managerId"=${actor.id} FOR UPDATE`;
    if (!c) return json({}, 403);
    const [linked] = await tx.$queryRaw<
      { id: string; owner: string }[]
    >`SELECT b.id,b.owner FROM intelligence.business b JOIN intelligence.binding l ON l.business=b.id WHERE calendar=${calendar} FOR UPDATE OF b`;
    if (linked && linked.owner !== actor.id) return json({}, 403);
    let id = linked?.id;
    if (action === "save") {
      const p = profile(input.profile),
        name = typeof input.name === "string" ? input.name.trim() : "";
      if (!p || !name || name.length > 160) return json({}, 400);
      if (!id) {
        id = await businessFor(tx, actor.id, name, p);
        if (!id) return json({}, 403);
        await bind(tx, calendar, id);
      } else {
        await tx.$executeRaw`UPDATE intelligence.business SET name=${name},industry=${p.industry},country=${p.country},city=${p.city},verified=false WHERE id=${id}`;
        await tx.$executeRaw`DELETE FROM intelligence.answer WHERE business=${id}`;
      }
    } else if (!id) return json({}, 404);
    else if (
      (action === "linkProject" || action === "unlinkProject") &&
      typeof input.project === "string"
    ) {
      if (action === "linkProject") {
        const count =
          await tx.$executeRaw`INSERT INTO intelligence.project(project,business) SELECT id,${id} FROM "ManagedProject" WHERE id=${input.project} AND "creatorId"=${actor.id} ON CONFLICT DO NOTHING`;
        if (!count) return json({}, 403);
      } else
        await tx.$executeRaw`DELETE FROM intelligence.project WHERE business=${id} AND project=${input.project}`;
    } else if (["permission", "join", "withdraw"].includes(action)) {
      if (
        action === "permission" &&
        (typeof input.purpose !== "string" ||
          !Object.hasOwn(purposes, input.purpose) ||
          typeof input.approved !== "boolean")
      )
        return json({}, 400);
      const approved =
        action === "join" || (action === "permission" && input.approved);
      for (const purpose of action === "withdraw"
        ? Object.keys(purposes)
        : [action === "join" ? "workflow" : input.purpose]) {
        if (approved) {
          await tx.$executeRaw`INSERT INTO intelligence.participation(business,purpose) VALUES(${id},${purpose}) ON CONFLICT DO NOTHING`;
          if (purpose === "workflow")
            await tx.$executeRaw`UPDATE intelligence.business SET joined=coalesce(joined,now()) WHERE id=${id}`;
        } else {
          await tx.$executeRaw`DELETE FROM intelligence.participation WHERE business=${id} AND purpose=${purpose}`;
          if (purpose === "workflow") {
            await tx.$executeRaw`UPDATE intelligence.business SET joined=NULL WHERE id=${id}`;
            await tx.$executeRaw`DELETE FROM intelligence.project WHERE business=${id}`;
            await tx.$executeRaw`DELETE FROM intelligence.event WHERE business=${id}`;
            await tx.$executeRaw`DELETE FROM intelligence.fact WHERE business=${id}`;
          }
          if (purpose === "pulse")
            await tx.$executeRaw`DELETE FROM intelligence.answer WHERE business=${id}`;
          if (purpose === "commercial")
            await tx.$executeRaw`UPDATE intelligence.answer SET commercial=false WHERE business=${id} AND commercial`;
          if (purpose === "consumer")
            await tx.$executeRaw`DELETE FROM intelligence.purchase WHERE business=${id}`;
          if (purpose === "social")
            await tx.$executeRaw`DELETE FROM intelligence.social_demo WHERE business=${id}`;
        }
        await tx.$executeRaw`INSERT INTO intelligence.receipt(business,actor,purpose,approved,version) VALUES(${id},${actor.id},${purpose},${approved},1)`;
      }
    } else if (action === "answer") {
      if (typeof input.survey !== "string") return json({}, 400);
      const [study] = await tx.$queryRaw<
        { cap: number }[]
      >`SELECT coalesce((target->>'limit')::int,100000) cap FROM intelligence.survey WHERE id=${input.survey} FOR UPDATE`;
      if (!study) return json({}, 404);
      const [count] = await tx.$queryRaw<
        { n: number }[]
      >`SELECT count(*)::int n FROM intelligence.answer WHERE survey=${input.survey}`;
      if (count.n >= study.cap) return json({}, 409);
      const s = (await surveys(tx, id)).find((x) => x.id === input.survey);
      if (!s || s.answered || !validAnswers(s.questions, input.answers))
        return json({}, 400);
      const protectedAnswers = input.answers.map(
        (v: string | string[], i: number) => {
          if (typeof v !== "string" || !v) return v;
          if (!process.env.INTELLIGENCE_EXPORT_KEY) return null;
          return {
            ciphertext: seal(
              Buffer.from(v),
              JSON.stringify(["pulse", id, s.id, i]),
            ).toString("base64"),
          };
        },
      );
      if (protectedAnswers.includes(null))
        return json(
          { error: "Text storage unavailable. Leave optional text empty." },
          400,
        );
      await tx.$executeRaw`INSERT INTO intelligence.answer(survey,business,answers,commercial) VALUES(${s.id},${id},${JSON.stringify(protectedAnswers)}::jsonb,${s.commercial && input.commercial === true} AND EXISTS(SELECT FROM intelligence.participation WHERE business=${id} AND purpose='commercial'))`;
    } else if (action === "removeAnswer" && typeof input.survey === "string") {
      await tx.$executeRaw`DELETE FROM intelligence.answer WHERE business=${id} AND survey=${input.survey}`;
    } else return json({}, 400);
    await tx.$executeRaw`INSERT INTO intelligence.audit(actor,action,reference) VALUES(${actor.id},${"business." + action},${id})`;
    return json({ ok: true });
  });
}
