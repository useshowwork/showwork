import type { Prisma } from "@prisma/client";
import { health } from "./sources";
export async function expireResearch(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`DELETE FROM intelligence.throttle WHERE expires<now()`;
  await tx.$executeRaw`DELETE FROM intelligence.response WHERE created<now()-interval '90 days'`;
  await tx.$executeRaw`DELETE FROM intelligence.purchase WHERE occurred<now()-interval '90 days'`;
  await tx.$executeRaw`DELETE FROM intelligence.health WHERE day<current_date-90`;
  await tx.$executeRaw`DELETE FROM intelligence.receipt WHERE created<now()-interval '24 months'`;
}
export async function collect(tx: Prisma.TransactionClient) {
  // Create only the current wave. Ended waves never accept further answers.
  await tx.$executeRaw`WITH eligible AS (
 SELECT s.*,current_date-((current_date-starts)%nullif((target->>'repeat')::int,0)) wave
 FROM intelligence.survey s JOIN intelligence.policy p ON p.source=CASE WHEN target->>'audience'='public' THEN 'consumer' ELSE 'pulse' END AND p.enabled AND p.expires>now()
 WHERE published AND starts<current_date AND (target->>'repeat')::int IN (7,30,90)
 ), due AS (
 SELECT *,gen_random_uuid()::text child FROM eligible e WHERE wave>starts AND wave+(ends-starts)>=current_date
 AND NOT EXISTS(SELECT FROM intelligence.campaign c WHERE c.parent=e.id AND c.starts=e.wave) ORDER BY id LIMIT 50
 ), inserted AS (
 INSERT INTO intelligence.survey(id,title,questions,target,starts,ends,published)
 SELECT child,left(title,135)||' · '||wave,questions,target-'repeat',wave,wave+(ends-starts),true FROM due RETURNING id)
 INSERT INTO intelligence.campaign(parent,starts,child) SELECT d.id,d.wave,child FROM due d JOIN inserted i ON i.id=d.child`;
  await tx.$executeRaw`INSERT INTO "WorkspaceNotification"("calendarId","eventKey",kind,actor,title,description)
 SELECT l.calendar,'pulse:'||s.id,'pulse','Showwork Pulse','Voluntary research invitation',left(s.title,150)||' · Open Research Participation in Channels.'
 FROM intelligence.survey s JOIN intelligence.policy p ON p.source='pulse' AND p.enabled AND p.expires>now()
 JOIN intelligence.participation g ON g.purpose='pulse' JOIN intelligence.business b ON b.id=g.business JOIN intelligence.binding l ON l.business=b.id
 WHERE s.published AND current_date BETWEEN starts AND ends AND coalesce(target->>'audience','business')='business'
 AND (target->>'industry'='' OR target->>'industry'=b.industry) AND (target->>'country'='' OR target->>'country'=b.country) AND (target->>'city'='' OR target->>'city'=b.city)
 AND NOT EXISTS(SELECT FROM "WorkspaceNotification" n WHERE n."calendarId"=l.calendar AND n."eventKey"='pulse:'||s.id)
 LIMIT 250 ON CONFLICT DO NOTHING`;
  // Record service health only. Never copy account IDs, grants per customer, payloads or private messages.
  const available = await tx.$queryRaw<
    {
      provider: string;
      followers: boolean;
      reach: boolean;
      views: boolean;
      engagement: boolean;
    }[]
  >`
 SELECT c.platform::text provider,bool_or(m.followers IS NOT NULL) followers,bool_or(m.reach IS NOT NULL) reach,bool_or(m.views IS NOT NULL) views,bool_or(m.engagement IS NOT NULL) engagement
 FROM "SocialAccountMetricSnapshot" m JOIN "SocialConnection" c ON m."socialConnectionId"=c.id
 WHERE c.status='CONNECTED' AND m."snapshotDate">=current_date-7 GROUP BY c.platform`;
  for (const h of await health(tx)) {
    const metrics = available.find((a) => a.provider === h.platform);
    await tx.$executeRaw`INSERT INTO intelligence.health VALUES(current_date,${h.platform},${h.state},${JSON.stringify(h.scopes)}::jsonb,${JSON.stringify(h.missing)}::jsonb,${h.sync}::timestamptz,${JSON.stringify(metrics || {})}::jsonb)
 ON CONFLICT(day,provider) DO UPDATE SET state=excluded.state,scopes=excluded.scopes,missing=excluded.missing,synced=excluded.synced,available=excluded.available`;
  }
}
