const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers/load-typescript.cjs');

const direct = {
  id: 'connection', calendarId: 'workspace', platform: 'INSTAGRAM', platformAccountId: '123',
  tokenScopes: 'instagram_business_basic,instagram_business_manage_comments',
  accessToken: 'test-token', status: 'CONNECTED',
};

test('reads comment threads and publishes to the right edge for all Meta connection types', async t => {
  const original = global.fetch;
  t.after(() => { global.fetch = original; });
  const requests = [];
  global.fetch = async (url, init) => {
    requests.push({ url: new URL(url), init });
    if (init.method === 'POST') return Response.json({ id: 'reply' });
    return Response.json({ data: [{ id: 'comment', timestamp: '2026-11-29T08:00:00Z', text: 'Delivery?', replies: { data: [{ id: 'reply', timestamp: '2026-11-29T09:00:00Z', text: 'Yes' }] } }] });
  };
  const { readMetaCommentThreads, replyToMetaComment } = load('lib/socialComments/meta.ts');
  const result = await readMetaCommentThreads(direct, 'post');
  assert.equal(result.threads[0].replies[0].text, 'Yes');
  assert.equal(requests[0].url.hostname, 'graph.instagram.com');
  const facebookLinked = { ...direct, tokenScopes: 'instagram_basic,instagram_manage_comments' };
  const facebookPage = { ...direct, platform: 'FACEBOOK', tokenScopes: 'pages_read_engagement,pages_read_user_content,pages_manage_engagement' };
  for (const [connection, host, edge] of [[direct, 'graph.instagram.com', 'replies'], [facebookLinked, 'graph.facebook.com', 'replies'], [facebookPage, 'graph.facebook.com', 'comments']]) {
    assert.equal((await replyToMetaComment(connection, 'comment', 'Answer')).id, 'reply');
    assert.equal(requests.at(-1).url.hostname, host);
    assert.ok(requests.at(-1).url.pathname.endsWith('/comment/' + edge));
  }
  await assert.rejects(replyToMetaComment({ ...direct, tokenScopes: 'instagram_business_basic' }, 'comment', 'Answer'), /grant comment access/);
  assert.equal(requests.length, 4);
});

test('auto-reply rechecks the per-post setting and replies, and never retries an ambiguous send', async () => {
  const since = new Date();
  let state = 'NONE', answered = true, enabled = true, sends = 0;
  const db = {
    socialPostComment: {
      updateMany: async ({ where, data }) => {
        if (state !== where.sendState) return { count: 0 };
        state = data.sendState;
        return { count: 1 };
      },
      update: async ({ data }) => { state = data.sendState; },
    },
    socialConnection: { findUniqueOrThrow: async () => direct },
    publishedSocialPost: { findFirst: async () => ({ calendarPost: { commentAutoReplySince: enabled ? since : null } }) },
  };
  db.commentPolicy = { findUnique: async () => null };
  const { sendSocialPostComment } = load('lib/socialComments/service.ts', {
    '@/lib/db': { db },
    '@/lib/metaCommentScopes': { canPreviewWorkspaceComments: async () => true },
    '@/lib/calendarPermissions': {}, '@/lib/contentWorkspaceUsage': {}, '@/lib/knowledge/context': {}, '@/lib/openai': {},
    '@/lib/socialMessaging/handoff': {},
    './meta': {
      commentProviderReady: () => true, hasMetaCommentReplies: async () => answered,
      replyToMetaComment: async () => { sends++; throw Error('provider timed out'); },
    },
  });
  const comment = { id: 'saved', text: 'Delivery?', platformPostId: 'post', providerCommentId: 'comment' };
  await sendSocialPostComment(comment, direct, 'Yes, delivery is available.', since);
  assert.equal(sends, 0);
  answered = false;
  enabled = false;
  await sendSocialPostComment(comment, direct, 'Yes, delivery is available.', since);
  assert.equal(sends, 0);
  enabled = true;
  await assert.rejects(sendSocialPostComment(comment, direct, 'Yes, delivery is available.', since), /did not confirm delivery/);
  assert.equal(state, 'UNKNOWN');
  await assert.rejects(sendSocialPostComment(comment, direct, 'Yes, delivery is available.'), /already tracked/);
  assert.equal(sends, 1);
});

test('comment preview requires the flag, an allowlisted workspace owner and an allowlisted interactive actor', async t => {
  const keys = ['META_COMMENTS_ENABLED', 'INSTAGRAM_LOGIN_PREVIEW_CREATOR_IDS'];
  const original = keys.map(key => process.env[key]);
  t.after(() => keys.forEach((key, i) => {
    if (original[i] === undefined) delete process.env[key];
    else process.env[key] = original[i];
  }));
  const { canPreviewWorkspaceComments, metaCommentScopes } = load('lib/metaCommentScopes.ts', {
    '@/lib/db': { db: { socialCalendar: { findUnique: async ({ where }) => ({ managerId: where.id }) } } },
  });
  process.env.META_COMMENTS_ENABLED = 'true';
  delete process.env.INSTAGRAM_LOGIN_PREVIEW_CREATOR_IDS;
  assert.equal(await canPreviewWorkspaceComments('owner'), false);
  process.env.INSTAGRAM_LOGIN_PREVIEW_CREATOR_IDS = ' owner, reviewer ';
  assert.equal(await canPreviewWorkspaceComments('owner'), true);
  assert.equal(await canPreviewWorkspaceComments('owner', 'reviewer'), true);
  assert.equal(await canPreviewWorkspaceComments('owner', 'customer'), false);
  assert.equal(await canPreviewWorkspaceComments('customer', 'reviewer'), false);
  assert.deepEqual(metaCommentScopes('facebook'), []);
  assert.deepEqual(metaCommentScopes('facebook', await canPreviewWorkspaceComments('owner', 'reviewer')),
    ['pages_read_user_content', 'pages_manage_engagement']);
  process.env.META_COMMENTS_ENABLED = 'false';
  assert.equal(await canPreviewWorkspaceComments('owner', 'reviewer'), false);
});

