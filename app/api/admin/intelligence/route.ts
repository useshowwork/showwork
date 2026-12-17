import {
  required,
  elevated,
  elevate,
  stepCookie,
  stepLifetime,
} from "@/lib/intelligence/stepUp";
import { health } from "@/lib/intelligence/sources";
import { external, eligibleSurvey } from "@/lib/intelligence/release";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isSameRequestOrigin } from "@/lib/requestOrigin";
import { getCurrentCreator } from "@/lib/auth";
import { rights } from "@/lib/intelligence/auth";
import { filter, type Capability } from "@/lib/intelligence/catalog";
import { overview, research, responseRates } from "@/lib/intelligence/query";
import {
  formats,
  report,
  render,
  type Report,
} from "@/lib/intelligence/render";
import { interpret } from "@/lib/intelligence/assistant";
import { validSurvey } from "@/lib/intelligence/pulse";
import { cityKey } from "@/lib/intelligence/profile";
import { hash, openFile, type Job } from "@/lib/intelligence/jobs";
const json = (data: unknown, status = 200) =>
  NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private,no-store" },
  });
const actions: Record<string, Capability> = {
  health: "operations",
  load: "view",
  query: "view",
  ask: "assistant",
  draft: "reports",
  template: "reports",
  preset: "view",
  queue: "export",
  download: "export",
  retry: "export",
  reject: "approve",
  approve: "approve",
  inspect: "approve",
  nominate: "export",
  release: "export",
  policy: "governance",
  verify: "governance",
  create: "surveys",
  publish: "surveys",
  settings: "settings",
};
export const maxDuration = 60;
export async function POST(req: NextRequest) {
  const actor = await getCurrentCreator();
  if (!actor || actor.isDeactivated || !isSameRequestOrigin(req))
    return json({}, 403);
  const roles = rights(actor.email);
  const body = await req.json().catch(() => null);
  const action = body?.action;
  if (required() && roles.includes("view")) {
    const session = req.cookies.get("spotlite_session")?.value || "";
    if (action === "unlock") {
      const value = await db.$transaction((tx) =>
        elevate(tx, actor, session, body.code),
      );
      if (!value) return json({}, 403);
      const r = json({ ok: true });
      r.cookies.set(stepCookie, value, {
        path: "/",
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        httpOnly: true,
        maxAge: stepLifetime,
      });
      return r;
    }
    if (!elevated(actor, session, req.cookies.get(stepCookie)?.value || ""))
      return json({ error: "Verification expired. Sign in again." }, 401);
  }

  if (
    typeof action !== "string" ||
    !roles.includes(actions[action]) ||
    !roles.includes("view")
  ) {
    if (typeof action === "string" && Object.hasOwn(actions, action))
      await db.$executeRaw`INSERT INTO intelligence.audit(actor,action) VALUES(${actor.id},${"denied." + action})`.catch(
        () => {},
      );
    return json({}, 403);
  }
  if (JSON.stringify(body).length > 30000) return json({}, 413);
  const id = typeof body.id === "string" ? body.id : "";
  const user = actor.id;
  const query = async (f: ReturnType<typeof filter>) =>
    db.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe("SET LOCAL statement_timeout='4s'");
        return research(tx, f);
      },
      { timeout: 6000 },
    );
  try {
    await db.$executeRaw`INSERT INTO intelligence.audit(actor,action,reference) VALUES(${user},${"request." + action},${id.slice(0, 64)})`;
    if (
      ["query", "queue", "download", "inspect", "nominate"].includes(action)
    ) {
      const [usage] = await db.$queryRaw<
        { n: number }[]
      >`SELECT count(*)::int n FROM intelligence.audit WHERE actor=${user} AND action IN ('request.query','request.queue','request.download','request.inspect','request.nominate') AND created>now()-interval '1 minute'`;
      if (usage.n > 45)
        return json(
          { error: "Please wait before requesting more results." },
          429,
        );
    }
    if (action === "health")
      return json({
        sources: await db.$transaction(async (tx) => {
          await tx.$executeRawUnsafe("SET LOCAL statement_timeout='3s'");
          return health(tx);
        }),
      });
    if (action === "load") {
      const documents =
        await db.$queryRaw`SELECT id,kind,config,status,created,actor,expires FROM intelligence.document WHERE (actor=${user} OR (${roles.includes("approve")} AND kind='commercial' AND status='pending')) AND (expires IS NULL OR expires>now()) ORDER BY created DESC LIMIT 80`;
      const policies =
        await db.$queryRaw`SELECT source,enabled,expires FROM intelligence.policy`;
      const rates = roles.includes("surveys")
        ? await db.$transaction(async (tx) => {
            await tx.$executeRawUnsafe("SET LOCAL statement_timeout=\'3s\'");
            return responseRates(tx);
          })
        : [];
      const surveys =
        await db.$queryRaw`SELECT id,title,target,starts::text,ends::text,published FROM intelligence.survey WHERE published OR ${roles.includes("surveys")} ORDER BY starts DESC LIMIT 100`;
      const audit = roles.includes("governance")
        ? await db.$queryRaw`SELECT action,actor,created FROM intelligence.audit ORDER BY id DESC LIMIT 50`
        : [];
      const businesses =
        roles.includes("operations") && roles.includes("governance")
          ? await db.$queryRaw`SELECT id,name,industry,country,city,verified,joined IS NOT NULL participating FROM intelligence.business ORDER BY verified,created DESC LIMIT 100 OFFSET ${Math.min(100000, Math.max(0, Number(body.page) || 0) * 100)}`
          : [];
      return json({
        documents,
        synthetic: process.env.NODE_ENV === "development" && (await db.$queryRaw<{demo:boolean}[]>`SELECT EXISTS(SELECT FROM intelligence.business WHERE id LIKE 'demo-panel-%') demo`)[0]?.demo,
        policies,
        surveys: (surveys as { id: string }[]).map((s) => ({
          ...s,
          commercial: eligibleSurvey(s.id),
          rate: rates.find((r) => r.id === s.id),
        })),
        audit,
        businesses,
        roles,
      });
    }
    if (action === "policy") {
      if (
        typeof body.source !== "string" || !["pulse", "workflow", "commercial", "social", "consumer"].includes(body.source) ||
        typeof body.enabled !== "boolean"
      )
        throw Error();
      const source = body.source;
      const permission = ("policy." + source) as Capability;
      const allowed = roles.includes(permission) && (!body.enabled || (
        (source!=="consumer" || (process.env.PULSE_SIGNING_KEY?.length||0)>=32) &&
        (source!=="social" || (!!process.env.INTELLIGENCE_SOCIAL_PROVIDERS && (await db.$queryRaw<unknown[]>`SELECT 1 FROM intelligence.rights WHERE ((metric='followers' AND provider IN ('INSTAGRAM','FACEBOOK','TIKTOK','LINKEDIN','X')) OR (provider IN ('INSTAGRAM','FACEBOOK') AND metric IN ('reach','views','engagement'))) AND purpose='benchmark' AND approved<=now() AND expires>now() AND provider=ANY(${process.env.INTELLIGENCE_SOCIAL_PROVIDERS.split(",")}::text[]) LIMIT 1`).length===1)) &&
        (process.env.INTELLIGENCE_APPROVED_SOURCES || "").split(",").map(s => s.trim()).includes(source) &&
        typeof body.evidence === "string" && body.evidence.trim().length >= 8 && body.evidence.length <= 500 &&
        typeof body.expires === "string" && Date.parse(body.expires) > Date.now() &&
        (source !== "commercial" || (!!process.env.INTELLIGENCE_COMMERCIAL_SURVEYS?.trim() &&
          Buffer.from(process.env.INTELLIGENCE_EXPORT_KEY || "", "base64").length === 32))
      ));
      const operation = (body.enabled ? "enable." : "suspend.") + source;
      if (!allowed) {
        await db.$executeRaw`INSERT INTO intelligence.audit(actor,action,reference) VALUES(${user},${"denied." + operation},${source})`;
        return json({error: "Source permission, eligible data, approval evidence and future expiry required."},403);
      }
      await db.$transaction(async tx => {
        const count = await tx.$executeRaw`UPDATE intelligence.policy SET enabled=${body.enabled},evidence=${body.enabled ? body.evidence.trim() : ""},expires=${body.enabled ? body.expires : null}::timestamptz WHERE source=${source}`;
        if (count !== 1) throw Error("Unknown source");
        await tx.$executeRaw`INSERT INTO intelligence.audit(actor,action,reference) VALUES(${user},${"policy." + operation},${body.enabled ? body.evidence.trim() : source})`;
      });
      return json({ ok: true });
    }
    if (action === "verify") {
      if (!roles.includes("operations") || typeof body.verified !== "boolean")
        return json({}, 403);
      await db.$executeRaw`UPDATE intelligence.business SET verified=${body.verified} WHERE id=${id}`;
      return json({ ok: true });
    }
    if (action === "settings") {
      if (
        !["line", "bar", "area", "donut", "heatmap", "scatter"].includes(
          body.chart,
        )
      )
        throw Error();
      await db.$executeRaw`INSERT INTO intelligence.document(actor,kind,config) VALUES(${user},'settings',${JSON.stringify({ chart: body.chart })}::jsonb)`;
      return json({ ok: true });
    }
    if (action === "create") {
      const s = body.survey;
      if (!s || !validSurvey(s)) throw Error();
      if(s.questions.some((q:{type:string})=>q.type==="Optional text") && Buffer.from(process.env.INTELLIGENCE_EXPORT_KEY||"","base64").length!==32) return json({error:"Configure encrypted text storage before using free text."},400);
      const questions = s.questions.map(({ title, type, options,required,when }: any) => ({
        required,when:when?{index:when.index,choice:when.choice}:undefined,
        title,
        type,
        options,
      }));
      const target = {
        audience:s.target.audience||"business",topic:s.target.topic||"Market research",limit:s.target.limit||100000,repeat:s.target.repeat||0,
        industry: s.target.industry,
        country: s.target.country,
        city: cityKey(s.target.city),
      };
      await db.$executeRaw`INSERT INTO intelligence.survey(title,target,questions,starts,ends) VALUES(${s.title},${JSON.stringify(target)}::jsonb,${JSON.stringify(questions)}::jsonb,${s.starts}::date,${s.ends}::date)`;
      return json({ ok: true });
    }
    if (action === "publish") {
      await db.$executeRaw`UPDATE intelligence.survey SET published=NOT published WHERE id=${id}`;
      return json({ ok: true });
    }
    if (["nominate", "release", "inspect", "approve"].includes(action)) {
      const result = await db.$transaction(
        async (tx) => {
          await tx.$executeRawUnsafe("SET LOCAL statement_timeout='4s'");
          return external(tx, user, id, action);
        },
        { timeout: 10000, isolationLevel: "RepeatableRead" },
      );
      if (!result)
        return json(
          {
            error:
              "Independent approval, eligible closed survey, sufficient sample and current permissions required.",
          },
          403,
        );
      if (Buffer.isBuffer(result))
        return new Response(new Uint8Array(result), {
          headers: {
            "Cache-Control": "no-store",
            "Content-Type": "application/pdf",
            "Content-Disposition": "attachment; filename=Showwork-Pulse.pdf",
          },
        });
      return json(result);
    }
    if (action === "reject") {
      await db.$executeRaw`UPDATE intelligence.document SET status='rejected',approved_by=${user} WHERE id=${id} AND kind='commercial' AND actor<>${user} AND status='pending'`;
      return json({ ok: true });
    }
    if (action === "download" || action === "retry") {
      const [job] = await db.$queryRaw<
        Job[]
      >`SELECT id,status,config,digest,artifact FROM intelligence.document WHERE id=${id} AND actor=${user} AND kind='internal' AND expires>now()`;
      if (!job) return json({}, 404);
      if (job.status === "revoked")
        return json({ error: "Release revoked." }, 409);
      const rows = await query(filter(job.config.filters));
      if (!rows.length || hash(rows) !== job.digest)
        return json(
          { error: "Coverage changed. Generate a fresh export." },
          409,
        );
      if (action === "retry") {
        await db.$executeRaw`UPDATE intelligence.document SET status='pending',artifact=NULL WHERE id=${id} AND status='failed'`;
        return json({ ok: true });
      }
      if (!["pending", "completed"].includes(job.status)) throw Error();
      try {
        const file = job.artifact
          ? openFile(job.artifact, id)
          : await render(job.config.format, job.config, rows);
        if (hash(await query(job.config.filters)) !== job.digest)
          return json({ error: "Release changed." }, 409);
        const updated =
          await db.$executeRaw`UPDATE intelligence.document SET status='completed' WHERE id=${id} AND status IN ('pending','completed') AND expires>now()`;
        if (!updated)
          return json({ error: "Release expired or revoked." }, 409);
        return new Response(new Uint8Array(file), {
          headers: {
            "Cache-Control": "no-store",
            "Content-Type": "application/octet-stream",
            "Content-Disposition":
              'attachment; filename="showwork-' +
              id +
              "." +
              job.config.format.toLowerCase() +
              '"',
            "X-Content-Type-Options": "nosniff",
          },
        });
      } catch {
        await db.$executeRaw`UPDATE intelligence.document SET status='failed' WHERE id=${id}`;
        throw Error();
      }
    }
    let f = filter(body.filters);
    if (action === "ask") {
      const [usage] = await db.$queryRaw<
        { n: number }[]
      >`SELECT count(*)::int n FROM intelligence.audit WHERE actor=${user} AND action='request.ask' AND created>now()-interval '1 minute'`;
      if (usage.n > 10)
        return json(
          { error: "Please wait before asking another question." },
          429,
        );
      const ai = await interpret(body.question, f);
      if (
        [ai.filters.metric, ...(ai.filters.additional || [])].some(k=>k==="pulse"||k==="consumer") &&
        !ai.filters.survey
      )
        return json(
          {
            error:
              "Choose a published Business Pulse survey before asking about consumer responses.",
          },
          400,
        );
      f = ai.filters;
      await db.$executeRaw`INSERT INTO intelligence.document(actor,kind,config) VALUES(${user},'usage',${JSON.stringify(ai)}::jsonb)`;
      return json({ rows: await query(f), ai });
    }
    if (action === "query")
      return json(
        await db.$transaction(
          async (tx) => {
            await tx.$executeRawUnsafe("SET LOCAL statement_timeout='4s'");
            return {
              rows: await research(tx, f),
              overview: body.overview ? await overview(tx, f) : [],
            };
          },
          { timeout: 9500, isolationLevel: "RepeatableRead" },
        ),
      );
    if (
      action === "queue" &&
      !roles.includes("reports") &&
      (body.report?.commentary ||
        body.report?.description ||
        body.report?.title !== "Showwork research brief")
    )
      return json({}, 403);
    const config = report(body.report, f);
    if (action === "queue") {
      if (body.scope !== "internal" || !formats.includes(body.format))
        return json({ error: "No commercial releases are approved." }, 403);
      const rows = await query(f);
      if (!rows.length) throw Error();
      if (rows.length > 200 && ["SVG", "PNG"].includes(body.format))
        return json(
          { error: "Limit image exports to 200 rows or choose PDF or Excel." },
          400,
        );
      const [item] = await db.$queryRaw<
        { id: string }[]
      >`INSERT INTO intelligence.document(actor,kind,config,status,digest,expires) VALUES(${user},'internal',${JSON.stringify({ ...config, format: body.format })}::jsonb,'pending',${hash(rows)},now()+interval '7 days') RETURNING id`;
      return json(item);
    }
    if (!["draft", "template", "preset"].includes(action)) throw Error();
    await db.$executeRaw`INSERT INTO intelligence.document(actor,kind,config) VALUES(${user},${action},${JSON.stringify(config)}::jsonb)`;
    return json({ ok: true });
  } catch (e) {
    await db.$executeRaw`INSERT INTO intelligence.audit(actor,action,reference) VALUES(${user},${"failed." + action},${id.slice(0, 64)})`.catch(
      () => {},
    );
    return json(
      {
        error:
          e instanceof Error && e.message === "restricted"
            ? "No approved metric for that question. Try content, approvals, feedback, AI, activity or survey trends."
            : "Request unavailable. Check fields, permissions and data availability.",
      },
      400,
    );
  }
}
