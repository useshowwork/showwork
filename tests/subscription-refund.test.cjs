const {test} = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./helpers/load-typescript.cjs');

function setup(){
  const payment={id:'pay-1',creatorId:'creator',revenueStatus:'LIVE',type:'CONTENT_WORKSPACE_SUBSCRIPTION_RENEWAL',amountNgn:10000,paystackReference:'transaction',creator:{email:'test@example.com',contentWorkspacePaystackSubscriptionCode:null}};
  const charge={id:12,reference:'transaction',status:'success',domain:'live',amount:1000000,currency:'NGN',paid_at:new Date().toISOString(),customer:{email:payment.creator.email,id:3,customer_code:'CUS_1'},plan_object:{plan_code:'PLN_1'}};
  const subscriptions=[{domain:'live',customer:charge.customer,plan:charge.plan_object,subscription_code:'SUB_1',createdAt:new Date().toISOString()}];
  const commission={id:'commission',status:'APPROVED',commissionAmountNgn:1000,paymentAmountNgn:10000,reversedAmountNgn:0,onHold:false};
  const issues=new Map(),events=[],changes=[],calls=[];
  const db={
    paymentRecord:{findUnique:async()=>payment,findFirst:async()=>null},
    creator:{updateMany:async data=>changes.push(data)},
    partnerAuditEvent:{create:async({data})=>events.push(data),findFirst:async({where})=>events.find(e=>e.action===where.action)},
    referralCommission:{findUnique:async()=>commission,update:async({data})=>Object.assign(commission,data)},
    partnerPaymentIssue:{
      findUnique:async({where})=>issues.get(where.id),findMany:async()=>[...issues.values()],
      findFirst:async()=>[...issues.values()].find(i=>i.state!=='CLEAR'),
      create:async({data})=>{assert.ok(!issues.has(data.id));issues.set(data.id,data)},
      upsert:async({where,create,update})=>issues.set(where.id,issues.has(where.id)?{...issues.get(where.id),...update}:create),
      update:async({where,data})=>Object.assign(issues.get(where.id),data),
    },$transaction:async fn=>fn(db),
  };
  const refund={id:42,transaction:charge,amount:charge.amount,status:'pending'};
  const provider={
    verifyTransaction:async()=>({status:true,data:charge}),
    refundSubscriptions:async()=>subscriptions,refundsForTransaction:async()=>[],
    confirmRecurringCancellation:async(...args)=>calls.push(['cancel',...args]),
    createFullRefund:async(...args)=>{assert.equal(commission.onHold,true);calls.push(['refund',...args]);return '42'},
    fetchPartnerPaymentIssue:async()=>refund,
  };
  const mocks={'@/lib/db':{db},'@/lib/paystack':provider};
  const {subscriptionRefund}=load('lib/subscriptionRefund.ts',mocks);
  const {syncPartnerPaymentIssue,syncRefundNotification}=load('lib/partnerPaymentIssues.ts',mocks);
  return {syncRefundNotification,run:()=>subscriptionRefund('admin',payment.id,'Customer request',false),sync:()=>syncPartnerPaymentIssue('refund','42'),calls,changes,events,commission,payment,charge,subscriptions,provider,refund,db};
}
test('cancel first, reserve and hold, refund once, reverse commission and expire only the refunded product',async()=>{
  const h=setup();await h.run();
  assert.deepEqual(h.calls,[['cancel','SUB_1','CUS_1'],['refund','transaction',1000000,'showwork-pay-1']]);
  assert.equal(h.events[0].actorId,'admin');assert.equal(h.commission.onHold,true);
  assert.equal(h.changes.length,0);
  await assert.rejects(h.run());assert.equal(h.calls.length,2);
  h.refund.status='processed';await h.sync();await h.sync();
  assert.equal(h.commission.reversedAmountNgn,1000);assert.equal(h.commission.onHold,false);
  assert.equal(h.changes.length,1);assert.equal(h.changes[0].data.contentWorkspaceBillingStatus,'PENDING_SETUP');
  assert.ok(!('subscriptionActive' in h.changes[0].data));
});
test('delayed refund leaves a newer plan intact',async()=>{
  const h=setup();await h.run();h.db.paymentRecord.findFirst=async()=>({id:'new'});
  h.refund.status='processed';await h.sync();assert.equal(h.changes.length,0);assert.equal(h.commission.reversedAmountNgn,1000);
});
test('failed refund releases hold without reversing earnings or removing access',async()=>{
  const h=setup();await h.run();h.refund.status='failed';await h.sync();
  assert.equal(h.commission.reversedAmountNgn,0);assert.equal(h.commission.onHold,false);assert.equal(h.changes.length,0);
});
test('ambiguous provider response holds commission and prevents a second submission',async()=>{
  const h=setup();let sent=0;h.provider.createFullRefund=async()=>{sent++;throw Error('timeout')};
  await assert.rejects(h.run());await assert.rejects(h.run());assert.equal(sent,1);assert.equal(h.commission.onHold,true);
});
test('cancellation failure prevents refund',async()=>{
  const h=setup();h.provider.confirmRecurringCancellation=async()=>{throw Error('unverified')};
  await assert.rejects(h.run(),/not confirmed/);assert.deepEqual(h.calls,[]);
});
for(const [label,change] of Object.entries({
  'test charge':h=>h.charge.domain='test','incorrect amount':h=>h.charge.amount++,
  'different customer':h=>h.charge.customer.email='other@example.com',
  'ambiguous subscription':h=>h.subscriptions.push(h.subscriptions[0]),
  'different plan':h=>h.subscriptions[0].plan={plan_code:'other'},
  'replacement subscription':h=>h.payment.creator.contentWorkspacePaystackSubscriptionCode='other',
  'one-time purchase':h=>h.payment.type='PROJECT_ONE_TIME',
}))test('rejects '+label+' before changing billing',async()=>{
  const h=setup();change(h);await assert.rejects(h.run());assert.deepEqual(h.calls,[]);
});
test('non-admin cannot request a refund',async()=>{
  const route=load('app/api/admin/subscription-refunds/route.ts',{'@/lib/auth':{getCurrentCreator:async()=>({email:'user'})},'@/lib/admin':{isAdminEmail:()=>false},'@/lib/subscriptionRefund':{}});
  assert.equal((await route.POST(new Request('https://example.com'))).status,403);
});

