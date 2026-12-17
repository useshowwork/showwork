// Restore only public DDL, never customer data into a private, disposable, socket-only cluster.
const {
  startOwnershipCluster,
} = require("../tests/helpers/ownership-cluster.cjs");
const { execFileSync } = require("node:child_process");
const dump = process.argv[2];
(async () => {
  const cluster = await startOwnershipCluster();
  try {
    const options = {
      env: { PATH: process.env.PATH, LC_ALL: "C" },
      stdio: ["ignore", "pipe", "pipe"],
    };
    const list = execFileSync("pg_restore", ["--list", dump], options)
      .toString()
      .split("\n");
    const entries = list.filter((line) =>
      /^\d+; \d+ \d+ (TABLE|TYPE|INDEX|(FK )?CONSTRAINT) public /.test(line),
    );
    const tables = entries.filter((line) =>
      line.includes(" TABLE public "),
    ).length;
    if (!tables) throw Error("No public tables");
    const manifest = cluster.socketDirectory + "/public.txt";
    require("fs").writeFileSync(manifest, entries.join("\n") + "\n", {
      mode: 0o600,
    });
    execFileSync(
      "pg_restore",
      [
        "--schema-only",
        "--no-owner",
        "--no-acl",
        "--single-transaction",
        "--exit-on-error",
        "--use-list",
        manifest,
        "--host",
        cluster.socketDirectory,
        "--port",
        "5432",
        "--username",
        "synthetic_owner",
        "--dbname",
        "postgres",
        dump,
      ],
      options,
    );
    const { rows } = await cluster.pool.query(
      "SELECT count(*)::int n FROM pg_tables WHERE schemaname='public'",
    );
    if (rows[0].n !== tables) throw Error("Table count mismatch");
    const checks = await cluster.pool.query(
      `select count(*) filter(where contype='f') as foreign_keys,count(*) filter(where not convalidated) as invalid from pg_constraint where connamespace='public'::regnamespace`,
    );
    console.log({ tables, ...checks.rows[0] });
    if (Number(checks.rows[0].invalid)) throw Error("Invalid constraints");
  } finally {
    await cluster.close();
  }
})().catch((e) => {
  console.error(e.stderr?.toString().split("\n")[0] || e.message);
  process.exitCode = 1;
});
