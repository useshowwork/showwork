const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers/load-typescript.cjs');
const { startOwnershipCluster } = require('./helpers/ownership-cluster.cjs');
const { PrismaClient } = require('@prisma/client');
const fs = require('node:fs');

test('reuse selected offers, preserve grants and scope Growth and Engage checkout', async () => {
  const cluster = await startOwnershipCluster();
  const db = new PrismaClient({ datasourceUrl: 'postgresql://synthetic_owner@localhost/postgres?host=' + encodeURIComponent(cluster.socketDirectory) });
  try {
    await cluster.pool.query(require('node:child_process').execFileSync('node_modules/.bin/prisma',
      ['migrate','diff','--from-empty','--to-schema-datamodel','prisma/schema.prisma','--script'], {encoding:'utf8'}));
    await cluster.pool.query(fs.readFileSync('prisma/migrations/20261118130000_expand_billing_offer_subscription_plans/migration.sql','utf8').replace('DROP CONSTRAINT','DROP CONSTRAINT IF EXISTS'));
    const ids = Array.from({length:8}, (_,i) => 'user'+i);
    await db.creator.createMany({data:ids.map(id => ({id,email:id+'@example.invalid',passwordHash:'unused'}))});
    let admin = true;
    const mocks = {
      '@/lib/db': {db}, '@/lib/auth': {getCurrentCreator: async () => ({email:'admin@example.invalid'})},
      '@/lib/admin': {isAdminEmail: () => admin}, '@/lib/resend': {},
      '@/lib/publishing/applicationBoundary': {publishingIntegrationInstalled: () => false},
      '@/lib/paystack': {createPlan: async () => ({status:true,data:{plan_code:crypto.randomUUID()}}),initializeSubscription: async p => p},
    };
    mocks['@/lib/billingBenefitNotifications'] = {...load('lib/billingBenefitNotifications.ts',mocks),scheduleBenefitEmailDelivery(){}};
    const route = load('app/api/admin/billing-offers/route.ts',mocks);
    const billing = load('lib/billingOffers.ts',mocks);
    const policy = load('lib/publishing/eligibilityPolicy.ts',mocks);
    const call = (method,body) => route[method]({json:async()=>body});
    for (const workspacePlan of ['ENGAGE','GROWTH']) {
      for (const percent of [20,100]) {
        const requestId = crypto.randomUUID();
        const offer = {requestId,title:'Test benefit',audience:'SELECTED',creatorIds:ids.slice(0,6),product:'CONTENT_WORKSPACE',
          workspacePlan,percent,billingCycle:'MONTHLY',durationMonths:3,acknowledgeExistingBilling:true};
        assert.equal((await call('POST',offer)).status,201);
        const where = {offerId:requestId,creatorId:ids[5]};
        const before = await db.billingOfferSubscription.findFirst({where});
        const edit = {action:'edit',offerId:requestId,title:'Updated offer',recipientFilter:'ALL',creatorIds:[ids[5],ids[6],ids[6]],acknowledgeExistingBilling:true};
        admin = false;
        assert.equal((await call('PUT',edit)).status,401);
        admin = true;
        assert.equal((await call('PUT',{...edit,recipientFilter:'PARTNERS'})).status,400);
        assert.deepEqual(await (await call('PUT',edit)).json(),{added:1});
        assert.deepEqual(await (await call('PUT',edit)).json(),{added:0});
        assert.equal(await db.billingBenefitNotification.count({where:{offerId:requestId}}),7);
        assert.deepEqual(await db.billingOfferSubscription.findFirst({where}),before);
        if (percent === 100) {
          const owner = await db.creator.findUnique({where:{id:ids[6]}});
          assert.equal(owner.workspaceCompedPlan,workspacePlan);
          assert.equal(policy.workspaceEligibility(owner,1,new Date(),'WORKSPACE').allowed,true);
          assert.equal(policy.workspaceEligibility(owner,1,new Date()).allowed,workspacePlan==='GROWTH');
        } else {
          const quote = await billing.offerQuote(ids[6],'CONTENT_WORKSPACE',workspacePlan,'MONTHLY');
          assert.equal(quote.offer.id,requestId);
          assert.equal((await billing.offerQuote(ids[7],'CONTENT_WORKSPACE',workspacePlan,'MONTHLY')).offer,null);
          assert.equal((await billing.offerQuote(ids[6],'DELIVERY','GROWTH','MONTHLY')).offer,null);
          const planCode = 'PLN_test'+workspacePlan;
          process.env[workspacePlan === 'ENGAGE' ? 'PAYSTACK_ENGAGE_MONTHLY_PLAN_CODE' : 'PAYSTACK_CONTENT_WORKSPACE_GROWTH_MONTHLY_PLAN_CODE'] = planCode;
          const result = await billing.initializeOfferSubscription({metadata:{creatorId:ids[6]},planCode,reference:crypto.randomUUID()});
          assert.equal(result.amount,quote.standardPriceNgn*80);
        }
        assert.equal((await call('PATCH',{id:requestId})).status,200);
        assert.equal((await call('PUT',edit)).status,400);
      }
    }
  } finally { await db.$disconnect(); await cluster.close(); }
});
