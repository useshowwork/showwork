import { measures } from "./findings";
import { Prisma } from "@prisma/client";
import { countries, industries } from "./profile";
import {
  type Filters,
  type Cell,
  filter,
  permitted,
  socialMetrics,
} from "./catalog";
type Tx = Prisma.TransactionClient;
export async function research(tx: Tx, input: Filters): Promise<Cell[]> {
  const f = filter(input);
  const output: Cell[] = [];
  for (const metric of measures(f)) {
    const result = await comparison(tx, { ...f, metric, additional: [] });
    output.push(...result.map((row) => ({ ...row, metric })));
  }
  return output;
}
async function comparison(tx: Tx, f: Filters): Promise<Cell[]> {
  const rows = await cells(tx, f);
  if (!rows.length || !f.compare || f.by === "month") return rows;
  const first = new Date(f.from + "-01"),
    end = new Date(f.to + "-01");
  const months =
    1 +
    12 * (end.getUTCFullYear() - first.getUTCFullYear()) +
    end.getUTCMonth() -
    first.getUTCMonth();
  const earlier = (d: Date) =>
    new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - months, 1))
      .toISOString()
      .slice(0, 7);
  const from = earlier(first),
    to = earlier(end);
  const baseline = await cells(tx, { ...f, from, to, compare: false });
  return rows.map((row) => {
    const prior = baseline.find((x) => x.label === row.label);
    if (!prior)
      return { ...row, coverage: row.coverage + " · prior period unavailable" };
    const change = prior.value
      ? Number(((row.value / prior.value - 1) * 100).toFixed(1))
      : undefined;
    return {
      ...row,
      change,
      coverage:
        row.coverage +
        " · " +
        from +
        " to " +
        to +
        ": " +
        prior.value +
        " (n=" +
        prior.sample +
        ")" +
        (change === undefined ? "" : " · " + change + "%"),
    };
  });
}
async function cells(tx: Tx, input: Filters) {
  const f = filter(input),
    consumer = f.metric === "consumer",
    social = socialMetrics.includes(f.metric),
    purchase = f.metric === "purchases",
    pulse = f.metric === "pulse" || consumer,
    source =
      consumer || purchase
        ? "consumer"
        : social
          ? "social"
          : pulse
            ? "pulse"
            : "workflow";
  if (!permitted(source, f.metric, "cross-business")) throw Error("Denied");
  const counted = ["active", "ai", "joined", "pulse", "consumer"].includes(
    f.metric,
  );
  const clauses = (["industry", "country", "city"] as const)
    .filter((k) => f[k].length)
    .map((k) => Prisma.sql`AND d.${Prisma.raw(k)} IN (${Prisma.join(f[k])})`);
  // Only statically enumerated identifiers can enter the snapshot query.
  const snapshotMetric =
    f.metric === "observedReach"
      ? "reach"
      : f.metric === "observedViews"
        ? "views"
        : f.metric === "observedInteractions"
          ? "engagement"
          : "followers";
  const observation =
    f.metric === "observedReach"
      ? Prisma.sql`m.reach`
      : f.metric === "observedViews"
        ? Prisma.sql`m.views`
        : f.metric === "observedInteractions"
          ? Prisma.sql`m.engagement`
          : Prisma.sql`m.followers`;
  const demoPerformance =
    social &&
    f.metric !== "followers" &&
    process.env.NODE_ENV === "development" &&
    (
      await tx.$queryRaw<
        { present: boolean }[]
      >`SELECT current_database()='showwork_development' AND to_regclass('intelligence.social_performance_demo') IS NOT NULL present`
    )[0]?.present;
  const fixture = demoPerformance
    ? Prisma.sql`SELECT business,month,provider,value AS followers FROM intelligence.social_performance_demo WHERE metric=${snapshotMetric}`
    : Prisma.sql`SELECT business,month,provider,followers FROM intelligence.social_demo WHERE ${f.metric === "followers"}`;
  const base = consumer
    ? Prisma.sql`
 SELECT a.receipt business,a.industry,a.country,a.city,date_trunc('month',a.created AT TIME ZONE 'Africa/Lagos')::date AS month,
 1 amount,1 observations,false backfilled,a.created refreshed,
 concat(s.title,' / Q',q.i,' ',q.item->>'title',' / ',v.choice) answer
 FROM intelligence.response a JOIN intelligence.survey s ON s.id=a.survey
 CROSS JOIN LATERAL jsonb_array_elements(s.questions) WITH ORDINALITY q(item,i)
 CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(a.answers->(q.i::int-1))='array' THEN a.answers->(q.i::int-1) ELSE '[]'::jsonb END) v(choice)
 WHERE s.id=${f.survey} AND s.published AND s.target->>'audience'='public' AND q.item->>'type'<>'Optional text'
 AND a.created>=now()-interval '90 days' AND a.version=1 AND (NOT a.synthetic OR current_database()='showwork_development')`
    : social
      ? Prisma.sql`
 SELECT business,industry,country,city,month,avg(followers)::numeric amount,1 observations,false backfilled,max(updated) refreshed,provider answer FROM (
 SELECT DISTINCT ON (c.id,date_trunc('month',m."snapshotDate"::timestamp)) b.id business,b.industry,b.country,b.city,date_trunc('month',m."snapshotDate"::timestamp)::date AS month,${observation} AS followers,m."createdAt" AT TIME ZONE 'UTC' updated,c.platform::text provider
 FROM "SocialAccountMetricSnapshot" m JOIN "SocialConnection" c ON c.id=m."socialConnectionId"
 JOIN intelligence.binding l ON l.calendar=c."calendarId" JOIN intelligence.business b ON b.id=l.business
 JOIN intelligence.participation g ON g.business=b.id AND g.purpose='social'
 JOIN intelligence.participation z ON z.business=b.id AND z.purpose='benchmark'
 JOIN intelligence.rights r ON r.provider=c.platform::text AND r.metric=${snapshotMetric} AND r.purpose='benchmark' AND r.approved<=now() AND r.expires>now()
 JOIN "SocialCalendar" sc ON sc.id=c."calendarId" AND sc."managerId"=b.owner
 CROSS JOIN LATERAL (SELECT regexp_split_to_array(c."tokenScopes",'[,[:space:]]+') granted_scopes) auth
 WHERE length(trim(c."accessToken"))>0 AND c."lastSyncError" IS NULL
 AND CASE c.platform::text
 WHEN 'INSTAGRAM' THEN granted_scopes && ARRAY['instagram_manage_insights','instagram_business_manage_insights']
 WHEN 'FACEBOOK' THEN granted_scopes @> ARRAY['pages_read_engagement','read_insights']
 WHEN 'TIKTOK' THEN granted_scopes @> ARRAY['user.info.stats']
 WHEN 'LINKEDIN' THEN granted_scopes @> ARRAY['r_member_profileAnalytics']
 WHEN 'X' THEN granted_scopes @> ARRAY['users.read']
 ELSE false END
 AND c.status='CONNECTED'  AND c.platform::text IN ('FACEBOOK','INSTAGRAM','TIKTOK','LINKEDIN','X') AND ${observation}>=0 AND ${observation}<'Infinity'::float AND (${f.metric === "followers"} OR c.platform::text IN ('INSTAGRAM','FACEBOOK'))
 AND m."snapshotDate">=greatest(g.granted,z.granted,r.approved,c."connectedAt" AT TIME ZONE 'UTC')::date+1
 AND m."snapshotDate" BETWEEN current_date-365 AND current_date AND (c."accessTokenExpiresAt" IS NULL OR c."accessTokenExpiresAt">now())
 AND r.provider=ANY(${(process.env.INTELLIGENCE_SOCIAL_PROVIDERS || "").split(",")}::text[])
 ORDER BY c.id,date_trunc('month',m."snapshotDate"::timestamp),m."snapshotDate" DESC
 ) live GROUP BY business,industry,country,city,month,provider
 UNION ALL SELECT b.id,b.industry,b.country,b.city,d.month,d.followers,1,false,b.created,d.provider
 FROM (${fixture}) d JOIN intelligence.business b ON b.id=d.business
 JOIN intelligence.participation g ON g.business=b.id AND g.purpose='social'
 JOIN intelligence.participation z ON z.business=b.id AND z.purpose='benchmark'
 WHERE current_database()='showwork_development' AND ${process.env.NODE_ENV === "development"} AND d.month>=greatest(g.granted,z.granted)::date`
      : purchase
        ? Prisma.sql`SELECT b.id business,b.industry,b.country,b.city,date_trunc('month',p.occurred AT TIME ZONE 'Africa/Lagos')::date AS month,1 amount,1 observations,false backfilled,p.created refreshed,'' answer
 FROM intelligence.purchase p JOIN intelligence.business b ON b.id=p.business
 JOIN intelligence.participation g ON g.business=b.id AND g.purpose='consumer'
 JOIN intelligence.rights r ON r.provider=p.provider AND r.metric='purchase' AND r.purpose='benchmark' AND r.approved<=now() AND r.expires>now()
 WHERE p.occurred>=greatest(r.approved,g.granted,now()-interval '90 days')`
        : f.metric === "benchmark"
          ? Prisma.sql`SELECT f.*,'' answer FROM intelligence.fact f JOIN intelligence.participation g ON g.business=f.business AND g.purpose='benchmark' WHERE f.kind='content' AND f.month>=g.granted::date`
          : pulse
            ? Prisma.sql`
 SELECT b.id business,b.industry,b.country,b.city,date_trunc('month',a.created AT TIME ZONE 'Africa/Lagos')::date AS month,
 1 amount,1 observations,false backfilled,a.created refreshed,
 concat(s.title,' / Q',q.i,' ',q.item->>'title',' / ',v.choice) answer
 FROM intelligence.answer a JOIN intelligence.business b ON b.id=a.business JOIN intelligence.survey s ON s.id=a.survey
 CROSS JOIN LATERAL jsonb_array_elements(s.questions) WITH ORDINALITY q(item,i)
 CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(a.answers->(q.i::int-1))='array' THEN a.answers->(q.i::int-1) ELSE '[]'::jsonb END) v(choice)
 WHERE s.id=${f.survey} AND s.published AND coalesce(s.target->>'audience','business')='business' AND q.item->>'type'<>'Optional text' AND a.created>=now()-interval '90 days'`
            : Prisma.sql`SELECT *,'' answer FROM intelligence.fact WHERE ${f.metric === "active" ? Prisma.sql`kind IN ('content','ai','approval','revision','team','project','task','late','published')` : Prisma.sql`kind=${f.metric}`}`;
  // Refuse small intersections inside multi-select unions, even if their
  // combined count would clear the disclosure floor.
  const cuts = (["industry", "country", "city"] as const)
    .filter((k) => f[k].length > 1)
    .map((k) => Prisma.sql`d.${Prisma.raw(k)}`);
  const rows = await tx.$queryRaw<(Cell & { answer: string })[]>(Prisma.sql`
 WITH data AS (${base}), subset AS (
 SELECT b.owner,b.id,d.answer,d.amount,d.observations,d.refreshed,d.backfilled,d.month,${cuts.length ? Prisma.sql`jsonb_build_array(${Prisma.join(cuts)})` : Prisma.sql`NULL::jsonb`} cut,${f.by === "month" ? Prisma.sql`to_char(d.month,'YYYY-MM')` : f.by === "city" ? Prisma.sql`concat(d.city,', ',d.country)` : Prisma.sql`d.${Prisma.raw(f.by)}`} label
 FROM data d ${consumer ? Prisma.sql`CROSS JOIN LATERAL (SELECT d.business id,d.business owner,true verified) b` : Prisma.sql`JOIN intelligence.business b ON b.id=d.business`} JOIN intelligence.policy p ON p.source=${source} AND p.enabled AND p.expires>now()
 WHERE b.verified AND (current_database()='showwork_development' OR b.id NOT LIKE 'demo-%') AND ${pulse || social || purchase ? Prisma.sql`true` : Prisma.sql`b.joined IS NOT NULL`}
 AND d.month BETWEEN ${f.from + "-01"}::date AND ${f.to + "-01"}::date ${clauses.length ? Prisma.join(clauses, " ") : Prisma.empty}
 ), unsafe AS MATERIALIZED (SELECT label,answer FROM subset GROUP BY label,answer,cut,month HAVING count(DISTINCT id)<30 OR count(DISTINCT owner)<10),
 unit AS (SELECT owner,id,answer,label,
 ${counted ? Prisma.sql`1::numeric` : ["approval", "project", "task", ...socialMetrics].includes(f.metric) ? Prisma.sql`sum(amount)/sum(observations)` : Prisma.sql`sum(amount)`} v,
 max(refreshed) updated,bool_or(backfilled) backfilled
 FROM subset GROUP BY 1,2,3,4), totals AS (SELECT label,count(DISTINCT id) panel FROM unit GROUP BY label), shares AS (
 SELECT *,count(*) OVER w owner_n,sum(v) OVER w owner_v FROM unit WINDOW w AS (PARTITION BY label,answer,owner))
 SELECT label,answer,count(*)::int sample,round(${counted ? Prisma.sql`count(*)::numeric` : Prisma.sql`avg(v)`},2)::float8 value,
 ${counted ? Prisma.sql`NULL::float8 p25,NULL::float8 p90,NULL::float8 median,NULL::float8 p75` : Prisma.sql`round((percentile_cont(.25) within group(order by v))::numeric,2)::float8 p25,round((percentile_cont(.90) within group(order by v))::numeric,2)::float8 p90,round((percentile_cont(.5) within group(order by v))::numeric,2)::float8 median,round((percentile_cont(.75) within group(order by v))::numeric,2)::float8 p75`},
 to_char(max(updated) AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI') "asOf",
 CASE WHEN bool_or(id LIKE 'demo-panel-%') THEN 'Synthetic demo data' WHEN bool_or(backfilled) THEN 'Includes enrolment backfill' ELSE 'Observed contributors' END coverage
 FROM shares JOIN totals USING(label)
 WHERE (shares.label,shares.answer) NOT IN (SELECT label,answer FROM unsafe)
 GROUP BY label,answer,panel HAVING count(*)>=30 AND (${!pulse} OR panel-count(*)>=30) AND count(DISTINCT owner)>=10 AND max(owner_n)*10<=count(*) AND max(owner_v)*10<=sum(v)
 ORDER BY label,answer LIMIT 200`);
  return rows.map(({ answer, ...r }) => ({
    ...r,
    label: [
      f.by === "industry"
        ? industries[r.label]
        : f.by === "country"
          ? countries[r.label]
          : r.label,
      answer,
    ]
      .filter(Boolean)
      .join(" · "),
  }));
}

