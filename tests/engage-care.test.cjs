const { test } = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/load-typescript.cjs");
const { reviewReply, needsStaff } = load(
  "lib/socialMessaging/conversationCare.ts",
);
const { optsOutOfFollowUps } = load("lib/socialMessaging/followUpPolicy.ts");
const review = (reply, latest, extra = {}) =>
  reviewReply({
    reply,
    latest,
    history: [],
    evidence: "Ada ₦24,000. Delivery in Lagos costs ₦3,000.",
    stage: "pricing",
    paymentAction: "none",
    blocked: false,
    instructions: "Pay securely at https://checkout.example.test",
    ...extra,
  });
test("customer amounts are not approved prices", () => {
  for (const [reply, input] of [
    ["Your offer of ₦20,000 needs staff approval.", "Can you do 20k?"],
    ["Ada is under your ₦30,000 budget.", "36k is a lot, anything under 30?"],
    ["Your budget is ₦35,000.", "My budget is ₦35,000."],
  ])
    assert.equal(review(reply, input).text, reply);
  assert.ok(review("Our price is ₦20,000.", "Can you do 20k?").reason);
  assert.ok(review("Our price is fixed at ₦24,000.", "Can you do 20k?").reason);
});
test("verify sums, unit multiplication, differences and bundle savings", () => {
  const set = { evidence: "Cleanser ₦8,000. Cream ₦12,000. Set ₦18,000." };
  for (const [reply, input, extra] of [
    ["₦27,000 total with delivery.", "How much delivered?"],
    ["Two pieces total ₦48,000.", "Two pieces please"],
    ["The set saves ₦2,000.", "Both cost too much", set],
    [
      "Cream is ₦4,000 more than the ₦8,000 cleanser. The difference is ₦4,000.",
      "Compare",
      set,
    ],
  ])
    assert.equal(review(reply, input, extra).text, reply);
  for (const r of [
    "₦27,500 total with delivery",
    "₦27,000 discounted price",
    "£27,000 total with delivery",
  ])
    assert.ok(review(r, "total?").reason);
});
test("availability evidence must match the claim, and stale metadata does not block checkout", () => {
  const answer = review("Here’s the link.", "How do I pay?", {
    paymentAction: "requested",
    stage: "checkout",
    availabilityEvidence: "irrelevant",
  });
  assert.match(answer.text, /checkout.example.test/);
  assert.ok(
    review("Ada is in stock.", "Stock?", {
      availabilityEvidence: "Ada ₦24,000.",
    }).reason,
  );
  assert.ok(
    review("Ada is in stock.", "Stock?", {
      availabilityEvidence: "Ada is out of stock.",
      evidence: "Ada is out of stock.",
    }).reason,
  );
});
test("reject unsupported promises, discounts and policy claims", () => {
  for (const text of [
    "I can hold this for you.",
    "Your booking is confirmed.",
    "Your order will be ready by 6pm.",
    "Payment received.",
    "We offer 20% off.",
    "We never accept returns.",
  ])
    assert.ok(review(text, "OK").reason, text);
  for (const text of [
    "Can you do 20k?",
    "Can you confirm a slot?",
    "Can you approve my replacement now?",
    "Can you check if you got it?",
  ])
    assert.equal(needsStaff(text), true, text);
});
test("explicit follow-up refusals persist via the ingest predicate", () => {
  for (const text of [
    "No need to follow up",
    "no more follow-ups",
    "Please don’t follow up",
    "Do not contact me",
    "stop messaging me",
  ])
    assert.ok(optsOutOfFollowUps(text), text);
  assert.equal(optsOutOfFollowUps("Please follow up next Monday"), false);
});
test("a catalogue cannot establish a dietary guarantee or live availability", () => {
  for (const r of [
    "It meets your no-pepper requirement.",
    "The mild bowl is pepper-free.",
    "Your pickup is noted.",
  ])
    assert.ok(
      review(r, "No pepper please", { evidence: "Mild rice." }).reason,
      r,
    );
  assert.ok(
    review(
      "It's mild, but I can't confirm it’s pepper-free.",
      "No pepper please",
      { evidence: "Mild rice." },
    ).text,
  );
});
test("do not repeat a payment destination on another commitment", () => {
  const instructions = "Pay securely at https://checkout.example.test";
  const history = [
    { direction: "OUTBOUND", text: instructions },
    { direction: "OUTBOUND", text: "Ada ₦24,000." },
  ];
  assert.ok(
    review("Here are the details.", "I’ll take Ada", {
      history,
      instructions,
      stage: "checkout",
      paymentAction: "confirmed",
    }).reason,
  );
});

test("skin type and ingredients cannot transfer between products", () => {
  const evidence =
    "Calm Cleanser ₦8,000 gentle daily wash, fragrance-free. Barrier Cream ₦12,000 for dry skin. Glow Wash contains perfume.";
  const check = (text) => review(text, "What should I use?", { evidence });
  for (const claim of [
    "Calm Cleanser is suitable for sensitive skin.",
    "Calm Cleanser is ideal for dry skin.",
    "Glow Wash is fragrance-free.",
    "It is hypoallergenic.",
  ])
    assert.ok(check(claim).reason, claim);
  for (const text of [
    "Calm Cleanser is fragrance-free.",
    "Barrier Cream is for dry skin.",
    "I can’t confirm suitability for sensitive skin.",
  ])
    assert.equal(check(text).text, text);
});
test("ingredient and stock evidence must belong to the named product", () => {
  assert.ok(
    review("Rice is nut-free.", "Nut allergy", {
      evidence: "Soup is nut-free. Rice is mild.",
    }).reason,
  );
  assert.ok(
    review("Ada is in stock.", "Availability?", {
      evidence: "Sade is in stock.",
      availabilityEvidence: "Sade is in stock.",
    }).reason,
  );
  assert.equal(
    review("No confirmed pepper-free option.", "Pepper?").text,
    "No confirmed pepper-free option.",
  );
});
test("ingredient before or after product name is recognized", () => {
  const evidence =
    "Fragrance-free Calm Cleanser ₦8,000, gentle daily wash. Glow Wash contains perfume.";
  for (const reply of [
    "The Calm Cleanser is fragrance-free and gentle for daily use.",
    "Fragrance-free Calm Cleanser is a daily wash.",
  ])
    assert.equal(review(reply, "Daily wash?", { evidence }).text, reply);
  assert.ok(
    review("Glow Wash is fragrance-free.", "Daily wash?", { evidence }).reason,
  );
});


test("business overviews are not rejected solely because of length", () => {
  const reply = "Showwork helps businesses manage their marketing in one workspace. You can plan content, organize your calendar, review creative work, and manage customer conversations across connected channels. It brings these everyday activities together so your team can work from one place.";

  assert.ok(reply.split(/\s+/).length > 35);

  const extra = {
    stage: "discovery",
    evidence: reply
  };

  assert.equal(
    review(reply, "Tell me about Showwork", extra).text,
    reply
  );

  assert.equal(needsStaff("Tell me about Showwork"), false);

  for (const unsafe of [
    "Showwork costs ₦42,500.",
    "Your booking is confirmed.",
    "Transfer to 1234567890."
  ]) {
    assert.ok(
      review(unsafe, "Tell me about Showwork", extra).reason,
      unsafe
    );
  }
});
