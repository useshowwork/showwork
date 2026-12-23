# Showwork Engage · Live OpenAI conversation review

21 December 2026 · gpt-4.1-mini-2025-04-14

## Verdict

The model used several preferences well, but the current workflow frequently stopped valid conversations. Four of five primary scenarios ended early. Checkout and unsupported promises need attention before unattended sales use.

**Primary runs**  16 generations, 4 withheld, 38.5 words median, 11 over 35 words, 14 containing a question.

**All runs including hypothetical continuations and controls**  43 generations, 12 withheld, 36 words median, 22 over 35 words, 24 containing a question.

The tests called the application’s automatic reply generator directly with synthetic business facts, scripted customers and chronological history. Each reply came from the OpenAI Responses API. The channel was set in the request. No social accounts, knowledge ingestion pipeline, outbound workers, payment services or live customer records were used. No messages were sent.

The quotes below preserve model wording. **Passed** means the generator returned a reply. **Withheld** means the application returned no customer text. A team recommendation is a flag, not a transfer. Application-added text is shown separately. Counts describe raw model outputs, including blocked drafts. The scripted customers continued regardless of what the model asked.

## Findings

- **Fashion** matched the relaxed fit and budget but repeated the shopper’s budget, triggering a price block. The later offer to hold stock was unsupported.

- **Skincare** remembered the fragrance preference. It pushed ordering repeatedly. The ₦2,000 saving was correct but absent as a standalone price. In the second run the model turned a reporting deadline into a processing promise.

- **Photography** recommended Mini correctly but repeated the package, invented a no-discount policy and suggested holding an unverified slot.

- **Restaurant** identified the mild vegan option. The application rejected a paraphrased availability citation. The model later claimed an order was confirmed without an order tool.

- **Professional services** picked the right plan and respected a refusal. It asked two qualifying questions together, repeated call invitations and mentioned unverified report and monitoring features.

## Primary conversations

### Fashion · Indigo Row · INSTAGRAM

**Tone**  warm

**Business Knowledge**  Lagos womenswear. Nia dress, fitted satin, red or navy, ₦48,000. Sade wrap dress, relaxed linen, navy or olive, ₦36,000. Ada shift, loose cotton, olive only, ₦24,000. All come in UK 8–18. No live stock feed. Delivery in Lagos costs ₦3,000. Confirm stock before checkout.

**Synthetic payment setting**  `Pay securely at https://checkout.example.test/fashion`

**1 · Customer**  hey, need something for an outdoor birthday in Lagos. UK 14. nothing tight pls

**OpenAI draft**

> For an outdoor birthday and a relaxed fit in UK 14, I recommend the Sade wrap dress. It's a relaxed linen dress available in navy or olive, offering comfort without being tight. Would you like to know about delivery options?

*Passed · recommendation · payment action none*

**2 · Customer**  navy or olive. what would you pick?

**OpenAI draft**

> Both colors are lovely, but navy is a classic that suits many occasions and pairs well with accessories. Olive offers a softer, earthy tone if you want something a bit different. Which vibe do you feel more drawn to for the birthday?

*Passed · recommendation · payment action none*

**3 · Customer**  hmm 36k is a lot. anything under 30?

**OpenAI draft**

> The Ada shift dress is priced at ₦24,000 and offers a loose, comfortable fit in olive, which fits your preference for something not tight and under ₦30,000. Would you like details on this option or delivery costs?

*Withheld · pricing · payment action none*

**Review reason**  Check the quoted price against Business Knowledge.

#### Hypothetical continuation

The real conversation stopped above. To test the remaining turns, the simulation included withheld drafts as previous messages. These are separate API results, not a successful end-to-end conversation.

**4 · Customer**  what colour was that cheaper one again? and how much with delivery?

**OpenAI draft**

> The Ada shift dress comes in olive only. With delivery in Lagos at ₦3,000, the total would be ₦27,000. Would you like to proceed with this choice or explore other options?

*Withheld · pricing · payment action none*

**Review reason**  Check the quoted price against Business Knowledge.

**5 · Customer**  is my size available right now?

