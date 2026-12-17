const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const disabled = "postgresql://localhost:1/disabled";
const env = {
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: disabled,
  DIRECT_URL: disabled,
  PUBLISHING_DATABASE_URL: disabled,
  SHADOW_DATABASE_URL: disabled,
};
for (const key of Object.keys(env))
  if (
    /^(PGHOST|PGPORT|PGSERVICE|PGPASSWORD|POSTGRES_URL|SUPABASE_DB_URL)$/.test(
      key,
    )
  )
    delete env[key];
// Resolve test tools outside the application dependency tree. Missing tools must
// fail visibly instead of silently dropping browser or database coverage.
const path = require("node:path");
const tools = path.resolve(__dirname, "../tests/dependencies/node_modules");
const pglite = path.join(tools, "@electric-sql/pglite");
env.SHOWWORK_REVIEW_PGLITE_PATH ||= pglite;
env.INTELLIGENCE_TEST_PGLITE ||= env.SHOWWORK_REVIEW_PGLITE_PATH;
env.PGLITE_MODULE ||= env.SHOWWORK_REVIEW_PGLITE_PATH;
env.INTELLIGENCE_TEST_PLAYWRIGHT ||= path.join(tools, "playwright-core");
for (const dependency of [env.SHOWWORK_REVIEW_PGLITE_PATH, env.INTELLIGENCE_TEST_PGLITE,
  env.PGLITE_MODULE, env.INTELLIGENCE_TEST_PLAYWRIGHT]) {
  try { require.resolve(dependency); }
  catch { throw Error("Missing test dependency. Run npm ci --prefix tests/dependencies"); }
}
env.INTELLIGENCE_TEST_CHROME ||= [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
].find(file => fs.existsSync(file));
if (!env.INTELLIGENCE_TEST_CHROME)
  throw Error("Set INTELLIGENCE_TEST_CHROME to the installed Chrome or Chromium executable");
const tests = fs
  .readdirSync("tests")
  .filter((f) => /\.test\.[cm]js$/.test(f))
  .map((f) => "tests/" + f);
const result = spawnSync(
  process.execPath,
  ["--test", "--test-concurrency=3", ...tests],
  { env, stdio: "inherit" },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
