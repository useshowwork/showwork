import { decisionBrief } from "./social";
import {
  socialMetrics,
  metrics,
  summary,
  caveat,
  type Cell,
  type Filters,
} from "./catalog";
export function measures(f: Filters) {
  return [...new Set([f.metric, ...(f.additional || [])])];
}
export function groups(rows: Cell[], f: Filters) {
  return measures(f).map((metric) => ({
    metric,
    rows: rows.filter((r) => (r.metric || f.metric) === metric),
    title: metrics[metric],
    source: rows.some(
      (r) => r.metric === metric && r.coverage?.startsWith("Synthetic"),
    )
      ? "Synthetic demonstration · " + metrics[metric].split(" · ")[0]
      : metric === "consumer"
        ? "Public Pulse · voluntary self-report"
        : socialMetrics.includes(metric)
          ? "Authorised social account snapshots"
          : metric === "purchases"
            ? "Authorised verified purchases"
            : metric === "pulse"
              ? "Business Pulse · voluntary survey"
              : "Showwork workflow v1",
  }));
}
const recommendations: Record<string, [string, string]> = {
  approval: [
    "Long approval waits may indicate a review bottleneck.",
    "Test a named approver and a review deadline, then compare wait times.",
  ],
  late: [
    "Overdue work may reflect capacity constraints.",
    "Check task mix and compare staffing before changing deadlines.",
  ],
  revision: [
    "Repeated revisions may reflect unclear briefs.",
    "Pilot a brief checklist and compare revision counts.",
  ],
  pulse: [
    "Interest may signal unmet demand. Differences in response volume can also reflect recruitment.",
    "Validate demand with a follow-up survey and independently confirmed orders. Responses do not establish purchases.",
  ],
  ai: [
    "Changes may reflect adoption or simply more participating businesses.",
    "Compare repeat usage within a stable panel before investing in training.",
  ],
  content: [
    "Changes in output may reflect production capacity or imported content.",
    "Compare similar campaign periods and check the contribution of imports.",
  ],
  active: [
    "Changes in activity may indicate expansion or attrition in the panel.",
    "Check continuing participants separately from new enrolments.",
  ],
  project: [
    "Completion times may reflect changing project complexity.",
    "Compare similar project scopes and investigate handoff delays.",
  ],
};
export function finding(rows: Cell[], f: Filters) {
  const source = groups(rows, { ...f, additional: [] })[0].source;
  const context = [
    source,
    metrics[f.metric],
    f.from + " through " + f.to,
    [...f.country, ...f.city].join(", ") || "All eligible locations",
    "Grouped by " + f.by,
    "Voluntary sample · not a national estimate",
  ].join(" · ");
  if (!rows.length)
    return (
      context +
      " · Sample unavailable. No eligible observations reached the release threshold."
    );
  const briefs = decisionBrief(rows, f);
  if (briefs.length) {
    const [first, ...rest] = briefs;
    return [
      context,
      "Observed · " + first.observed,
      "Hypothesis · " + first.hypothesis,
      "Next check · " + first.test,
      "Limitations · " + first.limit,
      "Interpretation · " + first.interpretation,
      ...rest.map(
        (x) =>
          "Observed · " +
          x.observed +
          " " +
          x.interpretation +
          " Next check · " +
          x.test,
      ),
    ].join("\n");
  }
  if (
    socialMetrics.includes(f.metric) ||
    (f.by === "month" &&
      [
        "active",
        "content",
        "published",
        "benchmark",
        "ai",
        "joined",
        "purchases",
      ].includes(f.metric))
  )
    return [
      context,
      "Observed · No eligible closed-month comparison.",
      "Hypothesis · More evidence is required.",
      "Next check · Review a closed period.",
      "Limitations · Open months are excluded.",
    ].join("\n");
  const sorted = [...rows].sort((a, b) => b.value - a.value);
  const month = f.by === "month";
  const a = month ? rows.at(-2) : sorted.at(-1),
    b = month ? rows.at(-1)! : sorted[0];
  const stat = (x: Cell) =>
    x.label +
    " = " +
    x.value +
    " (n=" +
    x.sample +
    (x.median == null ? "" : ", median " + x.median + ", P75 " + x.p75) +
    ")";
  const visible =
    stat(b) + (a && a !== b && f.metric !== "pulse" ? " vs " + stat(a) : "");
  const [hypothesis, next] = recommendations[f.metric] || [
    "The mix of participating businesses may explain this pattern.",
    "Repeat the comparison with a stable cohort and validate differences before acting.",
  ];
  return [
    context,
    "Observed · " + visible + ". " + summary(rows, f),
    "Hypothesis · " + hypothesis,
    "Next check · " + next,
    "Limitations · Cohorts can overlap or change. No causation or population inference. Incomplete months may distort changes.",
  ].join("\n");
}
export function narrative(rows: Cell[], f: Filters) {
  return (
    groups(rows, f)
      .map((g) => g.title + "\n" + finding(g.rows, { ...f, metric: g.metric }))
      .join("\n\n") +
    "\n" +
    caveat
  );
}
