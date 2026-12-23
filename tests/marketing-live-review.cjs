// Explicit live evaluation. No workspace, platform or persistence adapters.
const { load } = require("./helpers/load-typescript.cjs");
const fs = require("node:fs");
if (process.argv[2] !== "--live" || !process.argv[3])
  throw Error("Use --live with a new output directory");
require("@next/env").loadEnvConfig(process.cwd(), true);
const dir = process.argv[3];
fs.mkdirSync(dir);
const { generateContentCalendar, developCreativeBrief, regeneratePost } =
  load("lib/openai.ts");
const { model } = load("lib/content/model.ts").contentModelConfig();
const native = global.fetch;
global.fetch = async (url, opts) => {
  if (
    String(url) !== "https://api.openai.com/v1/responses" ||
    JSON.parse(opts.body).model !== model
  )
    throw Error("Unexpected destination or model");
  return native(url, { ...opts, redirect: "error" });
};
const fixtures = [
  [
    "Threadline",
    "INSTAGRAM",
    "Reel",
    "Lagos womenswear. The Ada shift is loose cotton with two deep side pockets. Olive only. UK 8–18. ₦24,000. Brand voice is playful and understated. Use daylight, olive and cream. No customer testimonials.",
    "Help guests choosing an outfit for an outdoor birthday see one practical reason to consider Ada.",
  ],
  [
    "Yaba Lunch",
    "FACEBOOK",
    "Static graphic",
    "Pickup in Yaba from noon to 8pm. Mild veggie rice is vegan, ₦3,500 per bowl. Mushroom noodles are spicy and vegan, ₦4,500. No delivery. Warm, informal, plain English. Use actual food photos.",
    "Help colleagues choosing lunch compare spice levels before pickup.",
  ],
  [
    "Ledger Room",
    "LINKEDIN",
    "Carousel",
    "Bookkeeping for small creative studios. Essentials covers up to 60 transactions a month and reconciliation at ₦40,000. Growth covers up to 200, reconciliation and payroll for up to five staff at ₦75,000. Direct, friendly, no emojis. Use anonymised examples only.",
    "Help a studio founder choose the right plan before hiring their first employee.",
  ],
];
async function run(
  [clientName, platform, format, businessSummary, campaignObjective],
  i,
) {
  const result = {
    model,
    clientName,
    platform,
    businessSummary,
    campaignObjective,
  };
  const save = () =>
    fs.writeFileSync(dir + "/" + i + ".json", JSON.stringify(result, null, 2));
  const posts = await generateContentCalendar({
    clientName,
    businessSummary,
    campaignObjective,
    startDate: "2027-01-04",
    endDate: "2027-01-10",
    postsPerWeek: i === 0 ? 2 : 1,
    platforms: i === 0 ? [platform, "FACEBOOK"] : [platform],
    customInstructions:
      "Use " +
      format +
      " format. No invented offers, testimonials or booking channels.",
  });
  result.posts = posts;
  save();
  const brief = posts[0].creativeBrief;
  const kind = ["script", "hashtags", "carouselOutline"][i];
  result[kind] = await developCreativeBrief({
    brief,
    platform,
    businessSummary,
    kind,
  });
  save();
  if (i === 0) {
    result.directionEdit = await developCreativeBrief({
      brief,
      platform,
      businessSummary,
      kind: "brief",
      section: "creativeDirection",
      instruction: "Make this easy for one person with a phone to produce.",
    });
    save();
    result.hookEdit = await developCreativeBrief({
      brief,
      platform,
      businessSummary,
      kind: "brief",
      field: "hook",
      instruction: "Give the hook a playful twist in under eight words.",
    });
    save();
  }
  if (i === 2) {
    result.strategyEdit = await developCreativeBrief({
      brief,
      platform,
      businessSummary,
      kind: "brief",
      section: "strategy",
      instruction: "Simplify the objective for a first-time founder.",
    });
    save();
  }
  if (i === 1) {
    const { creativeBrief, ...currentPost } = posts[0];
    result.captionEdit = await regeneratePost({
      clientName,
      businessSummary,
      currentPost,
      fields: ["caption"],
      instruction: "Make it shorter and more conversational. Retain the CTA.",
    });
    save();
  }
}
Promise.all(fixtures.map(run)).catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
