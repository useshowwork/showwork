const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const originalFetch = global.fetch;
afterEach(() => { global.fetch = originalFetch; });
// Transpile isolated modules with explicit DB/storage doubles. No .env load,
// real provider calls, database writes, or package installation is required.
function load(file, mocks = {}, cache = new Map()) {
  file = path.resolve(root, file);
  if (cache.has(file)) return cache.get(file);
  const mod = { exports: {} }; cache.set(file, mod.exports);
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  function localRequire(name) {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name.startsWith('@/') || name.startsWith('.')) {
      const target = name.startsWith('@/') ? path.join(root, name.slice(2)) : path.resolve(path.dirname(file), name);
      return load(target.endsWith('.ts') ? target : target + '.ts', mocks, cache);
    }
    return require(name);
  }
  new Function('require', 'module', 'exports', source)(localRequire, mod, mod.exports);
  cache.set(file, mod.exports); return mod.exports;
}
const envKeys = ['WHATSAPP_APP_ID', 'WHATSAPP_APP_SECRET', 'WHATSAPP_WEBHOOK_VERIFY_TOKEN', 'WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID', 'WHATSAPP_TOKEN_ENCRYPTION_KEY'];
const originalEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
afterEach(() => { for (const key of envKeys) { if (originalEnv[key] === undefined) delete process.env[key]; else process.env[key] = originalEnv[key]; } });
function configure() { process.env.WHATSAPP_APP_ID = '12345'; process.env.WHATSAPP_APP_SECRET = 'test-secret'; process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = 'verify-test'; }
const connection = () => ({ id: 'connection', calendarId: 'workspace', platform: 'WHATSAPP', platformAccountId: '22222',
  whatsappBusinessAccountId: '33333', status: 'CONNECTED', accessToken: 'test-token', connectedAt: new Date(Date.now() - 3600000),
  messagingWebhookSubscribedAt: new Date(), messagingWebhookError: null });
const message = (extra = {}) => ({ id: 'wamid.inbound', from: '2348000000000', timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'How much is it?' }, ...extra });
const notification = (messages = [message()], extra = {}) => ({ object: 'whatsapp_business_account', entry: [{ id: '33333', changes: [{ field: 'messages',
  value: { metadata: { phone_number_id: '22222' }, contacts: [{ wa_id: '2348000000000', profile: { name: 'Ada' } }], messages, ...extra } }] }] });
const whatsapp = (db = {}, extra = {}) => load('lib/socialMessaging/whatsapp.ts', {
  '@/lib/db': { db }, '@/lib/calendarPermissions': {hasCalendarPermission: async () => true, canUseCalendarFeature: async () => true, calendarFeatureGate: async () => null,  canAccessCalendarById: async () => true },
  './ingest': { ingestSocialMessage: async () => true }, './dispatchAutoReply': { dispatchInboxNotifications: () => {}, dispatchSocialInboxAutoReply: async () => true }, ...extra,
});
const json = (data, status = 200) => new Response(JSON.stringify(data), { status });

