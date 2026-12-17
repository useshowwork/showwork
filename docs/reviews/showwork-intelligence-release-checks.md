# Release regression register

IDs are from the previous 91-failure run. Each row records one original failure. File-level loader failures use the outcome of the now-executed file. A pass is limited to the tested scenario. A fixture classification describes the initial cause and does not certify the underlying product. Existing assertions were retained.

| ID | Suite and check | Classification | Result | Evidence or limitation |
|---|---|---|---|---|
| 23 | auto-publish-settings — client approval schedules connected posts only while automation is enabled and preserves TikTok consent flow | Fixture | Pass | Approval batches read request headers. Supplied Headers in route fixtures. |
| 57 | billing-offers — user benefit cards distinguish available discounts from applied access with exact savings and end dates | Loader | Pass | Resolve the real UiSymbol TSX dependency and retain the billing provider mocks. |
| 64 | billing-offers — an optional benefits panel cannot crash the dashboard when development has an old Prisma client | Loader | Pass | Resolve the real UiSymbol TSX dependency and retain the billing provider mocks. |
| 65 | billing-offers — an unapplied billing migration hides the optional benefits panel instead of crashing the dashboard | Loader | Pass | Resolve the real UiSymbol TSX dependency and retain the billing provider mocks. |
| 88 | brief-review-recovery — guided post editor exposes caption first and keeps strategy and creative controls in closed disclosures | UI contract | Open | Editor layout or field selectors differ. Verify editable and read-only modes before release. |
| 89 | brief-review-recovery — guided read-only post editor retains all brief content without AI or save actions | UI contract | Open | Editor layout or field selectors differ. Verify editable and read-only modes before release. |
| 106 | business-knowledge — analytics receives only enabled research with matching sources and an expiry | Fixture | Pass | Only cited findings qualify. Added source URLs to both accepted and excluded findings. |
| 107 | business-knowledge — summary rebuild does not pass an old rolling summary to the model | Fixture | Pass | Summary generation now inspects the owner plan. Added a paid owner. |
| 108 | business-knowledge — concurrent source change prevents a stale summary from being saved | Fixture | Pass | Summary generation now inspects the owner plan. Added a paid owner. |
| 113 | business-knowledge — only one research executor can claim a queued run and failure becomes visible | Fixture | Pass | Research requires a trial check and previous-run lookup. |
| 114 | business-knowledge — research admission locks the workspace, reuses active runs and enforces cooldown | Policy conflict | Open | Application limits requests to five-minute intervals. Test specifies ten minutes. |
| 121 | calendar-dashboard — workspace search stays scoped to the owner and collaborator membership | Loader | Pass | Dashboard needed billing quotes, policy imports and Next navigation context. |
| 122 | calendar-dashboard — out-of-range and invalid pages are clamped without dropping ownership | Loader | Pass | Dashboard needed billing quotes, policy imports and Next navigation context. |
| 123 | calendar-dashboard — expired trials link to billing while complimentary access avoids a false warning | Loader | Pass | Dashboard needed billing quotes, policy imports and Next navigation context. |
| 124 | calendar-dashboard — unsigned visitors cannot query workspace data | Loader | Pass | Dashboard needed billing quotes, policy imports and Next navigation context. |
| 125 | calendar-dashboard — Billing shows the workspace tier and remaining trial days together | UI contract | Open | Billing navigation lacks the expected plan label. No payment transaction exercised. |
| 126 | calendar-dashboard — Billing distinguishes active, expired, complimentary and unselected plans | Loader | Pass | Dashboard needed billing quotes, policy imports and Next navigation context. |
| 127 | calendar-dashboard — first-time users see one creation prompt without an empty workspace list | Loader | Pass | Dashboard needed billing quotes, policy imports and Next navigation context. |
| 132 | calendar-import-navigation — confirmation keeps success visible; View calendar closes the modal before selecting Content and refreshing | UI contract | Open | The test cannot locate the import confirmation action in rendered props. |
| 193 | calendar-reset — reset blocks while a post is publishing | Fixture and risk | Open | Reset harness lacks WorkspaceDeletionConflict. Separate real storage tests cover transactions. Route assertions unresolved. |
| 194 | calendar-reset — reset clears only this calendar and removes files after committing | Fixture and risk | Open | Reset harness lacks WorkspaceDeletionConflict. Separate real storage tests cover transactions. Route assertions unresolved. |
| 195 | calendar-reset — transaction failure never deletes attached files | Fixture and risk | Open | Reset harness lacks WorkspaceDeletionConflict. Separate real storage tests cover transactions. Route assertions unresolved. |
| 206 | calendar-team — Inbox Agent can read and send replies without receiving AI setup facts | Fixture | Pass | Inbox sends now require an operation key and durable outbox. Verified scoped actor and private field checks using simulated delivery. |
| 247 | client-approval-withdrawal — a later client approval clears feedback and restores scheduling when auto-publishing is enabled | Fixture | Pass | Approval batches read request headers. Supplied Headers in route fixtures. |
| 279 | client-workspace-design — restored WhatsApp control retains the original edge tab and support destination | UI contract | Open | Support link placement and data attribute differ. This does not exercise the WhatsApp API. |
| 285 | content-batching — large calendars use small bounded calls and retain all original slot identities | Generation behavior | Open | Three calls observed against two expected. Cost and retry semantics require confirmation. |
| 286 | content-batching — failed batch is not automatically retried or returned as partial success | Generation behavior | Open | Three calls observed against two expected. Cost and retry semantics require confirmation. |
| 327 | creative-briefs — additive migration preserves old caption/script data and permits structured JSON | Environment | Pass | Supplied the disposable PGlite dependency explicitly. |
| 381 | customer-care-replies — draft route scopes lookup to workspace, preserves history, and never sends or persists a message | Fixture | Pass | Draft query also limits visibility by connection status. Asserted both allowed states and tenant ID. |
| 388 | customer-care-replies — automatic reply quota exhaustion pauses pending messages without consuming retries | Policy conflict | Open | Conversation workflow hands quota exhaustion to a teammate. Test expects a paused retry with a decrement. Retry accounting remains unresolved. |
| 423 | delivery-upload-reliability — locked delivery contains no original URLs, reviewer data, or private metadata image | UI contract | Open | Default metadata image differs after checks for original media links. |
| 467 | engage-package — Engage trial shares 50 replies across concurrent requests without a monthly reset | Policy conflict | Open | Engage shares the ten-credit trial cap. The test specifies 50. Entitlement decision required. |
| 481 | engage-plan-branding — new customers keep the no-card three-day trial setup in the branded layout | UI contract | Open | Trial branding and Agency access copy differ. The banner test now loads and exposes two failures. |
| 501 | help-links — canonical portfolio help escapes tenant subdomain routing | UI contract | Open | Expected and actual canonical help URLs differ. |
| 623 | knowledge-clarification — generation route never queues a request needing clarification | Generation behavior | Open | Authentication occurs before clarification. Test expects no auth call. No authentication gate was removed. |
| 639 | knowledge-index.integration — migration, isolation, concurrency, resumable indexing, updates/deletes and model upgrades | Fixture | Pass | Added owner and workspace tables for the trial exclusion in knowledge indexing. |
| 808 | post-editor-sections — Content keeps title, caption and hashtags together without mixing in strategy fields | UI contract | Open | Editor layout or field selectors differ. Verify editable and read-only modes before release. |
| 809 | post-editor-sections — Creative brief exposes strategy and direction without repeating audience-facing copy | UI contract | Open | Editor layout or field selectors differ. Verify editable and read-only modes before release. |
| 810 | post-editor-sections — existing guided editors retain all sections when no section filter is provided | UI contract | Open | Editor layout or field selectors differ. Verify editable and read-only modes before release. |
| 874 | publishing-application-handlers.integration — real Next handlers and browser requests against the actual application schema | Integration risk | Open | Running the previously unavailable cluster exposed handler failures detailed below. |
| 875 | publishing-application-integration — Stage 4C.6–4C.13 canonical application integration and cutover | Environment and fixture | Pass | Disposable PostgreSQL plus separate internal and client approval state. Pre-approval rejection is asserted. |
| 876 | publishing-authorization.integration — Stage 4C.3 durable external authorization and capability transport | Environment and fixture | Pass | Disposable PostgreSQL plus separate internal and client approval state. Pre-approval rejection is asserted. |
| 877 | publishing-canonical-worker.integration — Stage 4C.5 inactive canonical durable worker | Environment and fixture | Pass | Disposable PostgreSQL plus separate internal and client approval state. Pre-approval rejection is asserted. |
| 885 | publishing-canonical.integration — Stage 4C.1 disposable PostgreSQL canonical contract | Environment | Pass | Executed the real integration suite on private PostgreSQL sockets. |
| 905 | publishing-entrypoint-boundaries — unretired guards preserve inactive bodies; explicitly retired cron hosts perform no publishing | Publishing boundary | Open | Legacy entrypoint inventory differs at the public slug page. Requires host contract review. |
| 920 | publishing-final-refresh.integration — refresh rotation remains transactional and destination-fenced | Environment | Pass | Executed the real integration suite on private PostgreSQL sockets. |
| 932 | publishing-gateway — HTTP parser enforces body cap, duplicate keys, no CORS and no raw destination route | Environment | Pass | Ran gateway listener in a local test process with socket access. |
| 946 | publishing-host-bootstrap — default configuration and executable cannot connect or publish | Worker packaging | Pass | Built both disabled artifacts. Restored offline diagnostics and required both enablement gates for execution. |
| 947 | publishing-host-bootstrap — enabling without complete dependencies fails before IO and does not echo secrets | Worker packaging | Pass | Built both disabled artifacts. Restored offline diagnostics and required both enablement gates for execution. |
| 950 | publishing-intent-actions.integration — Stage 4A isolated PostgreSQL transactions and constraints | Environment | Pass | Executed the real integration suite on private PostgreSQL sockets. |
| 952 | publishing-launch-adjacent — analytics and inbox reads remain available while every public creation endpoint is denied | Application | Pass | Canonical hosts reject legacy publication before bootstrap while preserving authorized non-publication reads. |
| 954 | publishing-launch-adjacent — business-document deletion retains native authorization scope and delegates cleanup | Integration risk | Open | Business document deletion returned 500 instead of 200. Cleanup and authorization unproven. |
| 956 | publishing-launch-adjacent — legacy upsert callers divert to canonical routes or retired factories; intended Netlify tree excludes both publishers | Publishing boundary | Open | Instagram callback no longer matches expected diversion inventory. |
| 961 | publishing-launch-retirement — VPS artifact contains canonical execution and no obsolete publishing implementation | Worker packaging | Pass | Built both disabled artifacts. Restored offline diagnostics and required both enablement gates for execution. |
| 966 | publishing-native-composition.integration — native canonical worker composition uses only injected mock HTTP and exact durable authorization | Environment | Pass | Executed the real integration suite on private PostgreSQL sockets. |
| 967 | publishing-native-host.integration — actual publication handler through native VPS host with private PostgreSQL and mock storage/HTTP | Worker packaging | Pass | Built both disabled artifacts. Restored offline diagnostics and required both enablement gates for execution. |
| 140 | publishing-native-release — tests/publishing-native-release.test.mjs | Worker packaging | Pass | Built both disabled artifacts. Restored offline diagnostics and required both enablement gates for execution. |
| 970 | publishing-netlify-handoff — legacy native transport rejects all five platforms before fetch, including publication disguised as preparation | Publishing boundary | Open | Test requires all legacy transport retired. Explicit legacy deployments still call the adapter. Confirm serving protocol before release. |
| 972 | publishing-ownership-process.integration — Stage 3B independent processes and real connection failures | Environment | Pass | Executed the real integration suite on private PostgreSQL sockets. |
| 973 | publishing-ownership.integration — Stage 3A on fresh disposable PostgreSQL (no existing database) | Environment | Pass | Executed the real integration suite on private PostgreSQL sockets. |
| 978 | publishing-provider-operations.integration — accelerated platform and operational contracts | Environment and fixture | Pass | Disposable PostgreSQL plus separate internal and client approval state. Pre-approval rejection is asserted. |
| 979 | publishing-providers.integration — Stage 4C.4 isolated provider integration | Environment | Pass | Executed the real integration suite on private PostgreSQL sockets. |
| 980 | publishing-real-schema.integration — canonical proposal against the actual Prisma application schema | Environment and fixture | Pass | Disposable PostgreSQL plus separate internal and client approval state. Pre-approval rejection is asserted. |
| 991 | publishing-retention.integration — approved soft deletion cancels unsent work and retains external attempts without new send | Environment and fixture | Pass | Disposable PostgreSQL plus separate internal and client approval state. Pre-approval rejection is asserted. |
| 1002 | publishing-validation.integration — Stage 4C.2 policy adapters on disposable PostgreSQL | Environment and fixture | Pass | Disposable PostgreSQL plus separate internal and client approval state. Pre-approval rejection is asserted. |
| 1004 | randy-affirmative — isAffirmativeGoAhead detects common action go-aheads | Assistant behavior | Open | Go-ahead language classification differs. No change to confirmation rules. |
| 1092 | research-opportunities — research combines plan, knowledge and manager feedback while keeping private evidence out of the public focus | Fixture | Pass | Simulated paid owner lookup. Verified private evidence stays outside the public query. |
| 1093 | research-opportunities — Randy confirmed-topic research excludes saved preferences and websites from the public query | Fixture | Pass | Simulated paid owner lookup. Verified private evidence stays outside the public query. |
| 1107 | social-auto-reply-dispatch — dispatch registers targeted processing with the response lifecycle and awaits completion | Fixture | Pass | Added separate handoff notification dependency to the dispatch harness. |
| 1108 | social-auto-reply-dispatch — background failure is logged without rejecting the completed webhook | Fixture | Pass | Added separate handoff notification dependency to the dispatch harness. |
| 1132 | social-integrations — client revision cancels a scheduled post atomically | Fixture | Pass | Client revision requires a previously internally approved post. |
| 1168 | social-integrations — LinkedIn reconnection preserves previously granted analytics permission | Provider restriction | Open | LinkedIn onboarding gate stops the request before the analytics scope assertion. |
| 181 | vps-disabled-release — tests/vps-disabled-release.test.mjs | Worker packaging | Pass | Built both disabled artifacts. Restored offline diagnostics and required both enablement gates for execution. |
| 1364 | workspace-notifications — workspace alerts group approvals and link directly to the inbox and feedback | UI contract | Open | Workspace notification grouping or links differ from expectations. |
| 1384 | workspace-randy — ordinary chat queues a reply but never writes Business Knowledge automatically | Integration risk | Open | Randy chat and confirmed research returned 503 instead of queued status. Verify queue and worker contract. |
| 1385 | workspace-randy — research confirmation uses stored public topic and prevents duplicate starts | Integration risk | Open | Randy chat and confirmed research returned 503 instead of queued status. Verify queue and worker contract. |
| 1396 | workspace-section-navigation — every manager deep link renders the requested section before effects or hydration | Loader | Pass | Resolved navigation component and reporting imports. |
| 1397 | workspace-section-navigation — refreshing an OAuth return keeps Channels; removing callback flags does not change the section | Loader | Pass | Resolved navigation component and reporting imports. |
| 1398 | workspace-section-navigation — unavailable sections fall back only to a permitted section | Loader | Pass | Resolved navigation component and reporting imports. |
| 1399 | workspace-section-navigation — client workspace deep links render their requested section before effects | Loader | Pass | Resolved navigation component and reporting imports. |
| 1400 | workspace-section-navigation — channel callback cleanup preserves section, unrelated filters and hash without router navigation | Loader | Pass | Resolved navigation component and reporting imports. |
| 1401 | workspace-section-navigation — mobile workspace navigation exposes primary destinations and groups AI tools | UI contract | Open | Mobile navigation labels differ. Access filtering assertions incomplete. |
| 1402 | workspace-section-navigation — mobile navigation does not invent inaccessible workspace destinations | UI contract | Open | Mobile navigation labels differ. Access filtering assertions incomplete. |
| 1404 | workspace-section-navigation — workspace menu exposes a semantic active item and distinct icons for each section | Loader | Pass | Resolved navigation component and reporting imports. |
| 1405 | workspace-section-navigation — workspace help opens independently without replacing the current workspace | Loader | Pass | Resolved navigation component and reporting imports. |
| 1409 | workspace-setup-api — first-time generation is blocked before enqueueing or canonical dispatch | Fixture | Pass | Provided the trial lookup to keep setup checks independent of persistent databases. |
| 1410 | workspace-setup-api — generation proceeds with business sources and no brand voice | Fixture | Pass | Provided the trial lookup to keep setup checks independent of persistent databases. |
| 198 | workspace-storage-cleanup — tests/workspace-storage-cleanup.test.cjs | Application and fixture | Pass | Added missing soft-deletion columns and NULL handling. Database time now controls both lease checks. Verified overlapping cleanup workers. |
| 199 | workspace-subscription-banner — tests/workspace-subscription-banner.test.cjs | UI contract | Open | Trial branding and Agency access copy differ. The banner test now loads and exposes two failures. |
| 1438 | workspace-upload-completion — actual reservation and usage lock SQL executes in isolated PostgreSQL (PGlite) | Environment | Pass | Supplied the disposable PGlite dependency explicitly. |
| 1466 | workspace-video-uploads — actual migration permits poster-only metadata updates without review changes but retains creative-change trigger | Environment | Pass | Supplied the disposable PGlite dependency explicitly. |

## Publishing handler failures exposed by the database run

- confirmed import reuses existing mapping, duplicate rules, approvals and receipt — Imported item remained pending instead of approved
- signed X OAuth callback binds exact account/version and reconnect replay never exchanges twice — 403 !== 307
- Facebook explicit signed Page selection and LinkedIn member callback bind canonical versions — 403 !== 307
- actual LinkedIn Page picker preserves organization identity and selection replay — 'RECONNECT_LINKEDIN_REQUIRED'
- actual Instagram Facebook LinkedIn and X handlers complete mocked scheduling cancellation and publication journeys — 409 !== 200
- individual AI deletion and revision resubmission preserve native response contracts without scheduling — 409 !== 200
- historical excluded Netlify hosts are fenced in rehearsal and intended HTTP cron hosts are retired — Historical Netlify function file absent
- native billing adapters reuse actual rules in injected Prisma transactions with durable replay — 409 !== 200
- strict disabled launch composition registers actual billing and media hosts and renders workspace billing — 'NEXT_REDIRECT'
- actual admin DELETE reuses the email allowlist and cancels target unsent work without purging — 409 !== 200