// The denominator is the verified, enrolled panel. Never count workspaces
// as businesses or silently include firms lacking a research grant.
export async function overview(tx: Tx, input: Filters) {
  const f = filter(input);
  if (
    measures(f).some((x) =>
      ["consumer", ...socialMetrics, "purchases", "pulse"].includes(x),
    ) ||
    f.additional?.includes("pulse") ||
    [f.country, f.industry, f.city].some((a) => a.length > 1)
  )
    return [];
  const rows = await tx.$queryRaw<
    { label: string; value: number; n: number }[]
  >`
 WITH dates AS (SELECT ${f.from + "-01"}::date lo,${f.to + "-01"}::date+interval '1 month' hi),
 panel AS (
 SELECT b.id,b.owner,b.industry,b.country,b.city,b.joined,
 date_trunc('month',b.joined AT TIME ZONE 'Africa/Lagos') first_month,lo,hi
 FROM intelligence.business b JOIN intelligence.policy p ON p.source='workflow' AND p.enabled AND p.expires>now()
 CROSS JOIN dates WHERE b.verified AND (current_database()='showwork_development' OR b.id NOT LIKE 'demo-%') AND b.joined AT TIME ZONE 'Africa/Lagos'<hi
 AND (cardinality(${f.industry}::text[])=0 OR b.industry=ANY(${f.industry}::text[]))
 AND (cardinality(${f.country}::text[])=0 OR b.country=ANY(${f.country}::text[]))
 AND (cardinality(${f.city}::text[])=0 OR b.city=ANY(${f.city}::text[]))
 ), activity AS (
 SELECT p.*,a.active,a.ai,a.retained FROM panel p CROSS JOIN LATERAL (
 SELECT bool_or(kind IN ('content','ai','approval','revision','team','project','task','late','published')) active,bool_or(kind='ai') ai,
 bool_or(kind IN ('content','ai','approval','revision','team','project','task','late','published') AND month=p.first_month+interval '1 month') retained
 FROM intelligence.fact WHERE business=p.id AND month>=lo AND month<hi) a
 ), measures AS (
 SELECT owner,id,label,v FROM activity CROSS JOIN LATERAL (VALUES
 ('Classified participants',id),('Represented industries',industry),('Countries',country),('Cities',country||city),
 ('New enrolments',CASE WHEN first_month>=lo THEN id END),
 ('Active participants',CASE WHEN active THEN id END),
 ('AI adopters',CASE WHEN ai THEN id END),
 ('Active month after joining',CASE WHEN retained AND first_month>=lo AND first_month+interval '2 months'<=least(hi,now() AT TIME ZONE 'Africa/Lagos') THEN id END)
 ) m(label,v) WHERE v IS NOT NULL), shares AS (
 SELECT *,count(*) OVER (PARTITION BY label,owner) owner_n FROM measures)
 SELECT label,count(DISTINCT v)::int value,count(*)::int n FROM shares
 GROUP BY label HAVING count(*)>=30 AND max(owner_n)*10<=count(*) ORDER BY label`;
  return rows;
}

