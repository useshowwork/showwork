type Issue = { kind: string; state: string; amountKobo: number };

export function refundStatus(issues: Issue[], amountNgn: number) {
  const refunds = issues.filter(issue => issue.kind === "refund");
  const returned = refunds.filter(issue => issue.state === "LOSS").reduce((n, issue) => n + issue.amountKobo, 0);
  if (returned > 0 && returned >= amountNgn * 100) return "Refunded";
  if (refunds.some(issue => issue.state === "HOLD")) return "Refund pending";
  if (issues.some(issue => issue.kind === "refund-request" && issue.state === "HOLD"))
    return "Awaiting refund confirmation";
  if (returned) return "Partially refunded · ₦" + (returned / 100).toLocaleString("en-NG");
  return refunds.length ? "Refund failed" : "";
}
