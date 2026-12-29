const { test } = require('node:test');
const assert = require('node:assert/strict');
const { NextRequest } = require('next/server');
const { load } = require('./helpers/load-typescript.cjs');
process.env.JWT_SECRET = 'synthetic-mobile-test-secret';

test('Instagram rejects a browser switch and an account switch before exchange', async () => {
  const state = load('lib/channelOAuthState.ts').createChannelOAuthState('instagram-login', 'workspace', 'owner');
  let exchanges = 0;
  for (const [actor, cookie] of [['owner', ''], ['other', state.nonce]]) {
    const { GET } = load('app/api/calendars/instagram/login-callback/route.ts', {
      '@/lib/auth': { getCurrentCreator: async () => ({ id: actor }) },
      '@/lib/db': { db: {} },
      '@/lib/calendarPermissions': { hasCalendarPermission: async () => true },
      '@/lib/instagramDirectLogin': { canPreviewInstagramLogin: () => true, exchangeInstagramDirectLogin: async () => { exchanges++; } },
      '@/lib/url': { appUrl: () => 'https://useshowwork.com' },
    });
    const response = await GET(new NextRequest('https://useshowwork.com/api/calendars/instagram/login-callback?code=test&state=' + state.state,
      { headers: { cookie: state.cookieName + '=' + cookie } }));
    assert.equal(response.headers.get('location'), 'https://useshowwork.com/channel-interrupted');
    assert.equal(response.headers.get('set-cookie'), null);
  }
  assert.equal(exchanges, 0);
});

test('Facebook selection stays on www, isolates managers and separates delivery errors from save errors', async () => {
  const selection = load('lib/facebookPageSelection.ts').createFacebookPageSelection({
    calendarId: 'workspace', actorId: 'owner', pages: [{ id: '123', name: 'Page', accessToken: 'synthetic' }],
    grantedPermissions: [], userTokenExpiresAt: null,
  });
  for (const mode of ['other', 'save-error', 'delivery-error', 'success']) {
    let saves = 0;
    const { POST } = load('app/api/calendars/[id]/channels/facebook/select-page/route.ts', {
      '@/lib/publishing/applicationBoundary': { publishingIntegrationInstalled: () => false },
      '@/lib/auth': { getCurrentCreator: async () => ({ id: mode === 'other' ? 'other' : 'owner' }) },
      '@/lib/db': { db: { socialCalendar: { findUnique: async () => ({ id: 'workspace' }) }, socialConnection: { updateMany: async () => ({count:1}) } } },
      '@/lib/calendarPermissions': { hasCalendarPermission: async () => true },
      '@/lib/url': { appUrl: () => 'https://useshowwork.com' },
      '@/lib/socialReporting': { upsertSocialConnection: async () => {
        saves++;
        if (mode === 'save-error') throw Error('failed');
        return { id: 'saved' };
      } },
      '@/lib/metaCommentScopes': { canPreviewWorkspaceComments: async () => false },
      '@/lib/socialMessaging/meta': { subscribeMetaMessagingAccount: async () => {
        if (mode === 'delivery-error') throw Error('delivery failed');
      } },
    });
    const request = new NextRequest('https://www.useshowwork.com/api/calendars/workspace/channels/facebook/select-page', {
      method: 'POST', body: new URLSearchParams({pageId:'123'}),
      headers: { host: 'www.useshowwork.com', cookie: selection.cookieName + '=' + selection.value },
    });
    const response = await POST(request, { params: Promise.resolve({ id: 'workspace' }) });
    const target = new URL(response.headers.get('location'));
    assert.equal(response.status, 303);
    assert.equal(target.host, 'www.useshowwork.com');
    assert.equal(saves, mode === 'other' ? 0 : 1);
    assert.equal(target.searchParams.get('facebookError'), ({
      other:'missing_state', 'save-error':'connection_failed', 'delivery-error':'messaging_pending', success:null,
    })[mode]);
    assert.equal(target.searchParams.has('facebookConnected'), ['success','delivery-error'].includes(mode));
  }
});
