# Showwork Intelligence production decision

**16 December 2026 · NO GO**

No release, production database change, production job, live posting or billing transaction was performed. All database writes went to disposable environments. The development and Netlify production database URLs matched. TLS-verified read-only queries inspected the catalog, migration history, source flags and aggregate connection metadata. This establishes the state of that configured database only.

## Blocking findings

1. Both Intelligence migrations are already recorded as finished and match the files. The eight relevant public tables contain the expected column names. The internal review trigger is enabled. Migration 20261024090000_calendar_internal_review has a different checksum even after common newline variations. Its original applied SQL and backfill equivalence are unverified. Do not replay the Intelligence migrations or overwrite migration history.
2. App-level publishing tests still fail on signed callbacks, approval of imported content, provider scheduling, revision handling and administrator deletion. The actual TikTok consent and scheduling test, client approval after workspace rename, protected post deletion, quota replay, native host startup and authorization checks passed on isolated PostgreSQL. Production OAuth and dispatch remain unverified.
3. The billing integration test now passes its trial-limit, paid workspace creation and replay assertions before encountering an expired upload session. Another billing render receives NEXT_REDIRECT. Trial policy currently limits Engage to 10 credits while the test expects 50. No live payment or customer plan was changed. Neither correct production charging nor the absence of entitlement regressions can be certified.
4. Workspace reset tests lack the deletion service dependency. The document route fixture expects immediate file deletion while the implementation queues cleanup. A separate disposable SQL suite verified cleanup, summary invalidation and rollback. The remaining route and admin deletion failures still block approval. The legacy publishing test expects retirement even without an installed canonical host. Disabling legacy publication globally broke active provider paths during validation. The final code rejects it on canonical hosts and preserves legacy provider behavior. The serving protocol and intended retirement decision are unresolved.
5. The VPS host, backup restore, production traffic impact and existing scheduler ownership were not verified. No systemd manager was available locally. All three source policies were disabled on the configured database. No commercial or provider pooling was enabled.

## Test evidence

| Run | Result |
|---|---|
| Production Next.js build using isolated configuration, TypeScript and whitespace checks | Passed |
| Main repository batch, including disposable PGlite | 1,426 passed, 33 failed, no skips |
| PostgreSQL 17.7 and local gateway batch | 339 passed, 16 failed, no skips |
| Subsequent rerun of the failing application-handler suite | 27 passed, 11 failed including its parent, down from 16 failures |
| Intelligence unit and PGlite integration | 14 passed |
| Separate PostgreSQL workspace journey with live development model | Passed |
| Chrome using the real Studio, synthetic authentication and disposable SQL | 13 sections passed the scripted checks |

The two full batches contained 1,814 tests including suite parents. Their combined result was 1,765 passes and 49 failures. The focused rerun overlaps those totals. It recovered five handler checks. Across the original 91 failure entries, 58 cleared and 33 remain open. File failures and suites now expose more individual checks. See the [91-entry register and latest nested failures](showwork-intelligence-release-checks.md). The full batches were not repeated after the final handler fixture corrections.

## What was verified

A private PostgreSQL cluster started with the current public Prisma schema and a pre-existing calendar. Both Intelligence migrations applied. The existing calendar remained readable with its original name. Creation accepted Company Name, Industry, Country and City alone. For an unconfigured trial account Creator is the default. Change plan remains optional, existing subscriptions keep their plan and the Engage entry point specifies Engage. The resulting profile was not enrolled until its owner opted in. A real route with simulated signed-in identity created the workspace. This was not a browser signup against a production session.

A second owner could neither inspect nor join that workspace. Cross-origin writes and unauthenticated cron requests failed. The admin challenge rejected an unverified query and a reused code. Tests covered session binding and expiry, all 17 privileged actions denied to a view-only account, and their audit records. A 30-business panel yielded a measured mean of one post per business and produced a PDF. Withdrawal reduced the sample to 29 and suppressed the cell. Tests also covered expired audit cleanup, duplicate refresh, authenticated encryption, export privilege removal, separate commercial review and consent revocation. These checks do not prove resistance to every overlapping-query inference or cover every role combination.

