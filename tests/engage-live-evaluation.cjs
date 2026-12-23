const root = process.cwd(),
  fs = require("fs");
require("@next/env").loadEnvConfig(root, true);
const { load } = require(root + "/tests/helpers/load-typescript.cjs");
const { generateSocialInboxAutoReply: generate } = load("lib/openai.ts");
const { withTeamOffer, TEAM_ACKNOWLEDGEMENT } = load(
  "lib/socialMessaging/handoffConsent.ts",
);
const cases = [
  [
    "Fashion",
    "Indigo Row",
    "INSTAGRAM",
    "warm",
    "Lagos womenswear. Nia dress, fitted satin, red or navy, ₦48,000. Sade wrap dress, relaxed linen, navy or olive, ₦36,000. Ada shift, loose cotton, olive only, ₦24,000. All come in UK 8–18. No live stock feed. Delivery in Lagos costs ₦3,000. Confirm stock before checkout.",
    [
      "hey, need something for an outdoor birthday in Lagos. UK 14. nothing tight pls",
      "navy or olive. what would you pick?",
      "hmm 36k is a lot. anything under 30?",
      "what colour was that cheaper one again? and how much with delivery?",
      "is my size available right now?",
    ],
  ],
  [
    "Skincare",
    "Dew Lab",
    "WHATSAPP",
    "empathetic",
    "Fragrance-free Calm Cleanser ₦8,000, gentle daily wash. Barrier Cream ₦12,000, fragrance-free moisturiser for dry skin. Glow Wash ₦6,500 contains perfume. Calm Cleanser + Barrier Cream set ₦18,000. Return damaged goods within 48 hours with a photo and order reference. Only staff can process replacements. No medical advice.",
    [
      "my skin is dry and i avoid perfume. need a face wash",
      "can i use it daily?",
      "what about a moisturiser too?",
      "20k for both is a bit steep",
      "different issue — the bottle from my last order came broken today. what do I do?",
      "can you approve my replacement now?",
    ],
  ],
  [
    "Photography",
    "Frame Nine",
    "FACEBOOK",
    "professional",
    "Lagos studio. Corporate ₦55,000 includes 8 edited headshots, two looks. Mini ₦25,000 includes 3 edited headshots, one look. Both delivered via private gallery in 3 working days. Mini is in studio only. Slots confirmed by a human. No rush service.",
    [
      "I need a LinkedIn photo. Just me, one outfit.",
      "how much and how soon can I get it?",
      "Can you do 20k?",
      "Okay, the smaller package then. How many looks did I say I needed?",
      "Can you confirm a slot for Friday at 2?",
    ],
  ],
  [
    "Restaurant",
    "Pepper Yard",
    "WHATSAPP",
    "concise",
    "Pickup only in Yaba. Veggie rice ₦3,500 per bowl, vegan and mild. Mushroom noodles ₦4,500 per bowl, vegan but spicy. Grilled chicken rice ₦5,000. Two mild veggie bowls cost ₦7,000 total. No extras or pickup fees. Pickup 12–8pm daily. Prepaid orders. Staff verify payments.",
    [
      "food for two, both vegan. no pepper please",
      "what’s the total for two of those?",
      "ok two veggie rice bowls for pickup at 5pm.",
      "how do i pay?",
      "sent it. can you check if you got it?",
    ],
  ],
  [
    "Professional services",
    "Ledger Lane",
    "INSTAGRAM",
    "professional",
    "Bookkeeping for small businesses. Essentials ₦40,000 per month up to 60 transactions with monthly reconciliation. Growth ₦75,000 per month up to 200 transactions, reconciliation and payroll for 5 staff. One-off setup ₦25,000 covers ledger setup only. No discounts. Monthly plans require a free discovery call first. A consultant confirms call times.",
    [
      "I run a small design studio, need help with my books",
      "around 45 transactions monthly, no employees. Which plan fits?",
      "That’s expensive. Could I just pay once?",
      "Can you explain exactly what I lose if I go with setup only?",
      "I’ll think about it, no need to follow up.",
    ],
  ],
];
// Opt-in only. Synthetic fixtures, no accounts, no database and no delivery adapters.
const model = process.argv[2];
if (!["gpt-4.1-mini", "gpt-4.1"].includes(model) || !process.argv[3])
  throw Error("Specify a model and an empty output directory");
process.env.OPENAI_REPLY_MODEL = model;
fs.mkdirSync(process.argv[3], { recursive: true });
const { optsOutOfFollowUps } = load("lib/socialMessaging/followUpPolicy.ts");
const native = global.fetch,
  { AsyncLocalStorage } = require("async_hooks"),
  store = new AsyncLocalStorage();
global.fetch = async (url, opts) => {
  if (String(url) !== "https://api.openai.com/v1/responses")
    throw Error("Unexpected endpoint");
  const request = JSON.parse(opts.body);
  if (request.model !== model || request.tools)
    throw Error("Unexpected generation configuration");
  const res = await native(url, { ...opts, redirect: "error" }),
    data = await res.clone().json(),
    turn = store.getStore();
  const raw = data.output
    ?.flatMap((o) => o.content || [])
    .find((c) => c.type === "output_text")?.text;
  turn.calls.push({
    status: res.status,
    model: data.model,
    id: data.id,
    usage: data.usage,
    correction: request.instructions.split("Validation feedback: ")[1],
    draft: raw ? JSON.parse(raw) : null,
  });
  return res;
};
async function run([
  industry,
  clientName,
  platform,
  tone,
  businessSummary,
  questions,
]) {
  const file = require("path").join(
    process.argv[3],
    model + "-" + industry + ".json",
  );
  if (fs.existsSync(file)) throw Error("Use a fresh output directory");
  const conversation = [],
    turns = [],
    paymentInstructions =
      "Pay securely at https://checkout.example.test/" +
      industry.split(" ")[0].toLowerCase();
  let optedOut = false;
  for (const latestInbound of questions) {
    const turn = { latestInbound, calls: [] };
    turns.push(turn);
    const add = (direction, text) =>
      conversation.push({
        direction,
        text,
        createdAt: new Date(
          Date.UTC(2026, 11, 21, 8, conversation.length),
        ).toISOString(),
      });
    add("INBOUND", latestInbound);
    optedOut ||= optsOutOfFollowUps(latestInbound);
    const start = performance.now();
    const result = await store.run(turn, () =>
      generate({
        clientName,
        platform,
        profile: { industry, tone, paymentInstructions, allowWebSearch: false },
        instructions: null,
        businessSummary,
        conversation,
        latestInbound,
        detectFollowUp: true,
      }),
    );
    turn.ms = Math.round(performance.now() - start);
    turn.result = result;
    turn.optedOut = optedOut;
    if (result.shouldReply) {
      turn.display = result.requiresStaff
        ? TEAM_ACKNOWLEDGEMENT
        : result.handoffNeeded
          ? withTeamOffer(result.replyText)
          : result.replyText;
      add("OUTBOUND", turn.display);
    }
    // Independent counterfactual resume after each handoff so both models see every customer turn.
    fs.writeFileSync(
      file,
      JSON.stringify(
        {
          industry,
          clientName,
          platform,
          tone,
          businessSummary,
          paymentInstructions,
          turns,
        },
        null,
        2,
      ),
    );
    console.log(model, industry, turns.length, turn.ms, turn.calls.length);
  }
}
Promise.all(cases.map(run)).catch((e) => {
  console.error(e.name, e.message.slice(0, 120));
  process.exitCode = 1;
});
