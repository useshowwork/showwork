import { filter, metrics, type Filters } from "./catalog";
import { industries, countries, cities, cityKey } from "./profile";
// Only choose a public metric and grouping. Never transmit result rows or execute generated expressions.
export async function interpret(question: string, current: Filters) {
  if (typeof question !== "string" || !question.trim() || question.length > 500)
    throw Error("question");
  const q = question.toLowerCase(),
    f = filter(current);
  const safeQuestion = q.replace(
    /observed reach|observed interactions|observed views|verified purchases?|published posts?|publishing activity|social followers?|followers? by industry/g,
    "",
  );
  const blocked =
    /follower|engagement rate|reach|whatsapp|tiktok|instagram|facebook|revenue|purchase|response time|messages|social media|publishing|sales/.test(
      safeQuestion,
    );
  if (blocked) throw Error("restricted");
  const mapping: Record<string, RegExp> = {
    consumer: /consumer|public survey|price sensitivity|purchasing intent/,
    followers: /followers?/,
    observedReach: /observed reach/,
    observedInteractions: /observed interactions/,
    observedViews: /observed views/,
    published: /publish/,
    purchases: /verified purchase/,
    benchmark: /industry benchmark/,
    pulse: /demand|survey|pulse|preference|enquir/,
    late: /delay|late task/,
    project: /project/,
    task: /task/,
    approval: /approval/,
    revision: /revision/,
    team: /collaborat|feedback/,
    ai: /\bai\b|artificial intelligence/,
    joined: /join|enrol/,
    content: /marketing|content|(?<!published )post/,
    active: /active|(?<!publishing )activity/,
  };
  const requested = Object.keys(mapping).filter((k) => mapping[k].test(q));
  if (requested.includes("consumer") && requested.includes("pulse"))
    requested.splice(requested.indexOf("pulse"), 1);
  if (!requested.length && /report|brief|opportunit|benchmark/.test(q))
    requested.push("active", "content", "approval", "ai");
  const match = requested[0];
  if (match) f.additional = requested.slice(1);
  if (match) f.metric = match;
  const months = q.match(
    /(?:last|past) (\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) months?\b/,
  );
  if (months) {
    const n =
      Number(months[1]) ||
      (
        {
          one: 1,
          two: 2,
          three: 3,
          four: 4,
          five: 5,
          six: 6,
          seven: 7,
          eight: 8,
          nine: 9,
          ten: 10,
          eleven: 11,
          twelve: 12,
        } as Record<string, number>
      )[months[1]];
    if (n < 1 || n > 12) throw Error("period");
    const d = new Date(f.to + "-01");
    d.setUTCMonth(d.getUTCMonth() - n + 1);
    f.from = d.toISOString().slice(0, 7);
  }
  f.by = /industr/.test(q)
    ? "industry"
    : /countr/.test(q)
      ? "country"
      : /cit(y|ies)/.test(q)
        ? "city"
        : /trend|growth|month/.test(q)
          ? "month"
          : f.by;
  if (/change|growth|increas|declin/.test(q)) f.compare = true;
  const matches = Object.keys(industries).filter((k) =>
    industries[k]
      .split(/ and | or /i)
      .some((t) => t.length > 4 && q.includes(t.toLowerCase())),
  );
  const words = " " + q.replace(/[^\p{L}0-9]+/gu, " ") + " ";
  const places = Object.keys(countries).filter(
    (k) =>
      countries[k].length > 3 &&
      words.includes(
        " " + countries[k].toLowerCase().replace(/[^\p{L}0-9]+/gu, " ") + " ",
      ),
  );
  const terms: Record<string, string> = {
    fashion: "14",
    beauty: "96",
    fintech: "64-fin",
    technology: "62",
    retail: "47",
    hospitality: "55",
    advertising: "73",
    logistics: "49",
    insurance: "65",
  };
  const specific = Object.keys(terms)
    .filter((x) => new RegExp("\\b" + x + "\\b").test(q))
    .map((x) => terms[x]);
  if (specific.length || matches.length)
    f.industry = [
      ...new Set([
        ...specific,
        ...matches.filter(
          (k) =>
            !["73", "74", "70"].includes(k) ||
            q.includes(industries[k].toLowerCase()),
        ),
      ]),
    ];
  if (
    /marketing (activity|content|output|trends)/.test(q) &&
    !specific.length &&
    matches.length === 1 &&
    matches[0] === "73"
  )
    f.industry = current.industry;
  if (/\bnigeria(n)?\b/.test(q) && !places.includes("NG")) places.push("NG");
  const found = Object.values(cities)
    .flat()
    .filter((c) => new RegExp("\\b" + c.toLowerCase() + "\\b").test(q))
    .map(cityKey);
  if (found.length) f.city = found;
  const explicit = q.match(/20\d\d-(?:0[1-9]|1[0-2])/g);
  if (explicit) {
    f.from = explicit[0];
    f.to = explicit.at(-1)!;
  }
  if (!explicit && !months) {
    const year = q.match(/\b20\d\d\b/);
    if (year) {
      f.from = year[0] + "-01";
      f.to = year[0] + "-12";
    }
  }
  if (found.length > 1) f.by = "city";
  else if (places.length > 1) f.by = "country";
  else if (f.industry.length > 1) f.by = "industry";
  if (
    /trend|over time|month.by.month/.test(q) &&
    !/by industr|by countr|by cit/.test(q)
  )
    f.by = "month";
  if (places.length) f.country = places;
  let tokens = 0,
    cost: number | null = 0,
    engine = "Local rules";
  if (
    process.env.INTELLIGENCE_AI_ENABLED === "true" &&
    process.env.OPENAI_API_KEY &&
    process.env.INTELLIGENCE_AI_MODEL
  ) {
    const r = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: "Bearer " + process.env.OPENAI_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.INTELLIGENCE_AI_MODEL,
        store: false,
        max_output_tokens: 200,
        instructions:
          "Classify the research question using only the provided metric keys and groupings. Return unavailable for unsupported metrics. " +
          JSON.stringify(metrics),
        input: question,
        text: {
          format: {
            type: "json_schema",
            name: "research",
            strict: true,
            schema: {
              type: "object",
              properties: {
                metric: {
                  type: "string",
                  enum: [...Object.keys(metrics), "unavailable"],
                },
                by: {
                  type: "string",
                  enum: ["month", "industry", "city", "country"],
                },
              },
              required: ["metric", "by"],
              additionalProperties: false,
            },
          },
        },
      }),
    });
    if (!r.ok) throw Error("provider");
    const data = await r.json(),
      plan = JSON.parse(
        data.output
          .flatMap((o: any) => o.content || [])
          .find((c: any) => c.type === "output_text").text,
      );
    if (plan.metric === "unavailable") throw Error("restricted");
    f.additional = [...new Set([...requested, ...(f.additional || [])])].filter(
      (k) => k !== plan.metric,
    );
    f.metric = plan.metric;
    f.by = plan.by;
    tokens = data.usage.total_tokens;
    engine = process.env.INTELLIGENCE_AI_MODEL;
    const rate = Number(process.env.INTELLIGENCE_INPUT_USD_M),
      output = Number(process.env.INTELLIGENCE_OUTPUT_USD_M);
    cost =
      rate > 0 && output > 0
        ? (data.usage.input_tokens * rate + data.usage.output_tokens * output) /
          1e6
        : null;
  } else if (!match) throw Error("restricted");
  return { filters: filter(f), tokens, cost, engine };
}