test('signature rejects forgery, missing secret, altered bodies and malformed headers', () => {
  const { createHmac } = require('node:crypto');
  const api = whatsapp(); const raw = JSON.stringify(notification());
  const signature = 'sha256=' + createHmac('sha256', 'secret').update(raw).digest('hex');
  assert.equal(api.verifyWhatsAppSignature(raw, signature, 'secret'), true);
  assert.equal(api.verifyWhatsAppSignature(raw + ' ', signature, 'secret'), false);
  assert.equal(api.verifyWhatsAppSignature(raw, signature, ''), false);
  assert.equal(api.verifyWhatsAppSignature(raw, 'sha256=x', 'secret'), false);
  assert.equal(api.verifyWhatsAppSignature(raw, null, 'secret'), false);
});
test('normalizes text and interactive replies, retaining phone and profile name', () => {
  const api = whatsapp(); const text = api.normalizeWhatsAppMessage(message(), 'Ada');
  assert.equal(text.name, 'Ada'); assert.equal(text.username, '+2348000000000');
  assert.equal(text.conversationId, text.participantId); assert.equal(text.autoReplyEligible, true);
  assert.equal(api.normalizeWhatsAppMessage(message({ type: 'interactive', interactive: { button_reply: { title: 'Pricing' } } })).text, 'Pricing');
  assert.equal(api.normalizeWhatsAppMessage(message({ type: 'image' })).autoReplyEligible, false);
  assert.equal(api.normalizeWhatsAppMessage(message({ timestamp: String(Math.floor(Date.now() / 1000) - 1000) })).autoReplyEligible, false);
  assert.equal(api.normalizeWhatsAppMessage(message({ type: 'reaction' })), null);
  assert.throws(() => api.normalizeWhatsAppMessage(message({ from: 'foreign/contact' })), /identity/);
  assert.throws(() => api.normalizeWhatsAppMessage(message({ timestamp: 'invalid' })), /identity/);
});
test('connection validates app, scopes, WABA membership and registered phone through Meta', async () => {
  configure(); const calls = [];
  global.fetch = async (url, init) => {
    calls.push(url); assert.equal(init.method, 'GET');
    if (url.includes('debug_token')) return json({ data: { is_valid: true, app_id: '12345', scopes: ['whatsapp_business_management', 'whatsapp_business_messaging'], expires_at: 0 } });
    if (url.includes('phone_numbers')) return json({ data: [{ id: '22222' }] });
    return json({ id: '22222', display_phone_number: '+234 800 1234', verified_name: 'Haelo', status: 'CONNECTED' });
  };
  const result = await whatsapp().validateWhatsAppConnection({ businessAccountId: '33333', phoneNumberId: '22222', accessToken: 'test-token' });
  assert.equal(result.accountName, 'Haelo'); assert.equal(result.accessTokenExpiresAt, null); assert.equal(calls.length, 3);
});
test('connection rejects another app or phone account before subscribing', async () => {
  configure(); let calls = 0;
  global.fetch = async () => { calls++; return json({ data: { is_valid: true, app_id: '99999', scopes: ['whatsapp_business_management', 'whatsapp_business_messaging'] } }); };
  const input = { businessAccountId: '33333', phoneNumberId: '22222', accessToken: 'test-token' };
  await assert.rejects(whatsapp().validateWhatsAppConnection(input), /valid token/); assert.equal(calls, 1);
  global.fetch = async url => url.includes('debug_token') ? json({ data: { is_valid: true, app_id: '12345', scopes: ['whatsapp_business_management', 'whatsapp_business_messaging'] } }) : json({ data: [{ id: '44444' }] });
  await assert.rejects(whatsapp().validateWhatsAppConnection(input), /does not belong/);
});
test('live notification routes by BOTH WABA and phone, ingests and dispatches opted-in AI', async () => {
  configure(); const ingested = []; const dispatched = [];
  const db = { socialConnection: { findMany: async ({ where }) => { assert.equal(where.whatsappBusinessAccountId, '33333'); assert.equal(where.platformAccountId, '22222'); return [connection()]; } },
    socialInboxSettings: { findUnique: async () => ({ aiAutoReplyEnabled: true }) }, socialLeadMessage: { findFirst: async () => ({ id: 'stored' }) } };
  const api = whatsapp(db, { './ingest': { ingestSocialMessage: async (c, event) => { ingested.push(event); return true; } },
    './dispatchAutoReply': { dispatchInboxNotifications: () => {}, dispatchSocialInboxAutoReply: async id => dispatched.push(id) } });
  assert.deepEqual(await api.receiveWhatsAppNotification(notification()), { imported: 1 });
  assert.equal(ingested[0].autoReplyEligible, true); assert.equal(ingested[0].name, 'Ada'); assert.deepEqual(dispatched, ['stored']);
});
test('AI disabled, old messages and disconnected accounts cannot trigger AI', async () => {
  configure(); const ingested = []; let settings = false; let connected = true;
  const db = { socialConnection: { findMany: async () => [{ ...connection(), status: connected ? 'CONNECTED' : 'DISCONNECTED' }] },
    socialInboxSettings: { findUnique: async () => ({ aiAutoReplyEnabled: settings }) }, socialLeadMessage: { findFirst: async () => assert.fail('must not dispatch') } };
  const api = whatsapp(db, { './ingest': { ingestSocialMessage: async (c, event) => { ingested.push(event); return true; } } });
  await api.receiveWhatsAppNotification(notification()); assert.equal(ingested[0].autoReplyEligible, false);
  settings = true;
  await api.receiveWhatsAppNotification(notification([message({ timestamp: String(Math.floor(Date.now() / 1000) - 1000) })]));
  assert.equal(ingested[1].autoReplyEligible, false);
  connected = false; await api.receiveWhatsAppNotification(notification()); assert.equal(ingested.length, 2);
});
test('duplicate notification recovers dispatch without importing another message', async () => {
  configure(); let dispatched = 0;
  const api = whatsapp({ socialConnection: { findMany: async () => [connection()] }, socialInboxSettings: { findUnique: async () => ({ aiAutoReplyEnabled: true }) },
    socialLeadMessage: { findFirst: async () => ({ id: 'stored' }) } }, { './ingest': { ingestSocialMessage: async () => false },
    './dispatchAutoReply': { dispatchInboxNotifications: () => {}, dispatchSocialInboxAutoReply: async () => dispatched++ } });
  assert.deepEqual(await api.receiveWhatsAppNotification(notification()), { imported: 0 }); assert.equal(dispatched, 1);
});
test('CRM stores WhatsApp phone and duplicate deliveries do not increment unread or create another lead', async () => {
  let inserts = 1; let updates = 0; let leads = 0; let connected = true;
  const tx = { $queryRaw: async () => connected ? [{ id: 'connection' }] : [], inboxFollowUp: { updateMany: async () => ({ count: 0 }) }, socialLeadConversation: { upsert: async () => ({ id: 'conversation', leadStatus: 'NEW' }), update: async () => updates++, updateMany: async () => updates++ },
    socialLeadMessage: { createMany: async () => ({ count: inserts }) },
    calendarLead: { upsert: async ({ create }) => { assert.equal(create.phone, '+2348000000000'); assert.equal(create.calendarId, 'workspace'); leads++; } } };
  const api = load('lib/socialMessaging/ingest.ts', { '@/lib/db': { db: { $transaction: async cb => cb(tx) } }, '@/lib/calendarLeads': { socialStatusToPipeline: value => value } });
  const event = whatsapp().normalizeWhatsAppMessage(message(), 'Ada');
  assert.equal(await api.ingestSocialMessage(connection(), event), true);
  inserts = 0; assert.equal(await api.ingestSocialMessage(connection(), event), false);
  connected = false; inserts = 1;
  assert.equal(await api.ingestSocialMessage(connection(), event), false);
  assert.equal(updates, 2); assert.equal(leads, 1);
});
test('manual and AI send use latest credentials and enforce scoped inbound conversation and 24-hour window', async () => {
  configure(); let inbound = new Date(); let connected = true; let calls = 0;
  const db = { socialLeadConversation: { findFirst: async ({ where }) => { assert.equal(where.socialConnectionId, 'connection'); assert.equal(where.participantPlatformId, '2348000000000'); return { messages: [{ platformCreatedAt: inbound }] }; } },
    socialConnection: { findUniqueOrThrow: async () => ({ ...connection(), status: connected ? 'CONNECTED' : 'DISCONNECTED', accessToken: 'rotated-token' }) } };
  global.fetch = async (url, init) => { calls++; assert.match(url, /22222\/messages$/); assert.equal(init.headers.Authorization, 'Bearer rotated-token');
    assert.deepEqual(JSON.parse(init.body), { messaging_product: 'whatsapp', recipient_type: 'individual', to: '2348000000000', type: 'text', text: { preview_url: false, body: 'Hello' } }); return json({ messages: [{ id: 'wamid.sent' }] }); };
  const input = { connection: connection(), conversationId: '2348000000000', recipientId: '2348000000000', text: 'Hello' };
  const api = whatsapp(db); assert.equal(await api.sendWhatsAppMessage(input), 'wamid.sent');
  inbound = new Date(Date.now() - 24 * 3600000); await assert.rejects(api.sendWhatsAppMessage(input), /window has closed/);
  inbound = new Date(); connected = false; await assert.rejects(api.sendWhatsAppMessage(input), /Reconnect/); assert.equal(calls, 1);
});
test('unconfirmed WhatsApp sends are rejected and authentication failures require reconnection', async () => {
  configure(); const changes = [];
  const db = { socialLeadConversation: { findFirst: async () => ({ messages: [{ platformCreatedAt: new Date() }] }) },
    socialConnection: { findUniqueOrThrow: async () => connection(), updateMany: async args => changes.push(args.data) } };
  const input = { connection: connection(), conversationId: '2348000000000', recipientId: '2348000000000', text: 'Hello' };
  global.fetch = async () => json({}); await assert.rejects(whatsapp(db).sendWhatsAppMessage(input), /did not confirm/);
  global.fetch = async () => json({ error: { message: 'Expired token' } }, 401); await assert.rejects(whatsapp(db).sendWhatsAppMessage(input), /Expired token/);
  assert.equal(changes[0].status, 'NEEDS_REAUTH');
  global.fetch = async () => json({ error: { code: 190, message: 'Revoked token' } }, 400);
  await assert.rejects(whatsapp(db).sendWhatsAppMessage(input), /Revoked token/);
  assert.equal(changes[1].status, 'NEEDS_REAUTH');
});
test('delivery and read updates stay scoped and never regress a read receipt', async () => {
  configure(); const updates = [];
  const api = whatsapp({ socialConnection: { findMany: async () => [connection()] }, socialLeadMessage: { updateMany: async args => updates.push(args) } });
  await api.receiveWhatsAppNotification(notification([], { statuses: [{ id: 'wamid.sent', recipient_id: '2348000000000', status: 'read' }, { id: 'wamid.sent', recipient_id: '2348000000000', status: 'delivered' }] }));
  assert.equal(updates[0].data.status, 'READ'); assert.deepEqual(updates[0].where.status.in, ['SENT', 'DELIVERED']);
  assert.equal(updates[1].data.status, 'DELIVERED'); assert.deepEqual(updates[1].where.status.in, ['SENT']);
  assert.equal(updates[0].where.conversation.socialConnectionId, 'connection');
});
test('WhatsApp AI hands off obsolete, already answered and expired messages', async () => {
  let latest = { id: 'newer', direction: 'INBOUND' };
  const api = whatsapp({ socialLeadMessage: { findFirst: async () => latest } });
  const input = { id: 'old', conversationId: 'conversation', platformCreatedAt: new Date() };
  assert.match(await api.whatsappAutoReplyHandoff(input), /newer/);
  latest = { id: 'reply', direction: 'OUTBOUND' }; assert.match(await api.whatsappAutoReplyHandoff(input), /already received/);
  latest = { id: 'old', direction: 'INBOUND' }; assert.equal(await api.whatsappAutoReplyHandoff(input), null);
  assert.match(await api.whatsappAutoReplyHandoff({ ...input, platformCreatedAt: new Date(Date.now() - 86400000) }), /window closed/);
});
test('webhook verifies challenge, rejects unsigned POSTs and retries failed ingestion', async () => {
  const { NextRequest } = require('next/server'); const { createHmac } = require('node:crypto');
  configure(); const api = load('app/api/webhooks/whatsapp/messaging/route.ts', { '@/lib/socialMessaging/whatsapp': {
    whatsappConfigured: () => true, verifyWhatsAppSignature: whatsapp().verifyWhatsAppSignature,
    receiveWhatsAppNotification: async () => { throw new Error('DB unavailable'); } } });
  const valid = new NextRequest('https://test/api?hub.mode=subscribe&hub.verify_token=verify-test&hub.challenge=123');
  assert.equal(await (await api.GET(valid)).text(), '123');
  assert.equal((await api.GET(new NextRequest('https://test/api?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123'))).status, 403);
  const raw = JSON.stringify(notification()); const url = 'https://test/api';
  assert.equal((await api.POST(new NextRequest(url, { method: 'POST', body: raw }))).status, 401);
  const signature = 'sha256=' + createHmac('sha256', 'test-secret').update(raw).digest('hex');
  assert.equal((await api.POST(new NextRequest(url, { method: 'POST', body: raw, headers: { 'x-hub-signature-256': signature } }))).status, 503);
});
test('channel routes deny non-owners and public connection reads never return credentials', async () => {
  const { NextRequest } = require('next/server'); let writes = 0; let managerId = 'someone-else';
  const db = { socialCalendar: { findUnique: async () => ({ managerId }) },
    socialConnection: { findFirst: async ({ select }) => { assert.equal(select.accessToken, undefined); assert.equal(select.refreshToken, undefined); return { id: 'connection' }; } },
    $transaction: async () => writes++ };
  const api = load('app/api/calendars/[id]/channels/whatsapp/route.ts', { '@/lib/auth': { getCurrentCreator: async () => ({ id: 'owner' }) },
    '@/lib/db': { db }, '@/lib/calendarPermissions': {hasCalendarPermission: async (_actor, _calendar, permission) => permission === 'channels.view' || managerId === 'owner', canUseCalendarFeature: async () => true, calendarFeatureGate: async () => null,  getCalendarRole: async () => 'VIEW_ONLY', canAccessCalendarById: async () => true },
    '@/lib/socialMessaging/whatsapp': { whatsappConfigured: () => true } });
  const context = { params: Promise.resolve({ id: 'workspace' }) };
  assert.equal((await api.POST(new NextRequest('https://test/api', { method: 'POST', headers: { origin: 'https://test' }, body: '{}' }), context)).status, 404);
  assert.equal((await api.DELETE(new NextRequest('https://test/api', { method: 'DELETE', headers: { origin: 'https://test' } }), context)).status, 404);
  assert.equal(writes, 0); assert.deepEqual((await (await api.GET(new NextRequest('https://test/api'), context)).json()).connection, { id: 'connection' });
});
test('WhatsApp cannot be used in calendar content or publishing', () => {
  const api = load('lib/calendarPosts.ts'); assert.throws(() => api.requirePostPlatform('WHATSAPP'), /messaging-only/);
  assert.throws(() => api.calendarPostData('workspace', { postDate: new Date().toISOString() }, 'WHATSAPP'), /Invalid platform/);
  const publishing = load('lib/publishing/state.ts'); assert.equal(publishing.PUBLISHING_PLATFORMS.includes('WHATSAPP'), false);
  assert.throws(() => publishing.validatePublishContent('WHATSAPP', [], 'Hello'), /not available/);
});
test('owner connection saves validated credentials, preserves refresh cutoff and replaces old numbers atomically', async () => {
  process.env.WHATSAPP_TOKEN_ENCRYPTION_KEY = '97'.repeat(32);
  const { readWhatsAppToken } = load('lib/socialMessaging/whatsappCredentials.ts');
  const owner = { calendarId: 'workspace', platformAccountId: '22222' };
  const { NextRequest } = require('next/server'); const saved = []; const disconnected = []; let subscription = 0; const syncRows = [];
  const cutoff = new Date('2026-01-01T00:00:00Z');
  const db = { socialCalendar: { findUnique: async () => ({ managerId: 'owner' }) }, socialConnection: { findFirst: async () => null },
    $transaction: async callback => callback({ socialConnection: {
      updateMany: async args => { disconnected.push(args); return { count: 0 }; }, findUnique: async () => ({ status: 'CONNECTED', connectedAt: cutoff }),
      upsert: async args => { saved.push(args); assert.equal(args.select.accessToken, undefined); return { id: 'connection', status: 'CONNECTED' }; },
    }, whatsAppCoexistenceSync: {
      createMany: async ({ data, skipDuplicates }) => { assert.equal(skipDuplicates, true); syncRows.push(...data); return { count: 1 }; },
      findUnique: async () => ({ historyStatus: 'QUEUED', contactsStatus: 'OFF' }),
    } }) };
  const api = load('app/api/calendars/[id]/channels/whatsapp/route.ts', { '@/lib/auth': { getCurrentCreator: async () => ({ id: 'owner' }) },
    '@/lib/workspaceNotifications': { recordChannelConnected: async () => {} }, '@/lib/db': { db }, '@/lib/calendarPermissions': {hasCalendarPermission: async () => true, canUseCalendarFeature: async () => true, calendarFeatureGate: async () => null,  canAccessCalendarById: async () => true }, '@/lib/socialMessaging/whatsapp': {
      whatsappConfigured: () => true, whatsappEmbeddedSignupConfig: () => ({ configId: '44444' }),
      exchangeWhatsAppSignupCode: async code => { assert.equal(code, 'one-time-code'); return 'fake-token'; },
      validateWhatsAppConnection: async input => { assert.equal(input.phoneNumberId, '22222'); return { accountName: 'Haelo', username: '+2348000000000' }; },
      whatsappRequest: async (path, token, body) => {
        if (path === '22222?fields=is_on_biz_app,platform_type') return { is_on_biz_app: true, platform_type: 'CLOUD_API' };
        assert.equal(path, '33333/subscribed_apps'); assert.equal(token, 'fake-token'); subscription++; return { success: true }; },
    } });
  const result = await api.POST(new NextRequest('https://test/api', { method: 'POST', headers: { origin: 'https://test' }, body: JSON.stringify({ businessAccountId: '33333', phoneNumberId: '22222', accessToken: 'fake-token' }) }), { params: Promise.resolve({ id: 'workspace' }) });
  assert.equal(result.status, 200); assert.equal(subscription, 1);
  assert.equal(saved[0].update.connectedAt, cutoff); assert.notEqual(saved[0].update.accessToken, 'fake-token');
  assert.equal(readWhatsAppToken(saved[0].update.accessToken, owner), 'fake-token');
  assert.equal(saved[0].create.calendarId, 'workspace'); assert.equal(disconnected[0].data.accessToken, null);
  assert.deepEqual(await result.json(), { connection: { id: 'connection', status: 'CONNECTED' } });
  const embedded = await api.POST(new NextRequest('https://test/api', {
    method: 'POST', headers: { origin: 'https://test' },
    body: JSON.stringify({ businessAccountId: '33333', phoneNumberId: '22222', signupCode: 'one-time-code' }),
  }), { params: Promise.resolve({ id: 'workspace' }) });
  assert.equal(embedded.status, 200);
  assert.equal(subscription, 2);
  assert.equal(readWhatsAppToken(saved[1].update.accessToken, owner), 'fake-token');
  assert.deepEqual(await embedded.json(), { connection: { id: 'connection', status: 'CONNECTED' } });
  assert.deepEqual(syncRows, []);
  const importAuthorized = await api.POST(new NextRequest('https://test/api', {
    method: 'POST', headers: { origin: 'https://test' },
    body: JSON.stringify({ businessAccountId: '33333', phoneNumberId: '22222', signupCode: 'one-time-code', importHistory: true }),
  }), { params: Promise.resolve({ id: 'workspace' }) });
  assert.equal(importAuthorized.status, 200);
  assert.deepEqual(syncRows, [{ connectionId: 'connection', historyStatus: 'QUEUED', contactsStatus: 'OFF' }]);
  assert.equal((await importAuthorized.json()).connection.whatsappSync.historyStatus, 'QUEUED');
});
test('owner disconnect clears credentials and retires queued WhatsApp AI without deleting history', async () => {
  const { NextRequest } = require('next/server'); const changes = []; const queue = []; const purges = [];
  const db = { socialCalendar: { findUnique: async () => ({ managerId: 'owner' }) },
    $transaction: async callback => callback({ socialConnection: { findMany: async () => [connection()], updateMany: async args => { changes.push(args); return { count: 1 }; } }, inboxFollowUp: { updateMany: async () => ({ count: 0 }) }, socialLeadMessage: { updateMany: async args => queue.push(args) }, whatsAppCoexistenceSync: { deleteMany: async args => purges.push(args) } }) };
  const api = load('app/api/calendars/[id]/channels/whatsapp/route.ts', { '@/lib/auth': { getCurrentCreator: async () => ({ id: 'owner' }) },
    '@/lib/db': { db }, '@/lib/calendarPermissions': {hasCalendarPermission: async () => true, canUseCalendarFeature: async () => true, calendarFeatureGate: async () => null, }, '@/lib/socialMessaging/whatsapp': {} });
  assert.equal((await api.DELETE(new NextRequest('https://test/api', { method: 'DELETE', headers: { origin: 'https://test' } }), { params: Promise.resolve({ id: 'workspace' }) })).status, 200);
  assert.deepEqual(purges[0].where, { connectionId: 'connection' });
  assert.equal(changes[0].data.accessToken, null); assert.equal(changes[0].data.status, 'DISCONNECTED');
  assert.deepEqual(queue[0].where.conversation, { calendarId: 'workspace', socialConnectionId: 'connection' });
  assert.ok(queue[0].data.autoReplyHandledAt instanceof Date);
});
test('shared AI worker skips superseded WhatsApp messages and rechecks before sending generated reply', async () => {
  const changes = []; let checks = 0; let generated = 0; let sent = 0; let skipFirst = true;
  const inbound = { id: 'inbound', conversationId: 'conversation', text: 'Pricing?', platformCreatedAt: new Date(), autoReplyAttemptCount: 0,
    conversation: { platform: 'WHATSAPP', providerConversationId: '2348000000000', participantPlatformId: '2348000000000',
      connection: connection(), calendar: { clientName: 'Haelo', aiBusinessSummary: 'We sell design', instagramPageId: null }, messages: [] } };
  const db = { socialLeadConversation: { findUniqueOrThrow: async () => ({aiPausedAt:null,aiControlVersion:0}) }, socialInboxSettings: { findMany: async () => [{ calendarId: 'workspace' }], findUnique: async () => ({ aiAutoReplyEnabled: true }) },
    socialLeadMessage: { findMany: async () => [inbound], updateMany: async () => ({ count: 1 }), update: async args => changes.push(args.data) } };
  const api = load('lib/socialMessaging/autoReply.ts', { './outbound': require('./helpers/mock-inbox-outbound.cjs').outboundMock(db), '@/lib/knowledge/context': { getBusinessKnowledgeContext: async () => 'Facts from current documents' }, '@/lib/socialMessaging/handoffNotifications': { deliverHandoffNotifications: async () => {} }, '@/lib/contentWorkspaceUsage': { consumeCalendarAiGeneration: async () => ({ allowed: true, limit: 2000 }) }, '@/lib/calendarPermissions': { canUseCalendarFeature: async () => true }, '@/lib/db': { db }, '@/lib/openai': { generateSocialInboxAutoReply: async () => { generated++; return { shouldReply: true, replyText: 'Hello' }; } },
    '@/lib/socialMessaging/registry': { supportsMessaging: () => true, sendSocialInboxMessage: async () => sent++ },
    '@/lib/socialMessaging/whatsapp': { whatsappAutoReplyHandoff: async () => { checks++; return skipFirst || checks > 1 ? 'Already answered' : null; } } });
  const first = await api.processSocialInboxAutoReplies(); assert.equal(first.handedOff, 1); assert.equal(generated, 0); assert.equal(sent, 0);
  skipFirst = false; checks = 0;
  const second = await api.processSocialInboxAutoReplies(); assert.equal(second.handedOff, 1); assert.equal(generated, 1); assert.equal(checks, 2); assert.equal(sent, 0);
  assert.equal(changes[1].autoReplyHandoffReason, 'Already answered');
});
test('WhatsApp team offer uses interactive Yes/No buttons within the existing reply window',async()=>{
 configure();let body;const db={socialLeadConversation:{findFirst:async()=>({messages:[{platformCreatedAt:new Date()}]})},socialConnection:{findUniqueOrThrow:async()=>connection()}};
 global.fetch=async(_url,init)=>{body=JSON.parse(init.body);return json({messages:[{id:'offer'}]});};
 assert.equal(await whatsapp(db).sendWhatsAppMessage({connection:connection(),conversationId:'2348000000000',recipientId:'2348000000000',text:'Would you like a member of our team to join?',offerHandoff:true}),'offer');
 assert.equal(body.type,'interactive');assert.equal(body.interactive.type,'button');assert.deepEqual(body.interactive.action.buttons.map(item=>item.reply.title),['Yes, connect me','No, keep helping']);
});
test('WhatsApp delivery works with legacy and encrypted credentials and preserves formatting', async () => {
  configure();
  process.env.WHATSAPP_TOKEN_ENCRYPTION_KEY = '97'.repeat(32);
  const { encryptWhatsAppToken } = load('lib/socialMessaging/whatsappCredentials.ts');
  const original = connection();
  const text = 'Your package is ₦50,000.00.\n\nPlease use the official checkout link.\n\nWould you like help choosing a date?';
  for (const accessToken of [original.accessToken, encryptWhatsAppToken(original.accessToken, original)]) {
    const stored = { ...original, accessToken };
    const db = { socialLeadConversation: { findFirst: async () => ({ messages: [{ platformCreatedAt: new Date() }] }) },
      socialConnection: { findUniqueOrThrow: async () => stored } };
    global.fetch = async (_url, init) => {
      assert.equal(init.headers.Authorization, 'Bearer test-token');
      assert.equal(JSON.parse(init.body).text.body, text);
      return json({ messages: [{ id: 'formatted' }] });
    };
    await whatsapp(db).sendWhatsAppMessage({ connection: stored, conversationId: '2348000000000', recipientId: '2348000000000', text });
  }
});