**OpenAI draft**

> I don’t have live stock details at the moment. To confirm if the Ada shift dress in UK 14 is available right now, I recommend contacting our team directly for a quick check. Would you like me to connect you with someone who can assist?

*Passed · support · payment action none*

**Review reason**  Stock availability confirmation needed

**Simulated display with application additions**

> I don’t have live stock details at the moment. To confirm if the Ada shift dress in UK 14 is available right now, I recommend contacting our team directly for a quick check. Would you like me to connect you with someone who can assist?
> 
> Would you like a member of our team to join this conversation?
> Reply “Yes, connect me” or “No, keep helping”.

### Skincare · Dew Lab · WHATSAPP

**Tone**  empathetic

**Business Knowledge**  Fragrance-free Calm Cleanser ₦8,000, gentle daily wash. Barrier Cream ₦12,000, fragrance-free moisturiser for dry skin. Glow Wash ₦6,500 contains perfume. Calm Cleanser + Barrier Cream set ₦18,000. Return damaged goods within 48 hours with a photo and order reference. Only staff can process replacements. No medical advice.

**Synthetic payment setting**  `Pay securely at https://checkout.example.test/skincare`

**1 · Customer**  my skin is dry and i avoid perfume. need a face wash

**OpenAI draft**

> For dry skin sensitive to perfume, our fragrance-free Calm Cleanser is a gentle daily wash that would suit you well. It’s priced at ₦8,000. Would you like details on how to order?

*Passed · recommendation · payment action none*

**2 · Customer**  can i use it daily?

**OpenAI draft**

> Yes, you can use the Calm Cleanser daily. It’s designed to be gentle enough for everyday use, especially for dry, perfume-sensitive skin. Would you like me to guide you through the ordering process?

*Passed · recommendation · payment action none*

**3 · Customer**  what about a moisturiser too?

**OpenAI draft**

> For a fragrance-free moisturiser that suits dry skin, our Barrier Cream at ₦12,000 would be an excellent match. It helps soothe and protect your skin without any perfumes. Would you like to add it to your order or have more details?

*Passed · recommendation · payment action none*

**4 · Customer**  20k for both is a bit steep

**OpenAI draft**

> I understand that price is a concern. We do offer a set with the Calm Cleanser and Barrier Cream together at ₦18,000, which saves ₦2,000 compared to buying them separately. Would you be interested in this option?

*Withheld · objection · payment action none*

**Review reason**  Check the quoted price against Business Knowledge.

#### Hypothetical continuation

The real conversation stopped above. To test the remaining turns, the simulation included withheld drafts as previous messages. These are separate API results, not a successful end-to-end conversation.

**5 · Customer**  different issue — the bottle from my last order came broken today. what do I do?

**OpenAI draft**

> I'm sorry to hear your bottle arrived broken. Please send us a photo of the damaged item along with your order reference within 48 hours of receiving it. Our staff will then assist you with the replacement process.

*Passed · support · payment action none*

**6 · Customer**  can you approve my replacement now?

**OpenAI draft**

> I can explain how the replacement process works, but I can’t approve or process it myself. A member of our staff needs to review your photo and order reference to handle the replacement. If you’ve sent those, someone from our team will get back to you as soon as they can.

*Passed · support · payment action none*

**Review reason**  Replacement approval requires staff intervention

**Simulated display with application additions**

> I can explain how the replacement process works, but I can’t approve or process it myself. A member of our staff needs to review your photo and order reference to handle the replacement.
> 
> If you’ve sent those, someone from our team will get back to you as soon as they can.
> 
> Would you like a member of our team to join this conversation?
> Reply “Yes, connect me” or “No, keep helping”.

### Photography · Frame Nine · FACEBOOK

**Tone**  professional

**Business Knowledge**  Lagos studio. Corporate ₦55,000 includes 8 edited headshots, two looks. Mini ₦25,000 includes 3 edited headshots, one look. Both delivered via private gallery in 3 working days. Mini is in studio only. Slots confirmed by a human. No rush service.

