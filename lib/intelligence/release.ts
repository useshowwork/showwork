import type { Prisma } from "@prisma/client";
import type { Cell } from "./catalog";
import { defaults } from "./catalog";
import { hash, seal, openFile } from "./jobs";
import { render } from "./render";
// No general-purpose external query path. One frozen national breakdown
// per closed survey. Recheck consent and both policy gates on every read.
export function eligibleSurvey(id: string) {
  return (
    !!process.env.INTELLIGENCE_EXPORT_KEY &&
    !!id &&
    (process.env.INTELLIGENCE_COMMERCIAL_SURVEYS || "").split(",").includes(id)
  );
}
export async function releaseRows(tx: Prisma.TransactionClient, id: string) {
  if (!eligibleSurvey(id)) return null;
  const [survey] = await tx.$queryRaw<{ starts: string; ends: string }[]>`
 SELECT starts::text,ends::text FROM intelligence.survey s WHERE s.id=${id} AND coalesce(s.target->>'audience','business')='business' AND s.title NOT ILIKE '[synthetic]%' AND s.published AND s.ends<current_date
 AND s.starts>=current_date-89 AND s.target->>'city'='' AND s.target->>'industry'=''
 AND (SELECT count(*) FROM intelligence.policy WHERE source IN ('pulse','commercial') AND enabled AND expires>now() AND length(evidence)>=8)=2`;
  if (!survey) return null;
  const rows = await tx.$queryRaw<Cell[]>`
 WITH panel AS (
 SELECT b.owner,b.country,a.answers,s.questions FROM intelligence.answer a JOIN intelligence.business b ON b.id=a.business
 JOIN intelligence.survey s ON a.survey=s.id WHERE a.survey=${id} AND b.id NOT LIKE 'demo-%' AND b.verified AND a.commercial AND a.created>=s.starts AND a.created<s.ends+1),
 choices AS (
 SELECT country,owner,concat('Q',q.i,' · ',q.item->>'title',' · ',v.choice) label
 FROM panel CROSS JOIN LATERAL jsonb_array_elements(questions) WITH ORDINALITY q(item,i)
 CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(answers->(q.i::int-1))='array' THEN answers->(q.i::int-1) ELSE '[]'::jsonb END) v(choice)
 WHERE q.item->>'type'<>'Optional text'),
 numbered AS (SELECT *,count(*) OVER (PARTITION BY country,label,owner) n FROM choices)
 SELECT concat(country,' · ',label) label,(floor(count(*)/10)*10)::int value,(floor(count(*)/10)*10)::int sample,
 NULL::float8 median,NULL::float8 p75,${survey.ends}::text "asOf",'Consenting respondents · rounded down to tens' coverage
 FROM numbered m GROUP BY country,label HAVING count(*)>=100 AND max(n)*20<=count(*) AND
 (SELECT count(*) FROM panel p WHERE p.country=m.country)-count(*)>=100 ORDER BY 1 LIMIT 100`;
  return rows.length ? { survey, rows } : null;
}
export async function external(
  tx: Prisma.TransactionClient,
  user: string,
  id: string,
  action: string,
) {
  if (action === "nominate") {
    const result = await releaseRows(tx, id);
    if (!result) return null;
    const config = {
      title: "Showwork Business Pulse",
      description:
        "Survey period " + result.survey.starts + " to " + result.survey.ends,
      commentary: "",
      blocks: ["Comparison table"],
      format: "PDF",
      filters: {
        ...defaults(),
        by: "country" as const,
        from: result.survey.starts.slice(0, 7),
        to: result.survey.ends.slice(0, 7),
        metric: "pulse",
        survey: id,
      },
    };
    const file = await render("PDF", config, result.rows, true);
    const bytes = seal(file, id);
    await tx.$executeRaw`INSERT INTO intelligence.document(actor,kind,config,status,digest,artifact,expires) VALUES(${user},'commercial',${JSON.stringify(config)}::jsonb,'pending',${hash([result, hash(file)])},${bytes},now()+interval '7 days')`;
    return { ok: true };
  }
  const [item] = await tx.$queryRaw<
    {
      actor: string;
      survey: string;
      status: string;
      artifact: Uint8Array;
      digest: string;
      approved_by: string;
      inspected: boolean;
    }[]
  >`SELECT actor,(inspected_by=${user} AND inspected_at>now()-interval '1 hour') inspected,config->'filters'->>'survey' survey,status,artifact,digest,approved_by FROM intelligence.document WHERE id=${id} AND kind='commercial' AND expires>now() FOR UPDATE`;
  if (!item) return null;
  const download = action === "release";
  if (
    download
      ? item.actor !== user ||
        item.status !== "approved" ||
        !item.approved_by ||
        item.approved_by === user
      : item.status !== "pending" || item.actor === user
  )
    return null;
  const result = await releaseRows(tx, item.survey);
  if (!result) return null;
  const file = openFile(item.artifact, item.survey);
  if (hash([result, hash(file)]) !== item.digest) return null;
  if (download) return file;
  if (action === "inspect") {
    await tx.$executeRaw`UPDATE intelligence.document SET inspected_by=${user},inspected_at=now() WHERE id=${id}`;
    return result;
  }
  if (action !== "approve" || !item.inspected) return null;
  await tx.$executeRaw`UPDATE intelligence.document SET status='approved',approved_by=${user} WHERE id=${id}`;
  return { ok: true };
}