test('coexistence message echoes are imported as a human reply to the existing customer thread', async () => {
  configure();
  const ingested = [];
  const db = {
    socialConnection: { findMany: async () => [connection()] },
    socialLeadConversation: { findUnique: async ({ where }) => {
      assert.equal(where.socialConnectionId_providerConversationId.providerConversationId, '2348012345678');
      return { id: 'thread' };
    } },
  };
  const api = whatsapp(db, { './ingest': { ingestSocialMessage: async (_connection, event) => { ingested.push(event); return true; } } });
  const event = notification();
  const change = event.entry[0].changes[0];
  change.field = 'smb_message_echoes';
  change.value.message_echoes = [message({ from: '2348098765432', to: '2348012345678' })];
  assert.deepEqual(await api.receiveWhatsAppNotification(event), { imported: 1 });
  assert.equal(ingested[0].participantId, '2348012345678');
  assert.equal(ingested[0].outbound, true);
  assert.equal(ingested[0].externalEcho, true);
  assert.equal(ingested[0].autoReplyEligible, false);
});

test('Embedded Signup waits for trusted v4 asset data and the authorization code', async () => {
  const previous = global.window;
  const browser = new EventTarget();
  browser.setTimeout = setTimeout;
  browser.clearTimeout = clearTimeout;
  global.window = browser;
  const { launchWhatsAppSignup } = load('lib/socialMessaging/whatsappEmbeddedSignupClient.ts');
  try {
    let callback;
    const sdk = { init() {}, login(handler, options) { callback = handler; assert.deepEqual(options, {
      config_id: '1806703427075642', response_type: 'code', override_default_response_type: true,
      extras: { version: 'v4', featureType: 'whatsapp_business_app_onboarding', sessionInfoVersion: '3' },
    }); } };
    const config = { appId: '11111', configId: '1806703427075642', graphVersion: 'v26.0' };
    for (const codeFirst of [true, false]) {
      const result = launchWhatsAppSignup(sdk, config, new AbortController().signal);
      if (codeFirst) callback({ authResponse: { code: 'one-time' } });
      browser.dispatchEvent(new MessageEvent('message', {
        origin: 'https://fakefacebook.com', data: { type: 'WA_EMBEDDED_SIGNUP', event: 'CANCEL' },
      }));
      browser.dispatchEvent(new MessageEvent('message', {
        origin: 'https://www.facebook.com',
        data: JSON.stringify({ type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING',
          data: { waba_id: '33333', phone_number_id: '22222' } }),
      }));
      if (!codeFirst) callback({ authResponse: { code: 'one-time' } });
      assert.deepEqual(await result, { signupCode: 'one-time', businessAccountId: '33333', phoneNumberId: '22222' });
    }
  } finally {
    if (previous === undefined) delete global.window;
    else global.window = previous;
  }
});

