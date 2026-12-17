# Showwork Intelligence · Live collection verification

17 December 2026 · **Local demonstration only. Production release remains blocked.**

This supplement updates the [release decision](showwork-intelligence-final-decision.md) and [operator instructions](showwork-intelligence-deployment.md). No production deployment, migration, policy activation, provider authorisation or commercial release occurred.

## Try the local build

Use the isolated development database with `npm run db:local` and the existing `npm run dev` process on port 3000. Do not launch a second dev server against the same build directory. The local research account is stored privately in `~/.local/share/showwork-dev/research-login.txt`.

1. [Sign in](http://localhost:3000/login?next=/admin/intelligence) and open [Intelligence](http://localhost:3000/admin/intelligence). Check the synthetic badge. Overview shows trends and coverage. Use Industry Intelligence to compare industries and Social Media Intelligence → Compare social followers to see the synthetic networks.
2. Open Research Surveys. Create a public study, set its questions, targeting, schedule and response cap, then publish. Copy the link or embed, or download the QR. Test [the existing consumer study](http://localhost:3000/pulse/d0c0ffee-0000-4000-8000-000000000004) without signing in. Keep the private receipt for withdrawal. The [example QR](http://localhost:3000/api/pulse/d0c0ffee-0000-4000-8000-000000000004?qr=1) points to localhost, so it will not open this Mac from a separate phone.
3. In [workspace settings](http://localhost:3000/dashboard/calendars/demo-research?view=settings), expand Research Participation. The workspace owner can independently manage operations, benchmarking, business surveys, social, consumer and commercial permissions. Check the versioned receipt history in the database. No research field was added to workspace creation. Declining does not change the subscription.
4. In Consumer Intelligence choose the synthetic purchase intentions survey and group by country. In the assistant try “Compare social followers by industry”. Use Report Builder and Export Centre with eligible filters. A separate authorised reviewer is required where approval applies. The demo login does not confer all governance or review capabilities.

The seed scripts for businesses, studies and live research populated 3,054 fictional panel businesses over 12 months, 183,240 monthly network observations across five platforms and 3,000 synthetic consumer responses across Lagos, Accra, Nairobi and Cape Town. Consumer responses span 41 days. The Cedar Studio workspace is separate. These are fixtures, not connected accounts. The demo requires an isolated database, local policies and separate seed credentials. Never promote this database, its secrets or its policy rows. Demo social reads require development mode and the development database. Synthetic response inserts are database constrained. The analytical layer excludes demo business IDs outside development and commercial queries exclude demo IDs and synthetic study titles.

## Source and rights matrix

“Internal” below means restricted aggregate research after the relevant permission, active policy and verification checks. Workspace access is independent. No provider grant was verified live in this run. Scope names describe adapter checks, not evidence of permission to reuse data.

| Source | Workspace or collection | Internal analysis and outstanding conditions | Commercial distribution |
|---|---|---|---|
| Business registration | Company, industry, country and city | Verified opt-in enrolment and classification. Joins measure research enrolment, not all registrations | Blocked |
| Marketing and delivery | Content, publication transitions, approvals, revisions, team activity, linked projects, tasks and late completions | Workflow participation. Activity, retention, comparisons and observed counts. Benchmarking also needs its own grant. No private content | Blocked |
| Technology | Saved AI generations | Adoption indicator only. Other technologies can be surveyed | Blocked |
| Business Pulse | Voluntary confidence, growth, adoption, reported demand and other structured responses | Business perspective only, target and dates enforced | Only approved closed business studies with separate consent and review |
| Public Pulse | Anonymous survey choices, ratings, ranges and encrypted text | Structured counts by survey. Text excluded from aggregates. Browser controls cannot establish unique people | Blocked |
| Hosted enquiries, intent, interest, pricing, barriers, feedback and satisfaction | Distinct Pulse studies using hosted links, QR or embeds | Stated responses, not transactions. No automatic ingestion of CRM or messaging logs | Blocked |
| Merchant settlements | Signed merchant attestation with business-specific secret, reference, consent receipt and event date | Verified business, consumer opt-in, active policy and reviewed purchase rights. Refund or withdrawal removes the reference. No merchant connected or independently reconciled | Blocked |
| Instagram | Workspace follower, reach, media interactions, saves and views where available | Followers only. Recorded instagram_manage_insights or instagram_business_manage_insights and separate reuse rights | Blocked |
| Facebook Pages | Page and post reach, engagement, comments | Followers only when supplied. pages_read_engagement and read_insights. Health also checks pages_read_user_content | Blocked |
| TikTok | Profile and video statistics | Followers only with user.info.stats. Health also checks user.info.basic and video.list | Blocked |
| WhatsApp | Authorised messaging and delivery operations | Connection health only. No messages, intent, timing or derived research. Check whatsapp_business_messaging and whatsapp_business_management | Blocked |
| LinkedIn | Existing adapter where permitted, post analytics with r_member_postAnalytics | New public connections remain disabled. Follower query also requires r_member_profileAnalytics and actual snapshots | Blocked |
| X | Existing post metrics where permitted, tweet.read and users.read | New public connections remain disabled. Followers require users.read and actual snapshots | Blocked |
| Billing and confidential customer content | Existing subscribed product functions only | No pooled research | Blocked |

Social comparisons use the last available account snapshot each month, averaged per business and network. Missing metrics stay missing. Live rows require active ownership, connected status, a stored unexpired credential where expiry is known, recorded scopes, no recorded sync error, social and benchmarking participation, a provider allowlist and a current reviewed rights record for the metric and purpose. Snapshots must postdate grants, connection and approval. Stored status cannot prove that an external token still works. Reporting uses the existing sync queue, historical snapshots, throttling and retry handling. Health summarises common grants, availability and sync status without copying tokens or private messages.

The 13 views share the existing analytical layer. Interpret samples by measure. Public studies count responses, business measures count contributors and multiple choice can overlap. Small groups and complements are suppressed. Internal groups need at least 30 contributors and a maximum 10% contributor share. Commercial business Pulse has a separate 100 minimum, complement and ownership checks, rounded counts, independent inspection and approval. Findings concern participating groups only. They establish neither causality nor national prevalence. Assistant requests use controlled measures and cannot authorise data sources. No new live AI provider test was performed for these measures.

## Operational controls

- Migration `202612170001_live_research` was applied only to isolated development. SHA-256 is `66a9613f1a843b7f03d6ebdfbc744859f04abf270dbd2bef843a206a2045c94d`. Local count is 156. The last read-only production comparison found 153 successful matching migrations. Recheck before any release. The three pending migrations in the runbook require approval.
- Use the existing role map, administrator MFA and governance audit. Approval requires the source in `INTELLIGENCE_APPROVED_SOURCES`, its policy capability, evidence and expiry. Keep commercial survey IDs empty until specifically approved. Review provider, metric, purpose, evidence, reviewer and validity in `intelligence.rights` independently. There is no automatic provider rights approval.
- Set a private random `PULSE_SIGNING_KEY` of at least 32 characters and a base64 32-byte `INTELLIGENCE_EXPORT_KEY`. Keep both stable. Set the canonical HTTPS origin in `NEXT_PUBLIC_APP_URL`. Only trust `PULSE_TRUST_PROXY=true` if ingress overwrites X-Real-IP and clients cannot reach the origin directly. Public forms use origin checks, a timed challenge, honeypot, submission throttling, browser deduplication and private withdrawal receipts. No login required.
- Keep `INTELLIGENCE_SOCIAL_PROVIDERS` empty until review. Use comma-separated uppercase adapter names without spaces. The independent merchant key map `INTELLIGENCE_MERCHANT_KEYS` is JSON keyed by provider then business ID. Use a unique high-entropy secret per pair. POST to `/api/intelligence/purchase` with Content-Length, x-pulse-time in epoch milliseconds and x-pulse-signature as hex HMAC-SHA256 over timestamp, a period and exact JSON bytes. Fields are provider, business, reference, consent, occurred and status (settled, withdrawn or refunded). Use opaque references. Never send card details, customer names or messages. Validate the upstream evidence and refund feed before authorising a merchant.
- Reuse authenticated POST jobs at `/api/cron/reporting-sync` and `/api/cron/intelligence` with CRON_SECRET. Check scheduler ownership before enabling any timer. The latter uses an advisory lock and statement timeout. `INTELLIGENCE_COLLECTION_WORKER=true` runs recurring waves (7, 30 or 90 days), eligible workspace invitations and daily health summaries. Individual waves have distinct study IDs. The timer must keep running for expiry even when new collection is disabled.
- Retain public responses, purchases and business answers for 90 days, health for about 90 days, purpose receipts for 24 months and audit entries for 12 months. Workflow events expire after 92 days and monthly facts after the rolling 12-month cutoff. Withdrawal removes relevant research records or excludes the revoked grant from queries. It cannot recall files already downloaded. Workspace social reporting remains independent.

## Verification and release decision

| Check | Result |
|---|---|
| Full regression run | 1,821 passed, zero failures and zero skips in 410 seconds. This run began before the final permission, retention and test edits |
| Final focused rerun | 24 passed, zero failures and zero skips. Included temporary PostgreSQL, synthetic recovery, publication tracking, survey suppression and withdrawal, recurring waves, merchant signature rejection, duplicate and refund replay prevention, database runtime and worker packaging |
| Browser coverage | Automated 13-view navigation, report round trip and five downloads. Separate localhost Chrome checks passed login, workspace settings, public submission, withdrawal, QR download, survey builder access and 30 social comparison rows |
| Static checks | TypeScript no-emit check and git diff whitespace check passed |
| Remaining verification | No fresh production build, live merchant, external social grant, real payment, provider renewal, public embed on an external host, production load or full production restore was verified in this pass |

**NO-GO.** Keep all [previous blockers](showwork-intelligence-final-decision.md) open. Confirm actual VPS access, scheduler ownership, monitoring, costs, performance, runtime credentials and a rehearsed recovery using an approved isolated environment. The historical customer archive in Git history still requires incident review. Automatic approval review rejected restoring customer data locally because of the exposure risk. Synthetic recovery is insufficient for release clearance. Review all uncommitted files and migration checksums, validate current schema compatibility and obtain explicit approval before deployment or activation.
