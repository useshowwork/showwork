# Showwork Comments rollout review

Local implementation, 21 December 2026. No production migration or deployment. Leave automation off pending staging verification.

## Using Comments

Open Leads & Messages → Comments. The four views use the existing workspace URL with view=comments and commentsTab. Read markers are stored in the browser. Insights uses the analytics permission and shows top-level comments by UTC period. The previous reporting tab was removed.

For all posts, open Automation → Workspace defaults → Smart → All posts. Check every account and override, choose response rules and limits, test with a post, and save only after reviewing the public posting confirmation. For specific accounts leave workspace mode Manual and configure the individual accounts. For selected posts choose Selected posts and save enabled overrides on the desired posts. A post profile overrides an account profile, which overrides workspace defaults. Overrides copy the full profile. Restore inheritance removes the override. Manual mode requires a person to send. Smart leaves availability and purchase replies to people. Full still requires approval, grounded text and safety checks. Create lead is a separate action. It does not send a message.

The first explicit save replaces the effective legacy controls. Existing per-post timestamps remain in place. A workspace without a policy continues to honour them. Review existing opt-ins before saving. Each save resets the eligibility cutoff across the workspace, including the Future posts boundary. A save on a paused workspace resumes eligible rules after confirmation. Pausing stops subsequent dispatch checks. An already submitted provider request cannot be recalled. Unknown delivery requires inspection of the original thread. Do not blindly retry.

The shared localhost preview skips the new tables and cannot save automation settings. A writable environment persists settings in CommentPolicy. Browser rules and exact-answer sessions have been retired. The existing manual public reply button is live. A migrated writable test workspace is required to exercise persistence. A grounded test draft consumes AI allowance. The test endpoint never invokes a public send, private send, lead creation or notification.

## Adapter coverage

This matrix describes code in this checkout. It does not certify provider approval or a specific live account.

| Platform | Sync and limited history | Webhook trigger | Public reply | Comment to DM | Moderation | Thread coverage |
| --- | --- | --- | --- | --- | --- | --- |
| Instagram | Yes | comments | Yes | Unavailable | Hide, unhide, delete | First reply page |
| Facebook Pages | Yes | feed comment | Yes | Unavailable | Like, unlike, hide, unhide, delete | First reply page |
| TikTok Business | Flagged | comment.update | Writable environment | Unavailable | Unavailable | Returned reply list |
| Other channels | Unavailable | None here | Unavailable | Unavailable | Unavailable | None |

- Existing gates include META_COMMENTS_ENABLED=true and INSTAGRAM_LOGIN_PREVIEW_CREATOR_IDS for the workspace manager and interactive actors.
- The Instagram adapter checks instagram_manage_comments or instagram_business_manage_comments depending on login type. Facebook checks pages_read_engagement, pages_read_user_content and pages_manage_engagement. TikTok requires TIKTOK_COMMENTS_ENABLED=true, a messaging business ID, comment.list and comment.list.manage.
- Review META_GRAPH_API_VERSION and provider subscriptions in staging. A connected Inbox does not prove private reply approval. No new provider credentials or scopes are assumed.
- OPENAI_API_KEY and explicit COMMENT_AI_APPROVED_PLATFORMS opt-in are required for external AI processing. OPENAI_REPLY_MODEL is optional. Leave unapproved platforms out. Local wording estimates need no AI key.
- Workspace permissions include inbox.view, inbox.reply, publishing.manage for policy administration, analytics.view for Insights, analytics.manage for sync and recommendations, leads.manage for lead creation. Plan checks include socialInbox, aiAutoReplies, performanceRecommendations and leadManagement.

## Backend and rollout

The existing GET and POST route at /api/calendars/[id]/reporting/comments now serves configuration and recent activity and accepts policy, pause, test, takeover and resume. Existing comment actions share the same access checks. lib/socialComments/workspace.ts projects the workspace. automation.ts resolves scope and decision rules, service.ts handles processing, dispatch.ts checks the current revision and reserves account attempts, and leads.ts links CRM records. Existing signed Meta and TikTok webhook handlers and reporting refresh jobs call the sync service. The scheduled social-inbox-auto-replies processor also invokes processCommentAutomation without message IDs. Deploy the updated processor in the separate BullMQ worker service or use its authenticated cron route. Verify the scheduler invokes it regularly. The worker service is outside this checkout.

1. Back up staging, check migration status and review pending SQL. Use an isolated writable staging database. Apply 202612200001_comment_workspace if pending, then 202612210001_comment_automation, 202612210002_comment_worker and 202612210003_comment_events. The new migration adds the durable CommentPoll rotation, knowledge version checks and activity snapshots.
2. After reviewing all pending migrations, run npx prisma migrate deploy on staging, regenerate the client with npx prisma generate and build with npm run build. Set NEXT_PUBLIC_APP_URL to the deployment's valid absolute public URL. Restart web and reporting workers together. Never point shared preview at migration commands.
3. Test a restricted user and owner, a provider sandbox, duplicate events, disconnects, delayed dispatch, pause, takeover and unknown delivery. Confirm no historical sends. Verify charge limits and connected platform approvals. Obtain separate approval before production changes.
4. Pause before rollback. Older code does not observe CommentPolicy, so disable legacy sends independently before reverting workers. Retain tables for audit.