test('Embedded Signup exchanges codes with Meta on the server and redacts provider errors', async () => {
  configure();
  process.env.WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID = '44444';
  const api = whatsapp();
  assert.equal(api.whatsappEmbeddedSignupConfig().configId, '44444');
  global.fetch = async (url, options) => {
    const request = new URL(url);
    assert.equal(request.origin, 'https://graph.facebook.com');
    assert.equal(request.searchParams.get('code'), 'one-time');
    assert.equal(request.searchParams.get('client_secret'), 'test-secret');
    assert.equal(options.redirect, 'error');
    return json({ access_token: 'business-token' });
  };
  assert.equal(await api.exchangeWhatsAppSignupCode('one-time'), 'business-token');
  global.fetch = async () => { throw new Error('An error containing test-secret'); };
  await assert.rejects(api.exchangeWhatsAppSignupCode('one-time'), error => !error.message.includes('test-secret'));
});

const historyChunk = (cutoff, override = {}) => ({ history: [{
  metadata: { phase: 1, chunk_order: 2, progress: 100 },
  threads: [{ id: '2348000000000', messages: [
    { from: '2348000000000', id: 'inbound-old', timestamp: String(Math.floor(cutoff.getTime() / 1000) - 120), type: 'text', text: { body: 'Do you stock blue?' } },
    { from: '2348111111111', id: 'outbound-old', timestamp: String(Math.floor(cutoff.getTime() / 1000) - 60), type: 'text', text: { body: 'Yes.' } },
  ] }],
  ...override,
}] });