| Section | Interaction or evidence |
|---|---|
| Overview | Initial statistics, mobile rerun |
| Business Intelligence | Country exclusion, empty result, reset and saved filters |
| Industry Intelligence | Industry selection, table counts, eight visual styles and geography map |
| Social Media Intelligence | Recorded access refresh, provider restrictions |
| Consumer Intelligence | Survey results and an empty survey after multi-measure analysis |
| Operational Intelligence | Approved operational analysis |
| Market Opportunity Intelligence | Observed measurements and hypothesis rendering |
| Research Surveys | Create, publish, unpublish, republish and review |
| AI Research Assistant | Multi-measure prompt, draft handoff, provider and access tests |
| Report Builder | Reorder, remove and add commentary, save and reopen a multi-measure configuration |
| Export Centre | PDF, CSV, XLSX, PNG and SVG downloads. Commercial controls also exercised via API |
| Data Governance | Revoke and restore verification, suspend and enable workflow policy |
| Settings | All six default visualization options |

The UI run found and fixed unrelated workflow tables appearing on an empty survey. It did not cover every commercial button, failure retry, browser, signed-in MFA screen or administrative combination. Download validation covered representative content, file structure and image dimensions. It did not include independent visual inspection of every PDF page.

## Provider evidence

Development had an OpenAI key and OPENAI_CONTENT_MODEL, without dedicated Intelligence configuration. A process-only override selected gpt-6.1-sol. No persistent environment settings changed. Three provider-backed queries returned expected results on synthetic SQL facts. December content averages were one for fashion and two for textiles. The two-month textiles trend was three then two. Ghana had no eligible records and returned no rows. The parser now recognizes spelled-out month counts. Restricted social, message, revenue and invalid measure requests failed. The external model chooses a constrained plan. SQL computes results, and local code produces narrative, charts and reports. No model received tenant rows or credentials. These examples cannot establish accuracy for every question.

## Recorded provider access

Times are 16 December in Lagos. Sync is the latest recorded general or messaging sync across links and does not certify individual metric retrieval. Stored permission metadata cannot prove live token validity, app review or a successful API call. The counts below exclude disconnected links.

| Platform | Connected and recorded grants | Workspace capabilities and gaps | Latest sync |
|---|---|---|---|
| Instagram | 7 of 7 had instagram_manage_insights or instagram_business_manage_insights. Both login families were present | Account and media insights can include followers, reach, views, interactions and saves. Comment, messaging and publishing permissions differ by login and account. No Insights scope gap in connected records | 12:36 WAT |
| Facebook | 7 connected. All recorded pages_read_engagement, pages_manage_posts and pages_messaging. One recorded read_insights and one pages_read_user_content | Page and post analytics where supported. Six lacked recorded Insights and six lacked recorded user-content access. Verify each Page independently before using reach or comments | 12:06 WAT |
| TikTok | 14 connected. All 14 recorded user.info.stats and video.list. Two access-token expiry timestamps were in the past. One additional link needed reauthorization | Profile statistics, public video lists, views, likes, comments and shares. Check user.info.basic, refresh results and video.publish separately. An expired access token may still be refreshable | 12:51 WAT |
| WhatsApp | No active WhatsApp link in SocialConnection | No verified metrics. Both whatsapp_business_management and whatsapp_business_messaging are required by the connector. A scope on a Facebook grant is not a connected WhatsApp business. Messaging and delivery status only | None |

The aggregate health query flagged a sync or authentication issue on each connected platform. The dashboard now recognizes equivalent Instagram Insights grants across login types and lists both WhatsApp requirements. Provider metrics, inbox bodies and individual survey text remain excluded from pooled and commercial intelligence. Workflow and Pulse use separate policies.

## Operations and costs

The configured Intelligence tables occupied about 312 kB at inspection. The 48,000-fact synthetic comparison took 2.87 seconds during the main run. This is a local sample, not a production capacity guarantee. Application writes execute synchronous triggers, so lock contention and shared database pressure remain possible. The scheduled transaction has a 15-second statement and 45-second transaction timeout. An advisory lock prevents simultaneous refreshes. The timer processes at most one queued export per hourly invocation, roughly 24 per day before retries or delays. Encrypted exports consume database storage. Cron logging includes duration, errors and whether aggregation ran.

No verified VPS resource budget, provider price schedule, production cost rates or backup recovery time was available. The three successful live questions consumed 932 total tokens. Cost requires separate input and output usage and approved per-million rates. Database growth, compute and egress also depend on actual volume. No dollar estimate was assumed.

The [ordered deployment and rollback commands](showwork-intelligence-deployment.md) are conditional on the documented VPS layout. Bash syntax checks passed. They were not executed against production. Manual approval, migration reconciliation, protected credentials, restore verification, platform consent and production load evidence remain prerequisites.
