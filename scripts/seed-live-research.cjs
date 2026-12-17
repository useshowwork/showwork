const { Client } = require("pg"),
  fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const home = path.join(require("os").homedir(), ".local/share/showwork-dev");
async function main() {
  const st = fs.lstatSync(home);
  if (
    !st.isDirectory() ||
    st.uid !== process.getuid() ||
    st.mode & 63 ||
    process.env.NODE_ENV === "production"
  )
    throw Error("Refusing unsafe target");
  const db = new Client({
    host: home,
    port: 55439,
    user: "showwork_dev",
    database: "showwork_development",
    ssl: false,
  });
  const cfg = ".env.development.local",
    file = fs.readFileSync(cfg, "utf8"),
    env = require("dotenv").parse(file);
  const access = JSON.parse(env.INTELLIGENCE_ACCESS),
    [email] = Object.keys(access);
  if (
    Object.keys(access).length !== 1 ||
    env.DATABASE_URL !== require("./local-database.cjs").local.DATABASE_URL
  )
    throw Error("Local demo configuration required");
  await db.connect();
  try {
    await db.query("BEGIN");
    const {
      rows: [target],
    } = await db.query(
      `SELECT id FROM "Creator" WHERE email=$1 AND name='Local Research Admin' AND current_database()='showwork_development' AND current_setting('data_directory')=$2 AND inet_server_addr() IS NULL AND (SELECT count(*) FROM intelligence.business WHERE id LIKE 'demo-panel-%')>=1000 AND NOT EXISTS(SELECT FROM "SocialConnection")`,
      [email, path.join(home, "data")],
    );
    if (!target) throw Error("Isolated synthetic demo required");
    await db.query(
      `UPDATE "Creator" SET "contentWorkspacePlan"='GROWTH',"contentWorkspaceBillingStatus"='TRIAL',"contentWorkspaceTrialUsedAt"=now(),"contentWorkspaceTrialEndsAt"=now()+interval '30 days' WHERE id=$1 AND "contentWorkspaceBillingStatus"='PENDING_SETUP'`,
      [target.id],
    );
    await db.query(
      `INSERT INTO "SocialCalendar"(id,slug,"clientName","managerId","passwordHash","updatedAt") VALUES('demo-research','demo-research','[Synthetic] Cedar Studio',$1,'!',now()) ON CONFLICT DO NOTHING`,
      [target.id],
    );
    await db.query(
      `INSERT INTO intelligence.business(id,owner,name,industry,country,city,verified) VALUES('demo-owner',$1,'[Synthetic] Cedar Studio','73','NG','lagos',true) ON CONFLICT DO NOTHING`,
      [target.id],
    );
    await db.query(`
 INSERT INTO intelligence.binding VALUES('demo-research','demo-owner') ON CONFLICT DO NOTHING;
 UPDATE intelligence.policy SET enabled=true,expires=now()+interval '90 days',evidence='Local fictional records only v1' WHERE source IN ('social','consumer') AND NOT enabled;
 INSERT INTO intelligence.participation(business,purpose,granted) SELECT id,purpose,joined FROM intelligence.business CROSS JOIN unnest(ARRAY['social','benchmark','pulse']) purpose WHERE id LIKE 'demo-panel-%' AND joined IS NOT NULL ON CONFLICT DO NOTHING;
 INSERT INTO intelligence.social_demo
 SELECT b.id,p.platform,m::date,500+(abs(hashtext(b.id||p.platform)::bigint)%8000)+extract(month from m)::int*133
 FROM intelligence.business b CROSS JOIN unnest(ARRAY['Instagram','Facebook','TikTok','LinkedIn','X']) p(platform)
 CROSS JOIN generate_series(date_trunc('month',now())-interval '11 months',date_trunc('month',now()),interval '1 month') m
 WHERE b.id LIKE 'demo-panel-%' ON CONFLICT DO NOTHING;
 INSERT INTO intelligence.survey(id,title,questions,target,starts,ends,published) VALUES('d0c0ffee-0000-4000-8000-000000000004','[Synthetic] Consumer purchase intentions',
 '[{"title":"When do you intend to buy your next device?","type":"Single choice","options":["Within a month","Within six months","No plans"],"required":true}]',
 '{"audience":"public","topic":"Purchase intention","industry":"26","country":"","city":"","limit":10000}',current_date-60,current_date+30,true) ON CONFLICT DO NOTHING;
 INSERT INTO intelligence.response(survey,receipt,participant,answers,country,city,industry,version,created,synthetic)
 SELECT 'd0c0ffee-0000-4000-8000-000000000004','demo-panel-response-'||city||n,'fictional-'||city||n,
 jsonb_build_array(jsonb_build_array(CASE WHEN n%10<k THEN 'Within a month' WHEN n%10<7 THEN 'Within six months' ELSE 'No plans' END)),country,city,'26',1,now()-interval '1 day'*(n%41),true
 FROM (VALUES('NG','lagos',4),('GH','accra',3),('KE','nairobi',2),('ZA','cape town',5)) l(country,city,k) CROSS JOIN generate_series(1,750)n ON CONFLICT DO NOTHING;
 INSERT INTO intelligence.audit(actor,action,reference) VALUES('local-demo','seed.synthetic','Local social and public Pulse fixtures only');
 COMMIT;`);
    for (const p of ["surveys", "operations"])
      if (!access[email].includes(p)) access[email].push(p);
    let next = file.replace(
      /^INTELLIGENCE_ACCESS=.*$/m,
      "INTELLIGENCE_ACCESS='" + JSON.stringify(access) + "'",
    );
    for (const key of ["PULSE_SIGNING_KEY", "INTELLIGENCE_EXPORT_KEY"])
      if (!env[key])
        next +=
          "\n" + key + "=" + crypto.randomBytes(32).toString("base64") + "\n";
    fs.writeFileSync(cfg, next, { mode: 0o600 });
    console.log("Local demo ready");
  } finally {
    await db.end();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