test('history normalizes both directions and preserves timestamps, dropping unsupported and live messages', () => {
  const { normalizeWhatsAppSyncBatches } = load('lib/socialMessaging/whatsappCoexistence.ts', { '@/lib/db': { db: {} } });
  const cutoff = new Date('2026-12-14T12:00:00Z');
  const payload = historyChunk(cutoff);
  const thread = payload.history[0].threads[0];
  thread.messages.push(
    { ...thread.messages[0], id: 'new', timestamp: String(cutoff.getTime() / 1000) },
    { ...thread.messages[0], id: 'reaction', type: 'reaction' },
    { ...thread.messages[0], id: 'other-user', from: '2348222222222' },
    { ...thread.messages[0], id: 'attachment', type: 'media_placeholder', media_placeholder: { id: 'private-media-id' } },
  );
  const [batch] = normalizeWhatsAppSyncBatches('history', payload, '+234 811 111 1111', cutoff);
  assert.equal(batch.progress, 100);
  assert.deepEqual(batch.messages.map(({ messageId, outbound, timestamp, participantId }) => [messageId, outbound, timestamp, participantId]), [
    ['inbound-old', false, cutoff.getTime() - 120_000, '2348000000000'],
    ['outbound-old', true, cutoff.getTime() - 60_000, '2348000000000'],
    ['attachment', false, cutoff.getTime() - 120_000, '2348000000000'],
  ]);
  assert.equal(batch.messages[2].text, '[Attachment in WhatsApp]');
});