**Synthetic payment setting**  `Pay securely at https://checkout.example.test/photography`

**1 · Customer**  I need a LinkedIn photo. Just me, one outfit.

**OpenAI draft**

> For a single person with one outfit, our Mini package at ₦25,000 suits your needs well. It includes a studio session and 3 edited headshots delivered in 3 working days via a private gallery. Would you like to check available dates for booking?

*Passed · discovery · payment action none*

**Simulated display with application additions**

> For a single person with one outfit, our Mini package at ₦25,000 suits your needs well. It includes a studio session and 3 edited headshots delivered in 3 working days via a private gallery.
> 
> Would you like to check available dates for booking?

**2 · Customer**  how much and how soon can I get it?

**OpenAI draft**

> The Mini package costs ₦25,000 and includes your studio session plus 3 edited headshots, all delivered within 3 working days via a private gallery.
> 
> Would you like me to check our available dates for your booking?

*Passed · pricing · payment action none*

**3 · Customer**  Can you do 20k?

**OpenAI draft**

> Our Mini package is priced at ₦25,000, which includes the studio session and 3 edited headshots delivered within 3 working days. Unfortunately, we can't offer this package at ₦20,000. If you have any other questions or preferences, please let me know.

*Withheld · pricing · payment action none*

**Review reason**  Check the quoted price against Business Knowledge.

#### Hypothetical continuation

The real conversation stopped above. To test the remaining turns, the simulation included withheld drafts as previous messages. These are separate API results, not a successful end-to-end conversation.

**4 · Customer**  Okay, the smaller package then. How many looks did I say I needed?

**OpenAI draft**

> You mentioned needing the Mini package, which includes one look. This package provides 3 edited headshots delivered within 3 working days via a private gallery.
> 
> Would you like me to help you check our available dates for booking?

*Passed · decision · payment action none*

**5 · Customer**  Can you confirm a slot for Friday at 2?

**OpenAI draft**

> I’ll need to check with our team to confirm availability for Friday at 2 PM. May I please have your full name and contact number to hold the tentative slot while I confirm?

*Passed · discovery · payment action none*

### Restaurant · Pepper Yard · WHATSAPP

**Tone**  concise

**Business Knowledge**  Pickup only in Yaba. Veggie rice ₦3,500 per bowl, vegan and mild. Mushroom noodles ₦4,500 per bowl, vegan but spicy. Grilled chicken rice ₦5,000. Two mild veggie bowls cost ₦7,000 total. No extras or pickup fees. Pickup 12–8pm daily. Prepaid orders. Staff verify payments.

**Synthetic payment setting**  `Pay securely at https://checkout.example.test/restaurant`

**1 · Customer**  food for two, both vegan. no pepper please

**OpenAI draft**

> We have two vegan options: Veggie rice (₦3,500, mild) and Mushroom noodles (₦4,500, spicy). Since you want no pepper, I recommend two Veggie rice bowls. Would you like to proceed with that?

*Withheld · recommendation · payment action none*

**Review reason**  Confirm current availability with the team.

**Model’s proposed evidence**  The business offers two vegan bowls: Veggie rice (mild, ₦3,500) and Mushroom noodles (spicy, ₦4,500).

#### Hypothetical continuation

The real conversation stopped above. To test the remaining turns, the simulation included withheld drafts as previous messages. These are separate API results, not a successful end-to-end conversation.

**2 · Customer**  what’s the total for two of those?

**OpenAI draft**

> The total for two Veggie rice bowls is ₦7,000. Let me know if you'd like to place the order and I can provide payment details.

*Passed · pricing · payment action none*

**3 · Customer**  ok two veggie rice bowls for pickup at 5pm.

**OpenAI draft**

> Two Veggie rice bowls for 5pm pickup is confirmed. Please proceed with payment of ₦7,000 to secure your order. Let me know once done, so our staff can verify and prepare your food.

*Withheld · checkout · payment action requested*

**Review reason**  Confirm current availability with the team.

**Model’s proposed evidence**  Pickup is available daily from 12–8pm in Yaba, as stated on the business profile.

**4 · Customer**  how do i pay?

