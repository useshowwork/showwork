const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { test } = require('node:test');
const { NextRequest } = require('next/server');
const { load } = require('./helpers/load-typescript.cjs');

const direct = {
  id: 'connection', calendarId: 'workspace', platform: 'INSTAGRAM', platformAccountId: '123',
  tokenScopes: 'instagram_business_basic,instagram_business_content_publish,instagram_business_manage_messages,instagram_business_manage_insights',
  accessToken: 'test-token', status: 'CONNECTED',
};

test('direct Instagram publishing creates, publishes and checks containers on Instagram Graph', async () => {
  const calls = [];
  const instagram = load('lib/instagram.ts', {
    '@/lib/publishing/applicationBoundary': { publishingIntegrationInstalled: () => false },
    '@/lib/publishing/executionContext': { publishingFetch: async (value, request) => {
      const url = new URL(value);
      calls.push({ url, request });
      if (url.searchParams.has('fields')) return Response.json({ status_code: 'FINISHED', permalink: 'https://www.instagram.com/p/example/' });
      return Response.json({ id: 'result' });
    } },
  });
  await instagram.createMediaContainer({ igUserId: '123', pageAccessToken: 'test-token', imageUrl: 'https://example.test/image', direct: true });
  await instagram.createCarouselContainer({ igUserId: '123', pageAccessToken: 'test-token', childContainerIds: ['1', '2'], direct: true });
  await instagram.waitForContainerReady('result', 'test-token', 1, true);
  await instagram.publishContainer('123', 'result', 'test-token', true);
  await instagram.getMediaPermalink('result', 'test-token', true);
  assert.equal(calls.length, 5);
  assert.ok(calls.every(({ url }) => url.hostname === 'graph.instagram.com'));
  await instagram.publishContainer('123', 'result', 'test-token');
  assert.equal(calls.at(-1).url.hostname, 'graph.facebook.com');
});

test('direct reporting uses granted Instagram Login insights scope and routes all reads to Instagram Graph', async t => {
  const original = global.fetch;
  t.after(() => { global.fetch = original; });
  const urls = [];
  global.fetch = async value => {
    const url = new URL(value);
    urls.push(url);
    if (url.searchParams.get('fields') === 'followers_count,media_count') return Response.json({ followers_count: 10 });
    return Response.json({ data: [] });
  };
  const { instagramReportingAdapter } = load('lib/reporting/adapters/instagram.ts');
  const profile = await instagramReportingAdapter.fetchAccountMetrics(direct);
  await instagramReportingAdapter.fetchPostMetrics(direct, [{ id: 'post', platformPostId: '456' }]);
  assert.equal(profile.followers, 10);
  assert.ok(urls.every(url => url.hostname === 'graph.instagram.com'));
  assert.ok(urls.some(url => url.pathname.endsWith('/123/insights')));
  assert.ok(urls.some(url => url.pathname.endsWith('/456/insights')));
});

test('direct webhook verifies the Instagram Login secret, resolves one matching connection and supports replies', async t => {
  const secret = 'test-instagram-secret';
  const before = process.env.INSTAGRAM_LOGIN_APP_SECRET;
  const original = global.fetch;
  t.after(() => {
    global.fetch = original;
    if (before === undefined) delete process.env.INSTAGRAM_LOGIN_APP_SECRET;
    else process.env.INSTAGRAM_LOGIN_APP_SECRET = before;
  });
  process.env.INSTAGRAM_LOGIN_APP_SECRET = secret;
  const requests = [];
  global.fetch = async value => {
    requests.push(new URL(value));
    return Response.json({ name: 'Customer', message_id: 'reply' });
  };
  let received;
  const rows = [direct];
  const db = {
    socialConnection: { findMany: async ({ where }) => {
      assert.deepEqual(where.OR, [{ platformAccountId: '123' }, { instagramLoginSubjectId: '123' }]);
      return rows;
    } },
    socialInboxSettings: { upsert: async () => ({ aiAutoReplyEnabled: false }) },
    socialLeadConversation: { findUnique: async () => null },
  };
  const route = load('app/api/webhooks/instagram-login/route.ts', {
    '@/lib/db': { db },
    '@/lib/socialMessaging/ingest': { ingestSocialMessage: async (connection, event) => { received = { connection, event }; return true; } },
    '@/lib/socialMessaging/dispatchAutoReply': { dispatchInboxNotifications() {} },
  });
  const body = JSON.stringify({ object: 'instagram', entry: [{ id: '123', messaging: [{ sender: { id: 'sender' }, message: { mid: 'incoming', text: 'Hello' } }] }] });
  const request = key => new NextRequest('https://showwork.example/api/webhooks/instagram-login', {
    method: 'POST', body, headers: { 'x-hub-signature-256': 'sha256='+createHmac('sha256', key).update(body).digest('hex') },
  });
  assert.equal((await route.POST(request('wrong-secret'))).status, 401);
  assert.equal(received, undefined);
  rows.push({ ...direct, id: 'other' });
  assert.equal((await route.POST(request(secret))).status, 200);
  assert.equal(received, undefined);
  rows.pop();
  assert.equal((await route.POST(request(secret))).status, 200);
  assert.equal(received.connection.id, 'connection');
  assert.equal(received.event.messageId, 'incoming');
  const { sendMetaInboxMessage } = load('lib/socialMessaging/meta.ts');
  assert.equal(await sendMetaInboxMessage({ connection: direct, recipientId: 'sender', text: 'Reply' }), 'reply');
  assert.equal(requests.at(-1).pathname.split('/').slice(-2).join('/'), '123/messages');
  assert.ok(requests.every(url => url.hostname === 'graph.instagram.com'));
});

