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
    const { load } = require("../tests/helpers/load-typescript.cjs");
    const { programmes } = load("lib/intelligence/social.ts");
    const { validSurvey } = load("lib/intelligence/pulse.ts");
    await db.query(`CREATE TABLE IF NOT EXISTS intelligence.social_performance_demo(
     business text,provider text,month date,metric text,value integer NOT NULL CHECK(value>=0),
     PRIMARY KEY(business,provider,month,metric),
     FOREIGN KEY(business,provider,month) REFERENCES intelligence.social_demo ON DELETE CASCADE,
     CHECK(current_database()='showwork_development' AND business LIKE 'demo-panel-%'));
     INSERT INTO intelligence.social_performance_demo
     SELECT d.business,d.provider,d.month,k.metric,
     round((case k.metric when 'reach' then 2400 when 'views' then 4000 else 180 end) *
     (0.45+(abs(hashtext(d.business||d.provider||d.month::text||k.metric)::bigint)%1100)/1000.0)*
     (1+extract(month from d.month)*(case when b.industry='47' then .05 else .01 end))*
     (case when d.provider='Instagram' then 1.18 else 1 end))::int
     FROM intelligence.social_demo d JOIN intelligence.business b ON b.id=d.business
     CROSS JOIN unnest(ARRAY['reach','views','engagement']) k(metric)
     WHERE d.provider in ('Instagram','Facebook') ON CONFLICT DO NOTHING;
     INSERT INTO intelligence.fact(business,month,industry,country,city,kind,amount,observations,backfilled)
     SELECT business,month,industry,country,city,'published',greatest(1,floor(amount*0.7)),1,false
     FROM intelligence.fact WHERE kind='content' AND business LIKE 'demo-panel-%' ON CONFLICT DO NOTHING`);
    const day = (n) =>
      new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
    for (const [i, [name, audience, topic, , title, ...options]] of programmes
      .slice(0, 5)
      .entries()) {
      const id = "d0c0ffee-0000-4000-8000-00000000001" + i;
      const study = {
        title: "[Synthetic] " + name,
        questions: [{ title, type: "Single choice", options, required: true }],
        target: {
          industry: "",
          city: "",
          country: "",
          topic,
          audience,
          limit: 5000,
        },
        starts: day(-10),
        ends: day(30),
      };
      if (!validSurvey(study)) throw Error("Invalid fixture");
      const created = await db.query(
        "INSERT INTO intelligence.survey(id,title,questions,target,starts,ends,published) VALUES($1,$2,$3,$4,$5,$6,true) ON CONFLICT DO NOTHING",
        [
          id,
          study.title,
          JSON.stringify(study.questions),
          JSON.stringify(study.target),
          study.starts,
          study.ends,
        ],
      );
      if (!created.rowCount) continue;
      await db.query(
        `INSERT INTO intelligence.response(survey,receipt,participant,answers,country,city,industry,version,synthetic)
      SELECT $1,'demo-panel-'||$1||city||n,'fictional-'||city||n,
      jsonb_build_array(jsonb_build_array(($2::text[])[1+CASE WHEN n%10<3 THEN k%cardinality($2::text[]) ELSE (n/10)%cardinality($2::text[]) END])),
      country,city,'other',1,true FROM (VALUES('NG','lagos',0),('GH','accra',1),('KE','nairobi',2),('ZA','cape town',3)) l(country,city,k)
      CROSS JOIN generate_series(1,900)n`,
        [id, options],
      );
    }
    await db.query(
      "INSERT INTO intelligence.audit(actor,action,reference) VALUES('local-demo','seed.synthetic','Simulated social performance and fictional Pulse studies')",
    );
    await db.query("COMMIT");
    console.log("Synthetic studies and network metrics seeded");
  } finally {
    await db.end();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