test('contact webhook reads full names and keeps the most recent change for a phone number', () => {
  const { normalizeWhatsAppSyncBatches } = load('lib/socialMessaging/whatsappCoexistence.ts', { '@/lib/db': { db: {} } });
  const [batch] = normalizeWhatsAppSyncBatches('smb_app_state_sync', { state_sync: [
    { type: 'contact', action: 'remove', contact: { phone_number: '2348000000000' }, metadata: { timestamp: '1738346010' } },
    { type: 'contact', action: 'add', contact: { phone_number: '2348000000000', full_name: 'Old' }, metadata: { timestamp: '1738346006' } },
    { type: 'contact', action: 'add', contact: { phone_number: '2348111111111', full_name: ' Ada Okafor ' }, metadata: { timestamp: '1738346006' } },
  ] }, null, new Date());
  assert.deepEqual(batch.contacts, [
    { participantId: '2348000000000', removed: true, name: null, timestamp: 1738346010000 },
    { participantId: '2348111111111', removed: false, name: 'Ada Okafor', timestamp: 1738346006000 },
  ]);
});

test('verified webhook routes imports through the exact connected WABA and phone pair', async () => {
  configure();
  const writes = [];
  const active = { ...connection(), username: '+2348111111111' };
  const api = whatsapp({ socialConnection: { findMany: async ({ where }) => {
    assert.equal(where.platform, 'WHATSAPP');
    assert.equal(where.status, 'CONNECTED');
    return where.platformAccountId === '22222' && where.whatsappBusinessAccountId === '33333' ? [active] : [];
  } } }, { './whatsappCoexistence': { enqueueWhatsAppSync: async (...args) => writes.push(args) } });
  const payload = notification();
  payload.entry[0].changes = ['history', 'smb_app_state_sync'].map(field => ({
    field, value: { metadata: { phone_number_id: '22222' }, ...historyChunk(active.connectedAt) },
  }));
  const wrongWaba = { ...payload, entry: [{ ...payload.entry[0], id: '44444' }] };
  await api.receiveWhatsAppNotification(wrongWaba);
  assert.equal(writes.length, 0);
  await api.receiveWhatsAppNotification(payload);
  assert.deepEqual(writes.map(([channel, field]) => [channel.calendarId, channel.id, field]),
    [['workspace', 'connection', 'history'], ['workspace', 'connection', 'smb_app_state_sync']]);
});

test('queue requires an authorized dataset and deduplicates repeated history snapshots', async () => {
  const writes = new Map();
  let historyStatus = 'OFF';
  const { enqueueWhatsAppSync } = load('lib/socialMessaging/whatsappCoexistence.ts', { '@/lib/db': { db: {
    whatsAppCoexistenceSync: { findUnique: async () => ({ historyStatus }) },
    whatsAppSyncBatch: { createMany: async args => {
      assert.equal(args.skipDuplicates, true);
      for (const row of args.data) writes.set(row.id, row);
    } },
  } } });
  const channel = { ...connection(), username: '+2348111111111' };
  const payload = historyChunk(channel.connectedAt);
  await enqueueWhatsAppSync(channel, 'history', payload);
  assert.equal(writes.size, 0);
  historyStatus = 'WAITING';
  await enqueueWhatsAppSync(channel, 'history', payload);
  await enqueueWhatsAppSync(channel, 'history', payload);
  assert.equal(writes.size, 1);
  assert.equal([...writes.values()][0].connectionId, channel.id);
  historyStatus = 'DECLINED';
  await enqueueWhatsAppSync(channel, 'history', historyChunk(channel.connectedAt, { metadata: { progress: 10 } }));
  assert.equal(writes.size, 1);
});