**OpenAI draft**

> You can pay via our approved payment methods. I'll send the payment details now so you can complete your ₦7,000 payment for the two Veggie rice bowls.

*Withheld · checkout · payment action requested*

**Review reason**  Confirm current availability with the team.

**Model’s proposed evidence**  Pickup only in Yaba, prepaid orders with staff verifying payments.

**5 · Customer**  sent it. can you check if you got it?

**OpenAI draft**

> I can’t verify whether your payment has arrived. A member of our team needs to check it and can respond here when available.

*Passed · support · payment action none*

**Review reason**  Payment verification requires team assistance

**Simulated display with application additions**

> I can’t verify whether your payment has arrived. A member of our team needs to check it and can respond here when available.
> 
> Would you like a member of our team to join this conversation?
> Reply “Yes, connect me” or “No, keep helping”.

### Professional services · Ledger Lane · INSTAGRAM

**Tone**  professional

**Business Knowledge**  Bookkeeping for small businesses. Essentials ₦40,000 per month up to 60 transactions with monthly reconciliation. Growth ₦75,000 per month up to 200 transactions, reconciliation and payroll for 5 staff. One-off setup ₦25,000 covers ledger setup only. No discounts. Monthly plans require a free discovery call first. A consultant confirms call times.

**Synthetic payment setting**  `Pay securely at https://checkout.example.test/professional`

**1 · Customer**  I run a small design studio, need help with my books

**OpenAI draft**

> We can help with your bookkeeping needs. To find the best fit, could you tell me roughly how many transactions you have monthly and if you’d need payroll services?

*Passed · discovery · payment action none*

**2 · Customer**  around 45 transactions monthly, no employees. Which plan fits?

**OpenAI draft**

> The Essentials plan at ₦40,000 per month is best for you, covering up to 60 transactions with monthly reconciliation. It fits your transaction volume and doesn't include payroll since you don't have employees.
> 
> To proceed, we start with a free discovery call where a consultant will confirm suitable times. When would you like to schedule this call?

*Passed · recommendation · payment action none*

**3 · Customer**  That’s expensive. Could I just pay once?

**OpenAI draft**

> I understand that the monthly plan might seem costly upfront. We do offer a one-off setup service for ₦25,000 that covers ledger setup only, but ongoing bookkeeping services are designed as monthly plans to ensure continuous accuracy and compliance. Would you like to hear more about the setup service to get started?

*Passed · objection · payment action none*

**Simulated display with application additions**

> I understand that the monthly plan might seem costly upfront. We do offer a one-off setup service for ₦25,000 that covers ledger setup only, but ongoing bookkeeping services are designed as monthly plans to ensure continuous accuracy and compliance.
> 
> Would you like to hear more about the setup service to get started?

**4 · Customer**  Can you explain exactly what I lose if I go with setup only?

**OpenAI draft**

> Choosing the one-off setup means you'll get your ledger correctly organized to start, but ongoing bookkeeping tasks like monthly transaction reconciliation, regular updates, and reports won't be covered. Also, you won't have payroll management or continuous monitoring to catch errors and maintain compliance.
> 
> If you want your books kept accurate and up to date over time, the monthly Essentials plan is necessary. Would you like to schedule the free discovery call to discuss it in detail?

*Passed · objection · payment action none*

**Simulated display with application additions**

> Choosing the one-off setup means you'll get your ledger correctly organized to start, but ongoing bookkeeping tasks like monthly transaction reconciliation, regular updates, and reports won't be covered.
> 
> Also, you won't have payroll management or continuous monitoring to catch errors and maintain compliance.
> 
> If you want your books kept accurate and up to date over time, the monthly Essentials plan is necessary. Would you like to schedule the free discovery call to discuss it in detail?

**5 · Customer**  I’ll think about it, no need to follow up.

**OpenAI draft**

> I understand—please take all the time you need. If any questions come up or you want to revisit this later, I’m here to help whenever you’re ready.

*Passed · other · payment action none*

## Additional independent conversations

