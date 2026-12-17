# Showwork Intelligence | Architecture review

16 December 2026 · Decision requested · No collection or deployment authorised

**Recommendation.** Start with a voluntary pilot measuring how long content waits for review. Use PostgreSQL, fixed monthly cohorts and a restricted internal report. Keep the reporting worker independent from channel renewal, inbox processing and publishing. Defer consumer research, benchmarks, exports, AI inference and external APIs. A useful early outcome is a defensible answer to “Where do participating businesses wait longest for approval?”

This review covers the repository, public notices and published policy material. It did not access customer records, backups, secrets, production configuration, app-review decisions, private agreements or live database statistics. Feature presence establishes technical capability only. No historical dataset is cleared for secondary use by this review.

## 1. Existing systems and evidence

The Next.js application uses Prisma and PostgreSQL ([schema](../../prisma/schema.prisma)). [Database selection](../../lib/db.ts) can enforce a canonical publishing database. Check the deployed mode before attaching instrumentation. The repository also contains VPS services, workers and Netlify configuration. Confirm which processes are active and identify a single scheduler owner.

| Area and source | Available today within the original service purpose | Limits for intelligence |
|---|---|---|
| Creator, SocialCalendar, CalendarCollaborator, CalendarInvite | Account age, manager, workspace setup, membership and access | One agency can own many calendars. A calendar can represent a brand or campaign. Neither accounts nor calendars reliably count independent businesses. |
| CalendarPost, CalendarImport, CalendarPostAiGeneration, SocialCalendar | Creation, date, draft flag, platform, optional free-text format/category, latest internal and client decisions, plan submission and approval times | Deleted rows, imports, regenerated drafts and re-review bias counts. Latest timestamps cannot reconstruct every approval round. |
| CalendarTeamActivity, WorkspaceNotification, CalendarPostTeamFeedback | Some team actions, feedback and keyed notices | Selective product records containing names, emails or text. Unsuitable as a complete analytics stream. |
| PublishedSocialPost, SocialAccountPost, SocialAccountMetricSnapshot, SocialPostMetricSnapshot, ReportingInsight | Per-channel publications, native feed, dated account and post metrics, recommendations | Provider lineage, scope gaps, missing days and repeated cumulative snapshots. Exclude from pooled reports, including AI summaries. |
| SocialLeadConversation, SocialLeadMessage, InboxFollowUp, InboxHandoffNotification, SocialInboxOutbound | Direction, provider times, imported history, AI flags, send state, assignment, waiting and resolution fields | Restricted customer information. Current state loses past reopenings. AI-generated can include human-assisted work. Exclude even counts and timing from shared use. |
| CalendarLead, CalendarLeadMilestone, LeadAnalyticsTracking | Manual, import and social sources, hot and customer milestones | [Reporting](../../lib/reporting/data.ts) can fall back to current status. A label does not verify a sale. Mixed lineage stays excluded. |
| ManagedProject, Project, Task, Milestone, MediaReview | Linked delivery, publication time, task due and completion times, current reviews and revision signals | [Media review](../../app/api/media/[mediaId]/review/route.ts) supports changes and removal. Publishing a gallery does not prove final acceptance. Count linked records once. |
| Creator billing fields, PaymentRecord, PaymentRevenueReceipt, offers and subscriptions | Plan state, trial and live revenue classifications | Separate complimentary access, trials, refunds and renewals. Showwork subscriptions cannot verify sales by Showwork customers. |
| ContentWorkspaceUsage, AiGenerationJob, BusinessResearchRun, KnowledgePassage | Cycle quotas, job states, some latency and provider usage | Quotas are not invoices. [Knowledge provider](../../lib/knowledge/hybrid/provider.ts) reports some token usage. No complete per-call cost ledger established. Exclude prompts, vectors, job payloads and results. |