test('notifications with only the transaction reference reconcile exactly once',async()=>{
  const h=setup();await h.run();
  h.provider.refundsForTransaction=async id=>{assert.equal(id,12);return [{id:42}]};
  h.refund.status='processed';
  await h.syncRefundNotification('transaction');await h.syncRefundNotification('transaction');
  assert.equal(h.commission.reversedAmountNgn,1000);assert.equal(h.changes.length,1);
  await assert.rejects(h.syncRefundNotification('other'));
});
test('refund is recorded even when the payment had no referral',async()=>{
  const h=setup();h.db.referralCommission.findUnique=async()=>null;
  h.provider.createFullRefund=async()=> '42';h.refund.status='processed';
  await h.run();assert.equal(h.changes.length,1);
});
test('Paystack refund uses full kobo amount and stable unique request reference',async()=>{
  const old=process.env.PAYSTACK_SECRET_KEY;process.env.PAYSTACK_SECRET_KEY='test-key';
  try{
    const api=load('lib/paystack.ts',{'./publishing/nativeApplicationContext':{nativeBillingFetch:async(url,options)=>{
      if(options.method==='GET'){
        assert.equal(url,'https://api.paystack.co/refund?transaction=12');
        return {ok:true,json:async()=>({status:true,data:[]})};
      }
      assert.equal(url,'https://api.paystack.co/refund');
      assert.deepEqual(JSON.parse(options.body),{transaction:'txn',amount:1000000,currency:'NGN',reference:'showwork-123'});
      return {ok:true,json:async()=>({status:true,data:{id:42}})};
    }}});
    assert.deepEqual(await api.refundsForTransaction(12),[]);
    assert.equal(await api.createFullRefund('txn',1000000,'showwork-123'),'42');
  }finally{if(old===undefined)delete process.env.PAYSTACK_SECRET_KEY;else process.env.PAYSTACK_SECRET_KEY=old}
});
test('billing history separates unconfirmed, pending, failed and completed refunds',()=>{
  const {refundStatus}=load('lib/refundStatus.ts');
  const issue={kind:'refund',amountKobo:100000,state:'HOLD'};
  assert.equal(refundStatus([],1000),'');
  assert.equal(refundStatus([{...issue,kind:'refund-request'}],1000),'Awaiting refund confirmation');
  assert.equal(refundStatus([issue],1000),'Refund pending');
  assert.equal(refundStatus([{...issue,state:'CLEAR'}],1000),'Refund failed');
  assert.equal(refundStatus([{...issue,state:'LOSS'}],1000),'Refunded');
  assert.match(refundStatus([{...issue,state:'LOSS'}],2000),/Partially refunded/);
});