// This denominator includes only verified members of the opt-in research
// panel. Responding to a survey does not enrol a business into that panel.
export async function responseRates(tx: Tx) {
  return tx.$queryRaw<
    { id: string; eligible: number; responses: number; percent: number }[]
  >`
 WITH eligible AS (
 SELECT s.id,b.owner,a.business IS NOT NULL responded
 FROM (SELECT * FROM intelligence.survey WHERE published AND coalesce(target->>'audience','business')='business' AND starts<=current_date AND starts>=current_date-89 ORDER BY starts DESC LIMIT 25) s
 JOIN intelligence.policy p ON p.source='pulse' AND p.enabled AND p.expires>now()
 JOIN intelligence.policy w ON w.source='workflow' AND w.enabled AND w.expires>now()
 JOIN intelligence.business b ON b.verified AND (current_database()='showwork_development' OR b.id NOT LIKE 'demo-%') AND b.joined<s.starts
 AND (s.target->>'industry'='' OR s.target->>'industry'=b.industry)
 AND (s.target->>'country'='' OR s.target->>'country'=b.country)
 AND (s.target->>'city'='' OR s.target->>'city'=b.city)
 LEFT JOIN intelligence.answer a ON a.business=b.id AND a.survey=s.id
 ), counted AS (SELECT *,count(*) OVER(PARTITION BY id,owner,responded) owner_n FROM eligible)
 SELECT id,count(*)::int eligible,count(*) FILTER(WHERE responded)::int responses,
 round(100*avg(responded::int),1)::float8 percent FROM counted GROUP BY id
 HAVING least(count(*) FILTER(WHERE responded),count(*) FILTER(WHERE NOT responded))>=greatest(30,max(owner_n)*10)`;
}
