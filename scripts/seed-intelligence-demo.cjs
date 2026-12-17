// No URL, host or target overrides. Only the private development socket.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Client } = require("pg");
const home = path.join(os.homedir(), ".local/share/showwork-dev");
async function seed() {
  const stat = fs.lstatSync(home);
  if (
    process.env.NODE_ENV === "production" ||
    !stat.isDirectory() ||
    stat.uid !== process.getuid() ||
    stat.mode & 0o077
  )
    throw Error("Unsafe development target");
  const client = new Client({
    host: home,
    port: 55439,
    user: "showwork_dev",
    database: "showwork_development",
    ssl: false,
  });
  await client.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
    const result = await client.query(
      `SELECT current_database()='showwork_development'
      AND current_user='showwork_dev' AND inet_server_addr() IS NULL
      AND current_setting('data_directory')=$1 ok`,
      [path.join(home, "data")],
    );
    if (!result.rows[0].ok) throw Error("Refusing non-development database");
    await client.query(`
      SELECT pg_advisory_xact_lock(81946202);
      DO $$ BEGIN
        IF EXISTS(SELECT FROM intelligence.business) OR EXISTS(SELECT FROM intelligence.survey)
        OR EXISTS(SELECT FROM intelligence.policy WHERE enabled)
        THEN RAISE EXCEPTION 'Demo requires an empty research panel and disabled policies'; END IF;
      END $$;
      UPDATE intelligence.policy SET enabled=true, expires=now()+interval '180 days',
        evidence='Synthetic demonstration only · local fictional panel v1' WHERE source IN ('workflow','pulse');
      INSERT INTO intelligence.audit(actor,action,reference)
        SELECT 'local-demo','policy.enable',source||' · synthetic demonstration only' FROM intelligence.policy WHERE enabled;
      CREATE TEMP TABLE panel ON COMMIT DROP AS
      SELECT row_number() OVER (ORDER BY place,sector,j) n,place,sector,country,city,industry,
        date_trunc('month',now() AT TIME ZONE 'Africa/Lagos')::date anchor
      FROM (VALUES (1,'NG','lagos',102),(2,'NG','abuja',67),(3,'GH','accra',80),
        (4,'KE','nairobi',91),(5,'ZA','cape town',61),(6,'GB','london',73)) l(place,country,city,size)
      CROSS JOIN (VALUES (1,'47',18),(2,'62',12),(3,'10',8),(4,'73',2),(5,'85',0),(6,'86',-5)) s(sector,extra_code,extra)
      CROSS JOIN LATERAL (SELECT extra_code industry) code
      CROSS JOIN LATERAL generate_series(1,size+extra) j;
      INSERT INTO "Creator"(id,email,"passwordHash",name,"isDeactivated","emailVerified")
      SELECT 'demo-sw-'||n,'demo-sw-'||n||'@example.invalid','!','Synthetic owner '||n,true,false FROM panel;
      INSERT INTO intelligence.business(id,owner,name,industry,country,city,created,joined,verified)
      SELECT 'demo-panel-'||n,'demo-sw-'||n,
        '[Synthetic] '||(ARRAY['Juniper','Saffron','Harbour','Cedar','Cobalt','Copper','Kora','Orchid'])[1+n%8]||' '||
        (ARRAY['Mercantile','Systems','Foods','Studio','Academy','Health'])[sector]||' '||initcap(city)||' '||n,
        industry,country,city,anchor-interval '12 months',anchor-interval '11 months',true FROM panel;
      -- Synthetic monthly observations in the same units as the retention rollup.
      INSERT INTO intelligence.fact(business,month,industry,country,city,kind,amount,observations,backfilled)
      SELECT 'demo-panel-'||n,(anchor+(m-11)*interval '1 month')::date,industry,country,city,
        kind,amount,1,false FROM panel CROSS JOIN generate_series(0,11) m
      CROSS JOIN LATERAL (VALUES
        ('joined',1,m=0),
        ('content',4+(n*7+m*3)%14+12-sector*2+m/3,true),
        ('ai',1,n%100<48+m*3+sector),
        ('approval',5+sector*3+(n*17+m)%23-m/2,true),
        ('revision',1+(n+m)%5,n%5<>0),
        ('project',8+sector+(n+m)%24,true),
        ('task',1+(n*3+m)%9,true),
        ('late',1+(n+m)%3,n%4<>0),
        ('team',3+(n*7+m)%19,true)
      ) v(kind,amount,eligible)
      WHERE eligible AND (kind='joined' OR (n*37+m*11)%100 < 68+m*2+place+(ARRAY[0,3,1,-4,2,0,-2,3,0,-3,3,0])[m+1]);
      INSERT INTO intelligence.survey(id,title,questions,target,starts,ends,published)
      VALUES('d0c0ffee-0000-4000-8000-000000000001','[Synthetic] Growth priorities',
        '[{"type":"Single choice","title":"Top investment priority","options":["Hiring","Automation","New markets"]}]',
        '{"country":"","city":"","industry":""}',current_date-15,current_date+15,true);
      INSERT INTO intelligence.answer(survey,business,answers)
      SELECT 'd0c0ffee-0000-4000-8000-000000000001','demo-panel-'||n,
        jsonb_build_array(jsonb_build_array(CASE WHEN n%10<3 THEN 'Hiring' WHEN n%10<7 THEN 'Automation' ELSE 'New markets' END))
      FROM panel WHERE n%7<>0;
      INSERT INTO intelligence.audit(actor,action,reference) VALUES('local-demo','seed.synthetic','12 months · fictional panel v1');
    `);
    const counts =
      await client.query(`SELECT count(distinct business) businesses,count(distinct month) months,
      count(distinct industry) industries,count(distinct country) countries,count(distinct city) cities,count(*) facts
      FROM intelligence.fact WHERE business LIKE 'demo-panel-%'`);
    if (+counts.rows[0].businesses < 1000 || +counts.rows[0].months !== 12)
      throw Error("Incomplete panel");
    await client.query("COMMIT");
    console.log(counts.rows[0]);
  } finally {
    await client.end();
  }
}
seed().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
