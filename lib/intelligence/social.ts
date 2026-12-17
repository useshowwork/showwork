import { metrics, socialMetrics, type Filters, type Cell } from "./catalog";

// These are research designs, never automatic publication or consent.
export const programmes = [
  [
    "Social shopping discovery",
    "public",
    "Purchasing preferences",
    30,
    "Where did you first discover the last product you considered buying?",
    "Instagram",
    "TikTok",
    "Facebook",
    "Search",
    "In person",
    "Other",
  ],
  [
    "Checkout barriers",
    "public",
    "Purchasing barriers",
    30,
    "What most influenced your last decision not to order?",
    "Delivery cost",
    "Trust",
    "Price",
    "Delivery time",
    "Other",
  ],
  [
    "Consumer confidence",
    "public",
    "Market research",
    30,
    "Compared with last month, how do you expect your discretionary spending to change?",
    "Increase",
    "Stay similar",
    "Decrease",
    "Unsure",
  ],
  [
    "Price sensitivity",
    "public",
    "Price sensitivity",
    30,
    "If the price of your usual product rose by 10%, what would you do first?",
    "Buy as usual",
    "Switch brands",
    "Delay purchase",
    "Buy less",
    "Unsure",
  ],
  [
    "Brand trust",
    "public",
    "Brand perception",
    90,
    "Which signal matters most when you buy from a new brand?",
    "Reviews",
    "Personal referral",
    "Returns policy",
    "Verified seller",
    "Other",
  ],
  [
    "Seasonal spending plans",
    "public",
    "Purchase intention",
    0,
    "How does your planned holiday spending compare with last year?",
    "Higher",
    "Similar",
    "Lower",
    "Undecided",
  ],
  [
    "Digital adoption",
    "business",
    "Technology adoption",
    90,
    "Which channel generated the most enquiries in the past 30 days?",
    "Social platforms",
    "Own website",
    "Physical location",
    "Other",
    "Unknown",
  ],
  [
    "Business growth outlook",
    "business",
    "Business confidence",
    30,
    "How do you expect order volume to change over the next 30 days?",
    "Rise",
    "Stay stable",
    "Fall",
    "Unsure",
  ],
  [
    "AI adoption",
    "business",
    "Technology adoption",
    90,
    "How frequently has your team used AI for content production in the past month?",
    "Daily",
    "Weekly",
    "Less often",
    "Never",
  ],
  [
    "Social commerce activity",
    "business",
    "Business-reported demand",
    90,
    "How did social enquiries compare with the previous quarter?",
    "More",
    "Similar",
    "Fewer",
    "Unknown",
  ],
] as const;

export const lenses = [
  {
    name: "Digital market",
    question: "Where are participating businesses most active?",
    keys: ["active", "joined", "ai"],
  },
  {
    name: "Audience",
    question: "Which audience benchmarks should guide channel selection?",
    keys: ["followers", "observedReach"],
  },
  {
    name: "Content performance",
    question: "How does publishing activity compare with observed attention?",
    keys: ["observedViews", "observedInteractions", "published", "content"],
  },
  {
    name: "Social commerce",
    question: "What could prevent an order?",
    keys: ["consumer", "purchases", "pulse"],
  },
  {
    name: "Consumer behaviour",
    question: "How do people discover and choose products?",
    keys: ["consumer", "pulse"],
  },
  {
    name: "Industry benchmarks",
    question:
      "What does typical output look like across participating sectors?",
    keys: ["benchmark", "published", "ai"],
  },
  {
    name: "Emerging trends",
    question: "Which changes warrant a follow-up study?",
    keys: [
      "active",
      "followers",
      "observedReach",
      "observedViews",
      "observedInteractions",
      "benchmark",
      "ai",
      "published",
    ],
  },
];

