import { industries, countries, cityKey } from "./profile";
export const sections = [
  "Overview",
  "Business Intelligence",
  "Industry Intelligence",
  "Social Media Intelligence",
  "Consumer Intelligence",
  "Operational Intelligence",
  "Market Opportunity Intelligence",
  "Research Surveys",
  "AI Research Assistant",
  "Report Builder",
  "Export Centre",
  "Data Governance",
  "Settings",
];
export const permissions = [
  "view",
  "operations",
  "assistant",
  "reports",
  "export",
  "approve",
  "governance",
  "policy.workflow",
  "policy.pulse",
  "policy.commercial",
  "policy.social",
  "policy.consumer",
  "surveys",
  "settings",
] as const;
export type Capability = (typeof permissions)[number];
export const socialMetrics = [
  "followers",
  "observedReach",
  "observedViews",
  "observedInteractions",
];
export const metrics: Record<string, string> = {
  published:
    "Publishing activity · mean posts marked published per publishing business",
  benchmark:
    "Industry benchmark · mean post volume among participating content producers",
  consumer:
    "Consumer Pulse · anonymous responses per choice, not sales or verified identities",
  purchases:
    "Verified purchases · mean authorised transaction count per participating business with purchases",
  observedReach:
    "Observed reach · mean of the last available account reach snapshot in each month, by network",
  observedViews:
    "Observed views · mean of the last available account view count in each month, by network",
  observedInteractions:
    "Observed interactions · mean of the last available account engagement count in each month, by network",
  followers:
    "Social followers · mean observed month-end account followers per participating business, by network",
  joined:
    "Research enrolments · verified businesses first observed joining this panel",
  active: "Active businesses · any recorded workflow action in the period",
  content:
    "Content volume · mean saved non-draft posts per creating business, including imports",
  approval:
    "Approval time · mean hours from internal approval to client approval per business, up to 30 days",
  revision:
    "Revisions · mean revision decisions per business receiving revisions",
  project:
    "Project completion · mean days to first completed status per business, post-grant projects up to 720 days",
  task: "Task completion · mean days to first completion per business, post-grant tasks up to 720 days",
  late: "Delayed tasks · mean overdue completions among businesses with late tasks",
  team: "Collaboration · mean feedback entries per contributing business",
  ai: "AI adoption · businesses with a saved post generation",
  pulse:
    "Business Pulse · distinct businesses selecting each answer, multiple choices may overlap",
};
export const exclusions: Record<string, string> = {
  Instagram:
    "Account and media insights, reach, impressions, likes, shares, saves, comments and follower growth require approved reuse of Meta data.",
  Facebook:
    "Page activity, formats and engagement rates remain within authorised Page reporting.",
  TikTok:
    "Video views, audience and publishing trends require separate developer rights.",
  WhatsApp:
    "Messages, enquiry times, AI handoffs and even derived statistics are excluded.",
  Engage:
    "Interest, intent and preferences may be surveyed. Only matched verified transactions could establish purchases or revenue.",
  Delivery:
    "Client reviews and project categories require additional permission. Only linked project and task transitions are eligible.",
  Billing:
    "Subscription and spending data require a separate approved purpose.",
  Historical:
    "No historical customer activity before permission. Missing observations do not represent zero.",
};
export const dimensions = ["industry", "country", "city", "month"] as const;
export type Filters = {
  additional?: string[];
  compare?: boolean;
  from: string;
  to: string;
  by: (typeof dimensions)[number];
  industry: string[];
  country: string[];
  city: string[];
  metric: string;
  survey: string;
};
export function defaults(now = new Date()): Filters {
  const m = (n: number) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + n, 1))
      .toISOString()
      .slice(0, 7);
  return {
    additional: [],
    compare: false,
    from: m(-5),
    to: m(0),
    by: "industry",
    industry: [],
    country: [],
    city: [],
    metric: "active",
    survey: "",
  };
}
export function filter(input: Filters): Filters {
  if (
    !input ||
    !dimensions.includes(input.by) ||
    !Object.hasOwn(metrics, input.metric) ||
    typeof input.metric !== "string" ||
    typeof input.survey !== "string" ||
    (input.survey && !/^[a-f0-9-]{36}$/.test(input.survey))
  )
    throw Error("filters");
  const { from, to, by, metric, survey } = input;
  const extra = input.additional ?? [];
  if (
    !Array.isArray(extra) ||
    extra.length > 9 ||
    extra.some((k) => typeof k !== "string" || !Object.hasOwn(metrics, k))
  )
    throw Error("metric");
  const additional = [...new Set(extra.filter((k) => k !== metric))];

  if (
    ![from, to].every(
      (x) => typeof x === "string" && /^20\d\d-(0[1-9]|1[012])$/.test(x),
    ) ||
    from > to ||
    Date.parse(to) - Date.parse(from) > 366 * 86400000
  )
    throw Error("period");
  function codes(key: "industry" | "country" | "city") {
    const a = input[key];
    if (
      !Array.isArray(a) ||
      a.length > 10 ||
      a.some(
        (x) =>
          typeof x !== "string" ||
          !(key === "city"
            ? cityKey(x) === x && !!x
            : Object.hasOwn(key === "country" ? countries : industries, x)),
      )
    )
      throw Error("dimension");
    return [...new Set(a)].sort();
  }
  return {
    additional,
    compare: input.compare === true,
    from,
    to,
    metric,
    by,
    survey,
    industry: codes("industry"),
    country: codes("country"),
    city: codes("city"),
  };
}
export type Cell = {
  metric?: string;
  p25?: number | null;
  p90?: number | null;
  label: string;
  value: number;
  sample: number;
  median: number | null;
  p75: number | null;
  change?: number;
  asOf: string;
  coverage: string;
};
export function summary(rows: Cell[], f: Filters) {
  if (!rows.length)
    return "No eligible cohort. Check participation, permissions and the minimum sample.";
  if (f.compare && f.by !== "month") {
    const changed = rows
      .filter((x) => x.change != null)
      .sort((a, b) => b.change! - a.change!);
    if (changed.length) {
      const x = changed[0];
      return (
        "Highest relative change: " +
        x.label +
        " · " +
        x.change +
        "% vs the preceding equal-length period · " +
        x.sample +
        " current contributors. Changes may reflect sample composition. No causal inference."
      );
    }
  }
  const high = rows.reduce((a, b) => (a.value > b.value ? a : b));
  if (f.by !== "month" || rows.length < 2 || f.metric === "pulse")
    return `Highest observed value: ${high.label} · ${high.value} (${high.sample} contributors). Differences in cohort composition may affect comparisons.`;
  const a = rows.at(-2)!,
    b = rows.at(-1)!;
  const month = (c: Cell) =>
    Number(c.label.slice(0, 4)) * 12 + Number(c.label.slice(5));
  if (month(b) - month(a) !== 1)
    return "Periods are discontinuous. No consecutive change is available.";
  const recent = rows.slice(-3);
  const avg = recent.reduce((n, c) => n + c.value, 0) / recent.length;
  return `${a.label} → ${b.label}: ${a.value} → ${b.value} (${a.value ? (((b.value - a.value) * 100) / a.value).toFixed(1) + "%" : "no baseline"}). ${recent.length === 3 && month(b) - month(recent[0]) === 2 ? "Three-month mean " + avg.toFixed(2) + ". " : ""}${a.value && Math.abs(b.value - a.value) / a.value >= 0.25 ? "Review this ≥25% change for shifts in sample mix. " : ""}Descriptive only. Open months may be incomplete.`;
}
export const caveat =
  "Internal research only · minimum 30 businesses or public responses per group · public responses do not verify unique people · maximum contributor share 10% · sparse groups omitted · not a national estimate.";
export function permitted(source: string, metric: string, usage: string) {
  return (
    usage === "cross-business" &&
    Object.hasOwn(metrics, metric) &&
    source ===
      (metric === "pulse"
        ? "pulse"
        : metric === "consumer" || metric === "purchases"
          ? "consumer"
          : socialMetrics.includes(metric)
            ? "social"
            : "workflow")
  );
}
