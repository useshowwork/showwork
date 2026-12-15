# WhatsApp messaging, leads and AI replies

WhatsApp is a messaging-only channel in a client workspace. It uses Meta's
WhatsApp Cloud API and the existing Inbox, Leads, business knowledge and AI
reply settings. It is excluded from calendar posts, content generation,
publishing and social reporting.

## Server setup

1. Create a Meta app with the WhatsApp product and configure a WhatsApp Business
   Account (WABA) with a registered Cloud API business phone number. Complete
   the required Meta business setup and permissions for the intended accounts.
2. Set these environment variables on the deployed app:
   - `WHATSAPP_APP_ID`: the Meta app that issued the channel's access token.
   - `WHATSAPP_APP_SECRET`: that app's secret; used to verify notification signatures.
   - `WHATSAPP_WEBHOOK_VERIFY_TOKEN`: a random secret chosen for webhook verification.
   - `WHATSAPP_TOKEN_ENCRYPTION_KEY`: a dedicated 32-byte key encoded as 64 hex
     characters, shared by the app and sync workers. Generate it with
     `openssl rand -hex 32` and securely back it up before deployment.
   - `META_GRAPH_API_VERSION`: the supported Graph version (default `v26.0`).
3. In the app's WhatsApp webhook configuration, register
   `https://<your-app-domain>/api/webhooks/whatsapp/messaging`, enter the same
   verification token, and subscribe to the `messages` field. The endpoint
   responds to Meta's verification challenge and validates `X-Hub-Signature-256`
   on subsequent requests. The verification secret is never returned to clients.
4. Run `npx prisma migrate deploy` against the intended database, then deploy the
   application with its regenerated Prisma client. The enum changes and
   connection indexes are separate migrations so enum values commit before use.
5. Keep the existing AI infrastructure configured: OpenAI credentials,
   `CRON_SECRET`, and the Netlify background and scheduled auto-reply functions.
   Live notifications dispatch the existing background worker; its scheduled
   worker recovers queued work. In a local environment without background
   functions, use the authenticated `/api/cron/social-inbox-auto-replies` route
   to process eligible messages.

## Connect a workspace

A workspace manager opens **Channels → WhatsApp Business → Connect with Meta**.
Eligible businesses can authorize their existing WhatsApp Business app number
and continue using the mobile app. Showwork exchanges the authorization code
server-side and connects the number returned by Meta.

To enable this in a deployment:

1. Complete Meta's Tech Provider or Solution Partner setup and obtain the
   required WhatsApp permissions. In Facebook Login for Business, authorize
   the Showwork HTTPS domain for the JavaScript SDK and OAuth.
2. Create a WhatsApp Embedded Signup configuration on the same Meta app as
   `WHATSAPP_APP_ID`. Set its configuration ID in
   `WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID`. The validated production configuration
   is `1806703427075642`. Showwork launches with `version: "v4"`,
   `featureType: "whatsapp_business_app_onboarding"`, and
   `sessionInfoVersion: "3"`. Use the configuration for the target environment.
3. In the WhatsApp webhook configuration subscribe to `messages`,
   `smb_message_echoes`, `smb_app_state_sync`, `history`, and `account_update`.
   Allow up to 3 MB on the webhook route in the reverse proxy. Run the
   authenticated `/api/cron/social-inbox-auto-replies` recovery job regularly
   so accepted sync batches are processed. Deploy the additive
   `20261215120000_whatsapp_coexistence_sync` migration and regenerate Prisma
   Client before deploying the application.
4. Test an eligible live account with one sync option at a time, both options
   together, and history sharing declined in the WhatsApp Business app.
   Confirm that historical records create no leads, notifications, or replies,
   a contact rename or removal updates the workspace, and new messages and
   mobile-app replies still arrive.

[Meta Embedded Signup implementation](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/implementation) ·
[Coexistence requirements](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users)

The manual option is available for already registered numbers. It accepts a
WhatsApp Business Account ID, Phone Number ID, and system-user access token
with `whatsapp_business_management` and `whatsapp_business_messaging`.

The server inspects the token, checks its app and scopes, confirms phone
membership in the WABA, checks registration status, and subscribes the app to
the WABA before saving the connection. New and updated WhatsApp tokens are encrypted with AES-256-GCM in the
server-only connection record. Each token is bound to its workspace and phone
number ID. The browser never receives the exchanged token. Older plaintext
credentials remain readable so existing numbers keep working. Reauthorize
those connections to encrypt their saved tokens. Keep the same encryption key
across deployments and rollbacks that handle encrypted credentials.

One WhatsApp number can be connected to one workspace at a time. Each workspace
supports one connected WhatsApp number. Database indexes enforce both rules,
including concurrent connection requests. Updating a connection can replace a
token or number. Existing conversations remain attached to their original
connection; changing the number disconnects the old one.

