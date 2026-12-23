# Marketing Workspace | Holiday intelligence rollout

**Status** — Isolated staging only. Production remains unchanged. The candidate requires a separate functions-host integration and pilot verification before a public release.

## What the business controls

Enable the feature for the pilot environment. Under Business Knowledge → Holidays and occasions, select the audience country, optionally enter the ISO subdivision suffix (SCT for Scotland or CA for California), set priorities and exclusions and save. Workspace knowledge managers can edit. Knowledge viewers have read access. The list of country names is a selector, not a guarantee of coverage. Check the status after the worker has run. New settings affect subsequent generation. Existing approved or published posts are untouched.

The audience market is explicit. Workspace settings take precedence over location mentions in documents. Public holidays and international awareness days have separate switches. Exclusions filter cached calendar candidates. Free-text priorities and exclusions also guide the model when reading other evidence. They are not a post-publication moderation guarantee. Add launch dates, anniversaries, and exact seasonal information to Business Knowledge. A holiday does not establish opening hours, inventory, religious practice, discounts or purchasing behaviour.

## Refresh and cost controls

- The web and generation paths read a shared PostgreSQL cache. Saving a market queues the current and next years. A missing requested year queues in the background within the previous-year to two-years-ahead window. No on-demand holiday search blocks generation. The first generation before cache warm-up may omit occasions. With no preferences, existing date calculations and sourced snapshots remain in use.
- One cache per ISO market and year. Only public data belongs in this cache. Schedules roll forward daily. Refresh is normally daily and twice daily for unresolved entries. Five-minute database leases prevent concurrent refreshes of one key. Feed errors back off from 15 minutes to a day. Dates older than 48 hours without successful refresh are omitted. New snapshots replace removed dates. A correction becomes visible on the next successful refresh. No automatic edits to existing drafts.
- [GOV.UK](https://www.gov.uk/bank-holidays.json) handles UK subdivisions. [Nager.Date](https://date.nager.at/Api) supplies public calendars with country and regional filtering. [Calendarific](https://www.calendarific.com/api-documentation) is an optional additional adapter. It requires a server credential. Provider coverage and regional codes vary. Calendarific was verified with fixtures only. A configured key adds a call per applicable refresh. Verify contract, quotas and key redaction on the target host.
- Public feed records are provider-reported dates. Tentative labels, uncertain lunar dates and unresolved conflicting records are withheld. Non-public observances need stronger evidence. Domain-approved research checks exact cited URLs, published dates, market and confirmation status. Only approved evidence enters the public cache. The planner also receives filtered workspace Randy research separately. Its source fingerprint, freshness, feedback and domain checks still apply. Private workspace research stays outside the shared cache.
- Paid research requires an explicit domain list for the exact market. Only ISO scope, year and approved domains go to this search. Missing, stale or incomplete data and expiring research can trigger a search followed by structured extraction. At most one research attempt per active market-year per seven days, including failed attempts. These are shared service costs outside individual workspace generation counters. Without approved domains, use feeds and existing verified workspace research. No unrestricted search. Monitor actual usage before expanding. No universal coverage or immediate notification of official changes is guaranteed.

## Isolated evidence

The staging database used PostgreSQL 17.7 on a private temporary Unix socket and synthetic accounts. All 165 migrations applied. Prisma validation, application and worker TypeScript checks, the isolated Next.js production build and the AI worker build passed. 245 application checks including the recorded annual evaluation and nine holiday tests, plus 23 worker tests. The compiled refresh module claimed a due GB-SCT key, persisted nine 2027 dates and released the lease. The application tests include provider fixtures, date changes and conflicts, source restrictions, cache expiry, concurrent claims, retries and stale research rejection.

| Check | Observation |
|---|---|
| Live 2027 feeds | GB-SCT 9 records, GB-ENG 8, US-CA 11, DE-BY 12, NG 8, SG 11, BR 12 and AU-NSW 11 before supplementary research |
| Same month, different regions | Scottish summer bank holiday on August 2 and English summer bank holiday on August 30 |
| Singapore research | Two API calls, 12 records with [ministry evidence](https://www.mom.gov.sg/newsroom/press-releases/2026/0618-public-holidays-for-2027), two unresolved feed entries withheld, no extra search on repeat |
| Permissions | A different test account could not change the pilot workspace's preferences |
| Trial | Seven drafts denied with HTTP 403 under the three-draft trial cap |
| Paid | Two simultaneous job claims produced one saved draft. A repeat submission used the same idempotency key. The real AI calendar ran in about 40 seconds and incorporated the Scottish holiday |
| Reopen and edit | After disconnect and reload, real hashtag regeneration took about 3.2 seconds. The original caption remained intact. Counters showed two generation units and one regeneration |
| Scope | Route tests supplied synthetic authenticated identities and used real permission logic. No browser sign-in or production host was tested. A notification attempt to an invalid synthetic recipient failed. Verify notifications with a staging sink |

## Controlled deployment plan

1. Prepare an isolated release from the intended branch. This working tree contains earlier Marketing and unrelated Engage edits, including shared files. Review the release diff and migration inventory. Do not deploy the entire checkout or apply unintended pending production migrations.
2. Back up the target and compare its schema. The additive migrations are `202612220001_market_occasions` and `202612220002_ai_queue_compatibility`. The second supplies four missing optional job columns and a timestamp default. Verify both old and new workers can complete jobs. Regenerate Prisma clients for web and worker from the same revision.
3. Keep the feature off initially. Build web and AI artifacts. `node scripts/vps/build-ai-worker.mjs` produces `dist-ai-worker/occasion-refresh.cjs` alongside the AI bundle. Supply the matching Node dependencies and generated Prisma client in the production functions package. The site worker launcher is intentionally disabled. Do not enable it as a substitute.
4. The production functions package is absent from this checkout. Its maintainer must import the refresh module at worker startup and include its promise in graceful shutdown. Start exactly one loop per selected process and do not start a second loop if using the updated AI worker implementation. Example for an existing host with an AbortController named `shutdown`

```js
const { runOccasionWorker } = require("./occasion-refresh.cjs")
const refresh = runOccasionWorker(shutdown.signal)
// On shutdown, abort the shared controller and await refresh before disconnecting Prisma.
```

5. Configure `SHOWWORK_OCCASIONS_ENABLED=true` on pilot web, AI and refresh processes. Keep worker-only `CALENDARIFIC_API_KEY` in the secret manager if used. Set `OCCASION_RESEARCH_DOMAINS` to a reviewed JSON map such as `{"SG":["mom.gov.sg"]}` only for approved pilot markets. Configure server-side OpenAI access for those searches. Do not expose provider credentials to browsers or logs.
6. In the remote pilot, repeat save, warm-up, scheduled refresh, regional, stale-cache, permission, queue, quota and edit checks. Confirm source exclusions, effective costs and calendar accuracy with pilot owners. Monitor cache status by market and year, age, retry count, worker lease expiry, missing provider coverage, job queue lag and duplicate usage. The flag is environment-wide. Use an isolated pilot environment before wider release.
7. For rollback, disable the flag in all roles, restart gracefully and restore previous web and worker artifacts if needed. Preserve the additive tables, job records and user preferences. Never replay uncertain in-flight generations automatically.
