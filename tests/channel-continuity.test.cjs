const test = require('node:test');
const assert = require('node:assert/strict');
const { NextRequest } = require('next/server');
const { load } = require('./helpers/load-typescript.cjs');
const { middleware } = load('middleware.ts');
const { channelReturnOrigin } = load('lib/channelOAuthRedirect.ts');

test('OAuth callback finds host-only cookies once without changing the authorization code', () => {
  const url = 'https://useshowwork.com/api/calendars/tiktok/callback?code=a%2Bb&state=s';
  const first = middleware(new NextRequest(url, {headers:{host:'useshowwork.com'}}));
  const retry = new URL(first.headers.get('location'));
  assert.equal(retry.hostname, 'www.useshowwork.com');
  assert.equal(retry.searchParams.get('code'), 'a+b');
  assert.equal(retry.searchParams.get('state'), 's');
  const request = new NextRequest(retry, {headers:{host:retry.host}});
  assert.equal(middleware(request).headers.get('location'), null);
  assert.equal(channelReturnOrigin(request, 'https://useshowwork.com'), retry.origin);
  for (const host of ['useshowwork.com', 'tenant.useshowwork.com']) {
    const req = new NextRequest(url, {headers:{host,cookie:'showwork_tiktok_oauth_state=nonce'}});
    assert.equal(middleware(req).headers.get('location'), null);
    assert.equal(channelReturnOrigin(req, 'https://useshowwork.com'), 'https://useshowwork.com');
  }
});

async function sync(error, overrides = {}, count = 1) {
  const connection = {id:'id',calendarId:'cal',platform:'FACEBOOK',status:'CONNECTED',accessToken:'first',connectedAt:new Date(),...overrides};
  let write, notice, refreshed = false;
  const adapter = {
    refreshConnection: async c => {refreshed = true; return {...c,accessToken:'rotated'};},
    fetchAccountMetrics: async () => {throw error;}
  };
  const api = load('lib/reporting/sync.ts', {
    '@/lib/socialComments/service':{}, '@/lib/instagramLoginConnection':{},
    '@/lib/instagramLoginScopes':{usesInstagramLogin:()=>false},
    '@/lib/calendarPermissions':{canAccessCalendarById:async()=>true},
    '@/lib/socialReporting':{}, '@/lib/reporting/adapters':{getSocialReportingAdapter:()=>adapter},
    '@/lib/workspaceNotifications':{recordWorkspaceNotice:async n=>{notice=n;}},
    '@/lib/db':{db:{socialConnection:{findUnique:async()=>connection,update:async()=>{},updateMany:async args=>{write=args;return {count};}}}}
  });
  await api.syncReportingConnection('id');
  return {write,notice,refreshed};
}
test('reporting failures leave channel access intact',async()=>{
  for(const message of ['Facebook reporting permission is missing','scope_not_authorized','expired media URL','renewal temporarily unavailable']){
    const {write,notice}=await sync(new Error(message));
    assert.equal(write.data.status,undefined);
    assert.equal(notice,undefined);
  }
});
test('confirmed revocation notifies only for the current credential',async()=>{
  const revoked=Object.assign(new Error('invalid token'),{metaCode:190});
  const {write,notice}=await sync(revoked);
  assert.equal(write.data.status,'NEEDS_REAUTH');
  assert.equal(write.where.accessToken,'first');
  assert.equal(notice.kind,'channel');
  assert.equal((await sync(revoked,{},0)).notice,undefined);
});
test('scheduled sync renews TikTok when less than half an hour remains',async()=>{
  const result=await sync(new Error('rate limit'),{platform:'TIKTOK',accessTokenExpiresAt:new Date(Date.now()+20*60000)});
  assert.ok(result.refreshed);
  assert.equal(result.write.where.accessToken,'rotated');
  assert.equal(result.write.data.status,undefined);
});
test('a rejected TikTok analytics token warns without disabling refresh', async () => {
  const {write,notice}=await sync(Object.assign(new Error('expired'),{tokenRejected:true}),{platform:'TIKTOK'});
  assert.equal(write.data.status,undefined);
  assert.equal(notice.kind,'channel');
});
