'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {startOwnershipCluster}=require('./helpers/ownership-cluster.cjs'),{acceleratedFixture}=require('./helpers/accelerated-fixture.cjs');
const {load}=require('./helpers/load-typescript.cjs');
const {createHash}=require('node:crypto'),{NextRequest}=require('next/server'),{execFileSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path');
let bytes,hash;

const {accountAuthorizationHash}=load('lib/publishing/eligibilityPolicy.ts');
const {emptyTikTokSettings,TIKTOK_CONSENT_VERSION}=load('lib/tiktokSettings.ts');
const {tikTokConsentHash}=load('lib/tiktokConsent.ts');
test('actual publication handler through native VPS host with private PostgreSQL and mock storage/HTTP',async t=>{
 bytes=await require('sharp')({create:{width:64,height:64,channels:3,background:'#fff'}}).png().toBuffer();hash=createHash('sha256').update(bytes).digest('hex');
 const cluster=await startOwnershipCluster();let n=9600;
 const videos={};for(const [name,rate,codec,extension] of [['TIKTOK_VIDEO',30,'libx264','mp4'],['TIKTOK_CONVERT',15,'libvpx','webm']]){const output=path.join(cluster.socketDirectory,'synthetic-'+name+'.'+extension);execFileSync(require('ffmpeg-static'),['-v','error','-f','lavfi','-i','testsrc2=duration=1:size=360x360:rate='+rate,'-c:v',codec,'-threads','2',output],{timeout:15000});videos[name]=fs.readFileSync(output);}
 try{for(const scenario of ['INSTAGRAM','FACEBOOK','LINKEDIN','TIKTOK','X','TIKTOK_VIDEO','TIKTOK_CONVERT','INSTAGRAM_VIDEO'])await t.test(scenario,()=>acceleratedFixture(cluster,++n,async h=>{
  const video=scenario in videos||scenario==='INSTAGRAM_VIDEO',platform=scenario==='INSTAGRAM_VIDEO'?'INSTAGRAM':video?'TIKTOK':scenario,sourceBytes=video?videos[scenario==='INSTAGRAM_VIDEO'?'TIKTOK_VIDEO':scenario]:bytes,sourceHash=createHash('sha256').update(sourceBytes).digest('hex');
  await h.owner.transition({operationId:'native-drain',actor:'operator',expectedEpoch:3n,to:'DRAINING'});await h.control.activate({operationId:'native-stop',actor:'operator',epoch:4n,evidenceReference:'synthetic-stopped-senders'});await h.owner.transition({operationId:'native-vps',actor:'operator',expectedEpoch:4n,to:'VPS'});
  const scopes={INSTAGRAM:'instagram_content_publish',FACEBOOK:'pages_manage_posts pages_read_engagement',LINKEDIN:'w_member_social',TIKTOK:'video.publish',X:'tweet.write'}[platform];
  await h.q('UPDATE "CalendarPost" SET platform=$1,"postType"=$2',[platform,video?'VIDEO':['INSTAGRAM','TIKTOK'].includes(platform)?'PHOTO':'TEXT']);await h.q('UPDATE "SocialConnection" SET platform=$1,"tokenScopes"=$2',[platform,scopes]);
  const c=(await h.q('SELECT * FROM "SocialConnection"')).rows[0];if(platform!=='X')await h.accountStore.changeAccount({...h.accountInput,operationId:'native-binding',bindingId:'native',expectedVersion:0,platform,authorizationHash:accountAuthorizationHash(c)});
  if(['INSTAGRAM','TIKTOK'].includes(platform))await h.q(`INSERT INTO "CalendarPostAsset"(id,"postId","fileKey","mediaType","displayOrder","objectVersion","contentSha256") VALUES('asset','post','synthetic',$1,0,'v1',$2)`,[video?'VIDEO':'PHOTO',sourceHash]);
  if(platform==='TIKTOK'){const settings={...emptyTikTokSettings,privacyLevel:'SELF_ONLY',photoTitle:'Synthetic'},post=(await h.q('SELECT * FROM "CalendarPost"')).rows[0];post.tikTokSettings=settings;post.assets=(await h.q('SELECT * FROM "CalendarPostAsset"')).rows;await h.q('UPDATE "CalendarPost" SET "tikTokSettings"=$1,"tikTokConsentAccountId"=$2,"tikTokConsentAt"=now(),"tikTokConsentBy"=$3,"tikTokConsentVersion"=$4,"tikTokConsentHash"=$5',[settings,'provider-one','owner',TIKTOK_CONSENT_VERSION,tikTokConsentHash(post,settings,'provider-one')]);}
  const mocks={'@/lib/db':{db:{}},'@/lib/auth':{getCurrentCreator:async()=>({id:'owner'})},'@/lib/calendarPermissions':{},'@/lib/tiktokAuthorization':{}},cache=new Map(),shared=file=>load(file,mocks,cache);
  const application=shared('lib/publishing/applicationComposition.ts').createDisabledCanonicalApplication({database:h.db,actions:h.actions,worker:{},authenticateCreator:async()=>({id:'owner'}),authenticateCron:async()=>false,viewerCredential:async()=>'',resolveCalendar:async(_req,params)=>params.id,verifyUpload:async()=>{throw Error('unused');}},{host:'NEXT',publishingEnabled:false});
  const uninstall=application.installExplicitly();let s,target;
  try{const route=shared('app/api/calendars/[id]/posts/[postId]/publish/route.ts'),context={params:Promise.resolve({id:'calendar',postId:'post'})},url='http://localhost/api/calendars/calendar/posts/post/publish';
   const metadata=await (await route.GET(new NextRequest(url),context)).json();
   const response=await route.POST(new NextRequest(url,{method:'POST',headers:{'content-type':'application/json','idempotency-key':'native-schedule'},body:JSON.stringify({...metadata,action:'schedule',dueAt:new Date(Date.now()-1000).toISOString(),...(platform==='TIKTOK'?{settings:{...emptyTikTokSettings,privacyLevel:'SELF_ONLY',photoTitle:'Synthetic'},accountId:'provider-one',consent:true}:{})})}),context);
   assert.equal(response.status,200,JSON.stringify(await response.clone().json()));s=await response.json();target=await h.target(s.jobId);
  }finally{uninstall();}
  let creates=0,containerCreates=0,statusReads=0;const requests=[];
  const fetch=async(url,init)=>{requests.push({url,method:init.method});const pathname=new URL(url).pathname;
   const creation=pathname.endsWith('/media_publish')||pathname.endsWith('/feed')||pathname==='/rest/posts'||pathname==='/2/tweets'||pathname.endsWith('/content/init/')||pathname.endsWith('/video/init/');
   if(pathname.endsWith('/media')){
    containerCreates++;
    const body=JSON.parse(init.body);
    if(video){assert.equal(body.media_type,'REELS');assert.equal(body.share_to_feed,true);}
    else assert.equal(Object.hasOwn(body,'share_to_feed'),false);
   }
   if(new URL(url).searchParams.get('fields')==='status_code'){statusReads++;return Response.json({status_code:statusReads<=(video?5:1)?'IN_PROGRESS':'FINISHED'});}
   if(creation){creates++;assert.equal((await h.q('SELECT count(*)::integer n FROM "PublishingProviderInvocation"')).rows[0].n,1);assert.equal((await h.q(`SELECT count(*)::integer n FROM "PublishingSendCapability" WHERE state='CONSUMED'`)).rows[0].n,1);}
   if(pathname.endsWith('/creator_info/query/'))return Response.json({error:{code:'ok'},data:{...h.creator,creator_nickname:'Synthetic',creator_username:'synthetic'}});
   if(pathname.endsWith('/status/fetch/'))return Response.json({data:{status:'PUBLISH_COMPLETE',publicaly_available_post_id:['published-one']}});
   if(init.method==='GET')return Response.json({id:'remote-one',permalink:'https://www.instagram.com/p/synthetic'});
   return Response.json({id:creation?'remote-one':'container-one',lifecycleState:'PUBLISHED',data:{id:'remote-one',publish_id:'operation-one'}},{status:200,headers:{'x-restli-id':'remote-one'}});
  };
  const objects=new Map([['synthetic',{bytes:sourceBytes,type:scenario==='TIKTOK_VIDEO'||scenario==='INSTAGRAM_VIDEO'?'video/mp4':scenario==='TIKTOK_CONVERT'?'video/webm':'image/png',version:'v1'}]]);
  const storageClient={destroy(){},async send(command){const {Key,Body,Prefix}=command.input,name=command.constructor.name;
   if(name==='PutObjectCommand'){if(!objects.has(Key))objects.set(Key,{bytes:Buffer.from(Body),type:command.input.ContentType,version:'copy-v1'});return {};}
   if(name==='GetObjectCommand'){const object=objects.get(Key);if(!object){const error=Error('unknown mock storage key');error.$metadata={httpStatusCode:404};throw error;}return {Body:[object.bytes],ContentLength:object.bytes.length,ContentType:object.type,VersionId:object.version};}
   if(name==='ListObjectsV2Command')return {Contents:[...objects.keys()].filter(key=>key.startsWith(Prefix)).map(Key=>({Key})),IsTruncated:false};throw Error('unexpected mock storage command');}};
  const config={enabled:true,application:false,databaseUrl:'postgresql://synthetic_owner@localhost/postgres?host='+encodeURIComponent(cluster.socketDirectory),schema:'accelerated_'+n,endpoint:'https://storage.example.invalid',origin:'https://media.example.invalid',prefix:'publishing/synthetic/',epoch:5n,bucket:'synthetic',accessKeyId:'synthetic',secretAccessKey:'synthetic',versions:{meta:'v26.0',linkedin:'202609'},concurrency:2,poolMax:3,pollMs:5000};
  const host=await h.shared('workers/publishing/nativeHost.ts').createNativePublishingHost(config,fetch,{storageClient,preparedLeaseMs:scenario==='INSTAGRAM_VIDEO'?6000:undefined}),worker=host.worker;
  try{if(platform==='X'){await host.close();await require('./helpers/native-cli-fixture.cjs').runNativeCli(config,cluster,h.q);await h.q(`UPDATE "CalendarPost" SET "publishStatus"='PUBLISHING' WHERE id='post'`);const repairHost=await h.shared('workers/publishing/nativeHost.ts').createNativePublishingHost(config,fetch,{storageClient});try{assert.equal(await repairHost.repairProjections(),1);assert.equal(await repairHost.repairProjections(),0);assert.equal((await h.q(`SELECT "publishStatus" FROM "CalendarPost" WHERE id='post'`)).rows[0].publishStatus,'PUBLISHED');assert.equal(requests.length,0);}finally{await repairHost.close();}assert.equal((await h.q('SELECT count(*)::integer n FROM "PublishingProviderInvocation"')).rows[0].n,1);assert.ok((await h.q('SELECT count(*)::integer n FROM "PublishingProviderJournal"')).rows[0].n>=2);return;}if(scenario==='INSTAGRAM_VIDEO'){const pending=await worker.run(target);assert.equal(pending.state,'blocked');assert.equal(pending.code,'IG_CONTAINER_NOT_READY');assert.equal(creates,0);assert.equal((await h.q('SELECT count(*)::integer n FROM "PublishingSendCapability"')).rows[0].n,0);await new Promise(resolve=>setTimeout(resolve,6500));const cooling=await worker.run(target);assert.equal(cooling.code,'JOB_NOT_DUE');assert.equal(creates,0);await new Promise(resolve=>setTimeout(resolve,25000));}const [first,second]=await Promise.all([worker.run(target),worker.run(target)]);assert.equal(first.state,platform==='TIKTOK'?'provider-pending':'confirmed',JSON.stringify(first));assert.equal(second.state,'deferred');assert.equal(creates,1);if(platform==='TIKTOK'){await h.actions.deletePlanningPosts({operationId:'delete-pending',actor:'owner',calendarId:'calendar',postId:'post'});assert.equal((await h.actions.listPosts('owner','calendar')).length,0);
   await h.owner.transition({operationId:'native-reconcile-drain',actor:'operator',expectedEpoch:5n,to:'DRAINING'});await host.close();
   const recoveryHost=await h.shared('workers/publishing/nativeHost.ts').createNativePublishingHost({...config,enabled:false,reconciliation:true,epoch:6n},fetch,{storageClient},'reconcile');try{const cycle=await recoveryHost.worker.pollOnce();assert.equal(cycle.state,'fenced');assert.equal(cycle.results[0].state,'confirmed',JSON.stringify(cycle));assert.equal((await h.q('SELECT count(*)::integer n FROM "PublishingProviderInvocation"')).rows[0].n,1);}finally{await recoveryHost.close();}}else assert.equal((await worker.run(target)).state,'confirmed');assert.equal(creates,1);if(scenario==='INSTAGRAM')assert.equal(statusReads,2);if(scenario==='INSTAGRAM_VIDEO'){assert.equal(containerCreates,1);assert.equal(statusReads,6);}assert.ok(requests.length);assert.ok((await h.q('SELECT count(*)::integer n FROM "PublishingProviderJournal"')).rows[0].n>=2);}finally{await host.close();}
 }));}finally{await cluster.close();}
});