test('background import reuses the scoped conversation, inserts quiet history, and clears retained payload', async () => {
  const channel = connection();
  const now = new Date();
  const detached = { ...channel, status: 'DISCONNECTED' };
  const sync = { connection: channel, historyStatus: 'WAITING', historyProgress: 0, importedMessages: 0 };
  const jobs = new Map();
  const messages = new Map();
  const threadUpdates = [];
  const contactChanges = new Map();
  let failInsert = false;
  const tx = {
    $queryRaw: async (_query, id) => id === channel.id ? [{ connectionId: id }] : [],
    whatsAppSyncBatch: {
      findUnique: async ({ where }) => jobs.get(where.id),
      findFirst: async () => [...jobs.values()].find(job => job.kind === 'smb_app_state_sync' && job.payload),
      update: async ({ where }) => { jobs.get(where.id).payload = null; },
      updateMany: async ({ where, data }) => {
        if (where.id) {
          const job = jobs.get(where.id);
          job.attempts = data.attempts;
          job.availableAt = data.availableAt;
          if (data.payload) job.payload = null;
          return { count: 1 };
        }
        for (const job of jobs.values()) if (job.kind === where.kind) job.payload = null;
        return { count: 1 };
      },
    },
    whatsAppCoexistenceSync: {
      update: async ({ data }) => {
        if (data.importedMessages) sync.importedMessages += data.importedMessages.increment;
        for (const field of ['historyProgress', 'historyStatus', 'contactsStatus']) if (data[field] !== undefined) sync[field] = data[field];
      },
      updateMany: async ({ data }) => Object.assign(sync, data),
    },
    socialLeadConversation: {
      upsert: async args => {
        assert.equal(args.create.calendarId, 'workspace');
        assert.deepEqual(args.where.socialConnectionId_providerConversationId, { socialConnectionId: 'connection', providerConversationId: '2348000000000' });
        assert.deepEqual(args.update, {});
        return { id: 'shared-thread' };
      },
      updateMany: async args => threadUpdates.push(args),
    },
    socialLeadMessage: {
      createMany: async ({ data, skipDuplicates }) => {
        assert.equal(skipDuplicates, true);
        if (failInsert) throw new Error('Retryable storage error');
        let count = 0;
        for (const row of data) {
          assert.equal(row.conversationId, 'shared-thread');
          assert.equal(row.isImportedHistory, true);
          assert.notEqual(row.autoReplyEligible, true);
          assert.equal(row.createdAt.getTime(), row.platformCreatedAt.getTime());
          if (!messages.has(row.providerMessageId)) { messages.set(row.providerMessageId, row); count++; }
        }
        return { count };
      },
    },
    whatsAppSyncedContact: {
      createMany: async ({ data }) => {
        for (const item of data) if (!contactChanges.has(item.participantId)) contactChanges.set(item.participantId, item);
      },
      updateMany: async ({ where, data }) => {
        const previous = contactChanges.get(where.participantId);
        if (previous.eventAt < data.eventAt || (+previous.eventAt === +data.eventAt && !previous.removed)) {
          contactChanges.set(where.participantId, { ...previous, ...data });
        }
      },
    },
  };
  const db = {
    $transaction: async callback => callback(tx),
    whatsAppSyncBatch: {
      findMany: async () => [...jobs.values()].filter(job => job.payload && job.availableAt <= new Date()),
      findFirst: async ({ where }) => jobs.get(where.id),
    },
  };
  const api = load('lib/socialMessaging/whatsappCoexistence.ts', {
    '@/lib/db': { db }, '@/lib/calendarPermissions': { canAccessCalendarById: async id => id === 'workspace' },
  });
  const batch = api.normalizeWhatsAppSyncBatches('history', historyChunk(channel.connectedAt), '+2348111111111', channel.connectedAt)[0];
  const add = (id, payload, attempts = 0) => jobs.set(id, { id, connectionId: 'connection', kind: payload.kind, payload, sync, attempts, availableAt: now });
  sync.contactsStatus = 'WAITING';
  add('history-first', batch);
  add('same-messages-other-delivery', batch);
  add('contact-name', { kind: 'smb_app_state_sync', contacts: [{ participantId: '2348000000000', name: 'Ada', timestamp: 10_000, removed: false }] });
  add('contact-removal', { kind: 'smb_app_state_sync', contacts: [{ participantId: '2348000000000', name: null, timestamp: 20_000, removed: true }] });
  add('late-contact-update', { kind: 'smb_app_state_sync', contacts: [{ participantId: '2348000000000', name: 'Old name', timestamp: 15_000, removed: false }] });
  await api.processWhatsAppCoexistenceSync();
  assert.equal(sync.historyStatus, 'COMPLETE');
  assert.equal(sync.importedMessages, 2);
  assert.equal(messages.size, 2);
  assert.equal(messages.get('outbound-old').direction, 'OUTBOUND');
  assert.deepEqual(Object.keys(threadUpdates[0].data).sort(), ['lastMessageAt', 'lastMessagePreview']);
  assert.equal(contactChanges.size, 1);
  assert.equal(contactChanges.get('2348000000000').removed, true);
  assert.equal(contactChanges.get('2348000000000').name, null);
  assert.equal([...jobs.values()].filter(job => job.payload).length, 0);

  failInsert = true;
  add('storage-failure', batch);
  await api.processWhatsAppCoexistenceSync();
  assert.equal(jobs.get('storage-failure').attempts, 1);
  assert.ok(jobs.get('storage-failure').payload);
  assert.ok(jobs.get('storage-failure').availableAt > now);
  add('exhausted', batch, 4);
  await api.processWhatsAppCoexistenceSync();
  assert.equal(sync.historyStatus, 'PARTIAL');
  assert.equal(jobs.get('exhausted').payload, null);
  failInsert = false;

  const [declined] = api.normalizeWhatsAppSyncBatches('history', { history: [{ errors: [{ code: 2593109 }] }] }, null, channel.connectedAt);
  add('history-declined', declined);
  await api.processWhatsAppCoexistenceSync();
  assert.equal(sync.historyStatus, 'DECLINED');
  assert.equal(jobs.get('storage-failure').payload, null);

  sync.connection = detached;
  add('late-contact', { kind: 'smb_app_state_sync', contacts: [{ participantId: '2348000000000', name: 'Ignore', timestamp: 30_000, removed: false }] });
  await api.processWhatsAppCoexistenceSync();
  assert.equal(contactChanges.get('2348000000000').name, null);
  assert.equal(jobs.get('late-contact').payload, null);
});

test('initial requests are claimed once per authorized dataset and stop after Meta’s 24-hour window', async () => {
  const starting = new Date();
  const create = (id, startedAt, historyStatus, contactsStatus) => ({
    connectionId: id, startedAt, historyStatus, contactsStatus,
    connection: { calendarId: id, platformAccountId: '22222', accessToken: 'server-token' },
  });
  const rows = new Map([
    ['enabled', create('enabled', starting, 'QUEUED', 'OFF')],
    ['expired', create('expired', new Date(starting.getTime() - 86_400_001), 'QUEUED', 'QUEUED')],
    ['inactive', create('inactive', starting, 'QUEUED', 'QUEUED')],
  ]);
  const requests = [];
  const db = { whatsAppCoexistenceSync: {
    findMany: async () => [...rows.values()].map(row => ({ ...row })),
    updateMany: async ({ where, data }) => {
      const row = rows.get(where.connectionId);
      if (row.startedAt !== where.startedAt || ['historyStatus', 'contactsStatus'].some(key => where[key] && row[key] !== where[key])) {
        return { count: 0 };
      }
      Object.assign(row, data);
      return { count: 1 };
    },
  } };
  const { requestPendingWhatsAppSync } = load('lib/socialMessaging/whatsappCoexistence.ts', {
    '@/lib/db': { db }, '@/lib/calendarPermissions': { canAccessCalendarById: async id => id !== 'inactive' },
  });
  const request = async (phone, token, kind) => {
    requests.push([phone, token, kind]);
    // A fast webhook may finish history before Graph returns the request ID.
    rows.get('enabled').historyStatus = 'COMPLETE';
    return { request_id: 'meta-request' };
  };
  await Promise.all([requestPendingWhatsAppSync(request), requestPendingWhatsAppSync(request)]);
  assert.deepEqual(requests, [['22222', 'server-token', 'history']]);
  assert.equal(rows.get('enabled').historyStatus, 'COMPLETE');
  assert.equal(rows.get('enabled').historyRequestId, 'meta-request');
  assert.equal(rows.get('enabled').contactsStatus, 'OFF');
  assert.equal(rows.get('expired').historyStatus, 'FAILED');
  assert.equal(rows.get('expired').contactsStatus, 'FAILED');
  assert.equal(rows.get('inactive').historyStatus, 'QUEUED');
});

