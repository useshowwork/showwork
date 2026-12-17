// Only add fictional Business Pulse studies to the pre-existing local demo.
const { Client } = require("pg");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { load } = require("../tests/helpers/load-typescript.cjs");
const { validSurvey, validAnswers } = load("lib/intelligence/pulse.ts");
const dir = path.join(os.homedir(), ".local/share/showwork-dev");
const studies = [
  [
    "Social discovery",
    "Which channel do you rely on most for discovery?",
    ["Instagram", "Facebook", "TikTok", "WhatsApp"],
  ],
  [
    "Consumer priorities",
    "What matters most to your customers when choosing a product?",
    ["Price", "Quality", "Convenience", "Trust"],
  ],
];
async function seed() {
  const stat = fs.lstatSync(dir);
  if (
    process.env.NODE_ENV === "production" ||
    !stat.isDirectory() ||
    stat.uid !== process.getuid() ||
    stat.mode & 63
  )
    throw Error("Unsafe target");
  const db = new Client({
    host: dir,
    port: 55439,
    user: "showwork_dev",
    database: "showwork_development",
    ssl: false,
  });
  await db.connect();
  try {
    await db.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
    const {
      rows: [check],
    } = await db.query(
      `SELECT current_database()='showwork_development' AND current_user='showwork_dev' AND inet_server_addr() IS NULL AND current_setting('data_directory')=$1
 AND EXISTS(SELECT FROM intelligence.policy WHERE source='pulse' AND enabled AND expires>now() AND evidence LIKE 'Synthetic demonstration only%') ok,
 (current_date-7)::text starts,(current_date+14)::text ends`,
      [path.join(dir, "data")],
    );
    if (!check.ok)
      throw Error("Requires private synthetic panel with active Pulse policy");
    for (const [index, [title, question, options]] of studies.entries()) {
      const id = "d0c0ffee-0000-4000-8000-00000000000" + (index + 2);
      const questions = [{ type: "Single choice", title: question, options }],
        target = { country: "", industry: "", city: "" };
      if (
        !validSurvey({
          title,
          questions,
          target,
          starts: check.starts,
          ends: check.ends,
        }) ||
        !options.every((x) => validAnswers(questions, [[x]]))
      )
        throw Error("Invalid fixture");
      const created = await db.query(
        "INSERT INTO intelligence.survey(id,title,questions,target,starts,ends,published) VALUES($1,$2,$3,$4,$5,$6,true) ON CONFLICT(id) DO NOTHING",
        [
          id,
          "[Synthetic] " + title,
          JSON.stringify(questions),
          target,
          check.starts,
          check.ends,
        ],
      );
      if (!created.rowCount) continue;
      const result = await db.query(
        `
 WITH panel AS (
 SELECT id,industry, row_number() OVER(PARTITION BY industry,country,city ORDER BY md5(id||$1)) AS n
 FROM intelligence.business WHERE verified AND joined<$3::date AND id ~ '^demo-panel-[0-9]+$' AND owner='demo-sw-'||split_part(id,'-',3) AND name LIKE '[Synthetic] %'
 )
 INSERT INTO intelligence.answer(survey,business,answers,commercial)
 SELECT $1,id,jsonb_build_array(jsonb_build_array(($2::text[])[1+((CASE WHEN n%20<7 THEN 0 WHEN n%20<12 THEN 1 WHEN n%20<16 THEN 2 ELSE 3 END + (industry::int+$4::int)%3)%4)])),false
 FROM panel WHERE n%6<>0`,
        [id, options, check.starts, index],
      );
      if (result.rowCount < 1000) throw Error("Incomplete synthetic panel");
      await db.query(
        "INSERT INTO intelligence.audit(actor,action,reference) VALUES('local-demo','seed.synthetic',$1)",
        [id],
      );
      console.log(title, result.rowCount);
    }
    await db.query("COMMIT");
  } finally {
    await db.end();
  }
}
seed().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
