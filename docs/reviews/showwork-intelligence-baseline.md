# Regression review

One row per original failure. High means the failed check covers an access, data, entitlement or external side effect boundary and requires a passing check or independent validation before release. An unavailable dependency leaves the behavior unverified. The error column records the first observable failure, not a confirmed root cause.

| Original | Area and test | Risk | Evidence | Rerun |
|---|---|---|---|---|
| 23 | auto-publish-settings — client approval schedules connected posts only while automation is enabled and preserves TikTok consent flow | High | "Cannot read properties of undefined (reading 'get')" | Failed |
| 57 | billing-offers — user benefit cards distinguish available discounts from applied access with exact savings and end dates | High | "ENOENT: no such file or directory, open 'components/ui/UiSymbol.ts'" | Failed |
| 64 | billing-offers — an optional benefits panel cannot crash the dashboard when development has an old Prisma client | High | "ENOENT: no such file or directory, open 'components/ui/UiSymbol.ts'" | Failed |
| 65 | billing-offers — an unapplied billing migration hides the optional benefits panel instead of crashing the dashboard | High | "ENOENT: no such file or directory, open 'components/ui/UiSymbol.ts'" | Failed |
| 88 | brief-review-recovery — guided post editor exposes caption first and keeps strategy and creative controls in closed disclosures | Review | The expression evaluated to a falsy value: | Failed |
| 89 | brief-review-recovery — guided read-only post editor retains all brief content without AI or save actions | Review | The input did not match the regular expression /<textarea[^>]*disabled=""/. Input: | Failed |
| 105 | business-knowledge — replies never read research or obsolete summaries, and stay scoped to current workspace | High | 'Research must not be read for replies' | Cleared |
| 106 | business-knowledge — analytics receives only enabled research with matching sources and an expiry | High | "Cannot read properties of undefined (reading 'some')" | Failed |
| 107 | business-knowledge — summary rebuild does not pass an old rolling summary to the model | High | "Cannot read properties of undefined (reading 'contentWorkspaceBillingStatus')" | Failed |
| 108 | business-knowledge — concurrent source change prevents a stale summary from being saved | High | The input did not match the regular expression /sources changed/. Input: | Failed |
| 112 | business-knowledge — only a summary rebuilt from exactly the current sources can supplement retrieval | High | "Cannot read properties of undefined (reading 'findFirst')" | Cleared |
| 113 | business-knowledge — only one research executor can claim a queued run and failure becomes visible | High | "Cannot read properties of undefined (reading 'findUnique')" | Failed |
| 114 | business-knowledge — research admission locks the workspace, reuses active runs and enforces cooldown | High | The input did not match the regular expression /10 minutes/. Input: | Failed |
| 121 | calendar-dashboard — workspace search stays scoped to the owner and collaborator membership | Review | Cannot find module '@/lib/billingOffers' | Failed |
| 122 | calendar-dashboard — out-of-range and invalid pages are clamped without dropping ownership | Review | Cannot find module '@/lib/billingOffers' | Failed |
| 123 | calendar-dashboard — expired trials link to billing while complimentary access avoids a false warning | High | Cannot find module '@/lib/billingOffers' | Failed |
| 124 | calendar-dashboard — unsigned visitors cannot query workspace data | Review | Cannot find module '@/lib/billingOffers' | Failed |
| 125 | calendar-dashboard — Billing shows the workspace tier and remaining trial days together | High | Cannot find module '@/lib/billingOffers' | Failed |
| 126 | calendar-dashboard — Billing distinguishes active, expired, complimentary and unselected plans | High | Cannot find module '@/lib/billingOffers' | Failed |
| 127 | calendar-dashboard — first-time users see one creation prompt without an empty workspace list | Review | Cannot find module '@/lib/billingOffers' | Failed |
| 132 | calendar-import-navigation — confirmation keeps success visible; View calendar closes the modal before selecting Content and refreshing | Review | "Cannot read properties of undefined (reading 'props')" | Failed |
| 193 | calendar-reset — reset blocks while a post is publishing | High | "Cannot read properties of undefined (reading 'WorkspaceDeletionConflict')" | Failed |
| 194 | calendar-reset — reset clears only this calendar and removes files after committing | High | "Cannot read properties of undefined (reading 'WorkspaceDeletionConflict')" | Failed |
| 195 | calendar-reset — transaction failure never deletes attached files | High | "Cannot read properties of undefined (reading 'WorkspaceDeletionConflict')" | Failed |
| 206 | calendar-team — Inbox Agent can read and send replies without receiving AI setup facts | High | "Cannot read properties of undefined (reading 'get')" | Failed |
| 247 | client-approval-withdrawal — a later client approval clears feedback and restores scheduling when auto-publishing is enabled | High | "Cannot read properties of undefined (reading 'get')" | Failed |
| 279 | client-workspace-design — restored WhatsApp control retains the original edge tab and support destination | Review | 'data-showwork-whatsapp="true"' | Failed |
| 285 | content-batching — large calendars use small bounded calls and retain all original slot identities | Review | Expected values to be strictly equal: | Failed |
| 286 | content-batching — failed batch is not automatically retried or returned as partial success | Review | Expected values to be strictly equal: | Failed |
| 327 | creative-briefs — additive migration preserves old caption/script data and permits structured JSON | High | Missing PGlite at fixture path | Failed |
| 381 | customer-care-replies — draft route scopes lookup to workspace, preserves history, and never sends or persists a message | High | Fixture omits the added connection status restriction | Failed |
| 388 | customer-care-replies — automatic reply quota exhaustion pauses pending messages without consuming retries | High | Expected values to be strictly deep-equal: | Failed |
| 423 | delivery-upload-reliability — locked delivery contains no original URLs, reviewer data, or private metadata image | High | Default share image mismatch after locked media checks | Failed |
| 467 | engage-package — Engage trial shares 50 replies across concurrent requests without a monthly reset | High | Trial accepts 10 versus expected 50. Verify plan contract | Failed |
| 481 | engage-plan-branding — new customers keep the no-card three-day trial setup in the branded layout | High | The input did not match the regular expression /Business name/. Input: | Failed |
| 501 | help-links — canonical portfolio help escapes tenant subdomain routing | Review | Expected values to be strictly equal: | Failed |
| 621 | knowledge-clarification — generation route never queues a request needing clarification | High | 'generation authentication should not run' | Failed |
| 637 | knowledge-index.integration — migration, isolation, concurrency, resumable indexing, updates/deletes and model upgrades | High | Missing PGlite at fixture path | Failed |
| 806 | post-editor-sections — Content keeps title, caption and hashtags together without mixing in strategy fields | Review | The input did not match the regular expression /id="post-title"/. Input: | Failed |
| 807 | post-editor-sections — Creative brief exposes strategy and direction without repeating audience-facing copy | Review | The input did not match the regular expression /id="post-objective"/. Input: | Failed |
| 808 | post-editor-sections — existing guided editors retain all sections when no section filter is provided | Review | The input did not match the regular expression /id="post-title"/. Input: | Failed |
| 872 | publishing-application-handlers.integration — real Next handlers and browser requests against the actual application schema | High | Disposable PostgreSQL 17 unavailable | Failed |
| 873 | publishing-application-integration — Stage 4C.6–4C.13 canonical application integration and cutover | High | Disposable PostgreSQL 17 unavailable | Failed |
| 874 | publishing-authorization.integration — Stage 4C.3 durable external authorization and capability transport | High | Disposable PostgreSQL 17 unavailable | Failed |
| 875 | publishing-canonical-worker.integration — Stage 4C.5 inactive canonical durable worker | High | Disposable PostgreSQL 17 unavailable | Failed |
| 883 | publishing-canonical.integration — Stage 4C.1 disposable PostgreSQL canonical contract | High | Disposable PostgreSQL 17 unavailable | Failed |
| 903 | publishing-entrypoint-boundaries — unretired guards preserve inactive bodies; explicitly retired cron hosts perform no publishing | High | app/[slug]/page.tsx | Failed |
| 918 | publishing-final-refresh.integration — refresh rotation remains transactional and destination-fenced | High | Disposable PostgreSQL 17 unavailable | Failed |
| 930 | publishing-gateway — HTTP parser enforces body cap, duplicate keys, no CORS and no raw destination route | High | 'listen EPERM: operation not permitted 127.0.0.1' | Failed |
| 944 | publishing-host-bootstrap — default configuration and executable cannot connect or publish | High | node:internal/modules/cjs/loader:1433 | Failed |
| 945 | publishing-host-bootstrap — enabling without complete dependencies fails before IO and does not echo secrets | High | Expected values to be strictly equal: | Failed |
| 948 | publishing-intent-actions.integration — Stage 4A isolated PostgreSQL transactions and constraints | High | Disposable PostgreSQL 17 unavailable | Failed |
| 950 | publishing-launch-adjacent — analytics and inbox reads remain available while every public creation endpoint is denied | High | The input did not match the regular expression /RETIRED/. Input: | Failed |
| 952 | publishing-launch-adjacent — business-document deletion retains native authorization scope and delegates cleanup | High | Expected values to be strictly equal: | Failed |
| 954 | publishing-launch-adjacent — legacy upsert callers divert to canonical routes or retired factories; intended Netlify tree excludes both publishers | High | 'app/api/calendars/instagram/callback/route.ts' | Failed |
| 959 | publishing-launch-retirement — VPS artifact contains canonical execution and no obsolete publishing implementation | High | "ENOENT: no such file or directory, open 'dist-worker/metafile.json'" | Failed |
| 964 | publishing-native-composition.integration — native canonical worker composition uses only injected mock HTTP and exact durable authorization | High | Disposable PostgreSQL 17 unavailable | Failed |
| 965 | publishing-native-host.integration — actual publication handler through native VPS host with private PostgreSQL and mock storage/HTTP | High | Disposable PostgreSQL 17 unavailable | Failed |
| 140 | publishing-native-release — tests/publishing-native-release.test.mjs | High | 'test failed' | Failed |
| 968 | publishing-netlify-handoff — legacy native transport rejects all five platforms before fetch, including publication disguised as preparation | High | 'Missing expected rejection.' | Failed |
| 970 | publishing-ownership-process.integration — Stage 3B independent processes and real connection failures | High | Disposable PostgreSQL 17 unavailable | Failed |
| 971 | publishing-ownership.integration — Stage 3A on fresh disposable PostgreSQL (no existing database) | High | Disposable PostgreSQL 17 unavailable | Failed |
| 976 | publishing-provider-operations.integration — accelerated platform and operational contracts | High | Disposable PostgreSQL 17 unavailable | Failed |
| 977 | publishing-providers.integration — Stage 4C.4 isolated provider integration | High | Disposable PostgreSQL 17 unavailable | Failed |
| 978 | publishing-real-schema.integration — canonical proposal against the actual Prisma application schema | High | Disposable PostgreSQL 17 unavailable | Failed |
| 989 | publishing-retention.integration — approved soft deletion cancels unsent work and retains external attempts without new send | High | Disposable PostgreSQL 17 unavailable | Failed |
| 1000 | publishing-validation.integration — Stage 4C.2 policy adapters on disposable PostgreSQL | High | Disposable PostgreSQL 17 unavailable | Failed |
| 1002 | randy-affirmative — isAffirmativeGoAhead detects common action go-aheads | Review | Expected values to be strictly equal: | Failed |
| 1090 | research-opportunities — research combines plan, knowledge and manager feedback while keeping private evidence out of the public focus | High | 'db_1.db.socialCalendar.findUnique is not a function' | Failed |
| 1091 | research-opportunities — Randy confirmed-topic research excludes saved preferences and websites from the public query | High | 'db_1.db.socialCalendar.findUnique is not a function' | Failed |
| 1105 | social-auto-reply-dispatch — dispatch registers targeted processing with the response lifecycle and awaits completion | High | 'Unexpected import ./handoffNotifications' | Failed |
| 1106 | social-auto-reply-dispatch — background failure is logged without rejecting the completed webhook | High | 'Unexpected import ./handoffNotifications' | Failed |
| 1130 | social-integrations — client revision cancels a scheduled post atomically | High | Fixture lacks required APPROVED internal review status | Failed |
| 1166 | social-integrations — LinkedIn reconnection preserves previously granted analytics permission | High | LinkedIn connection explicitly gated before authorization | Failed |
| 181 | vps-disabled-release — tests/vps-disabled-release.test.mjs | High | 'test failed' | Failed |
| 1325 | worker-build — alias resolves; reproducible artifact has no external imports; check is inert | High | Isolated worker build missing policy modules | Cleared |
| 1326 | worker-build — rejects unapproved dependency @/lib/db without retaining stale output | High | Isolated worker build missing policy modules | Cleared |
| 1327 | worker-build — rejects unapproved dependency @/workers/publishing/config without retaining stale output | High | Isolated worker build missing policy modules | Cleared |
| 1328 | worker-build — rejects unapproved dependency @/workers/publishing/lifecycle without retaining stale output | High | Isolated worker build missing policy modules | Cleared |
| 1329 | worker-build — rejects unapproved dependency next/headers without retaining stale output | High | Isolated worker build missing policy modules | Cleared |
| 1330 | worker-build — rejects unapproved dependency @prisma/client without retaining stale output | High | Isolated worker build missing policy modules | Cleared |
| 1331 | worker-build — rejects unapproved dependency sharp without retaining stale output | High | Isolated worker build missing policy modules | Cleared |
| 1332 | worker-build — rejects unapproved dependency dotenv/config without retaining stale output | High | Isolated worker build missing policy modules | Cleared |
| 1333 | worker-build — rejects unapproved dependency node:net without retaining stale output | High | Isolated worker build missing policy modules | Cleared |
| 1362 | workspace-notifications — workspace alerts group approvals and link directly to the inbox and feedback | High | Expected values to be strictly equal: | Failed |
| 1382 | workspace-randy — ordinary chat queues a reply but never writes Business Knowledge automatically | High | Expected values to be strictly equal: | Failed |
| 1383 | workspace-randy — research confirmation uses stored public topic and prevents duplicate starts | High | Expected values to be strictly equal: | Failed |
| 1394 | workspace-section-navigation — every manager deep link renders the requested section before effects or hydration | Review | Cannot find module '@/components/navigation/CollapsibleMobileDock' | Failed |
| 1395 | workspace-section-navigation — refreshing an OAuth return keeps Channels; removing callback flags does not change the section | High | Cannot find module '@/components/navigation/CollapsibleMobileDock' | Failed |
| 1396 | workspace-section-navigation — unavailable sections fall back only to a permitted section | Review | Cannot find module '@/components/navigation/CollapsibleMobileDock' | Failed |
| 1397 | workspace-section-navigation — client workspace deep links render their requested section before effects | Review | Cannot find module '@/components/navigation/CollapsibleMobileDock' | Failed |
| 1398 | workspace-section-navigation — channel callback cleanup preserves section, unrelated filters and hash without router navigation | Review | Cannot find module '@/lib/reporting/channelChanges' | Failed |
| 1399 | workspace-section-navigation — mobile workspace navigation exposes primary destinations and groups AI tools | Review | Cannot find module '@/components/navigation/CollapsibleMobileDock' | Failed |
| 1400 | workspace-section-navigation — mobile navigation does not invent inaccessible workspace destinations | Review | Cannot find module '@/components/navigation/CollapsibleMobileDock' | Failed |
| 1402 | workspace-section-navigation — workspace menu exposes a semantic active item and distinct icons for each section | Review | Cannot find module '@/components/navigation/CollapsibleMobileDock' | Failed |
| 1403 | workspace-section-navigation — workspace help opens independently without replacing the current workspace | Review | Cannot find module '@/components/navigation/CollapsibleMobileDock' | Failed |
| 1407 | workspace-setup-api — first-time generation is blocked before enqueueing or canonical dispatch | High | Invalid `prisma.socialCalendar.findUnique()` invocation: | Failed |
| 1408 | workspace-setup-api — generation proceeds with business sources and no brand voice | High | Invalid `prisma.socialCalendar.findUnique()` invocation: | Failed |
| 198 | workspace-storage-cleanup — tests/workspace-storage-cleanup.test.cjs | High | 'test failed' | Failed |
| 199 | workspace-subscription-banner — tests/workspace-subscription-banner.test.cjs | Review | 'test failed' | Failed |
| 1436 | workspace-upload-completion — actual reservation and usage lock SQL executes in isolated PostgreSQL (PGlite) | High | Missing PGlite at fixture path | Failed |
| 1464 | workspace-video-uploads — actual migration permits poster-only metadata updates without review changes but retains creative-change trigger | High | Missing PGlite at fixture path | Failed |
