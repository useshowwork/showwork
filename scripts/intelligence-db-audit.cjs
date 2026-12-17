// Read catalog metadata only. Never log URLs, account records or credentials.
const fs = require("node:fs"),
  { createHash } = require("node:crypto"),
  { Client } = require("pg");
const hash = (s) => createHash("sha256").update(s).digest("hex");
const env = (file) => require("dotenv").parse(fs.readFileSync(file));
const dir = "prisma/migrations";
const names = fs
  .readdirSync(dir)
  .filter((n) => fs.existsSync(dir + "/" + n + "/migration.sql"))
  .sort();
const sql = (n) => fs.readFileSync(dir + "/" + n + "/migration.sql", "utf8");
const target = "20261024090000_calendar_internal_review";
const prod = env(".env.netlify.production");
if (
  !URL.canParse(prod.DIRECT_URL) ||
  !new URL(prod.DIRECT_URL).hostname.endsWith(".pooler.supabase.com") ||
  new URL(prod.DIRECT_URL).search
)
  throw Error("Expected direct Supabase pooler URL without overrides");
const key = (v) => {
  if (!URL.canParse(v)) return "placeholder";
  const u = new URL(v);
  return hash(u.hostname + "|" + u.username + "|" + u.pathname).slice(0, 16);
};
for (const f of [
  ".env",
  ".env.production",
  ".env.netlify.production",
  ".env.development.local",
])
  if (fs.existsSync(f)) {
    const config = env(f);
    console.log(
      f,
      ...["DATABASE_URL", "DIRECT_URL"].map((k) =>
        config[k] ? key(config[k]) : "unset",
      ),
    );
  }
const client = new Client({
  connectionString: prod.DIRECT_URL,
  ssl: {
    rejectUnauthorized: true,
    ca: fs.readFileSync("scripts/diagnostics/prod-ca-2021.crt"),
  },
  connectionTimeoutMillis: 8000,
});
(async () => {
  await client.connect();
  await client.query("BEGIN READ ONLY");
  await client.query("SET LOCAL statement_timeout='5s'");
  const query = async (q) => (await client.query(q)).rows;
  console.log(
    await query(
      "select current_database() db,current_setting('transaction_read_only') ro,current_setting('server_version') version",
    ),
  );
  const rows = await query(
    "select migration_name,checksum,started_at,finished_at,rolled_back_at,applied_steps_count from public._prisma_migrations order by started_at",
  );
  const finished = rows.filter((r) => r.finished_at && !r.rolled_back_at);
  const mismatch = finished.filter(
    (r) =>
      !names.includes(r.migration_name) ||
      r.checksum !== hash(sql(r.migration_name)),
  );
  console.log("finished", finished.length, "hash mismatches", mismatch.length);
  if (mismatch.length || rows.some((r) => !r.finished_at && !r.rolled_back_at))
    process.exitCode = 1;
  console.log(
    "records",
    rows.length,
    "local",
    names.length,
    "missing",
    names.filter(
      (n) =>
        !rows.some(
          (r) => r.migration_name === n && r.finished_at && !r.rolled_back_at,
        ),
    ),
  );
  for (const r of rows)
    if (
      !names.includes(r.migration_name) ||
      !r.finished_at ||
      r.rolled_back_at ||
      r.checksum !== hash(sql(r.migration_name)) ||
      r.migration_name.includes("intelligence") ||
      r.migration_name === target
    )
      console.log(r);
  console.log(await query("select source,enabled from intelligence.policy"));
  console.log(
    await query(
      "select count(*)::int tables, count(*) filter(where has_table_privilege('anon',oid,'SELECT') or has_table_privilege('authenticated',oid,'SELECT'))::int as external_read_grants from pg_class where relnamespace='intelligence'::regnamespace and relkind='r'",
    ),
  );
  console.log(
    await query(
      "select relname,n_live_tup,seq_scan,idx_scan from pg_stat_user_tables where schemaname='intelligence' order by relname",
    ),
  );
  console.log(
    await query(
      "select count(*)::int invalid_indexes from pg_index where indrelid in (select oid from pg_class where relnamespace='intelligence'::regnamespace) and not indisvalid",
    ),
  );
  console.log(
    await query(
      "select count(*)::int connections,count(*) filter(where state='active')::int active,current_setting('max_connections') as capacity from pg_stat_activity where datname=current_database()",
    ),
  );
  console.log(
    await query(
      "select kind,status,count(*) as jobs from intelligence.document group by kind,status",
    ),
  );
  console.log(
    await query(
      `select column_name,data_type,is_nullable,column_default from information_schema.columns where table_schema='public' and table_name='CalendarPost' and column_name like 'internalReview%'`,
    ),
  );
  const triggers = await query(
    `select tgname,tgenabled,pg_get_triggerdef(t.oid) def,p.proname,p.prosrc from pg_trigger t join pg_proc p on p.oid=t.tgfoid join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'calendar_post%review%'`,
  );
  for (const { prosrc, proname, ...t } of triggers) {
    const sources = names.filter(
      (n) =>
        n >= target &&
        ["CREATE FUNCTION ", "CREATE OR REPLACE FUNCTION "].some((prefix) =>
          sql(n).includes(prefix + proname + "("),
        ),
    );
    const body = sql(sources.at(-1))
      .split("FUNCTION " + proname + "(")[1]
      .split("$$")[1];
    const applied = sources
      .filter((n) => finished.some((r) => r.migration_name === n))
      .at(-1);
    const deployed = sql(applied)
      .split("FUNCTION " + proname + "(")[1]
      .split("$$")[1];
    const matchesApplied = deployed.trim() === prosrc.trim();
    if (!matchesApplied || t.tgenabled !== "O") process.exitCode = 1;
    console.log(t, {
      matchesApplied,
      matchesPendingTarget: body.trim() === prosrc.trim(),
    });
  }
  if (triggers.length !== 4) process.exitCode = 1;
  await client.query("ROLLBACK");
})()
  .catch((e) => {
    console.error(e.code, e.message.replace(/postgres[^ ]+/g, "[redacted]"));
    process.exitCode = 1;
  })
  .finally(() => client.end());
