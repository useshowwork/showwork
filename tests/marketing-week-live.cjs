// Explicit opt-in. Isolated API calls, local output only.
const fs = require("node:fs");
const { load } = require("./helpers/load-typescript.cjs");
if (process.argv[2] !== "--live" || !process.argv[3])
  throw Error("Pass --live and a new directory");
const dir = process.argv[3];
fs.mkdirSync(dir);
require("@next/env").loadEnvConfig(process.cwd(), true);
const { generateContentCalendar, developCreativeBrief } = load("lib/openai.ts");
const { model } = load("lib/content/model.ts").contentModelConfig();
const { AsyncLocalStorage } = require("node:async_hooks");
const scope = new AsyncLocalStorage();
const native = global.fetch;
global.fetch = async (url, options) => {
  const req = JSON.parse(options.body);
  if (
    String(url) !== "https://api.openai.com/v1/responses" ||
    req.model !== model ||
    req.tools
  )
    throw Error("Unexpected provider or tool");
  const response = await native(url, { ...options, redirect: "error" });
  if (response.ok && req.text?.format?.name === "creative_brief_quality") {
    const raw = await response.clone().json();
    const output = raw.output
      .flatMap((o) => o.content || [])
      .find((c) => c.type === "output_text")?.text;
    if (output)
      fs.writeFileSync(dir + "/" + scope.getStore() + "-review.json", output);
  }
  return response;
};
const fixtures = [
  [
    "Showwork",
    "INSTAGRAM",
    "Showwork Marketing Workspace helps business teams, agencies and independent social media managers plan and review marketing together. Business Knowledge accepts uploaded business documents and website information to inform AI content. Teams can set brand personality and draft content calendars with hooks, captions and creative briefs. Teams can review work internally and share a calendar with a client for approval or feedback. Client approval is separate from publishing. Teams can see synced performance metrics from supported connected channels. Available metrics vary. Randy helps explore research questions and campaign ideas. Showwork Engage supports team conversations in a shared inbox across connected Instagram, WhatsApp and Facebook accounts subject to permissions and plan. Staff can review AI reply drafts. Businesses can request a demo on the Showwork website. Independent social media managers can sign up on the website. No price or trial claims. Visual identity uses white, Showwork blue and Plus Jakarta Sans.",
    "Speak to Nigerian founders, in-house marketing teams, agency leads and social media managers in warm, direct English. Understated wit, no forced slang. Give each day a different audience moment and purpose. Dec 22–28, 2026. Allow for Christmas without assuming every reader celebrates. Make the brand memorable through situations that ring true.",
    "Use these assignments in order. 1 awareness Static graphic about seeing the week's plan together. 2 education Carousel teaching a practical copywriting skill with a before and after example. 3 entertainment Reel with a relatable agency moment. 4 Christmas Day Static graphic, a sincere thank you with no sales pitch. 5 engagement Reel inviting one specific experience. 6 trust building Carousel showing how a human checks an AI draft against Business Knowledge. 7 sales or lead generation Reel inviting a demo using a concrete Showwork workflow. Vary the creative openings. Provide a relevant closing action when warranted and no forced ask otherwise. No simulated customer endorsements.",
  ],
  [
    "Threadline",
    "INSTAGRAM",
    "Lagos womenswear. Ada is a loose cotton shift with two deep side pockets in olive. UK 8–18. ₦24,000. Relaxed voice. Real garments in daylight.",
    "Help someone choose an outfit for an outdoor birthday.",
    "Reel. Avoid forced jokes.",
  ],
  [
    "Yaba Lunch",
    "FACEBOOK",
    "Pickup in Yaba from noon to 8pm. Mild vegan veggie rice ₦3,500 a bowl. Spicy vegan mushroom noodles ₦4,500. No delivery. Friendly everyday English. Actual food photos.",
    "Make a shared lunch decision easier for colleagues.",
    "Static graphic.",
  ],
  [
    "Ledger Room",
    "LINKEDIN",
    "Bookkeeping for small creative studios. Essentials covers up to 60 monthly transactions and reconciliation at ₦40,000. Growth includes up to 200, reconciliation and payroll for up to five staff at ₦75,000. Plainspoken, no emojis.",
    "Teach a founder what to consider before hiring their first employee.",
    "Carousel.",
  ],
  [
    "Frame Studio",
    "INSTAGRAM",
    "Studio portraits in Abuja. A Mini session includes one outfit, three retouched headshots and a private online gallery in three working days. The fee is ₦25,000. Calm and encouraging. No testimonials.",
    "Build confidence in first-time portrait clients without pressuring them.",
    "Static graphic.",
  ],
  [
    "Field Notes",
    "FACEBOOK",
    "Weekend drawing workshops for adults in Ibadan. Beginners can borrow graphite pencils and paper during class. Tutors demonstrate drawing from everyday objects. Warm, curious language.",
    "Encourage people who used to love drawing to try again.",
    "Reel. Give them a small exercise.",
  ],
];
async function run(
  [
    clientName,
    platform,
    businessSummary,
    campaignObjective,
    customInstructions,
  ],
  i,
) {
  const data = {
    model,
    clientName,
    platform,
    businessSummary,
    campaignObjective,
    customInstructions,
  };
  const save = () =>
    fs.writeFileSync(dir + "/" + i + ".json", JSON.stringify(data, null, 2));
  data.posts = await generateContentCalendar({
    ...data,
    platforms: [platform],
    startDate: "2026-12-22",
    endDate: "2026-12-28",
    postsPerWeek: i === 0 ? 7 : 1,
  });
  save();
  if (i === 0) {
    for (let j = 0; j < data.posts.length; j += 2)
      await Promise.all(
        data.posts.slice(j, j + 2).map(async (post) => {
          const brief = post.creativeBrief;
          const kind =
            brief.format === "Carousel"
              ? "carouselOutline"
              : /Video|Reel/.test(brief.format)
                ? "script"
                : "productionNotes";
          post.execution = await developCreativeBrief({
            brief,
            kind,
            platform,
            businessSummary,
            instruction:
              "Produce the finished " +
              brief.format +
              " for Showwork. " +
              (kind === "script"
                ? "Write a complete performable script with action, exact dialogue or voiceover, on-screen copy and ending. Include simple filming cues."
                : kind === "carouselOutline"
                  ? "Give final copy for each card with a visual cue."
                  : "Give exact headline and supporting copy for the artwork and a practical layout note.") +
              " Use the existing hook as your opener. Respect the caption's intent, do not read it verbatim. Preserve any CTA exactly, no extra asks. A hypothetical example must be clearly identified. No invented features, testimonials or results.",
          });
          save();
        }),
      );
  }
}
(async () => {
  let next = process.argv[4] === "--industries-only" ? 1 : 0;
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      while (next < fixtures.length) {
        const i = next++;
        try {
          await scope.run(i, () => run(fixtures[i], i));
        } catch (e) {
          console.error("Fixture", i, e.message);
          process.exitCode = 1;
        }
      }
    }),
  );
})();