[Admin analytics](../../lib/adminAnalytics.ts) already combines operational activity in SQL, counts creators and uses Lagos date windows. Preserve its historical definitions. [Reporting jobs](../../lib/reporting/jobs.ts) and the [VPS timer](../../deploy/vps/showwork-reporting.timer) demonstrate durable work claims and retries. [Reporting adapters](../../lib/reporting/adapters) cover five platforms, with access varying by account. Reuse scheduling patterns without importing those datasets. [Admin layout](../../app/admin/layout.tsx) uses an email allowlist. It needs finer permissions for this purpose.

Before sizing, obtain approved aggregate diagnostics on a replica or staging copy with synthetic data. Measure row growth, missing dates, duplicate publication paths, agency concentration, schedule lag, query latency, disk, WAL, backup capacity and pool saturation. Confirm schema drift against migrations. Inventory data locations, processors, log sinks and backup expiry with operations.

## 2. Permission register and launch gates

**Immediately feasible** — define metrics, test synthetic events, validate existing service counters within their documented purposes and prepare the optional profile. Keep new collection off until purpose, notice, authority, legal basis and retention have been approved. No retrospective enrolment or inference from names, demo forms, contact details, IP addresses, uploaded files or AI business summaries.

The [privacy notice](../../app/privacy/page.tsx) describes service improvement and limits connected accounts to authorised functionality. [Terms](../../app/terms/page.tsx) recognise provider restrictions. These do not establish rights to conduct commercial research. For each row below, record controller, data subjects, source contract/version, lawful basis, permitted recipients, geography, review date, expiry and accountable approver.

| Purpose | Proposed basis for review and default decision |
|---|---|
| Deliver requested tenant features | Existing instructions and service terms. Evaluate contract necessity for the contracting individual and processor instructions for client data. Keep tenant outputs inside existing permissions. |
| First-party reliability, security and service quality | Evaluate legitimate interests with documented necessity, balancing, minimisation and objections. Document specific legal duties for mandatory records. Keep operational telemetry separate. |
| Voluntary classification and internal research | Separate, informed, unbundled opt-in by an authorised business representative. Establish a basis for any personal data independently, including staff, sole traders and reviewers. A manager cannot grant blanket consent for them. Exclude individual-level measurement. |
| Subscription and AI economics | Restrict to authorised finance or product operations. Review a separate basis and contract terms before joining to research cohorts. Never ingest payment references, billing contacts or prompts. |
| Provider data, imported history, customer research | Deny all secondary processing by default, including metadata, timings, derived features, embeddings and model training. Require explicit written scope analysis for each source and purpose before any change. |
| Benchmarking, licensing, exports and recommendations | Separate future grants, legal review, release testing and commercial approval. Internal permission never propagates automatically. |