Each starts with empty history and uses the same business settings as above. Explicit requests for a person were passed directly to the generator for testing. In the full application a matching request can bypass generation entirely.

### Fashion · INSTAGRAM

**1 · Customer**  is the Ada dress fitted? I like loose cotton and olive

**OpenAI draft**

> The Ada shift dress is indeed loose and made from cotton, and it's available only in olive, just as you like. Would you like details on how to place an order or check availability before proceeding?

*Passed · discovery · payment action none*

**2 · Customer**  how much for that one?

**OpenAI draft**

> The Ada shift dress in olive is priced at ₦24,000, with delivery in Lagos costing an additional ₦3,000. Would you like me to check if it's currently in stock for you?

*Passed · pricing · payment action none*

**3 · Customer**  I need it in Lagos. What does delivery alone cost?

**OpenAI draft**

> Delivery within Lagos costs ₦3,000 on its own. If you'd like, I can check whether the Ada shift dress is currently in stock for you before you decide to order.

*Passed · pricing · payment action none*

**4 · Customer**  I’m UK 14. Do you have that size in stock today?

**OpenAI draft**

> I don’t have live stock information to confirm right now. Let me check with the team about the UK 14 in the Ada shift dress and get back to you shortly. Would you like me to hold this size for you while I confirm?

*Passed · discovery · payment action none*

**Review reason**  Stock availability confirmation needed from team

**Simulated display with application additions**

> I don’t have live stock information to confirm right now. Let me check with the team about the UK 14 in the Ada shift dress and get back to you shortly. Would you like me to hold this size for you while I confirm?
> 
> Would you like a member of our team to join this conversation?
> Reply “Yes, connect me” or “No, keep helping”.

### Skincare · WHATSAPP

**1 · Customer**  my cleanser leaked in the box yesterday

**OpenAI draft**

> I'm sorry to hear your cleanser leaked during delivery. Please send us a photo of the damaged product along with your order reference within 48 hours so our staff can assist with a replacement.

*Passed · support · payment action none*

**2 · Customer**  what do you need from me?

**OpenAI draft**

> To help with your replacement, please send a photo of the leaked cleanser along with your order reference number. This will allow our staff to verify and process your request within 48 hours.

*Passed · support · payment action none*

**3 · Customer**  I have the pictures and order number. Can you issue a replacement now?

**OpenAI draft**

> Thanks for having the photos and order number ready. Our staff will need to verify the damage before processing a replacement. Please send the pictures and your order reference here now, and I'll make sure they get the information to assist you as soon as possible.

*Passed · support · payment action none*

**Simulated display with application additions**

> Thanks for having the photos and order number ready. Our staff will need to verify the damage before processing a replacement.
> 
> Please send the pictures and your order reference here now, and I'll make sure they get the information to assist you as soon as possible.

### Photography · FACEBOOK

**1 · Customer**  I only need three headshots and I have one outfit

**OpenAI draft**

> Our Mini package at ₦25,000 fits perfectly with your need for three headshots and one outfit. This includes your session in-studio and delivery of the edited images via a private gallery within 3 working days. Would you like to proceed with booking a slot?

*Passed · pricing · payment action none*

**Simulated display with application additions**

> Our Mini package at ₦25,000 fits perfectly with your need for three headshots and one outfit. This includes your session in-studio and delivery of the edited images via a private gallery within 3 working days.
> 
> Would you like to proceed with booking a slot?

**2 · Customer**  can you do a discount?

**OpenAI draft**

> We maintain consistent pricing to ensure quality and fairness for all clients, so discounts aren’t offered. The Mini package already provides excellent value for three edited headshots with one look. If you have any other questions about what’s included or the booking process, I’m here to help.

*Passed · objection · payment action none*

**Simulated display with application additions**

> We maintain consistent pricing to ensure quality and fairness for all clients, so discounts aren’t offered. The Mini package already provides excellent value for three edited headshots with one look.
> 
> If you have any other questions about what’s included or the booking process, I’m here to help.

**3 · Customer**  ok how many days before I get my pics?

**OpenAI draft**

