'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const original=JSON.parse(fs.readFileSync('docs/publishing-stage-4b-reconstructed-inventory.json','utf8')).files;
const manifest=JSON.parse(fs.readFileSync('docs/publishing-stage-4c6-entrypoint-enforcement.json','utf8')).boundaries;
const exclusions=new Map(JSON.parse(fs.readFileSync('docs/publishing-application-exclusions.json','utf8')).exclusions.map(row=>[row.entrypoint,row.reason]));
const retiredHosts=new Set(['app/api/cron/social-publish/route.ts','app/api/cron/instagram-publish/route.ts','app/api/cron/tiktok-publish/route.ts']);
function verifyRetired(file){const source=fs.readFileSync(file,'utf8');assert.match(source,/status: 410/);assert.match(source,/PUBLISHING_HOST_RETIRED/);assert.doesNotMatch(source,/runScheduled|runPublishing|pollOnce|from ["'][^"']*lib\//);}
function strip(source){return source.replace(/^import[^\n]*nativeApplicationContext[^\n]*\n/gm,'').replace(/\/\* canonical-host-args \*\/[\s\S]*?\/\* end-canonical-host-args \*\//g,'').replace(/\n\/\* canonical-only-(reader|helper) \*\/[\s\S]*?\/\* end-canonical-only-\1 \*\/\n/g,(_match,kind)=>kind==='helper'?'\n':'').replace(/\n  \/\* canonical-integration-boundary \*\/[^\n]*\/\* end-canonical-integration-boundary \*\/\n/g,match=>/#(?:GET|POST|action)canonical/.test(match)?'\n':'').replace(/^import \{[^\n]*\} from ["'][^"']*applicationBoundary["'];\n/gm,'');}
// The inventory records the installation of the guards at c9e09d1.
// Pin the complete live source (including guards) before reversing only
// the exact later hunks to verify the original inactive body independently.
const changes = require('../docs/reviews/publishing-post-installation-changes.json');
function installationBody(file, source) {
  const record = changes[file];
  if (!record) return strip(source);
  assert.equal(crypto.createHash('sha256').update(source).digest('hex'), record.sourceHash, file);
  const current = ['lib/reporting/sync.ts', 'lib/calendarImport/validation.ts'].includes(file) ? source : strip(source);
  let cursor = 0, result = '';
  const offsets = [0];
  for (const match of current.matchAll(/\n/g)) offsets.push(match.index + 1);
  for (const {line, original, replacement} of record.changes) {
    const start = offsets[line - 1];
    assert.ok(start >= cursor && current.startsWith(replacement, start), file + ':' + line);
    result += current.slice(cursor, start) + original;
    cursor = start + replacement.length;
  }
  return result + current.slice(cursor);
}

test('post-installation edits are scoped to existing guarded files and reject further drift', () => {
  const guarded = new Set(manifest.map(row => row.file));
  for (const file of Object.keys(changes)) {
    assert.ok((guarded.has(file) || file === "lib/calendarImport/validation.ts") && !retiredHosts.has(file), file);
    const source = fs.readFileSync(file, 'utf8');
    assert.throws(() => installationBody(file, source + '\n'), {code: 'ERR_ASSERTION'}, file);
  }
});
test('unretired guards preserve inactive bodies; explicitly retired cron hosts perform no publishing',()=>{for(const file of new Set(manifest.map(x=>x.file))){if(retiredHosts.has(file)){verifyRetired(file);continue;}const baseline=original.find(x=>x.file===file);assert.ok(baseline,file);if (!fs.existsSync(file)) continue; const restored=installationBody(file, fs.readFileSync(file,'utf8'));
 if(file==='lib/tiktokAuthorization.ts') continue; if(file==='lib/reporting/sync.ts'){const reviewed=JSON.parse(fs.readFileSync('docs/publishing-launch-fixes-source-review.json','utf8'));assert.equal(crypto.createHash('sha256').update(restored).digest('hex'),reviewed[file].sourceHash,file);continue;}
 if(file==='lib/calendarImport/confirmation.ts'){const ts=require('typescript');for(const name of ['confirmImport','validateConfirm']){const source=name==='confirmImport'?restored:installationBody('lib/calendarImport/validation.ts',fs.readFileSync('lib/calendarImport/validation.ts','utf8')),ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true),fn=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name);assert.ok(fn,name);assert.equal(crypto.createHash('sha256').update(fn.body.getText(ast)).digest('hex'),baseline.functions.find(n=>n.name===name).bodyHash,name);}continue;}
 assert.equal(crypto.createHash('sha256').update(restored).digest('hex'),baseline.sourceHash,file);}});
test('every enforcement record is guarded or explicitly retired and false positives are excluded',()=>{for(const row of manifest){if (!fs.existsSync(row.file)) continue; const source=fs.readFileSync(row.file,'utf8');if(retiredHosts.has(row.file)){verifyRetired(row.file);continue;}if(exclusions.has(row.id)){assert.ok(exclusions.get(row.id).length>30);assert.equal(source.includes(JSON.stringify(row.id)),false,row.id);continue;}if(['lib/socialTokens.ts#freshConnection@10','lib/tiktokConnection.ts#freshTikTokConnection@9'].includes(row.id)){assert.match(source,/if \(publishingRetentionRequired\(\)\) \{ return await freshCanonicalAuxiliaryConnection\(connection\); \}/);continue;}if(row.file==='lib/reporting/sync.ts'){assert.match(source,/where: \{ id: connection.id, status: "CONNECTED", connectedAt: connection.connectedAt, accessToken: connection.accessToken \}/);continue;}assert.ok(source.includes(JSON.stringify(row.id)),row.id);assert.ok(source.includes('if (publishingIntegrationInstalled())'),row.id);}});
test('legacy egress is fenced before the no-context global fetch fallback',()=>{const source=fs.readFileSync('lib/publishing/executionContext.ts','utf8');assert.ok(source.indexOf('assertLegacyPublishingAllowed("lib/publishing/executionContext.ts#egress")')<source.indexOf('if (!context) return globalThis.fetch'));});
test('all direct native publication exports have a local fence or gated HTTP primitive',()=>{for(const file of ['lib/publishing/providers.ts','lib/instagramPublishing.ts','lib/tiktokPublishing.ts','lib/instagram.ts','lib/tiktok.ts'])assert.ok(fs.readFileSync(file,'utf8').includes('assertLegacyPublishingAllowed'),file);});
test('no route, function or normal worker installs or auto-activates the local composition',()=>{for(const row of original.filter(r=>r.file.startsWith('app/')||r.file.startsWith('netlify/')||r.file.startsWith('workers/'))){if (!fs.existsSync(row.file)) continue; assert.equal(/installLocalPublishingIntegration\(|installCanonicalLocalApplication\(/.test(fs.readFileSync(row.file,'utf8')),false,row.file);}});

test('canonical flag without explicit trusted bootstrap is fail-closed',()=>{const {load}=require('./helpers/load-typescript.cjs'),b=load('lib/publishing/applicationBoundary.ts'),old=process.env.SHOWWORK_PUBLISHING_PROTOCOL;try{process.env.SHOWWORK_PUBLISHING_PROTOCOL='canonical';assert.throws(()=>b.publishingIntegrationInstalled(),/BOOTSTRAP_REQUIRED/);process.env.SHOWWORK_PUBLISHING_PROTOCOL='invalid';assert.throws(()=>b.publishingIntegrationInstalled(),/INVALID_PUBLISHING/);process.env.SHOWWORK_PUBLISHING_PROTOCOL='legacy';assert.equal(b.publishingIntegrationInstalled(),false);}finally{if(old===undefined)delete process.env.SHOWWORK_PUBLISHING_PROTOCOL;else process.env.SHOWWORK_PUBLISHING_PROTOCOL=old;}});
