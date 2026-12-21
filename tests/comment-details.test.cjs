const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers/load-typescript.cjs');
const { commentDetails } = load('lib/socialComments/details.ts');
const details = (text, sentiment = null, intent = null) =>
  commentDetails({ text, sentiment, intent });

test('preview computes missing labels for synced comments', () => {
  for (const [text, sentiment, intent] of [
    ['I want your service', 'NEUTRAL', 'PURCHASE_INTENT'],
    ['I want to save it', 'NEUTRAL', 'PURCHASE_INTENT'],
    ['I don’t want your service', 'NEUTRAL', 'OTHER'],
    ['Not good', 'NEGATIVE', 'COMPLAINT'],
    ['Wow', 'POSITIVE', 'COMPLIMENT'],
    ['👏', 'POSITIVE', 'COMPLIMENT'],
    ['Wow, still waiting for my refund', 'NEGATIVE', 'COMPLAINT'],
    ['Not very good', 'NEGATIVE', 'COMPLAINT'],
    ['How much is this?', 'NEUTRAL', 'ENQUIRY'],
    ['Where can I buy this?', 'NEUTRAL', 'PURCHASE_INTENT'],
    ['Please add more options', 'NEUTRAL', 'FEEDBACK'],
    ['Buy followers', 'NEUTRAL', 'SPAM'],
  ]) {
    const actual = details(text);
    assert.equal(actual.sentiment, sentiment, text);
    assert.equal(actual.intent, intent, text);
    assert.ok(actual.estimatedFields);
  }
});

test('preserves recorded fields independently and skips empty comments', () => {
  assert.equal(details('Wow', 'NEUTRAL').sentiment, 'NEUTRAL');
  assert.equal(details('Wow', null, 'OTHER').intent, 'OTHER');
  assert.equal(details('Wow', 'NEGATIVE', 'OTHER').estimatedFields, '');
  assert.equal(details(' ').intent, null);
  assert.equal(details(null).sentiment, null);
});

test('local public replies verify the thread and require confirmation', async () => {
  const env = process.env;
  process.env = {...env,NODE_ENV:'development',SHOWWORK_READ_ONLY:'true',SHOWWORK_SHARED_DATA_URL:'fixture'};
  try {
    let calls = 0;
    const {sendPreviewReply, previewReceipt} = load('lib/socialComments/manualPreview.ts',{
      './meta': {
        readMetaCommentThreads: async () => ({threads:[{id:'42',text:'Wow',replies:[]}]}),
        replyToMetaComment: async (c,id,text) => {
          calls++;
          if (c.id === 'unknown') throw Error();
          return {id:String(calls),text};
        },
      }
    });
    const send = (id, original = 'Wow') => sendPreviewReply({id,platform:'INSTAGRAM'},'p','42',original,'Thanks!');
    await assert.rejects(send('a','changed'));
    assert.equal(calls,0);
    await send('a');
    assert.equal(previewReceipt('a','42').reply.text,'Thanks!');
    await assert.rejects(send('a'));
    await sendPreviewReply({id:'a',platform:'INSTAGRAM'},'p','42','Wow','Any questions?');
    assert.deepEqual(previewReceipt('a','42').replies.map(r=>r.text),['Thanks!', 'Any questions?']);
    await assert.rejects(send('unknown'),/unconfirmed/);
    assert.equal(previewReceipt('unknown','42').reply,undefined);
    await assert.rejects(send('unknown'));
    assert.equal(calls,3);
  } finally { process.env = env; }
});
