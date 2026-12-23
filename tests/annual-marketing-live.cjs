const root = process.cwd(),
  base = root + "/docs/reviews/annual-calendar/",
  fs = require("fs"),
  { load } = require(root + "/tests/helpers/load-typescript.cjs");
require(root + "/node_modules/@next/env").loadEnvConfig(root, true);
const cases = require(base + "cases.json");
if (!process.argv[2])
  throw Error("Pass --all-live to run the paid synthetic evaluation");
if (process.argv[2] === "--all-live") {
  const { spawn } = require("child_process");
  async function run() {
    while (cases.length) {
      const [key] = cases.shift(),
        dir = base + key + "/";
      if (fs.existsSync(dir + "calendar.json")) continue;
      fs.mkdirSync(dir, { recursive: true });
      const child = spawn(process.execPath, [__filename, key, "--generate"], {
        stdio: [
          "ignore",
          fs.openSync(dir + "run.log", "w"),
          fs.openSync(dir + "errors.log", "w"),
        ],
      });
      await new Promise((resolve) =>
        child.on("close", (code) => {
          console.log(key, code);
          if (code) process.exitCode = 1;
          resolve();
        }),
      );
    }
  }
  Promise.all([run(), run(), run()]);
  return;
}
const [
  key,
  startDate,
  endDate,
  clientName,
  location,
  details,
  campaignObjective,
  research,
] = cases.find((c) => c[0] === process.argv[2]);
const dir = base + key + (process.argv.includes("--retest") ? "-retest/" : "/"),
  w = {
    clientName,
    id: "synthetic-" + key,
    history: ["Meet the team"],
    profile: require(root + "/docs/reviews/calendar-eval/workspace.json")
      .profile,
    documents: [
      "Business location and target market: " + location + ". " + details,
    ],
    request: {
      startDate,
      endDate,
      postsPerWeek: 7,
      platforms: ["INSTAGRAM"],
      contentStrategy: "SAME_CONTENT",
      campaignObjective,
      customInstructions: ["season", "timing", "uncued"].includes(key)
        ? "One static graphic per day. Do not invent events or offers."
        : "One static graphic per day. Use seasonal context only when meaningful. Do not invent events or offers.",
    },
  };
fs.mkdirSync(dir, { recursive: true });
const id = w.id,
  posts = w.history.map((contentIdea, i) => ({
    id: String(i),
    platform: "INSTAGRAM",
    contentIdea,
    hook: "",
    caption: "",
    creativeBrief: null,
  })),
  docs = w.documents.map((extractedText, i) => ({
    id: "doc" + i,
    originalName: "Test document " + i,
    extractedText,
    websiteUrl: null,
  }));
const db = {
  calendarBusinessDocument: { findMany: async () => docs },
  socialCalendar: {
    findUnique: async () => ({
      clientName: w.clientName,
      manager: { plan: "STUDIO" },
    }),
  },
  businessResearchRun: {
    findFirst: async () => (research ? { result: research } : null),
  },
  calendarPost: {
    findMany: async ({ where, take }) =>
      posts.filter((p) => p.id !== where.id?.not).slice(0, take),
  },
};
const cache = new Map(),
  L = (f) => load("lib/" + f + ".ts", { "@/lib/db": { db } }, cache);
const bp = L("knowledge/brandPersonality");
docs.push({
  id: bp.brandPersonalityDocumentId(id),
  originalName: "Brand personality",
  extractedText: bp.serializeBrandPersonality(w.profile),
  websiteUrl: null,
});
const { generateContentCalendar } = L("openai"),
  { getBusinessKnowledgeContext } = L("knowledge/context"),
  { marketingQuery } = L("content/editorial"),
  { recentContentMemory } = L("content/creativeGeneration"),
  { model } = L("content/model").contentModelConfig();
const native = fetch,
  calls = [];
global.fetch = async (url, o) => {
  const b = JSON.parse(o.body);
  if (
    String(url) !== "https://api.openai.com/v1/responses" ||
    b.tools ||
    b.model !== model
  )
    throw Error("unexpected request");
  const c = { model, stage: b.text?.format?.name };
  calls.push(c);
  console.log(c);
  if (b.text?.format?.name === "creative_campaign_brief")
    fs.writeFileSync(
      dir + "slots.json",
      JSON.stringify(JSON.parse(b.input).publication, null, 2),
    );
  const start = Date.now();
  const r = await native(url, { ...o, redirect: "error" });
  c.status = r.status;
  c.ms = Date.now() - start;
  c.usage = (await r.clone().json()).usage;
  c.requestId = r.headers.get("x-request-id");
  fs.writeFileSync(dir + "requests.json", JSON.stringify(calls, null, 2));
  return r;
};
(async () => {
  const q = w.request,
    ctx = (...args) =>
      getBusinessKnowledgeContext(id, marketingQuery(...args), "content", {
        platforms: q.platforms,
        contentStrategy: args.length === 2 ? q.contentStrategy : undefined,
      });
  const input = {
    ...q,
    clientName: w.clientName,
    businessSummary: await ctx(q.campaignObjective, q.customInstructions),
    recentContent: await recentContentMemory(id),
  };
  console.log(model, input.businessSummary.length, input.recentContent.length);
  if (
    !input.businessSummary.includes("Teamwork") ||
    input.recentContent.length !== 1 ||
    process.env.CONTENT_BRIEF_GENERATION_ENABLED === "false"
  )
    throw Error("context configuration");
  if (!process.argv.includes("--generate")) return;
  const save = (name, data) =>
    fs.writeFileSync(dir + name + ".json", JSON.stringify(data, null, 2), {
      flag: "wx",
    });
  save("input", input);
  const calendar = await generateContentCalendar(input);
  save("calendar", calendar);
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
