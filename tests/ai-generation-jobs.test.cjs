const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { NextRequest, NextResponse } = require('next/server');
function load(file, deps = {}) {
  const module = { exports: {} };
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  new Function('require', 'module', 'exports', js)(name => name in deps ? deps[name] : name.startsWith("@/") ? load(name.slice(2) + ".ts", deps) : require(name), module, module.exports);
  return module.exports;
}
function fixture(generate = async () => NextResponse.json({ created: 12 })) {
  const job = { id: 'job', creatorId: 'owner', calendarId: 'calendar', status: 'PENDING', request: {} };
  let calls = 0;
  const api = load('lib/aiGenerationJobs.ts', {
    '@/lib/db': { db: {
      aiGenerationJob: {
        findUnique: async ({ where }) => where.id === job.id ? job : null,
        updateMany: async ({ where, data }) => { if (where.status !== job.status) return { count: 0 }; Object.assign(job, data); return { count: 1 }; },
        update: async ({ data }) => Object.assign(job, data),
      },
      creator: { findUnique: async () => ({ id: 'owner' }) },
    } },
    '@/lib/calendarPermissions': { hasCalendarPermission: async () => true },
    '@/lib/calendarAiGeneration': { generateCalendarDrafts: async (...args) => { calls++; assert.equal(args[2].id, 'owner'); return generate(...args); } },
  });
  return { api, job, calls: () => calls };
}
test('background generation saves results and claims a redelivery only once', async () => {
  const f = fixture();
  await Promise.all([f.api.runAiGenerationJob('job'), f.api.runAiGenerationJob('job')]);
  assert.equal(f.calls(), 1);
  assert.equal(f.job.status, 'COMPLETED');
  assert.deepEqual(f.job.result, { created: 12 });
});
test('a missing job cannot run generation', async () => {
  const f = fixture();
  assert.equal(await f.api.runAiGenerationJob('missing'), false);
  assert.equal(f.calls(), 0);
  assert.equal(f.job.status, 'PENDING');
});
test('generation errors preserve the API status and allowance message', async () => {
  const f = fixture(async () => NextResponse.json({ error: 'Allowance used up' }, { status: 403 }));
  await f.api.runAiGenerationJob('job');
  assert.equal(f.job.status, 'FAILED');
  assert.equal(f.job.httpStatus, 403);
  assert.equal(f.job.result.error, 'Allowance used up');
});
test('status polling does not expose another creator’s job', async () => {
  let query;
  const api = load('app/api/calendars/[id]/ai-generate/[jobId]/route.ts', {
    '@/lib/auth': { getCurrentCreator: async () => ({ id: 'other' }) },
    '@/lib/calendarPermissions': { hasCalendarPermission: async () => true },
    '@/lib/db': { db: { aiGenerationJob: { findFirst: async (args) => { query = args; return null; } } } },
  });
  const response = await api.GET(new NextRequest('http://localhost'), { params: Promise.resolve({ id: 'calendar', jobId: 'job' }) });
  assert.equal(response.status, 404);
  assert.equal(query.where.creatorId, 'other');
});
test('HTML gateway errors produce actionable text instead of JSON syntax errors', async () => {
  const { readAiGenerationResponse } = load('lib/aiGenerationResponse.ts');
  await assert.rejects(readAiGenerationResponse(new Response('<!DOCTYPE html>', { status: 504 })), /Check your drafts/);
  assert.deepEqual(await readAiGenerationResponse(Response.json({ created: 3 })), { created: 3 });
});
test('web admission queues one durable job and never calls a network executor', async () => {
  const originalFetch = global.fetch;
  let stored;
  try {
    global.fetch = async () => { throw new Error('Web admission must not dispatch to Netlify or a VPS HTTP endpoint'); };
    const api = load('lib/aiGenerationJobs.ts', {
      '@/lib/db': { db: { aiGenerationJob: { upsert: async ({ create }) => stored ||= { ...create, status: 'PENDING' } } } },
      '@/lib/calendarPermissions': { hasCalendarPermission: async () => true },
      '@/lib/calendarAiGeneration': {},
    });
    const request = () => new NextRequest('http://localhost/api', { method: 'POST', headers: { 'idempotency-key': 'operation' }, body: JSON.stringify({ platforms: ['INSTAGRAM'] }) });
    const first = await api.enqueueAiGeneration(request(), 'calendar', 'owner');
    const second = await api.enqueueAiGeneration(request(), 'calendar', 'owner');
    assert.equal(first.status, 202);
    assert.equal((await first.json()).jobId, (await second.json()).jobId);
    assert.equal(stored.creatorId, 'owner');
    assert.equal(stored.status, 'PENDING');
  } finally {
    global.fetch = originalFetch;
  }
});
test('queue checks workspace permission before creating any job', async () => {
  const api = load('lib/aiGenerationJobs.ts', {
    '@/lib/db': { db: {} },
    '@/lib/calendarPermissions': { hasCalendarPermission: async () => false },
    '@/lib/calendarAiGeneration': {},
  });
  const response = await api.enqueueAiGeneration(new NextRequest('http://localhost/api', { method: 'POST', body: '{}' }), 'calendar', 'owner');
  assert.equal(response.status, 403);
});
test('VPS worker polls pending jobs, expires old admissions and drains on shutdown', async () => {
  const previous = { DATABASE_URL: process.env.DATABASE_URL, OPENAI_API_KEY: process.env.OPENAI_API_KEY };
  process.env.DATABASE_URL = 'test-not-connected';
  process.env.OPENAI_API_KEY = 'test-not-connected';
  const controller = new AbortController();
  const events = [];
  try {
    const worker = load('workers/ai/worker.ts', {
      '../../lib/db': { db: {
        aiGenerationJob: {
          updateMany: async ({ where }) => { assert.equal(where.status, 'PENDING'); assert.ok(where.createdAt.lt instanceof Date); events.push('expire'); },
          findFirst: async ({ where }) => { assert.equal(where.status, 'PENDING'); events.push('poll'); return { id: 'job' }; },
        },
        $disconnect: async () => events.push('disconnect'),
      } },
      '../../lib/aiGenerationJobs': { runAiGenerationJob: async (id) => {
        assert.equal(id, 'job'); events.push('started'); controller.abort();
        await new Promise(resolve => setImmediate(resolve)); events.push('finished');
      } },
    });
    await worker.runAiWorker(controller.signal);
    assert.deepEqual(events, ['expire', 'poll', 'started', 'finished', 'disconnect']);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
test('failed legacy jobs return a structured actionable error instead of JSON null',async()=>{
 for(const result of [null,[], 'invalid']) {
  const api=load('app/api/calendars/[id]/ai-generate/[jobId]/route.ts',{
   '@/lib/auth':{getCurrentCreator:async()=>({id:'owner'})},'@/lib/calendarPermissions':{hasCalendarPermission:async()=>true},
   '@/lib/db':{db:{aiGenerationJob:{findFirst:async()=>({status:'FAILED',httpStatus:null,result})}}},
  });
  const response=await api.GET(new NextRequest('http://localhost'),{params:Promise.resolve({id:'calendar',jobId:'job'})});
  assert.equal(response.status,502);assert.equal((await response.json()).code,'AI_WORKER_RESULT_MISSING');
 }
});
test('completed legacy job with a valid result does not become HTTP 500 because status was absent',async()=>{
 const api=load('app/api/calendars/[id]/ai-generate/[jobId]/route.ts',{
  '@/lib/auth':{getCurrentCreator:async()=>({id:'owner'})},'@/lib/calendarPermissions':{hasCalendarPermission:async()=>true},
  '@/lib/db':{db:{aiGenerationJob:{findFirst:async()=>({status:'COMPLETED',httpStatus:null,result:{created:3}})}}},
 });
 const response=await api.GET(new NextRequest('http://localhost'),{params:Promise.resolve({id:'calendar',jobId:'job'})});
 assert.equal(response.status,200);assert.deepEqual(await response.json(),{created:3});
});
test('worker cannot mark a null generation response as completed',async()=>{
 const f=fixture(async()=>NextResponse.json(null));await f.api.runAiGenerationJob('job');
 assert.equal(f.job.status,'FAILED');assert.equal(f.job.httpStatus,500);assert.equal(typeof f.job.result.error,'string');
});
test('legacy worker facade maps request to payload and stores failures in the modern result envelope',async()=>{
 let update;
 const api=load('lib/aiGenerationJob.ts',{'./db':{db:{aiGenerationJob:{
  findUnique:async()=>({id:'job',request:{startDate:'2026-10-23'},status:'RUNNING',result:null,updatedAt:new Date()}),
  update:async args=>{update=args.data;},
 }}}});
 const job=await api.getAiGenerationJob('job');assert.deepEqual(job.payload,{startDate:'2026-10-23'});assert.equal(job.status,'PROCESSING');
 await api.updateAiGenerationJob('job',{status:'FAILED',error:'Generation failed'});
 assert.equal(update.status,'FAILED');assert.equal(update.httpStatus,500);assert.deepEqual(update.result,{error:'Generation failed'});
});
test('local admission never exposes pending work to a shared VPS worker and executes once on replay', async () => {
  const old=process.env.NODE_ENV;process.env.NODE_ENV='development';
  let row, calls=0, finish;
  const completed = new Promise(resolve=>{finish=resolve;});
  const api=load('lib/aiGenerationJobs.ts',{
    '@/lib/calendarPermissions':{hasCalendarPermission:async()=>true},
    '@/lib/calendarAiGeneration':{generateCalendarDrafts:async()=>{calls++;return NextResponse.json({created:3});}},
    '@/lib/db':{db:{
      aiGenerationJob:{
        createMany:async({data})=>{assert.equal(data[0].status,'RUNNING');if(row)return {count:0};row={...data[0]};return {count:1};},
        findUnique:async()=>row,
        update:async({data})=>{Object.assign(row,data);finish();return row;},
      },
      creator:{findUnique:async()=>({id:'owner'})},
    }},
  });
  const request=()=>new NextRequest('http://localhost/api',{method:'POST',headers:{'idempotency-key':'same-local-request'},body:'{}'});
  try{
    const first=await api.enqueueAiGeneration(request(),'calendar','owner',true);
    const second=await api.enqueueAiGeneration(request(),'calendar','owner',true);
    await completed;
    assert.equal(first.status,202);assert.equal((await first.json()).jobId,(await second.json()).jobId);
    assert.equal(calls,1);assert.equal(row.status,'COMPLETED');
  }finally{if(old===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=old;}
});
test('status polling survives a temporary database outage without submitting generation again', async()=>{
 const {waitForAiGeneration}=load('lib/aiGenerationResponse.ts');
 const oldFetch=global.fetch,oldTimer=global.setTimeout;let calls=0;
 global.setTimeout=fn=>{fn();return 0;};
 global.fetch=async(_url,options)=>{assert.equal(options.method,undefined);calls++;return calls===1?Response.json({code:'DATABASE_TEMPORARILY_UNAVAILABLE'},{status:503}):calls===2?Response.json({status:'RUNNING'},{status:202}):Response.json({created:14});};
 try{const result=await waitForAiGeneration('calendar','job');assert.equal(result.data.created,14);assert.equal(calls,3);}finally{global.fetch=oldFetch;global.setTimeout=oldTimer;}
});

test('status exposes resume availability without returning generated checkpoint data',async()=>{
 const result={error:'One missing slot',canResume:true,checkpoint:{posts:{private:'unreviewed'}}};
 const api=load('app/api/calendars/[id]/ai-generate/[jobId]/route.ts',{
  '@/lib/auth':{getCurrentCreator:async()=>({id:'owner'})},'@/lib/calendarPermissions':{hasCalendarPermission:async()=>true},
  '@/lib/db':{db:{aiGenerationJob:{findFirst:async()=>({status:'FAILED',httpStatus:422,result})}}},
 });
 const response=await api.GET(new NextRequest('http://localhost'),{params:Promise.resolve({id:'calendar',jobId:'job'})});
 assert.deepEqual(await response.json(),{error:result.error,canResume:true});
});
test('two concurrent resume requests queue one child and reuse only server-owned inputs',async()=>{
 const rows=new Map();
 const api=load('lib/aiGenerationJobs.ts',{'@/lib/aiGenerationJobs':{},'@/lib/calendarAiGeneration':{},'@/lib/calendarPermissions':{},
  '@/lib/db':{db:{aiGenerationJob:{createMany:async({data:[job]})=>{
    const count=Number(!rows.has(job.id));rows.set(job.id,job);return {count};
  }},creator:{findUnique:async()=>null}}}});
 const old=process.env.NODE_ENV;process.env.NODE_ENV='production';
 try{
  const parent={id:'parent',creatorId:'owner',calendarId:'calendar',request:{postsPerWeek:3}};
  const [a,b]=await Promise.all([api.resumeGeneration(parent,{posts:{}}),api.resumeGeneration(parent,{posts:{}})]);
  assert.equal((await a.json()).jobId,(await b.json()).jobId);assert.equal(rows.size,1);
  assert.deepEqual([...rows.values()][0].request,parent.request);
 }finally{if(old===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=old}
});
