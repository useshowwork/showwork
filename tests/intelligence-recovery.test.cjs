const { test } = require("node:test");
const assert = require("node:assert/strict");
const { startOwnershipCluster } = require("./helpers/ownership-cluster.cjs");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
test("restore synthetic tenant and policy rows into a second empty cluster and enforce media guards", async () => {
  const source = await startOwnershipCluster();
  let restored;
  try {
    const dir = "prisma/migrations";
    const sql = (name) =>
      fs.readFileSync(dir + "/" + name + "/migration.sql", "utf8");
    const db = source.pool;
    await db.query(`CREATE TYPE "InternalReviewStatus" AS ENUM ('PENDING','APPROVED');
   CREATE TABLE "CalendarPost"(id text primary key,"postDate" timestamp,platform text,"postType" text,category text,caption text,hook text,script text,"contentIdea" text,cta text,hashtags text,"taggedAccounts" text,"linkUrl" text,"isAiDraft" boolean default false,"approvalStatus" text,"publishStatus" text,"instagramPublishStatus" text,"tikTokPublishStatus" text,"approvalNote" text,"reviewedAt" timestamp,"updatedAt" timestamp);
   CREATE TABLE "CalendarPostAsset"(id text primary key,"postId" text references "CalendarPost");
   CREATE TABLE "CalendarPostCustomField"(id text primary key,"postId" text references "CalendarPost");
   INSERT INTO "CalendarPost"(id,"approvalStatus") VALUES ('one','APPROVED'),('two','PENDING'),('three','PENDING');
   INSERT INTO "CalendarPostAsset" VALUES('a','one'),('b','two');
   CREATE SCHEMA intelligence;
   CREATE TABLE intelligence.policy(source text primary key,enabled boolean default false);
   INSERT INTO intelligence.policy(source) VALUES('workflow'),('pulse'),('commercial');`);
    await db.query(sql("20261024090000_calendar_internal_review"));
    await db.query(sql("202612160003_reconcile_review_guard"));
    await db.query(sql("202612160004_intelligence_source_gates"));
    const path = source.socketDirectory + "/synthetic.dump";
    const args = (c) => [
      "-h",
      c.socketDirectory,
      "-p",
      "5432",
      "-U",
      "synthetic_owner",
      "-d",
      "postgres",
    ];
    const options = { env: { PATH: process.env.PATH, LC_ALL: "C" } };
    execFileSync("pg_dump", [...args(source), "-Fc", "-f", path], options);
    restored = await startOwnershipCluster();
    execFileSync(
      "pg_restore",
      [
        ...args(restored),
        "--single-transaction",
        "--no-owner",
        "--no-acl",
        path,
      ],
      options,
    );
    const q = (s) => restored.pool.query(s);
    assert.equal(
      (await q("SELECT * FROM intelligence.policy WHERE NOT enabled")).rowCount,
      5,
    );
    await assert.rejects(
      q(`DELETE FROM "CalendarPostAsset" WHERE id='a'`),
      /APPROVED_CONTENT_LOCKED/,
    );
    await assert.rejects(
      q(`UPDATE "CalendarPostAsset" SET "postId"='one' WHERE id='b'`),
      /APPROVED_CONTENT_LOCKED/,
    );
    await assert.rejects(
      q(`UPDATE "CalendarPostAsset" SET "postId"='three' WHERE id='b'`),
      /POST_ASSET_REASSIGNMENT_NOT_ALLOWED/,
    );
    assert.deepEqual(
      (await q('SELECT "postId" FROM "CalendarPostAsset" ORDER BY id')).rows,
      [{ postId: "one" }, { postId: "two" }],
    );
  } finally {
    await restored?.close();
    await source.close();
  }
});