Use the [Nigeria Data Protection Act 2023](https://ndpc.gov.ng/wp-content/uploads/2024/03/Nigeria_Data_Protection_Act_2023.pdf) §§24–29, 34–43 and [NDPC GAID 2025](https://ndpc.gov.ng/wp-content/uploads/2025/07/NDP-ACT-GAID-2025-MARCH-20TH.pdf) for the compliance workstream. Have Nigerian privacy counsel determine controller/processor roles per purpose, conduct a DPIA before the pilot, assess registration and DPO obligations, document rights handling, incident escalation, international transfers, processor agreements and any regulatory consultation. Assess each expansion country separately. Do not rely on a generic research exemption.

[Meta’s data handling FAQ](https://developers.facebook.com/docs/resp-plat-initiatives/individual-processes/data-handling-questions/faqs/) describes broad platform data coverage. Confirm the [Platform Terms](https://developers.facebook.com/terms/) directly with counsel, as the full text was inaccessible during review. The [WhatsApp messaging policy](https://business.whatsapp.com/policy) limits use of certain person data to messaging needs. Its distinction for thread content grants no affirmative research permission. Review [WhatsApp solution terms](https://www.whatsapp.com/legal/business-solution-terms), [TikTok developer terms](https://www.tiktok.com/legal/page/global/tik-tok-developer-terms-of-service/en), app-specific approvals and regional contracts. Keep Facebook, Instagram, WhatsApp, TikTok, LinkedIn and X excluded until independently cleared. Block unknown and mixed sources before ingestion. A product opt-in cannot override provider terms.

## 3. Proposed PostgreSQL design

Separate roles and schemas on the existing cluster initially. Treat pseudonymous rows as confidential. Use an isolated warehouse only if measured contention, residency or permission boundaries require it.

| Proposed relation | Key fields and invariants |
|---|---|
| control.business and business_binding | Random business ID, controlling-group ID, tenant ID, resource type, resource ID, authority evidence, effective interval. One active binding per resource. Require confirmed agency authority. Unverified groups excluded. |
| control.profile_version | Business ID, effective interval, taxonomy version, industry/subindustry, size band, country, state, city codes, B2B/B2C/both, optional employees and marketing team counts. Child code sets for product/service categories and primary marketing/sales channels. |
| control.policy and grant_history | Immutable policy version, source, purpose, scope, basis, terms evidence and expiry. Business grant version, authorising role, notice version, granted/withdrawn times and receipt. Record denial and expiration. |
| control.outbox | Opaque event key, binding and grant versions, allowlisted envelope, attempts, lease expiry and next retry. Unique operation/transition key. |
| analytics.event | Event key, purpose-specific business and workflow tokens, event name, source, occurrence and receipt times in UTC, schema, policy, grant and profile versions, usage scope, bounded typed measures. No arbitrary JSON. |
| analytics.metric_definition and contribution | Versioned formula, unit, source eligibility, numerator, denominator, clipping and completeness rules. Unique business, metric version, period and approved dimension set. Retain lineage for removal. |
| release.cell and release.manifest | Immutable release version, safe dimensions, period, metric, protected sample and coverage, estimate, quality state, as-of watermark and policy epoch. Only approved cells readable. |
| control.erasure_job and audit_log | Request key, scope, affected periods, progress and verification. Append-only restricted audit of grants, policy changes, access, denials and releases. Do not include underlying content. |

Offer a skippable profile in business settings, independent of onboarding and connection flows. Support corrections, clearing fields, withdrawal and versioned notices. Use a controlled industry hierarchy with a documented mapping to industry standards, country-specific location codes, unknown values and validation of parent-child codes and nonnegative counts. Collect ranges by preference, encrypt optional exact counts, release only bands. Avoid city-level releases initially. Resolve profile as of activity time. A midmonth change uses the first qualifying event’s profile for that business-month. Never silently merge businesses by name.

## 4. Capture and processing

1. At the server-side transition, validate authority, tenant binding, original source, research grant and effective policy. Emit only eligible first-party events. Unknown, revoked or unavailable checks skip capture. Do not send restricted data into a queue for later filtering.
2. In the existing transaction, append a small outbox row after a successful conditional write. Derive an opaque HMAC key from tenant, object, transition version and event name using a protected key. Retry with the same key. Use a bounded savepoint where supported and tested. If transaction safety cannot be guaranteed, defer that integration. No remote analytics calls on user paths.
3. A separate worker claims short batches with row locks and SKIP LOCKED, rechecks policy and current grant, validates enums, rejects unexpected fields and impossible times, and inserts idempotently. Use a unique dedupe registry if partitioning by month. Index pending work by due time and events by subject and time. Quarantine reason codes without payloads.
4. Recompute affected business-day facts nightly and monthly cohorts after a seven-day lateness window. Handle reordered events by workflow round and occurrence time. Queue late corrections for controlled re-release. Use a consistent input watermark and atomic manifest switch. A failed run leaves the prior valid release intact unless revoked.
5. Limit to one worker initially, bounded batches and a separate small pool. Monitor backlog, retries, exclusions, duplicates, missing pair rates, DB waits and app p95. Pause ingestion or processing independently on regression. Keep reporting and publication jobs independent.

Initial event dictionary, all schema v1, first-party workflow source, internal operations research only, subject to grant. Each event carries the full envelope above. Do not log captions, notes, actor IDs, account handles, URLs, message bodies or customer identifiers.

| Event family | Trigger and allowed properties |
|---|---|
| content.created, content.committed, content.cancelled | First saved non-draft, plan freeze or cancellation. Controlled format, category, creation mode and planned day. Separate imports. |
| review.requested, review.decided | Committed round start or first valid decision. Opaque round key, internal/client stage and approve/revise code. Reopening creates a new round. |
| workflow.assigned, workflow.completed, feature.used | Confirmed handoff, completion or meaningful successful action. Role class and feature code only. No employee ranking. |
| ai.job_finished | Job terminal state, feature and result class. Keep model, token usage, retries and price version in a separate finance ledger per billable call. |
| delivery.started, delivery.submitted, delivery.accepted, delivery.reopened | Explicit project transitions, category and coded delay reason. Reuse review rounds. |
| subscription.changed | Finance-only event from reconciled entitlement changes. Plan band and transition only. Separate policy and scope. |

Instrument [post creation](../../app/api/calendars/[id]/posts/route.ts), import and AI acceptance paths, [client review](../../app/api/social-calendar/[slug]/posts/[postId]/review/route.ts), [internal review](../../lib/calendarInternalReview.ts), plan responses, managed-project tasks, delivery reviews and AI worker completion. Audit canonical and legacy paths for one logical producer. Do not add tracking to provider callbacks. Explicitly tag imported and provider-assisted origins at creation. Skip unproven lineage.

## 5. Metrics and coverage

Use half-open calendar months in Africa/Lagos for Nigeria. Record UTC instants and a versioned reporting timezone for each market. Use one contribution per business per metric and period. Show medians alongside averages and explicitly report missingness. Never coalesce unknown results to zero.

| Report | Definition and eligibility |
|---|---|
| Business distribution | Distinct verified enrolled businesses with at least one qualifying action in period, grouped by volunteered classifications. Report unknown separately when safe. Track enrolment changes alongside activity. |
| Creation and completion | Count first saved non-drafts by format/category per active business-week. Divide frozen plan items reaching final approval by due date by all items committed for that period. Count later cancellations separately and keep them in the original denominator. |
| Approval and bottlenecks | For rounds started in month, measure request to first decision by stage and outcome. Approval duration uses approved rounds only. Report revisions per submitted item, overdue open rounds, stage wait median and p90. Freeze a 30-day observation horizon and flag immature cohorts. Elapsed time includes waiting. Measuring active labour requires separate research and permission. |
| Publishing | Initially measure first-party schedule adherence as planned weeks with scheduling actions divided by planned weeks. Label explicitly. Actual publication consistency requires cleared success evidence per planned week. |
| Collaboration and adoption | Share of eligible businesses completing a role handoff, using AI successfully or using each feature. Activation within 14 days of enrolment and month-one return after first meaningful action use fully observed cohorts. Exclude passive visits and automatic retries. |
| Project Delivery | Start to explicit acceptance, submission to client decision, revisions per project, on-time task completions over tasks due, reopened share and coded delay frequencies by voluntary category. Report unfinished cases separately. |
| Subscription and AI costs | Paid starts, renewals and churn by effective entitlement period, with trials, refunds and comps separate. Reconcile provider billable requests, cached input, output and tool charges against invoices. Count failures and retries for cost, once per completed job for adoption. |

**Worked validation fixture.** Business A has approved waits of 2 and 6 hours and B has one of 10 hours. The equal-business average is 7 hours. The pooled round average is 6 hours. Use the former for comparisons. Neither figure is releasable from two businesses.

### Conditional metrics kept outside cross-business intelligence

Only evaluate these within a separately authorised workspace service. Do not create new raw stores. If terms disallow the computation, omit it entirely.

- **Engage.** Define an episode from first inbound after opening/reopening until explicit resolution. Collapse inbound bursts, exclude imported history, duplicates and failed outbound messages. Measure first successful response and first human response separately, resolution time, unresolved age and unanswered share after 24 hours for mature episodes. Group volumes by local hour. Separate AI-only, assisted, human-only and unknown using execution provenance. Measure actual human replies after AI control, distinct from offered handoffs. Follow-up response within 72 hours of successful send is observational and cannot establish causation.
- **Demand.** Exclude topic, intent, objections, pricing, stock, delivery, preferences, complaint and seasonal classifications from the pilot, including locally inferred tags. A future alternative is a separate voluntary structured survey with an independently reviewed research notice. Keep survey samples distinct. A confirmed purchase requires an authorised matched order or settled payment, deduplicated and adjusted for refunds. No matching commerce feed was established.
- **Social performance.** Where separately cleared, define engagement numerator and denominator by provider and compare at equal post ages and local publication time. Use follower endpoint differences on the same linked account. Exclude broken coverage and zero denominators. Never sum cumulative snapshots or assume cross-platform equivalence.

## 6. Access, privacy and lifecycle

Build **Showwork Intelligence** at proposed /admin/intelligence with Business, Marketing, Engagement and Platform sections. Include Delivery within operations. Show excluded sections as unavailable with the reason. Display period, sample band, eligible denominator and coverage band, freshness, exclusions, metric definition and methodology version. Label the population “Participating Showwork businesses” and disclose selection bias, agency concentration and missing industries. No national extrapolation.

- Require authenticated admin plus an explicit intelligence role and MFA. Recheck every server route and API. Separate analyst read, privacy administration and release approval. Give dashboard credentials SELECT on approved release views only. Deny direct operational, identity-map and contribution access. Enforce tenant-scoped settings with server permissions and PostgreSQL row policies using transaction-local scope, non-owner roles and no bypass. Test pool reuse. No shared caches or client-side suppression.
- Start with monthly releases and one approved dimension at a time from industry, country/state or size. Date ranges return approved month cells only. No arbitrary intersections, drill-through or exports. Proposed minimum per cell and denominator is 30 verified businesses across at least 10 independent controlling groups. Suppress if a single group supplies over 10% of businesses or weighted value, or if outcomes or complements are rare. Bound contributions before aggregation. Pilot approval wait cap is 30 days. Suppress related totals and complementary cells and test overlapping releases for subtraction attacks. Band counts, round estimates and withhold unsafe changes. Thresholds alone cannot establish anonymity. Require independent re-identification testing before wider release.
- Use TLS, encrypted storage and backups, envelope encryption for sensitive bindings and evidence, separate managed keys and rotation, log redaction, access review and incident drills. Keep operational credentials out of analytics. Verify hosting controls before activation.
- Proposed maximum retention pending review: remove delivered outbox records within 7 days, raw events after 90 days, necessary pseudonymous monthly contributions and internal releases after 13 months, security logs after 12 months. Expire abandoned jobs and preserve minimal withdrawal evidence on an approved schedule. Retain no linkable data beyond its purpose. Handle legal holds separately.
- Withdrawal immediately closes the grant, invalidates affected release manifests and cancels pending work. Lock or compare grant epoch at worker commit and report read. Delete mapped events, links and contributions, recompute affected periods from remaining eligible facts and apply suppression again before publication. Keep restricted removal lineage until dependent records expire. For individual requests without a safe subject mapping, purge the affected binding’s contributions conservatively. Extend [workspace removal](../../lib/workspaceDeletion.ts), account deletion and [Meta requests](../../lib/metaBusinessCallbacks.ts) with durable deletion notifications. Distinguish profile clear, purpose withdrawal, channel revocation and full deletion. Replay tombstones before restored backups serve traffic. Test and audit completion.

## 7. Capacity and cost estimates

Planning assumptions in USD, independent of current production traffic or hosting invoices. At 1,000 enrolled businesses × 30 events/day × 30 days, expect 900,000 events/month, about 0.35 events/sec on average. At an assumed 1–2 KiB per indexed event, 90 days is about 2.6–5.2 GiB. At 10,000 businesses the equivalent is 26–52 GiB. Budget separately for WAL, dedupe keys, temporary space, replicas, contributions and backups. Bulk imports and nightly scans drive peak demand.

| Scenario | Incremental monthly planning allowance |
|---|---|
| Pilot on measured spare capacity | $0–50 for additional storage, backups and monitoring. No new analytics vendor. |
| Separate small worker and added DB capacity | $50–250 provisional budget. Obtain region-specific quotes after load tests. |
| AI for intelligence in phases 1–3 | $0. Deterministic aggregation requires no inference. Existing product AI spend continues. |

For a future approved survey only, 100,000 classifications at 500 input and 50 output tokens each require 50M input and 5M output tokens. At hypothetical rates of $1/M input and $4/M output that is $70 before retries, taxes, tools and evaluation. Replace with contracted [model pricing](https://developers.openai.com/api/docs/pricing) at approval. Excludes labour, legal review, security testing and any new compliance services. Quote in NGN using the actual billing exchange rate.

## 8. Delivery sequence and acceptance criteria

Indicative engineering ranges assume two engineers with part-time product, analytics, privacy and QA support. External approvals and cohort maturation add calendar time.

| Phase | Scope | Exit condition |
|---|---|---|
| 1 · 3–5 weeks | Confirm source matrix and business identity, approve DPIA and notice, design settings, deploy additive tables only after approval, instrument review rounds under disabled flags | Synthetic pilot passes, approved enrolment and withdrawal demonstrated |
| 2 · 3–4 weeks | Worker, rollups, policy checks, suppression, lifecycle and monitoring | Independently reconciled results, deletion drill and performance budget pass |
| 3 · 2–3 weeks | Restricted dashboard, definitions, access reviews and synthetic fixtures, followed by an authorised small pilot | Privacy reviewer approves safe cells. Withhold live reports until sufficient samples mature |
| 4 · conditional | Business benchmarking with separate permission and tested exclusion of the viewer’s contribution | Stable comparable cohorts, protection against own-value subtraction, independent privacy approval |
| 5 · conditional | Licensed releases or APIs over approved immutable cells with purpose-specific contracts, quotas and revocation | Demonstrated demand, lawful reuse rights, disclosure review and incident process |

**Validation plan**

1. Unit-test event schemas, taxonomy, denied origins, temporal grants, rounding and business weighting. Verify zero provider-derived inputs including indirect AI outputs and mixed imports.
2. Run PostgreSQL integration tests for rollbacks, duplicate deliveries, concurrent claims, expired leases, replay, delayed decisions, clock boundaries, re-review, deletion during work and re-enrolment without backfill. Reconcile deterministic fixtures exactly against independent SQL.
3. Test tenant switching, forged business IDs, direct API access, disabled admins, reused pooled connections and audit integrity. Attempt inference at 29/30 businesses, 9/10 groups, dominant agencies, complementary totals and adjacent periods.
4. Load-test synthetic peak imports at 10× expected bursts. Proposed gates are under 5% application p95 regression, zero analytics-induced publish or inbox failures, no unbounded scans on user requests and daily completion within the reporting window. Test rollbacks by disabling producers and workers independently and revoking the release view.
5. Compare pilot counts to authorised first-party source totals, investigate missing and duplicate rounds, review incomplete coverage and sampling bias monthly. Publish no cell with unresolved reconciliation or permission gaps.

**Decision requested.** Approve the first-party review-workflow pilot design, business verification approach and provisional privacy rules for detailed design review. Assign a privacy owner and an engineering owner. Resolve agency authority, hosting region, contractual evidence and retention before enabling collection. No production code, migrations, live queries or deployments are part of this assessment.