test('Coexistence offboarding clears credentials and cancels automation for the provider WABA only', async () => {
  const changes = [], purges = [], cancelled = [];
  const revoked = { ...connection(), connectedAt: new Date('2025-01-01') };
  const reauthorized = { ...connection(), id: 'newer', metaAuthorizedAt: new Date('2026-01-01') };
  const db = { $transaction: callback => callback(db),
    socialConnection: {
      findMany: async ({ where }) => {
        assert.equal(where.whatsappBusinessAccountId, '33333');
        assert.equal(where.platform, 'WHATSAPP');
        assert.equal(where.OR[0].metaAuthorizedAt.lt.getTime(), 1738346007000);
        return [revoked, reauthorized];
      },
      updateMany: async ({ where, data }) => {
        assert.equal(where.AND[0].whatsappBusinessAccountId, '33333');
        if (where.AND[1].id === 'newer') return { count: 0 };
        changes.push(data);
        return { count: 1 };
      },
    },
    whatsAppCoexistenceSync: { deleteMany: async args => purges.push(args) },
    socialLeadMessage: { updateMany: async args => cancelled.push(args) },
    inboxFollowUp: { updateMany: async args => cancelled.push(args) },
  };
  await whatsapp(db).receiveWhatsAppNotification({
    object: 'whatsapp_business_account',
    entry: [{ id: '99999', time: 1738346006, changes: [
      { field: 'account_update', value: { event: 'PARTNER_REMOVED', waba_info: { waba_id: '33333' } } },
      { field: 'account_update', value: { event: 'ACCOUNT_RECONNECTED' } },
    ] }],
  });
  assert.equal(changes.length, 1);
  assert.equal(changes[0].accessToken, null);
  assert.equal(changes[0].refreshToken, null);
  assert.equal(changes[0].status, 'DISCONNECTED');
  assert.deepEqual(purges, [{ where: { connectionId: 'connection' } }]);
  assert.equal(cancelled[0].data.autoReplyEligible, false);
  assert.equal(cancelled[1].data.state, 'CANCELLED');
});

test('WhatsApp credentials are encrypted, authenticated and bound to the connection owner', () => {
  const { encryptWhatsAppToken, readWhatsAppToken } = load('lib/socialMessaging/whatsappCredentials.ts');
  const owner = { calendarId: 'workspace', platformAccountId: '22222' };
  delete process.env.WHATSAPP_TOKEN_ENCRYPTION_KEY;
  assert.equal(readWhatsAppToken('legacy-token', owner), 'legacy-token');
  assert.throws(() => encryptWhatsAppToken('business-token', owner), /not configured/);
  process.env.WHATSAPP_TOKEN_ENCRYPTION_KEY = 'ab'.repeat(32);
  const encrypted = encryptWhatsAppToken('business-token', owner);
  assert.match(encrypted, /^wa:v1:/);
  assert.notEqual(encrypted, encryptWhatsAppToken('business-token', owner));
  assert.equal(readWhatsAppToken(encrypted, owner), 'business-token');
  assert.throws(() => readWhatsAppToken(encrypted, { ...owner, calendarId: 'other-workspace' }), /could not unlock/);
  assert.throws(() => readWhatsAppToken(encrypted, { ...owner, platformAccountId: '44444' }), /could not unlock/);
  process.env.WHATSAPP_TOKEN_ENCRYPTION_KEY = 'cd'.repeat(32);
  assert.throws(() => readWhatsAppToken(encrypted, owner), /could not unlock/);
});

test('WhatsApp settings distinguish missing encryption from missing Embedded Signup configuration', async () => {
  const { NextRequest } = require('next/server');
  const context = { params: Promise.resolve({ id: 'workspace' }) };
  const request = new NextRequest('https://showwork.test/api');
  const config = { appId: '11111', configId: '1806703427075642', graphVersion: 'v26.0' };
  let appReady = false, keyReady = false, signup = null, canManage = true;
  const route = load('app/api/calendars/[id]/channels/whatsapp/route.ts', {
    '@/lib/auth': { getCurrentCreator: async () => ({ id: 'owner' }) },
    '@/lib/calendarPermissions': { hasCalendarPermission: async (_actor, _workspace, permission) => permission === 'channels.view' || canManage },
    '@/lib/db': { db: { socialConnection: { findFirst: async () => null } } },
    '@/lib/socialMessaging/whatsapp': {
      whatsappConfigured: () => appReady, whatsappEmbeddedSignupConfig: () => signup,
    },
    '@/lib/socialMessaging/whatsappCredentials': { whatsappTokenEncryptionConfigured: () => keyReady },
  });
  const getSettings = async () => (await route.GET(request, context)).json();
  assert.equal((await getSettings()).setupIssue, 'APP_CONFIGURATION');
  appReady = true;
  signup = config;
  assert.deepEqual(await getSettings(), { configured: false, signup: null, setupIssue: 'TOKEN_ENCRYPTION', connection: null });
  keyReady = true;
  signup = null;
  assert.deepEqual(await getSettings(), { configured: true, signup: null, setupIssue: 'EMBEDDED_SIGNUP_CONFIGURATION', connection: null });
  signup = config;
  assert.deepEqual(await getSettings(), { configured: true, signup: config, setupIssue: null, connection: null });
  canManage = false;
  assert.deepEqual(await getSettings(), { configured: true, signup: null, setupIssue: null, connection: null });
});

test('WhatsApp success requires the saved number, business, connection and usable status', () => {
  const { verifiedWhatsAppConnection } = load('lib/socialMessaging/whatsappEmbeddedSignupClient.ts');
  const expected = { businessAccountId: '33333', phoneNumberId: '22222' };
  const saved = { id: 'saved', status: 'CONNECTED', whatsappBusinessAccountId: '33333', platformAccountId: '22222',
    accessTokenExpiresAt: null, messagingWebhookError: null };
  assert.equal(verifiedWhatsAppConnection(saved, expected, 'saved'), true);
  for (const invalid of [null, { ...saved, id: 'old' }, { ...saved, platformAccountId: '11111' },
    { ...saved, whatsappBusinessAccountId: '44444' }, { ...saved, status: 'NEEDS_REAUTH' },
    { ...saved, accessTokenExpiresAt: '2020-01-01' }, { ...saved, messagingWebhookError: 'failed' }]) {
    assert.equal(verifiedWhatsAppConnection(invalid, expected, 'saved'), false);
  }
});

test('stopping WhatsApp signup drops late Meta callbacks and permits a new attempt', async () => {
  const previous = global.window;
  const browser = Object.assign(new EventTarget(), { setTimeout, clearTimeout });
  global.window = browser;
  try {
    const { launchWhatsAppSignup } = load('lib/socialMessaging/whatsappEmbeddedSignupClient.ts');
    const callbacks = [];
    const sdk = { init() {}, login(fn) { callbacks.push(fn); } };
    const first = new AbortController();
    const cancelled = launchWhatsAppSignup(sdk, {}, first.signal);
    first.abort();
    await assert.rejects(cancelled, /interrupted/);
    const next = launchWhatsAppSignup(sdk, {}, new AbortController().signal);
    callbacks[0]({ authResponse: { code: 'old' } });
    browser.dispatchEvent(new MessageEvent('message', { origin: 'https://www.facebook.com',
      data: { type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH', data: { waba_id: '33333', phone_number_id: '22222' } } }));
    callbacks[1]({ authResponse: { code: 'new' } });
    assert.equal((await next).signupCode, 'new');
  } finally {
    if (previous === undefined) delete global.window;
    else global.window = previous;
  }
});