test('TikTok comments use the Business grant, preserve IDs and require a public unanswered comment for auto-reply', async t => {
  const original = process.env.TIKTOK_COMMENTS_ENABLED;
  process.env.TIKTOK_COMMENTS_ENABLED = 'true';
  t.after(() => {
    if (original === undefined) delete process.env.TIKTOK_COMMENTS_ENABLED;
    else process.env.TIKTOK_COMMENTS_ENABLED = original;
  });
  const connection = { tikTokMessagingBusinessId: 'business', tikTokMessagingScopes: 'comment.list,comment.list.manage', tikTokMessagingAccessToken: 'business-token' };
  const requests = [];
  let replies = 0;
  t.mock.method(global, 'fetch', async (url, init) => {
    requests.push({ url: new URL(url), init });
    if (init.method === 'POST') return new Response('{"code":0,"data":{"comment_id":6990565363377392903}}');
    return new Response(`{"code":0,"data":{"has_more":false,"comments":[{"comment_id":6990565363377392901,"create_time":"1795920000","owner":false,"status":"PUBLIC","text":"Price?","replies":${replies}},{"comment_id":"123","create_time":"1795920000","status":"HIDDEN"},{"comment_id":"124","create_time":"1795920000","status":"PUBLIC","owner":true}]}}`);
  });
  const adapter = load('lib/socialComments/tiktok.ts', {
    '@/lib/socialMessaging/tiktok': { freshTikTokBusinessConnection: async row => row },
  });
  const commentId = '6990565363377392901';
  const result = await adapter.readTikTokCommentThreads(connection, 'video');
  assert.deepEqual(result.threads.map(row => row.id), [commentId]);
  assert.equal(requests[0].init.headers['Access-Token'], 'business-token');
  assert.equal(await adapter.hasTikTokCommentReplies(connection, 'video', commentId), false);
  replies = 1;
  assert.equal(await adapter.hasTikTokCommentReplies(connection, 'video', commentId), true);
  const sent = await adapter.replyToTikTokComment(connection, 'video', commentId, 'Price details');
  assert.equal(sent.id, '6990565363377392903');
  assert.deepEqual(JSON.parse(requests.at(-1).init.body),
    { business_id: 'business', video_id: 'video', comment_id: commentId, text: 'Price details' });
  await assert.rejects(adapter.readTikTokCommentThreads({ ...connection, tikTokMessagingScopes: 'comment.list' }, 'video'), /grant comment access/);
});

test('local preview scopes cached reads to the account and does not dispatch replies', async t => {
  const old = {...process.env};
  t.after(()=>{for(const k of ['NODE_ENV','SHOWWORK_READ_ONLY']) if(old[k]===undefined) delete process.env[k];else process.env[k]=old[k]});
  process.env.NODE_ENV='development';
  process.env.SHOWWORK_READ_ONLY='true';
  let calls=0;
  const page={threads:[],complete:true};
  const {previewThreads}=load('lib/socialComments/preview.ts',{
    './meta':{readMetaCommentThreads: async (_,post)=>{calls++;if(post==='missing')throw Error('provider');return page}},
    './tiktok':{}
  });
  const [one,two]=await Promise.all([previewThreads(direct,['post'],false),previewThreads(direct,['post'],false)]);
  assert.equal(one.pages.size,1);
  assert.equal(two.pages.size,1);
  assert.equal(calls,1);
  await previewThreads({...direct,calendarId:'another'},['post'],false);
  assert.equal(calls,2);
  const partial=await previewThreads(direct,['post','missing'],false);
  assert.equal(partial.failed,1);
  assert.equal(partial.pages.size,1);
  process.env.SHOWWORK_READ_ONLY='false';
  await assert.rejects(previewThreads(direct,['post'],false),/Local preview required/);
});

test('preview deduplicates synced threads, omits owner and filters dates without retaining stale analysis',()=>{
 const {mergePreview}=load('lib/socialComments/preview.ts',{'./meta':{},'./tiktok':{}});
 const thread={id:'a',at:'2026-12-18T00:00:00Z',text:'changed',authorId:'buyer',replies:[]};
 const stored=[{id:'stored',providerCommentId:'a',text:'old',intent:'COMPLAINT',sendState:'SENT'}];
 const threads=[thread,{...thread,id:'b',authorId:direct.platformAccountId},{...thread,id:'c',at:'2025-12-18T00:00:00Z'}];
 const rows=mergePreview(direct,'post',{threads,complete:true},stored,'2026-12-01',null);
 assert.equal(rows.length,1);
 assert.equal(rows[0].id,'stored');
 assert.equal(rows[0].intent,null);
 assert.equal(rows[0].sendState,'SENT');
 assert.equal(mergePreview(direct,'post',{threads:[],complete:true},stored,null,null).length,0);
 assert.equal(mergePreview(direct,'post',{threads:[],complete:false},stored,null,null).length,1);
});