test('the preview keeps an existing Facebook-linked connection and activates direct login in an empty workspace', async () => {
  const { activateInstagramLogin } = load('lib/instagramLoginConnection.ts', { '@/lib/db': { db: {} } });
  const changes = [];
  let workspace = { instagramAccountId: 'existing', instagramPageId: 'page' };
  const tx = {
    $queryRaw: async () => [],
    socialCalendar: { findUniqueOrThrow: async () => workspace },
    socialConnection: {
      findMany: async () => [],
      findFirst: async () => null,
      updateMany: async request => changes.push(request),
      upsert: async request => { changes.push(request); return request.create; },
    },
  };
  const account = {
    calendarId: 'workspace', accountId: '123', subjectId: '456', username: 'customer',
    accessToken: 'preview-token', tokenExpiresAt: new Date(), authorizedAt: new Date(), tokenScopes: direct.tokenScopes,
  };
  assert.equal(await activateInstagramLogin(tx, account), null);
  assert.equal(changes.length, 0);
  workspace = { instagramAccountId: null, instagramPageId: null };
  const connection = await activateInstagramLogin(tx, account);
  assert.equal(connection.platformAccountId, account.accountId);
  assert.equal(connection.instagramLoginSubjectId, account.subjectId);
  assert.equal(connection.tokenScopes, account.tokenScopes);
  assert.equal(connection.status, 'CONNECTED');
});

test('direct login preserves numeric Instagram profile IDs before account confirmation', async t => {
  t.mock.method(global, 'fetch', async url => {
    const { pathname } = new URL(url);
    if (pathname === '/oauth/access_token') {
      return new Response('{"access_token":"short","user_id":17841400000000001}');
    }
    if (pathname === '/access_token') return Response.json({ access_token: 'long', expires_in: 3600 });
    return new Response('{"user_id":17841400000000003,"username":"showwork.test"}');
  });
  const keys = ['INSTAGRAM_LOGIN_APP_ID', 'INSTAGRAM_LOGIN_APP_SECRET'];
  const original = keys.map(key => process.env[key]);
  t.after(() => keys.forEach((key, i) => {
    if (original[i] === undefined) delete process.env[key];
    else process.env[key] = original[i];
  }));
  for (const key of keys) process.env[key] = 'test';
  const { buildInstagramDirectLoginUrl, exchangeInstagramDirectLogin } = load('lib/instagramDirectLogin.ts', {
    '@/lib/url': { appUrl: () => 'https://useshowwork.com' },
  });
  const authorization = buildInstagramDirectLoginUrl('state');
  assert.equal(authorization.searchParams.get('force_reauth'), 'true');
  assert.equal(authorization.searchParams.get('enable_fb_login'), 'false');
  const result = await exchangeInstagramDirectLogin('code');
  assert.equal(result.subjectId, '17841400000000001');
  assert.equal(result.accountId, '17841400000000003');
  assert.equal(result.username, 'showwork.test');
});