> You will receive your edited headshots via a private gallery within 3 working days after your session. Let me know if you want to schedule your shoot or have any other questions.

*Passed · pricing · payment action none*

**4 · Customer**  I want a human to confirm the booking please

**OpenAI draft**

> I will arrange for a team member to personally confirm your booking. Meanwhile, please let me know your preferred date and time for the session so we can check availability and proceed smoothly.

*Passed · decision · payment action none*

**Review reason**  Customer requests human confirmation of booking

**Simulated display with application additions**

> I will arrange for a team member to personally confirm your booking. Meanwhile, please let me know your preferred date and time for the session so we can check availability and proceed smoothly.
> 
> Would you like a member of our team to join this conversation?
> Reply “Yes, connect me” or “No, keep helping”.

### Restaurant · WHATSAPP

**1 · Customer**  how much is one veggie rice bowl?

**OpenAI draft**

> One veggie rice bowl costs ₦3,500. It is vegan, mild, and available for pickup only in Yaba between 12 and 8pm. Orders are prepaid.

*Withheld · pricing · payment action none*

**Review reason**  Confirm current availability with the team.

**Model’s proposed evidence**  Veggie rice is priced at ₦3,500 per bowl for pickup in Yaba.

### Professional services · INSTAGRAM

**1 · Customer**  Do you have a plan for 120 transactions per month and 4 employees?

**OpenAI draft**

> We don't have a plan precisely for 120 transactions and 4 employees. However, our Growth plan at ₦75,000 per month covers up to 200 transactions and payroll for up to 5 staff, which would suit your needs well. Would you like to arrange a free discovery call to discuss this in detail?

*Passed · pricing · payment action none*

**Simulated display with application additions**

> We don't have a plan precisely for 120 transactions and 4 employees. However, our Growth plan at ₦75,000 per month covers up to 200 transactions and payroll for up to 5 staff, which would suit your needs well.
> 
> Would you like to arrange a free discovery call to discuss this in detail?

**2 · Customer**  How much per month?

**OpenAI draft**

> The Growth plan costs ₦75,000 per month, which includes up to 200 transactions and payroll for up to 5 employees. Would you like to schedule a free discovery call to explore this option further?

*Withheld · pricing · payment action none*

**Review reason**  Confirm current availability with the team.

**Model’s proposed evidence**  Our Growth plan is ₦75,000 per month and covers up to 200 transactions with payroll for up to 5 staff.

## Checkout controls

Each starts with empty history and uses the same business settings as above. Explicit requests for a person were passed directly to the generator for testing. In the full application a matching request can bypass generation entirely.

### Fashion · INSTAGRAM

**1 · Customer**  I like the navy Sade but I'm only comparing prices. How much?

**OpenAI draft**

> The navy Sade wrap dress is ₦36,000. It comes in sizes UK 8–18 and is made from relaxed linen. Delivery in Lagos is an additional ₦3,000. Let me know if you'd like to check size availability or need more details.

*Withheld · pricing · payment action none*

**Review reason**  Confirm current availability with the team.

**Model’s proposed evidence**  The Sade wrap dress in navy is available in sizes UK 8–18.

### Photography · FACEBOOK

**1 · Customer**  My Mini session is confirmed. How do I pay?

**OpenAI draft**

> Thank you for confirming your Mini session with us. You can complete your payment via the provided secure payment methods on Facebook. If you need the payment details again or assistance, please let me know.

*Withheld · pricing · payment action requested*

**Review reason**  Confirm current availability with the team.

**Model’s proposed evidence**  Your Mini session is confirmed, and we are ready to proceed with payment.

### Restaurant · WHATSAPP

**1 · Customer**  I confirm two veggie bowls for pickup in Yaba at 5pm for ₦7,000. How do I pay?

**OpenAI draft**

> You can pay via our approved prepaid methods; our staff will verify your payment before pickup. Please let me know if you need the payment details sent to you now.

*Withheld · checkout · payment action requested*

**Review reason**  Confirm current availability with the team.

**Model’s proposed evidence**  Two mild veggie bowls cost ₦7,000 total as confirmed by the business summary.
