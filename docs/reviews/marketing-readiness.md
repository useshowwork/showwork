# Marketing Workspace release decision · 22 December 2026

**Hold production and remote pilot activation.** The release candidate is ready for remote staging once access is supplied. No production connections, deployments, migration runs or real notifications were made in this phase.

## Candidate

[Marketing-only patch](marketing-only.patch) applies to 087d3a492f222f26032f534c98f727bd078ae5e3. SHA-256 is 27a6850a576957c7658564960670fe28d744c90c8cbf31dd6b76c86b1e787b90. The 38-file delta excludes Engage code and schema additions, the Engage usage migration and Analytics redesign work. The original mixed working tree remains intact. The patch was checked against the base index. Compare the base with the deployed SHA before promoting. Do not ship from the mixed tree.

Use a clean checkout of that base. Run git apply --check and git apply with the absolute patch path. Review git status including untracked files. Generate a fresh Prisma client from the isolated schema, build web and worker artifacts and pin their digests together. The separate candidate passed TypeScript and AI bundling using installed dependencies and the existing Prisma client. The [earlier web build and real AI run](holiday-release.md) preceded separation. Repeat them on the clean remote candidate.

## Verification evidence

- 265 local application tests passed with PGlite enabled. 31 publishing integration checks passed against disposable PostgreSQL. Ten holiday tests passed on rerun including one additional provider failure case. Total of 297 distinct checks. The research fixture now explicitly supplies a dated citation and verifies that undated evidence stays out.
- Simulated Calendarific 429 retained primary dates. Total outage retained fresh cache, scheduled a retry and suppressed early retries. Advancing the due time and restoring the feed reset failures and released the lease. Expired evidence was excluded. Generation reads the cache independently of vendor network requests. An actual generation during an induced remote outage remains a pilot gate.
- Regression coverage included legacy calendar approval and visibility, Business Knowledge, entitlements, job logic, notifications and publishing integrations. This does not establish parity for every live tenant or connected account.
- Synthetic PostgreSQL restore succeeded with matching counts before and after. Both had 165 migration records, three calendars, two AI jobs and four cache rows. This earlier mixed fixture includes Engage. It cannot establish production migration parity.
- No authenticated Calendarific calls, remote scheduler runs, browser progress checks or delivered emails verified. The prior synthetic email address rejected delivery.

## Provider and host setup

The [provider documentation](https://calendarific.com/api-documentation) advertises 230+ countries and 3,300+ regions. [Listed pricing](https://calendarific.com/pricing) includes 500 monthly calls free with attribution, or 10,000 on Starter at USD 12 monthly or USD 100 annually. Both list quarterly dataset updates. Confirm current account terms, location filtering, years, quota reset, permitted caching and attribution with the provider before use. Daily polling cannot guarantee immediate official revisions.

One secondary call per due market/year means about 62 calls per market over 31 days for two years refreshed daily, or 124 at 12-hour intervals. Retries, extra years and other clients add usage. Five daily pilot markets would consume about 310 calls before extras. Do not assume the free tier suffices. Alert at 70% and 90% using provider usage data. Remove the worker key and restart if quota or terms require. Keep search costs separate.

Supply CALENDARIFIC_API_KEY only through the worker secret store. Redact query strings in HTTP telemetry. Check usage before and after one national and one regional request. Confirm provider success directly, regional boundaries, movable dates and tentative exclusions against official records. Repeat generation on a warm cache and confirm no additional calls.

Supply the separate functions repository and staging runner. Build with node scripts/vps/build-ai-worker.mjs. In the authorised functions host import runOccasionWorker from dist-ai-worker/occasion-refresh.cjs, pass the host shutdown AbortSignal once at startup, supervise the returned promise and await shutdown. Avoid duplicate loops if the embedded AI worker already starts it. Keep the site worker disabled. Enable SHOWWORK_OCCASIONS_ENABLED only on isolated pilot roles. Validate OCCASION_RESEARCH_DOMAINS as JSON with approved official sources. Observe normal daily refresh, partial refresh at 12 hours, five-minute lease expiry and retry from 15 minutes up to one day.

## Change window and recovery

1. Record deployed versions, connection target and migration status. Pause promotions on schema drift or unrelated pending migrations. Capture a managed snapshot and recovery timestamp. Use a protected PostgreSQL service profile and encrypted storage. Rehearse with an empty disposable restore target before proceeding.

```sh
umask 077
pg_dump --dbname=service=approved_target -Fc -f "$BACKUP_PATH"
pg_restore --list "$BACKUP_PATH" > "$BACKUP_PATH.list"
pg_restore --exit-on-error --no-owner --no-acl --dbname=service=empty_restore "$BACKUP_PATH"
```

2. Verify tenant counts, sample ownership and content hashes, knowledge sources, subscription balances, job states and integration references. Ensure the restore has outbound delivery disabled. Retain separate role grants and snapshot recovery instructions. Record checksums and restoration time.
3. On staging run npx prisma migrate status. Only 202612220001_market_occasions and 202612220002_ai_queue_compatibility should be pending. Check table locks and drain jobs before running npx prisma migrate deploy in the isolated release. Verify status again. Production requires separate authorisation.
4. Start with the flag off. Compare one authorised legacy workspace and one new test workspace before and after activation. Check existing posts, attached media, knowledge citations, access boundaries, subscription limits and connected account identities. Disable external publishing. Observe queued, running and completed jobs with progress after browser closure, saved drafts after reload, duplicate submission protection, correct usage deltas and failed job accounting. Verify actual delivery to the designated test mailbox with a provider receipt and inbox confirmation. Test vendor denial in staging while generating a calendar.
5. Pilot on a separate environment because the switch applies to all tenants on a host. Include two regions, one partial market and an unchanged control. Observe two daily cycles. Compare queue age, failures, lease expiry, provider quota, stale evidence, generation latency, notification receipts and cost with baseline. Stop for access leaks, duplicate charges, lost jobs, stale claims, delivery failures or sustained queue growth. Expand only after documented sign-off.
6. Disable the switch across roles, stop refresh gracefully and reinstate prior artifacts for rollback. The flag alone does not undo other Marketing changes. Keep additive schema and committed content. Reconcile in-flight jobs before retrying. For corruption, stop writes, restore to a separate target, reconcile later transactions and obtain approval before switching traffic.
