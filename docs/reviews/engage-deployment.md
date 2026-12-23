# Engage deployment guide

Await release approval. No production changes have been made.

## Prepare

1. Stage the complete reviewed revision including new files and the Prisma migration. Use the same revision for the website and any separate process importing the inbox worker. Install locked dependencies with `npm ci`. Confirm the server has valid OpenAI and Resend credentials, an approved sender, the correct public app URL and the existing protected cron configuration. Keep platform permissions and automation opt-ins unchanged.
2. Verify the intended database target privately. Run `npx prisma migrate status`. Review every pending migration, including any pending Comments work. **Do not run deploy if any pending migration lacks approval.** Prisma deploy applies the entire pending set. The new migration is `202612210004_engage_usage`. Test it on staging first. Back up the target before approved changes.
3. Build with `npm run build` in the release environment. Verify the deployment includes the regenerated Prisma client. Avoid pointing staging workers at production. For the isolated integration test set `SHOWWORK_PG_BIN` to a PostgreSQL bin directory containing initdb, pg_ctl and postgres. Run as an unprivileged user.

```sh
node --test tests/engage-release.integration.cjs
node --test tests/{content-workspace-entitlements,customer-care-replies,inbox-handoff,inbox-handoff-consent,inbox-reply-formatting,inbox-follow-ups,social-auto-reply-dispatch,engage-care,whatsapp-messaging,social-integrations}.test.cjs
```

## Approved rollout only

Apply `npx prisma migrate deploy` once from the reviewed release before switching traffic. Confirm `npx prisma migrate status` is current. The new code needs both tables. Set the central value below to GPT-4.1 before starting new processes, particularly if a legacy OPENAI_REPLY_MODEL override exists. Restart the app and any separately hosted Engage workers. Verify the existing scheduler calls POST /api/cron/social-inbox-auto-replies with CRON_SECRET as the bearer token. Do not manually trigger live queues for testing. Do not start a duplicate scheduler.

## Central model switch

An authorized database operator can run this in the target database. Use gpt-4.1-mini instead to switch to Mini. New generations read this row each time. In-flight corrections keep their original model. Without a row, OPENAI_REPLY_MODEL is used if configured, otherwise gpt-4.1. Only those two model values are supported. The database setting affects Engage inbox automatic replies and drafts. Public Comments uses separate processing.

```sql
INSERT INTO "EngageModelSetting" ("id", "model") VALUES ('default','gpt-4.1')
ON CONFLICT ("id") DO UPDATE SET "model" = EXCLUDED."model";
```

## Monitor

Use this operator query for the last seven days. Each row in the source table represents a provider call including corrections and search fallback. Latency is per API call, excluding delivery. Cost estimates cover model tokens only, excluding web tool fees. Missing usage stays unknown. Status 0 means no HTTP response. Watch server logs for ENGAGE_USAGE_WRITE_FAILED. The usage table stores workspace IDs and measurements without chat text. Apply your retention policy to this table separately. Subscription limits remain based on generations, with one credit per generation including its correction. The monthly allowance is shared by the billing owner's workspaces.

```sql
SELECT "calendarId", platform, mode, model, count(*) AS calls,
 sum("inputTokens") AS input, sum("cachedTokens") AS cached,
 sum("outputTokens") AS output, round(avg("latencyMs")) AS mean_ms,
 sum("costNanoUsd") / 1000000000.0 AS estimated_usd,
 count(*) FILTER (WHERE "costNanoUsd" IS NULL) AS unknown_cost,
 count(*) FILTER (WHERE status NOT BETWEEN 200 AND 299) AS failures
FROM "EngageAiUsage" WHERE "createdAt" >= CURRENT_TIMESTAMP - INTERVAL '7 days'
GROUP BY 1,2,3,4 ORDER BY 1,2,3,4;
```

Verify a synthetic staging conversation pauses, queues the owner and authorized agent once, and renders the expected inbox link. Check external email delivery only through an authorized test mailbox. If the model needs reverting use the central switch. For application regressions restore the previous app and worker revision together and retain the additive tables and history.
