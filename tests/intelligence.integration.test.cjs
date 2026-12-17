const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { load } = require("./helpers/load-typescript.cjs");
const { Prisma } = require("@prisma/client");
test(
  "isolated migration, tenant isolation, consent, snapshot replay, thresholds and erasure",
  { skip: !process.env.INTELLIGENCE_TEST_PGLITE },
  async () => {
    const { PGlite } = require(process.env.INTELLIGENCE_TEST_PGLITE),
      pg = new PGlite();
    try {
      const base = require("node:child_process").execFileSync(
        "node_modules/.bin/prisma",
        [
          "migrate",
          "diff",
          "--from-empty",
          "--to-schema-datamodel",
          "prisma/schema.prisma",
          "--script",
        ],
        { encoding: "utf8" },
      );
      await pg.exec(base);
      await pg.exec(
        require("node:fs").readFileSync(
          "prisma/migrations/202612160001_showwork_intelligence/migration.sql",
          "utf8",
        ),
      );
      await pg.exec(
        require("node:fs").readFileSync(
          "prisma/migrations/202612160002_intelligence_controls/migration.sql",
          "utf8",
        ),
      );
      for (const migration of [
        "202612160004_intelligence_source_gates",
        "202612170001_live_research",
      ])
        await pg.exec(
          require("node:fs").readFileSync(
            "prisma/migrations/" + migration + "/migration.sql",
            "utf8",
          ),
        );
      let connection = pg;
      const tx = {
        $queryRaw: async function (s, ...v) {
          const q = s.text ? s : Prisma.sql(s, ...v);
          return (await connection.query(q.text, q.values)).rows;
        },
        $executeRaw: async (s, ...v) => {
          const q = Prisma.sql(s, ...v);
          return (await connection.query(q.text, q.values)).affectedRows;
        },
        $executeRawUnsafe: (s) => connection.exec(s),
        $transaction: (fn) =>
          pg.transaction(async (client) => {
            connection = client;
            try {
              return await fn(tx);
            } finally {
              connection = pg;
            }
          }),
      };
      await pg.exec(`
 INSERT INTO "Creator"(id,email,"passwordHash") SELECT 'u'||i,i||'@sample.test','-' FROM generate_series(1,31)i;
 INSERT INTO "SocialCalendar"(id,slug,"clientName","passwordHash","updatedAt","managerId") SELECT id,id,'Sample','-',now(),id FROM "Creator";
 INSERT INTO intelligence.business(id,owner,name,industry,country,city,verified,joined) SELECT id,id,'Sample','62','NG','lagos',true,now()-interval '1 day' FROM "Creator";
 INSERT INTO intelligence.binding SELECT id,id FROM "Creator";
 INSERT INTO "CalendarPost"(id,"calendarId","postDate",platform,"updatedAt") SELECT 'pre'||id,id,now(),'INSTAGRAM',now() FROM "Creator";`);
      const one = async (sql) => (await pg.query(sql)).rows[0];
      assert.equal(
        (await one("select count(*) n from intelligence.event")).n,
        0,
      );
      const { businessFor } = load("lib/intelligence/business.ts");
      assert.equal(
        await businessFor(tx, "u2", "Sample", {
          businessId: "u1",
          industry: "62",
          country: "NG",
          city: "lagos",
        }),
        undefined,
      );
      await pg.exec(`UPDATE intelligence.policy SET enabled=true,expires=now()+interval '1 day';
 INSERT INTO "CalendarPost"(id,"calendarId","postDate",platform,"updatedAt") SELECT id,id,now(),'INSTAGRAM',now() FROM "Creator";
 INSERT INTO "ManagedProject"(id,"creatorId",name,"createdAt","updatedAt") SELECT id,id,'Demo',now()-interval '12 hours',now() FROM "Creator";
 INSERT INTO intelligence.project SELECT id,id,now() FROM "Creator";
 UPDATE "ManagedProject" SET status='COMPLETED';
 INSERT INTO "CalendarPostAiGeneration"(id,"postId","generationNumber","postDate",platform) SELECT id,id,1,now(),'INSTAGRAM' FROM "Creator";
 UPDATE "CalendarPost" SET "internalReviewedAt"=now()-interval '2 hours',"internalReviewStatus"='APPROVED',"approvalStatus"='APPROVED',"reviewedAt"=now() WHERE id="calendarId";`);
      const { POST } = load("app/api/cron/intelligence/route.ts", {
        "@/lib/db": { db: tx },
      });
      process.env.CRON_SECRET = "test";
      for (let i = 0; i < 2; i++)
        await POST(
          new Request("https://example.test", {
            headers: { authorization: "Bearer test" },
          }),
        );
      const { research, overview } = load("lib/intelligence/query.ts"),
        { defaults } = load("lib/intelligence/catalog.ts");
      const f = { ...defaults(), country: ["NG"], industry: ["62"] };
      assert.equal((await research(tx, f))[0].sample, 31);
      assert.equal(
        (await overview(tx, { ...f, industry: [] })).find(
          (x) => x.label === "Active participants",
        ).value,
        31,
      );
      for (const [metric, n] of [
        ["content", 1],
        ["ai", 31],
        ["joined", 31],
        ["approval", 2],
        ["project", 0.5],
      ])
        assert.equal((await research(tx, { ...f, metric }))[0].value, n);
      await pg.exec(`INSERT INTO intelligence.survey(id,title,questions,target,starts,ends,published) VALUES('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Survey','[{"title":"Active?","type":"Yes or no"}]','{}',current_date,current_date,true);
 INSERT INTO intelligence.answer(survey,business,answers) SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',id,'[["Yes"]]' FROM intelligence.business;`);
      const pulseFilter = {
        ...f,
        metric: "pulse",
        survey: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      };
      assert.deepEqual(
        await research(tx, pulseFilter),
        [],
        "Unanimous survey response must be suppressed",
      );
      await pg.exec(`
 INSERT INTO "Creator"(id,email,"passwordHash") SELECT 'z'||i,'z'||i||'@sample.test','-' FROM generate_series(1,31)i;
 INSERT INTO intelligence.business(id,owner,name,industry,country,city,verified) SELECT id,id,'Survey','62','NG','lagos',true FROM "Creator" WHERE id LIKE 'z%';
 INSERT INTO intelligence.answer(survey,business,answers) SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',id,'[["No"]]' FROM intelligence.business WHERE id LIKE 'z%';`);
      assert.equal(
        (
          await research(tx, {
            ...f,
            metric: "pulse",
            survey: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
          })
        )[0].value,
        31,
      );
      const business = load("app/api/intelligence/business/route.ts", {
        "@/lib/db": { db: tx },
        "@/lib/auth": { getCurrentCreator: async () => ({ id: "u1" }) },
        "@/lib/requestOrigin": { isSameRequestOrigin: () => true },
      });
      const scopes = [
        "view",
        "reports",
        "export",
        "assistant",
        "governance",
        "operations",
      ];
      let principal = "operator";
      const admin = load("app/api/admin/intelligence/route.ts", {
        "@/lib/db": { db: tx },
        "@/lib/auth": {
          getCurrentCreator: async () => ({
            id: principal,
            email: "a@sample.test",
          }),
        },
        "@/lib/requestOrigin": { isSameRequestOrigin: () => true },
        "@/lib/intelligence/auth": { rights: () => scopes },
      });
      if (process.env.INTELLIGENCE_TEST_PLAYWRIGHT) {
        // The browser journey and API approval scenarios are separate operators.
        // Keep their audit histories and per-actor request budgets independent.
        principal = "browser-operator";
        await require("./helpers/intelligence-browser.cjs")({
          admin,
          scopes,
          pg,
        });
        await pg.exec(`INSERT INTO intelligence.audit(actor,action,reference)
          SELECT 'browser-operator','request.query','limit test' FROM generate_series(1,45)`);
        assert.equal(
          (
            await admin.POST({
              json: async () => ({ action: "query", filters: f }),
            })
          ).status,
          429,
        );
        principal = "operator";
      }
      const config = {
        title: "Panel",
        blocks: ["Chart"],
        description: "",
        commentary: "",
      };
      const post = (action, extra = {}) =>
        admin.POST({
          json: async () => ({ action, filters: f, report: config, ...extra }),
        });
      assert.equal((await post("load")).status, 200);
      assert.equal((await post("query", { overview: true })).status, 200);
      assert.equal((await post("create")).status, 403);
      assert.equal(
        (await post("queue", { format: "CSV", scope: "commercial" })).status,
        403,
      );
      const queued = await post("queue", { format: "CSV", scope: "internal" });
      assert.equal(queued.status, 200);
      const { id } = await queued.json();
      process.env.INTELLIGENCE_EXPORT_KEY = require("node:crypto")
        .randomBytes(32)
        .toString("base64");
      const worker = load("lib/intelligence/jobs.ts", {
        "@/lib/db": {
          db: {
            ...tx,
            creator: {
              findUnique: async () => ({
                email: "admin@example.test",
                isDeactivated: false,
              }),
            },
          },
        },
        "./auth": { rights: () => ["view", "export"] },
      });
      await worker.processExport();
      assert.equal(
        (
          await one(
            "select status from intelligence.document where kind='internal'",
          )
        ).status,
        "completed",
      );
      const exported = await post("download", { id });
      assert.equal(exported.status, 200);
      assert.match(await exported.text(), /31/);
      scopes.splice(scopes.indexOf("export"), 1);
      assert.equal((await post("download", { id })).status, 403);
      scopes.push("export");
      const withdraw = (calendar) =>
        business.POST({ json: async () => ({ action: "withdraw", calendar }) });
      assert.equal((await withdraw("u2")).status, 403);
      assert.equal((await withdraw("u1")).status, 200);
      assert.equal((await research(tx, f))[0].sample, 30);
      assert.equal((await post("download", { id })).status, 409);
      await pg.exec(`DELETE FROM "SocialCalendar" WHERE id='u2'`);
      assert.deepEqual(await research(tx, f), []);
      const survey = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
      process.env.INTELLIGENCE_EXPORT_KEY = require("node:crypto")
        .randomBytes(32)
        .toString("base64");
      assert.equal((await post("nominate", { id: survey })).status, 403);
      process.env.INTELLIGENCE_COMMERCIAL_SURVEYS = survey;
      await pg.exec(`
 UPDATE intelligence.policy SET evidence='approved study';
 INSERT INTO "Creator"(id,email,"passwordHash") SELECT 'x'||i,'x'||i||'@sample.test','-' FROM generate_series(1,200)i;
 INSERT INTO intelligence.business(id,owner,name,industry,country,city,verified) SELECT id,id,'Demo','62','NG','lagos',true FROM "Creator" WHERE id like 'x%';
 INSERT INTO intelligence.survey(id,title,questions,target,starts,ends,published) VALUES('${survey}','Pulse','[{"title":"Active?","type":"Yes or no"}]','{"city":"","industry":""}',current_date-10,current_date-1,true);
 INSERT INTO intelligence.answer(survey,business,answers,created,commercial) SELECT '${survey}','x'||i,CASE WHEN i<=100 THEN '[["Yes"]]'::jsonb ELSE '[["No"]]'::jsonb END,now()-interval '3 days',true FROM generate_series(1,200)i;`);
      assert.equal((await post("nominate", { id: survey })).status, 200);
      const job = await one(
        "SELECT id FROM intelligence.document WHERE kind='commercial'",
      );
      scopes.push("approve");
      assert.equal((await post("approve", job)).status, 403);
      assert.equal((await post("release", job)).status, 403);
      principal = "reviewer";
      assert.equal((await post("inspect", job)).status, 200);
      assert.equal((await post("approve", job)).status, 200);
      principal = "operator";
      assert.equal((await post("release", job)).status, 200);
      await pg.exec(
        "UPDATE intelligence.answer SET commercial=false WHERE business='x1'",
      );
      assert.equal((await post("release", job)).status, 403);
      await pg.exec(`
 INSERT INTO "Creator"(id,email,"passwordHash") SELECT 'bench'||i,'bench'||i||'@example.test','-' FROM generate_series(1,1000)i;
 INSERT INTO intelligence.business(id,owner,name,industry,country,city,verified,joined) SELECT id,id,'Synthetic','62','GH','accra',true,now()-interval '12 months' FROM "Creator" WHERE id like 'bench%';
 INSERT INTO intelligence.fact(business,month,industry,country,city,kind,amount,observations,backfilled)
 SELECT b.id,(date_trunc('month',now())-n*interval '1 month')::date,'62','GH','accra',kind,1,1,false
 FROM intelligence.business b CROSS JOIN generate_series(0,11)n CROSS JOIN unnest(ARRAY['content','ai','team','revision']) kind WHERE b.id like 'bench%'`);
      const { elevate } = load("lib/intelligence/stepUp.ts");
      const previous = { ...process.env };
      try {
        process.env.JWT_SECRET = "synthetic";
        process.env.INTELLIGENCE_TOTP_KEYS = JSON.stringify({
          "u1@sample.test": "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
        });
        const verify = () =>
          tx.$transaction((client) =>
            elevate(
              client,
              { id: "u1", email: "u1@sample.test" },
              "session",
              "287082",
              59000,
            ),
          );
        assert.ok(await verify());
        assert.equal(await verify(), null);
      } finally {
        for (const key of ["JWT_SECRET", "INTELLIGENCE_TOTP_KEYS"]) {
          if (previous[key] === undefined) delete process.env[key];
          else process.env[key] = previous[key];
        }
      }
      const before = performance.now();
      const benchmark = await research(tx, {
        ...f,
        country: ["GH"],
        compare: true,
      });
      assert.equal(benchmark[0].value, 1000);
      assert.equal(benchmark[0].change, 0);
      console.log(
        "48,000 synthetic fact rows, comparison ms:",
        Math.round(performance.now() - before),
      );
    } finally {
      await pg.close();
    }
  },
);