## Comments updates and recovery

Apply the events migration using Prisma migrations. Schema push alone omits the PostgreSQL trigger. A change to a comment increments a per-connection revision in the same transaction. A transition to review creates a workspace notification with a link to the review queue. Only members with Inbox access receive these alerts. Comment text stays out of the stream and the notification.

The Comments screen opens a same-origin event stream. Preserve streaming through the reverse proxy and disable response buffering. Every two seconds the server checks connection revisions, sync timestamps and policy revision. A change tells the browser to fetch an authorized inbox snapshot. This is a refresh interval after database commit, not a guarantee of webhook latency. The stream rotates after about one minute. Reconnects compare the current version, and periodic requests cover interruptions. Unread markers are browser-local and scoped to the workspace and signed-in member. The shared read-only preview uses periodic refresh with cached provider results.

Verify signed webhook subscriptions and run the existing scheduled inbox processor without message IDs on the server. Recovery requires the comment feature flag, allowlisted workspace owner, supported plan and platform grants. It polls known posts even with no automation policy, paused automation or disabled AI. The recovery path stops after import in those cases. Check worker logs and provider rate limits when sizing the schedule. The Active indicator describes configuration and channel readiness, not a worker heartbeat.

Smoke-test in staging with the browser closed. Have the provider deliver a test event on a known post, reopen Comments and verify the stored comment. Repeat with a missed event and check the next scheduled recovery. For open tabs verify unread and unanswered counts, retained drafts and a review notification. A rejected delivery allows a manual retry. Verify uncertain delivery on the provider before taking further action.

## Limits and remaining work

- No verified comment-to-DM adapter, campaign messaging, private delivery acknowledgements, or automatic Inbox continuation. No historical bulk sends. Historical unanswered comments require manual handling.
- Sync checks up to eight recent posts or a selected post. The desk has bounded post and comment windows. Scheduled recovery registers up to 500 known posts per invocation and claims up to four due posts using PostgreSQL row locks. A post becomes eligible for another check after five minutes. Backlog, scheduler intervals and provider pagination affect latency. No replay console or dead-letter workflow. The account attempt cap is a rolling 24-hour counter. AI use follows existing workspace allowance.
- The activity log shows the latest 200 actions. It includes comment and response snapshots for new decisions. It omits some skips, costs and prompts. Notifications are workspace-level. No per-recipient summary, calibrated AI confidence, formal source citations, or guaranteed promotion validity. Rule estimates and evidence matching require human verification. The test draft uses existing workspace tone and knowledge and does not reproduce every unsaved setting.
- Lead matching relies on a stable provider ID scoped to the connected account and workspace. No username matching. Missing identity blocks automatic linking. Manual conversions without reliable identity deduplicate by comment only. Insights counts linked comments, not unique sales. Demand forecasting, product extraction and delivery success rates remain incomplete.
- Live provider delivery and entitlement combinations were not certified. Verify retention, permission revocation, and actual account behaviour before activation. No destructive cleanup or live test messages were performed.

## Screenshots

Isolated Chrome renderings use test data without a production login.

| View | Desktop | Mobile |
| --- | --- | --- |
| All comments | [Desktop](comments/desktop-0.png) | [Mobile](comments/mobile-0.png) |
| By post | [Desktop](comments/desktop-1.png) | [Mobile](comments/mobile-1.png) |
| Automation | [Desktop](comments/desktop-2.png) | [Mobile](comments/mobile-2.png) |
| Insights | [Desktop](comments/desktop-3.png) | [Mobile](comments/mobile-3.png) |

## Verification

Run `node --test tests/*comment*.test.cjs tests/comment-worker.integration.cjs tests/social-auto-reply-dispatch.test.cjs` with SHOWWORK_PG_BIN set to the local PostgreSQL bin directory. Tests start private temporary clusters. The integration suite uses a deterministic model adapter by default. With an API key in the test environment, `COMMENT_SYNTHETIC_MODEL=1 node --test tests/comment-worker.integration.cjs` uses the configured AI provider with fictional fixtures and incurs API usage. Social delivery, billing and access decisions are simulated. The scheduled processor is exercised directly. No external queue or real account is used.

The model receives masked comment text, caption and available post context, up to three earlier interactions from the same provider identity on that post, brand preferences and retrieved source passages. One workspace generation allowance covers a batch of up to twelve comments and may involve two provider calls including verification. An evidence excerpt, numerical checks, relevance checks and independent model review constrain delivery. These checks cannot guarantee factual accuracy. Verify source quality and review Automation Activity regularly.
