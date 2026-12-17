# Showwork Intelligence | Revised architecture and delivery plan

16 December 2026 · Pre-implementation review · Proposed decisions, no live changes

**Approve a dedicated research platform in stages.** Start with business identity, classification, permissions and reliable first-party events. Fund exports as a core deliverable in Phase 3. Keep commercial distribution disabled until each release is eligible. The first potential commercial asset is a longitudinal panel of consenting businesses with known industries and comparable workflow measures. Consumer demand requires a separate evidence base.

This revision supersedes conflicting recommendations in the [original assessment](showwork-intelligence-assessment-2026-12-16.md). Its source inventory, worked metric example and unresolved production checks still apply.

| Previous recommendation | Revised decision |
|---|---|
| Entire profile optional | Business name and primary industry required for new business workspaces. All other classification fields optional. Research participation remains separate. |
| Single internal review pilot | Dedicated admin product with its own navigation, access roles, metric catalogue, release controls and export history. Use approval rounds as the first end-to-end test. |
| Fixed one-dimensional cells | Support multiple filters and custom periods over approved combinations. A disclosure review must cover the entire query family, including earlier releases. |
| Exports deferred | Build audited internal CSV, XLSX, PNG, SVG and PDF in Phase 3. Use the same release rules for screen and file. |
| Short historical window | Keep a bounded rebuild window and longer approved anonymous releases where evidence supports it. Require sufficient history before claiming seasonality. |

## 1. Business identity and workspace creation

[Marketing Workspace](../../components/calendars/CreateCalendarForm.tsx) and [Engage](../../components/engage/EngageStart.tsx) send clientName to the [same API](../../app/api/calendars/route.ts). It already checks the name, locks the owner and handles plan limits, trials and creation. The [rename route](../../app/api/calendars/[id]/route.ts) can change a workspace slug. A name or slug is unsuitable as a business key.