Coexistence numbers are registered by Meta during signup. Standard Cloud API
numbers must already be registered before Showwork can activate the connection.
### Optional contacts and chat history

Before authorizing through Meta, a workspace manager can separately request
contact sync or chat history. Both are off by default. The app confirms
Coexistence with Meta and requests the selected datasets after connecting.
Meta requires these initial requests within 24 hours of onboarding and accepts
each sync request once per onboarding. History is delivered only if the
business confirms sharing in WhatsApp. If an older connection is outside that
window and needs its first import, follow Meta's offboarding and re-onboarding
process. Simply refreshing credentials does not start a second import.

Channels shows the number of synced contacts and Meta's reported history progress,
including a declined, incomplete, or failed import. A provider request failure
does not prevent live messaging. Failed background batches are retried, and
the UI reports partial imports when a batch exhausts retries. Meta does not
provide a completion percentage for contacts.

Showwork imports supported one-to-one text and basic interactive replies with
their original timestamps and direction. Attachments are represented by
placeholders. Group chats, media downloads, and contacts or conversations
identified solely by a business-scoped user ID are outside this import.
The contact list is scoped to the connection, and names appear on matching
Inbox threads. Contact removals remove those synced names.

Imported conversations are visible to authorized workspace inbox users and
can provide same-thread context when AI replies are enabled. Imported rows
and synced contact names are excluded from the shared client inbox. Imports
do not create leads, mark messages unread, notify teammates, resume AI, or
open a Cloud API reply window. Queue payloads are deleted after processing
or retry exhaustion. Disconnecting removes synced contacts and pending
payloads and clears saved credentials. Stored conversations remain under the
existing retention policy and are hidden from the active inbox while the
channel is disconnected. The Meta deletion callback queues a separate review.
See the [production rollout and privacy review procedure](whatsapp-production-rollout.md).

## Inbox, leads and AI

- Incoming messages are routed using both WABA ID and Phone Number ID.
- Message, unread count, conversation and lead writes commit together. Provider
  retries do not create duplicate messages or leads. WhatsApp profile names and
  international phone numbers are saved on leads.
- New messages appear in **Inbox**, including the WhatsApp platform filter.
  Collaborators use existing workspace permissions; the client portal stays
  read-only and obeys the existing client inbox access setting.
- Text and button/list selections are readable in the inbox. Other message
  types appear as placeholders and must be viewed in WhatsApp. Reactions and
  system notifications are ignored. Media downloads and outgoing attachments
  are outside this implementation.
- Replies require an existing inbound conversation and a customer message
  within the last 24 hours. The server enforces this for both manual and AI
  replies; the UI shows when the window has closed. Templates, campaigns and
  proactive outreach are outside this implementation.
- Outgoing messages show accepted, delivered, read or failed status as provider
  notifications arrive. Delivery updates are scoped to the connection and
  recipient and cannot regress a read receipt.
- AI replies are **off by default**. Add business knowledge and configure AI
  reply guidance, then enable automatic replies in Inbox. Only fresh supported
  inbound messages received while AI is enabled enter the AI queue. Older
  notifications and media cannot trigger AI replies. Both before generation
  and before sending, WhatsApp AI checks for newer messages, existing replies
  and expired windows and hands off when appropriate.
- Disabling AI, disconnecting, inactive workspace access or expired credentials
  prevents sending. Tokens are re-read before every send. Ambiguous sends are
  handed off for human inspection, without automatic resending.
- Disconnect clears local credentials and stops routing new messages, while
  retaining conversations and leads. It leaves the WABA subscription intact
  because other numbers can share it; manage that subscription in Meta if needed.

## Validate before going live

Run `node --test tests/whatsapp-messaging.test.cjs tests/social-integrations.test.cjs`
and `npx tsc --noEmit --incremental false`.

Then, using a Meta test number or your registered business number:

1. Verify the webhook in Meta and connect the number in Channels.
2. Send a customer text message and confirm one conversation and one lead with
   the correct phone number. Send another message and confirm the lead is reused.
3. Reply from Inbox and confirm receipt in WhatsApp and delivery/read updates.
4. Add business knowledge, enable AI, send a question, and confirm an AI reply
   appears in both WhatsApp and Inbox. Disable AI and confirm another question
   receives no automatic reply.
5. Disconnect and confirm new messages and replies stop while saved leads remain.

Automated tests use provider and database doubles; they do not validate live Meta
credentials, app-level webhook configuration or production message delivery.

References: [Meta's Cloud API collection](https://www.postman.com/meta/whatsapp-business-platform/documentation/wlk6lh4/whatsapp-cloud-api),
[Meta's status and reply-window reference](https://www.postman.com/meta/whatsapp-business-platform/folder/fuaee8l/statuses-object).