const playbook: Record<string, [string, string, string]> = {
  active: [
    "Coverage or participation may be shifting.",
    "Compare continuing businesses with new entrants before choosing a market for a pilot.",
    "Activity counts reflect opt-in workflow use, not market size.",
  ],
  joined: [
    "Recruitment channels may explain the difference.",
    "Compare invitations and enrolment rates before expanding recruitment.",
    "Enrolment is not business formation.",
  ],
  ai: [
    "Adoption may track staffing or production volume.",
    "Survey teams about time saved and review quality before budgeting for AI.",
    "Saved AI generations do not measure productivity.",
  ],
  benchmark: [
    "A small group of high-volume producers may lift the average.",
    "Use the median to plan capacity and test a publishing schedule against a matched group.",
    "Only enrolled content producers contribute.",
  ],
  content: [
    "Higher output may reflect production capacity or imports.",
    "Check original versus imported posts before increasing production budgets.",
    "Stored content is not confirmed publication.",
  ],
  published: [
    "Publishing frequency may reflect staffing or launch timing.",
    "Compare the same campaign window and track approved outcomes before scaling.",
    "Publication counts do not establish reach.",
  ],
  followers: [
    "Account age or audience acquisition spending may explain the gap.",
    "Test a small campaign on the selected network and compare cost per qualified visit.",
    "Followers do not establish demand or unique buyers.",
  ],
  observedReach: [
    "Paid distribution or audience size could be influencing visibility.",
    "Compare paid and organic placements with equal budgets before reallocating spend.",
    "Snapshot reach cannot be added across dates or treated as unique people across accounts.",
  ],
  observedViews: [
    "Repeat viewing or distribution spend may inflate a view count.",
    "Test two creative formats with matched spend and compare qualified visits.",
    "Views are platform-defined observations, not unique viewers.",
  ],
  observedInteractions: [
    "Account scale or content mix may influence interaction volume.",
    "Run a matched creative test and track a separately authorised conversion measure.",
    "Interaction counts are not engagement rates or sales.",
  ],
  purchases: [
    "Differences may reflect merchant coverage or order frequency.",
    "Check merchant coverage and repeat ordering before estimating demand.",
    "Only authorised settlements from participating businesses with purchases contribute.",
  ],
  consumer: [
    "Recruitment and the question wording may shape these choices.",
    "Repeat the question with a comparable sample and validate intent against separately authorised outcomes.",
    "Voluntary responses are not verified individuals or completed purchases.",
  ],
  pulse: [
    "The mix of participating businesses may influence the answers.",
    "Validate the business perspective with an independent consumer study.",
    "Business reports are self-reported and cannot establish consumer behaviour.",
  ],
};
const fmt = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 2 });
export function decisionBrief(input: Cell[], f: Filters, now = new Date()) {
  const guide = playbook[f.metric];
  if (!guide) return [];
  const network = socialMetrics.includes(f.metric),
    survey = ["pulse", "consumer"].includes(f.metric);
  const groups = new Map<string, Cell[]>();
  const current = new Date(now.getTime() + 3600000).toISOString().slice(0, 7);
  for (const r of input) {
    if (
      (r.metric && r.metric !== f.metric) ||
      r.sample < 30 ||
      !Number.isFinite(r.value)
    )
      continue;
    const split = r.label.indexOf(" · ");
    const group = split < 0 ? r.label : r.label.slice(0, split);
    const series = r.label.slice(split + 3);
    let key = metrics[f.metric].split(" · ")[0],
      label = r.label;
    if (network) {
      if (split < 0) continue;
      key = series;
      label = group;
    }
    if (survey) {
      const pos = series.lastIndexOf(" / ");
      if (split < 0 || pos < 0) continue;
      key = group + " · " + series.slice(0, pos);
      label = series.slice(pos + 3);
    }
    if (
      f.by === "month" &&
      !survey &&
      (!/^\d{4}-(0[1-9]|1[012])$/.test(label) || label >= current)
    )
      continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push({ ...r, label });
  }
  return Array.from(groups, ([name, rows]) => {
    const timeline = f.by === "month" && !survey;
    rows.sort((a, b) =>
      timeline ? b.label.localeCompare(a.label) : b.value - a.value,
    );
    const top = rows[0],
      other = rows[1];
    const stat = (row: Cell) =>
      row.label + " · " + fmt(row.value) + " (n=" + fmt(row.sample) + ")";
    const gap = other ? Number((top.value - other.value).toFixed(2)) : null;
    const change =
      other && other.value > 0
        ? 100 * (top.value / other.value - 1)
        : undefined;
    const adjacent =
      other &&
      timeline &&
      new Date(Date.parse(other.label + "-01") + 32 * 86400000)
        .toISOString()
        .slice(0, 7) === top.label;
    const base = rows.at(-1)!;
    const index =
      timeline && rows.length >= 2 && base.value > 0
        ? (100 * top.value) / base.value
        : undefined;
    const rising =
      timeline &&
      rows.length >= 3 &&
      rows
        .slice(0, 2)
        .every(
          (x, i) =>
            x.value > rows[i + 1].value &&
            new Date(Date.parse(rows[i + 1].label + "-01") + 32 * 86400000)
              .toISOString()
              .slice(0, 7) === x.label,
        );
    const lead = timeline
      ? adjacent && change !== undefined
        ? fmt(Math.abs(change)) +
          "% " +
          (change < 0 ? "decrease" : change > 0 ? "increase" : "change") +
          " in " +
          top.label
        : "Latest complete observation"
      : other
        ? gap === 0
          ? "Joint leaders"
          : top.label + " leads by " + fmt(gap!)
        : "One released group";
    const overlap =
      other &&
      top.p25 != null &&
      other.p75 != null &&
      top.p25 <= other.p75 &&
      top.p75 != null &&
      other.p25 != null &&
      other.p25 <= top.p75;
    const panelShift =
      timeline && other && Math.abs(top.sample / other.sample - 1) >= 0.1;
    const interpretation = survey
      ? "Counts reflect selections among released answers. The survey denominator is unavailable, so no market share can be inferred."
      : panelShift
        ? "The sample size changed by at least 10%. Check the panel composition before attributing the movement to behaviour."
        : timeline
          ? rising
            ? "The latest three consecutive released months rose in sequence. Check seasonality before treating this as sustained growth."
            : "The comparison uses available month-level observations. It does not track the same businesses over time."
          : overlap
            ? "The middle halves of the two distributions overlap. The leader’s average may be a poor target for an individual business."
            : other && other.value > 0
              ? fmt(Math.abs(change!)) +
                "% separates the top two displayed values, relative to the second. This is a descriptive gap, not a significance test."
              : "There is no positive comparison baseline for a relative gap.";
    const observed =
      name +
      " · " +
      lead +
      ". " +
      stat(top) +
      (other ? " vs " + stat(other) : "") +
      (index !== undefined
        ? ". Index " + fmt(index) + " (" + base.label + " = 100)"
        : "") +
      (rising ? ". Two consecutive monthly increases." : "");
    let [hypothesis, test, limit] = guide;
    if (survey && f.metric === "consumer" && gap !== 0) {
      if (/delivery cost/i.test(top.label)) {
        hypothesis =
          "Shipping charges may discourage checkout when the full price appears late.";
        test =
          "Show delivery fees earlier in a pilot and compare completed orders per eligible session, holding delivery prices constant.";
      } else if (/switch brands|buy less|delay purchase/i.test(top.label)) {
        hypothesis =
          "Buyers may substitute products or defer spending when prices increase.";
        test =
          "Compare a smaller pack with the standard offer. Track repeat purchases and gross margin before changing prices.";
      } else if (/referral|reviews|trust/i.test(top.label)) {
        hypothesis =
          "Independent reassurance may matter more than a brand’s own claims.";
        test =
          "Pilot verified customer reviews against the existing product page and compare completed checkouts.";
      } else if (/instagram|tiktok|facebook/i.test(top.label)) {
        hypothesis =
          "A channel that helps discovery may have a different role at checkout.";
        test =
          "Compare matched landing pages across channels and track qualified visits separately from settled purchases.";
      }
    }
    if (panelShift)
      test =
        "Compare returning participants separately and repeat the analysis with matching recruitment conditions.";
    if (overlap && !timeline)
      test += " Compare the medians before committing spend.";

    return {
      name,
      observed,
      interpretation,
      lead,
      top,
      other,
      rows,
      index,
      hypothesis,
      test,
      limit:
        limit +
        " Groups can change. Suppressed values are excluded. No national inference.",
    };
  });
}
