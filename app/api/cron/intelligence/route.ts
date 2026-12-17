import { db } from "@/lib/db";
export const maxDuration = 60;
export async function POST(req: Request) {
  if (
    !process.env.CRON_SECRET ||
    req.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
  )
    return new Response(null, { status: 403 });
  const started = Date.now();
  try {
    const aggregated = await refresh();
    console.info("intelligence.refresh", {
      aggregated,
      elapsedMs: Date.now() - started,
    });
    return Response.json({ ok: true, aggregated });
  } catch {
    console.error("intelligence.refresh.failed", {
      elapsedMs: Date.now() - started,
    });
    return Response.json({ ok: false }, { status: 500 });
  }
}

async function refresh() {
  const aggregated = await db.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '15s'");
      const [lock] = await tx.$queryRaw<
        { ok: boolean }[]
      >`SELECT pg_try_advisory_xact_lock(81946202) ok`;
      if (!lock.ok) return false;
      const { expireResearch, collect } =
        await import("@/lib/intelligence/collection");
      await expireResearch(tx);
      if (process.env.INTELLIGENCE_COLLECTION_WORKER === "true")
        await collect(tx);
      await tx.$executeRaw`DELETE FROM intelligence.document WHERE expires<now() OR created<now()-interval '13 months'`;
      await tx.$executeRaw`DELETE FROM intelligence.audit WHERE created<now()-interval '12 months'`;
      await tx.$executeRaw`DELETE FROM intelligence.answer WHERE created<now()-interval '90 days'`;
      await tx.$executeRaw`DELETE FROM intelligence.fact WHERE month<date_trunc('month',now())-interval '12 months'`;
      // Resumable reconstruction of consent records only, never pre-enrolment activity.
      await tx.$executeRaw`INSERT INTO intelligence.event(business,kind,dedupe,occurred,industry,country,city,backfilled)
 SELECT b.id,'joined','joined:'||b.id,b.joined,b.industry,b.country,b.city,true FROM intelligence.business b
 JOIN intelligence.policy p ON p.source='workflow' AND p.enabled AND p.expires>now()
 WHERE b.joined>=now()-interval '90 days' AND b.verified AND NOT EXISTS(SELECT FROM intelligence.event e WHERE e.dedupe='joined:'||b.id)
 ORDER BY b.id LIMIT 500 ON CONFLICT DO NOTHING`;
      // Rebuild complete months only. Retire raw records after aggregation.
      await tx.$executeRaw`INSERT INTO intelligence.fact(business,month,industry,country,city,kind,amount,observations,backfilled)
 SELECT e.business,date_trunc('month',e.occurred AT TIME ZONE 'Africa/Lagos')::date,e.industry,e.country,e.city,e.kind,sum(e.value),count(*)::int,bool_or(e.backfilled)
 FROM intelligence.event e JOIN intelligence.business b ON b.id=e.business
 JOIN intelligence.policy p ON p.source=e.source AND p.enabled AND p.expires>now()
 WHERE b.verified AND e.occurred>=b.joined AND e.occurred>=(date_trunc('month',now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos')-interval '2 months'
 GROUP BY 1,2,3,4,5,6
 ON CONFLICT(business,month,kind,industry,country,city) DO UPDATE SET amount=excluded.amount,observations=excluded.observations,refreshed=now(),backfilled=excluded.backfilled WHERE intelligence.fact.amount<>excluded.amount OR intelligence.fact.observations<>excluded.observations`;
      await tx.$executeRaw`DELETE FROM intelligence.event WHERE occurred<now()-interval '92 days'`;
      return true;
    },
    { timeout: 45000, isolationLevel: "Serializable" },
  );
  if (process.env.INTELLIGENCE_EXPORT_KEY)
    await (await import("@/lib/intelligence/jobs")).processExport();
  return aggregated;
}