- Add an accessible shared picker with “Use an existing business” and “Create a business”. Show only businesses the requester can represent. Reusing a complete profile satisfies both required fields. Keep the workspace label independent, defaulting to the business name. Never change another workspace’s URL on profile edits.
- Validate trimmed business name, active primary industry code and valid taxonomy version server-side. “Other” requires a description, stored privately for moderation. Reject blank values, invalid parent-child codes and unauthorised IDs. Validate before starting a trial. Recheck ownership and persist business, binding and workspace together inside the existing transaction. Add an actor-scoped creation idempotency key to prevent duplicate retries.
- Base search on [UN ISIC Rev. 5](https://unstats.un.org/unsd/econstats/classifications/isic). Import the complete approved hierarchy of sections, divisions, groups and classes with source checksum, edition and licence review. Require a division or reviewed local equivalent, allow more specific codes. Index labels, codes and aliases. Show context for ambiguous searches such as fintech, agribusiness, fashion, logistics, POS agents and solar installation. Ask which activity generates most business. Retailing clothing and manufacturing clothing must remain distinguishable. Preserve original codes and versioned crosswalks for longitudinal comparisons.
- Offer sub-industry, B2B/B2C/both, size band with definition, employee count, marketing team size including a contractor indicator, country, region, city, products and service categories. Use controlled geography and category codes, optional self-reported marketing channels and explicit unknowns. Keep exact counts private. Distinguish zero from missing. Never infer an industry from private material.
- One random business ID may serve several workspaces and linked delivery projects. An agency represents separate clients with separate authority records. Count verified canonical businesses once per cohort, and track agency concentration separately. Allow owner invitations, verified claims, transfers, reversible merges and splits with independent review. Use name similarity only for suggestions within an authorised account. Never globally expose matches. Use verified ownership evidence for cross-account resolution. Recompute affected releases after corrections.
- Existing workspaces continue operating. Present an editable settings flow and measured completion reminders. Keep unknown legacy records unlinked until confirmed. Report unclassified coverage separately. Do not auto-create a company for each old calendar. Project Delivery can link an existing client business without requiring a business profile for every personal project.

**Decision for the mandatory field.** Document how industry powers workspace setup, such as choosing relevant templates. If the only established purpose is optional research, resolve necessity and lawful basis before enforcing collection. Declining research must leave the workspace usable.

## 2. Platform permissions and evidence

T means the individual business’s requested analytics. I means Showwork’s own internal analysis. X means research comparing businesses, including internal industry dashboards. E means external commercial reporting, downloadable products and licensed APIs. Treat all four independently. A report shown only to staff still requires X if it pools business data.

| Source | T | I | X | E |
|---|---|---|---|---|
| Business profile and native marketing actions | Authorised workspace | Approved service metrics only | Separate participation and approved purpose | Separate commercial authority and release review |
| Native project and task transitions | Authorised project | Approved operations | Eligible coded events after client authority review | Off pending separate approval |
| Engage native product settings and feature use | Authorised workspace | Eligible if independent of provider activity | Only proven first-party events with grant | Off |
| Instagram and Facebook | Approved account or Page features | No product research | Block | Block |
| WhatsApp and provider-derived Engage data | Requested messaging service only within terms | Block | Block | Block |
| TikTok | Approved application features | No independent research | Block | Block |
| Billing and AI costs | Own usage where applicable | Restricted finance and service purposes | Off pending separate assessment | Block |
| LinkedIn, X, future sources, unknown or mixed origins | Existing authorised service only | Block | Block | Block |

These are recommended enforcement defaults. The review did not establish rights under private app approvals, customer contracts or negotiated licences. An OAuth scope supplies technical access only. The following evidence identifies what needs further review.

**Instagram.** [Instagram Insights reference](https://developers.facebook.com/docs/graph-api/reference/shadow-ig-user/insights/) describes professional account metrics. [Instagram Login scopes](../../lib/instagramLoginScopes.ts) and the [reporting adapter](../../lib/reporting/adapters/instagram.ts) support account-specific analysis. Verify login method, granted insight permissions, metric versions and time windows. Keep reach, engagement, format, audience change, post times, comments, account linkage and derived comparisons out of the research store. Revocation must invalidate related entitlements.

**Facebook.** [Page Insights](https://developers.facebook.com/docs/graph-api/reference/insights/) covers Page and post measures. [Showwork’s authorisation flow](../../lib/channelOAuth.ts) requests read_insights and pages_read_engagement. Verify Page authority, actual grants and approved use. Separate organic from paid reach. No attribution or return-on-spend claims without permitted spend and matched outcomes. Page comparisons and pooled publishing results remain blocked.

For both, [Meta’s data handling FAQ](https://developers.facebook.com/docs/resp-plat-initiatives/individual-processes/data-handling-questions/faqs/) includes aggregated, anonymised and derived information in platform data. Obtain current [Platform Terms](https://developers.facebook.com/terms/), [Developer Policies](https://developers.facebook.com/devpolicy/), approved-use review and written clarification covering the exact outputs, audiences and retention. Full terms pages were inaccessible during this review. A provider-linked post’s reach must not enter a pooled metric through a join to a native draft.

**WhatsApp.** The [Business Messaging Policy](https://business.whatsapp.com/policy) limits use of certain information about individuals to what messaging requires. The exception in that provision for thread content does not grant research rights. Check [Business Solution Terms](https://www.whatsapp.com/legal/business-solution-terms), processor instructions, coexistence and imported-history conditions directly with counsel. Full solution terms were unavailable for verification. Exclude text, metadata, timestamps, response delays, handoffs, enquiry counts, intent, classifications, embeddings and AI summaries from pooled analysis. Apply the same isolation to Instagram and Facebook messaging. Separate first-party opt-in surveys are a potential source for demand research.

**TikTok.** [Developer Terms, section II](https://www.tiktok.com/legal/page/global/tik-tok-developer-terms-of-service/en) constrain information use to application development, maintenance and support and restrict onward rights. The [Display API](https://developers.tiktok.com/docs/en/display-api-get-started) and [implemented scopes](../../lib/tiktok.ts) justify checking user.info.stats, video.list and video.publish separately. Keep statistics, publishing confirmations and feed trends tenant-scoped. Obtain express terms for broader use. The [Research API](https://developers.tiktok.com/products/research-api/) has non-commercial public-interest eligibility restrictions and cannot be assumed available for this product.

**Nigeria and expansion.** Review purposes under the [Nigeria Data Protection Act](https://ndpc.gov.ng/wp-content/uploads/2024/03/Nigeria_Data_Protection_Act_2023.pdf) and [NDPC GAID 2025](https://ndpc.gov.ng/wp-content/uploads/2025/07/NDP-ACT-GAID-2025-MARCH-20TH.pdf). Complete a DPIA, role and lawful-basis assessment, processor and transfer review, rights workflow and updated [privacy notice](../../app/privacy/page.tsx) before live collection. Identify sole traders and employee data risks. An agency’s participation cannot substitute for customer rights or provider approval. Review each new market independently.

## 3. Proposed architecture and database changes

Use the existing PostgreSQL cluster initially, subject to measured headroom. Keep the transaction boundary small. Separate database owners, worker credentials, release readers and private export storage. The [existing reporting scheduler](../../lib/reporting/jobs.ts) supplies a pattern for leases and retries. Use a dedicated queue and pool so research cannot delay publishing or inbox jobs.

| Layer | Proposed additive tables and essential constraints |
|---|---|
| Business | Business(id, canonicalId, verificationState, encryptedName), BusinessAuthority(businessId, principalId, role, validity), BusinessBinding(businessId, calendarId or managedProjectId, validity), IdentityDecision. Exactly one resource per binding, one active binding per resource, immutable merge history. |
| Classification | TaxonomyVersion, IndustryNode(parent, code, label), IndustryAlias, IndustryCrosswalk, GeographyNode, BusinessProfileVersion, BusinessCategory. Unique code per edition, indexed search, no overlapping effective profile intervals. |
| Governance | SourcePolicy(source, fieldGroup, purpose, scope, territory, legalBasis, evidence, expiresAt), ParticipationGrant, PolicyEpoch, AdminCapability, AuditEntry, ErasureJob. Explicit deny wins. Expiry, missing lineage and stale evidence fail closed. |
| Ingestion | EventOutbox, EventReceipt(unique operation key), ResearchEvent, EventSource. Versioned event, UTC occurrence and receipt, pseudonymous subject, policy, grant, profile, typed properties. Index due work and date/subject. Keep source identifiers in restricted control storage. |
| Analytics | MetricVersion, BusinessDayFact, CohortSnapshot, QualityRun, ReleaseManifest, ReleaseCell, ReleaseDependency. Unique metric/version, period, cohort and release key. Retain protected inputs for recomputation only within retention. |
| Research | SavedFilter, Report, ReportRevision, ReportBlock, ComparisonDefinition. Author, visibility, immutable metric versions, filter specification, commentary, layout and release references. Store no private result rows in templates. |
| Distribution | ExportJob, ExportApproval, ExportArtifact, DownloadAudit. Unique request key, frozen filters, dataset, purpose, actor, timestamps, status, checksum, release IDs, expiry and policy epoch. Approval binds exact revision and file hash. |

**Migration order.** Validate schema and actual deployed database selection. Add new tables without rewriting existing calendar rows. Build indexes with lock budgets, seed reviewed taxonomy, deploy dual-compatible readers and feature-flagged writers, then enable required fields for new creation after both clients support them. Validate legacy bindings in batches with conflict reports. Avoid global NOT NULL enforcement on legacy calendars. Roll back by disabling new writes and readers, preserving existing records and withdrawal processing. No migration has been applied.

**Event path.** Begin with business.registered, profile.classified, content.created, plan.committed, review.requested, review.decided, feature.used, ai.job_finished, delivery.submitted and delivery.accepted. Record successful server transitions once per workflow version. Exclude content and provider-origin properties before capture. Keep the event purpose and permitted scopes explicit. Derive effective permission from the intersection of every source, policy, contract and applicable grant. Recheck at ingestion, aggregation, query, rendering, approval and download. A later opt-in cannot authorise earlier observations automatically.

Claim small batches, deduplicate replays, validate round order and schema, and record error codes without payloads. Recompute affected daily facts nightly, close monthly snapshots after a lateness window and publish quality-checked manifests atomically. Cache only released results keyed by audience, purpose, filters, metric version, release and policy epoch. On withdrawal, block affected outputs immediately, cancel jobs, invalidate caches and file access, purge contributions and rebuild before reopening. Restore backups behind a deletion-replay gate.


## 4. Admin product and measurement

Mount /admin/intelligence inside the existing [admin shell](../../app/admin/layout.tsx). Provide a dedicated rail, persistent scope and date bar, active filter chips, compare mode, accessible charts, tabular equivalents and a definitions drawer. Use neutral surfaces, high-contrast typography and consistent comparison colours. Reserve warning states for quality and access restrictions. Never fill unavailable reports with invented values.

| Navigation | Research question and initial design |
|---|---|
| Overview | What changed since the prior period? KPI cards and trends with sample, coverage and data freshness. |
| Business Intelligence | Registered canonical businesses at period end, active businesses with a meaningful qualifying action in period, new registrations and net change. Show verified and provisional coverage separately. Restrict operational totals to their own permission. |
| Industry Intelligence | Industry, sub-industry, geography, size, model and marketing team bands. Ranked bars, accessible maps, share donuts and adoption trends. |
| Marketing Intelligence | First saved non-drafts per business-week, committed-plan completion, review wait, revision rates, format mix and scheduling consistency. Show actual publishing only on cleared evidence. |
| Social Media Intelligence | Permitted publication counts, relative follower growth and engagement by provider, format and equal post age. Declare numerator and denominator. Keep restricted panels unavailable. |
| Customer Engagement Intelligence | Eligible episodes, first reply, resolution, unanswered after 24 hours, peak periods, AI-only versus assisted, human takeover and 72-hour follow-up response. Demand, objections and intent require separately approved evidence. Never equate intent with a sale. |
| Creative Industry Intelligence | Project acceptance time, revisions, on-time delivery and task delays with controlled project categories. |
| Trend Analysis | Monthly lines, stacked format mix, time heatmaps, comparison tables and cohort retention. Flag breaks in definitions or source coverage. Require two complete comparable annual cycles for seasonal claims. |
| Industry Benchmarking | Equal-business medians and quartiles for eligible peers. Exclude the subject and affiliated businesses before rechecking thresholds. |
| Report Builder | Select approved metrics, industries, locations, periods and comparison groups. Arrange chart, table, methodology and commentary blocks. Save revisions and preview the intended audience. |
| Export Centre | Queue, history, metadata, approvals, expiry and auditable downloads. |
| Data Governance | Policy evidence, source availability, cohort suppression, quality runs, withdrawal and deletion progress. |
| Settings | Role assignment, taxonomy editions, retention, limits, metric publication and feature flags. |

**Measurement rules.** Activation is a first meaningful workflow outcome within 14 days of registration. Month-one retention is another meaningful action in the following calendar month among activated businesses with complete follow-up. Approval wait runs from request to first approval per round, with revisions and pending rounds separate. Calculate each business’s mean first, then average across businesses. Compare like-for-like periods in the market timezone and disclose cohort composition changes. Track self-reported channel adoption separately from verified connections. Use matched confirmed orders for conversion and reliable spend for return metrics. Observational comparisons cannot establish causation.

**Filtering.** Support industry, sub-industry, country, region, city, size, model, channel, platform, format, activity state, source, period and custom dates. Save and share configurations subject to permissions. Compile allowlisted filters server-side against approved cohorts. Resolve a custom interval from eligible business facts using distinct identities, never by adding daily distinct counts. Reject unsafe combinations with a suggestion to widen the range. Drill-down always issues a new permission-checked aggregate query. Do not expose hidden categories via autocomplete, tooltips or export metadata.

**Disclosure controls.** For pilot pooled reports propose at least 30 verified businesses, at least 10 independent groups and no group contributing over 10% of businesses or measured value. Cap contributions, check rare outcomes and complements, and suppress related cells and totals. Apply tests to each period, chart point, denominator and comparison. Restrict overlapping windows and maintain release history across analysts to detect differencing. Start with approved query families, especially for city and narrow date filters. For external distribution require an independent disclosure assessment, stricter thresholds and fixed releases. Evaluate formally budgeted noise before offering arbitrary public queries. Thresholds alone cannot ensure anonymity.

Every report and export carries reporting dates, timezone, protected sample size or band, coverage numerator and eligible denominator where safe, metric definitions, data sources, freshness, limitations, permitted audience and release version. State that findings describe participating Showwork businesses. Do not generalise to Nigerian or African markets without an independently validated sampling and weighting design.

## 5. Export, access and lifecycle

Extend the existing admin gate with mandatory MFA and independently assigned view, operational-read, report-create, dataset-export, commercial-approve, policy-manage and settings-manage capabilities. Verify on each route, worker claim and file request. Operational identity views stay outside the research renderer. Enforce tenant isolation, transaction-scoped database policies and distinct grants. Separate approval from authorship. Audit successful and denied actions, changes and downloads. Restrict audit access.

1. Freeze report revision, audience, metric definitions, filter configuration, release IDs and policy epoch. Recompute eligibility on the server. Enqueue immutable work, never accept arbitrary SQL or client-supplied rows.
2. Generate CSV with metadata records and safe spreadsheet text handling. Build XLSX sheets for Summary, Definitions, Coverage and each dataset using the existing xlsx dependency after a security review. Stream or split large jobs. Use a common chart specification for sanitised SVG, high-resolution PNG and paginated PDF with selectable text using existing pdfkit where practical. Include visible metadata on standalone charts. No remote chart resources or embedded private values.
3. Store artefacts encrypted in private storage. Log actor, time, dataset, filters, format, classification and hash. Internal files carry an internal-only label. For future commercial use, regenerate from an external-only release, review commentary and metadata for identifiers, require separate approval of the final hash and record licence and recipients. Any change invalidates approval.
4. Authorise each download through a short-lived mediated endpoint. Revoke access on role loss, policy change, withdrawal or expiry. Downloaded copies cannot be recalled technically. Require recipient controls and a recall process before external launch.

Proposed retention pending review: seven days for delivered queue rows and generated files, 90 days for raw events, 13 months for protected contributions and 12 months for restricted audit records. For 24–36 month trend analysis retain only independently approved anonymous releases or obtain explicit authority for extended rebuildable history. If a release cannot be safely retained or recomputed, retire it. Encrypt transport, storage, backups and sensitive fields with independently managed keys.

## 6. Implementation, costs and approval gates

Estimates assume two engineers plus fractional design, analytics, privacy and QA support. Phases are sequential. Provider approvals, recruitment, legal work and time for historical observations are additional.

| Phase | Engineering duration | Acceptance gate |
|---|---:|---|
| 1. Identity and governance | 4–6 weeks | Both creation paths, settings, agency separation, duplicate resolution, taxonomy, permission register, audit and event contract pass synthetic tests. Review necessity and disclosures before enforcement. |
| 2. Permitted collection | 4–6 weeks | First-party events, daily facts, versioned metrics, snapshots and deletion replay reconcile. Independently test every denied source. Integrate only approved feeds. |
| 3. Research platform | 6–9 weeks | Dedicated navigation, capability checks, saved filters, interactive charts and all five internal export formats pass disclosure and parity tests. |
| 4. Research authoring | 4–6 weeks | Versioned builder, commentary, completed reports, historical comparison and peer benchmarking pass cohort and inference review. |
| 5. Commercial products | Scope after evidence | Require sufficient coverage, customer demand, written rights, statistical validation, legal and independent release approval. Keep commercial endpoints disabled until then. |

**Total through Phase 4: 18–27 weeks, or 36–54 engineer-weeks.** Multiply by the loaded weekly rate per engineer and add design, QA, security, legal and statistical review. The original 8–12 week estimate covered a smaller pilot.

**Monthly incremental planning allowances in USD**, not vendor quotes. Use the existing PostgreSQL cluster only after capacity checks. Pilot at $0–50 with spare capacity. For active research, budget $50–250 for database capacity and workers plus $10–100 for rendering, private files, downloads and monitoring, or $60–350 combined. Reprice at measured volume. At 1,000 businesses and 30 events per day, 90 days gives 2.7 million events, roughly 2.6–5.2 GiB at 1–2 KiB each before WAL, backups and rollups. At 500 files/day averaging 5 MB, seven-day storage is about 17.5 GB and one download each adds 75 GB/month. Deterministic analytics requires $0 incremental AI inference. No consumer-message analysis is budgeted. Hosting region, licences, transfer rates, taxes and currency conversion remain unverified.

**Operational safeguards.** Start with one aggregation worker and one bounded export job, independent pools, timeouts and kill switches. Load-test 10× synthetic peak traffic and concurrent exports. Target under 5% regression in user-request p95 with no analytics-induced trial, scheduling or inbox failures. Observe queue age, disk, locks, cache invalidations, job failure rates and coverage. Use a replica or separate analytical store only after measurements establish the need.

**Release tests.** Verify duplicate retries create one business and one trial, two clients remain distinct, and multiple calendars count once. Exercise concurrent agency transfers, taxonomy changes, stale grants, imported provider lineage, role removal during export, cross-tenant queries, 29/30 businesses, rare complements, overlapping periods and stale cache attacks. Reconcile on-screen totals against CSV, workbook sheets, PNG, SVG and PDF. Test spreadsheet formulas, hostile commentary, disabled links, erasure during rendering and restore replay. Validate representative sampling independently before publishing market claims.

**Decision requested now.** Approve Phase 1 architecture and the proposed distinction between required workspace classification and independent research participation. Assign engineering and privacy owners to validate the taxonomy licence, basis for mandatory industry, authority verification and retention. Later-phase rights require their own decisions. This document changes no application behaviour, database schema or live records.
