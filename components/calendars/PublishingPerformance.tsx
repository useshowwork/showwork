"use client";
import { useState } from "react";
import {
  observations,
  comparePublishing,
  leaders,
  type Measure,
} from "@/lib/reporting/publishingPerformance";
import type { Report } from "./CalendarReportingPanel";
const measures = {
  reach: "Reach",
  views: "Views",
  reactions: "Likes + comments",
  shares: "Shares",
  saves: "Saves",
  rate: "Likes + comments per 100 reached",
};
export default function PublishingPerformance({ report }: { report: Report }) {
  const [account, setAccount] = useState(""),
    [age, setAge] = useState(24),
    [requested, setMetric] = useState<Measure | null>(null),
    [selected, setSelected] = useState(new Set<string>()),
    [format, setFormat] = useState("");
  const connections = report.connections.filter(
    (c) =>
      c.status === "CONNECTED" &&
      ["INSTAGRAM", "FACEBOOK", "TIKTOK", "LINKEDIN"].includes(c.platform),
  );
  const id =
    connections.find((c) => c.id === account)?.id ?? connections[0]?.id;
  const platform = connections.find((c) => c.id === id)?.platform;
  const metric =
    requested ??
    (platform === "TIKTOK"
      ? "views"
      : platform === "FACEBOOK"
        ? "reactions"
        : "reach");
  const posts = report.accountPosts.filter((p) => p.connectionId === id);
  const all = observations(posts, age, metric);
  const formats = [...new Set(all.map((r) => r.format))];
  const chosen = formats.includes(format) ? format : formats[0];
  const rows = all.filter((r) => r.format === chosen);
  const { pairs, showwork, direct, lower, alert } = comparePublishing(
    rows,
    selected,
  );
  const fmt = (n: number) =>
    n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  const windowLabel = (n: number) =>
    String(n * 3).padStart(2, "0") +
    ":00–" +
    String(n * 3 + 3).padStart(2, "0") +
    ":00";
  const sorted = posts
    .map((p) => Date.parse(p.publishedAt))
    .sort((a, b) => a - b);
  const gaps = new Map<string, number>();
  sorted.forEach((t, i) => {
    if (i) gaps.set(String(t), (t - sorted[i - 1]) / 3600000);
  });
  const rankings = [
    ["Format", leaders(all, (r) => r.format)],
    [
      "Day",
      leaders(rows, (r) =>
        r.date.toLocaleDateString("en", { weekday: "long" }),
      ),
    ],
    ["Time", leaders(rows, (r) => windowLabel(r.slot))],
    [
      "Spacing",
      leaders(
        rows.filter((r) => gaps.has(String(+r.date))),
        (r) => {
          const hours = gaps.get(String(+r.date))!;
          return hours < 24
            ? "Under 24h"
            : hours < 48
              ? "24–48h"
              : "48h or more";
        },
      ),
    ],
  ] as const;
  if (!id) return null;
  return (
    <section className="my-4 space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-800">
      <h3 className="font-semibold">Publishing performance</h3>
      <div className="flex flex-wrap gap-3">
        <select
          aria-label="Publishing account"
          value={id}
          onChange={(e) => {
            setAccount(e.target.value);
            setMetric(null);
            setSelected(new Set());
            setFormat("");
          }}
        >
          {connections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.platform} ·{" "}
              {c.username || c.accountName || c.platformAccountId}
            </option>
          ))}
        </select>
        <select
          aria-label="Post age"
          value={age}
          onChange={(e) => setAge(+e.target.value)}
        >
          {[24, 72, 168].map((h) => (
            <option key={h} value={h}>
              {h === 168 ? "7 days" : h + " hours"}
            </option>
          ))}
        </select>
        <select
          aria-label="Performance measure"
          value={metric}
          onChange={(e) => setMetric(e.target.value as Measure)}
        >
          {Object.entries(measures).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        {formats.length > 0 && (
          <select
            aria-label="Post format"
            value={chosen}
            onChange={(e) => setFormat(e.target.value)}
          >
            {formats.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        )}
      </div>
      <p>
        {all.length} of {posts.length} posts have a format and a reading within
        six hours of this checkpoint. Missing observations stay blank. Times use{" "}
        {Intl.DateTimeFormat().resolvedOptions().timeZone}.
      </p>
      {platform === "LINKEDIN" && (
        <p>
          LinkedIn provides linked post statistics in standard reporting. The
          current connector has no independent feed history for direct
          publishing comparisons.
        </p>
      )}
      {platform === "FACEBOOK" && (
        <p>
          Facebook groups formats as posts. Confirm only one format at a time.
          Use likes and comments or shares for Page posts.
        </p>
      )}
      {rankings.some(([, list]) => list.length) ? (
        <>
          <h4 className="font-semibold">What to test next</h4>
          {rankings.map(
            ([name, list]) =>
              list.length > 0 && (
                <p key={name}>
                  {name} · Test {list[0].name} against {list[1].name}. Median{" "}
                  {measures[metric].toLowerCase()} was {fmt(list[0].score)}{" "}
                  across {list[0].count} posts versus {fmt(list[1].score)}{" "}
                  across {list[1].count}.
                </p>
              ),
          )}
          <p>
            Includes all observed posts, potentially promoted. Timing uses the
            selected format. Spacing uses the previous visible post. These
            patterns are descriptive.
          </p>
        </>
      ) : (
        <p>
          Recommendations need two groups of at least five measured posts with
          different medians. Choose a longer reporting period or another metric.
        </p>
      )}
      {!!rows.length && (
        <>
          <h4 className="font-semibold">Showwork vs direct publishing</h4>
          <p>
            Check only unpromoted posts with the same format, similar topics and
            comparable follower counts. For unmatched posts, confirm you
            published directly in the platform app. Leave unknown sources and
            other schedulers unchecked. Selections stay in this session.
          </p>
          <div className="max-h-52 space-y-2 overflow-auto">
            {rows.map((r) => (
              <label key={r.id} className="block">
                <input
                  type="checkbox"
                  checked={selected.has(r.id)}
                  onChange={() =>
                    setSelected((prev) => {
                      const next = new Set(prev);
                      if (next.has(r.id)) next.delete(r.id);
                      else next.add(r.id);
                      return next;
                    })
                  }
                />{" "}
                {r.linked ? "Showwork" : "Confirm direct"} ·{" "}
                {r.date.toLocaleString()} · {fmt(r.value)} at {fmt(r.hours)}h ·{" "}
                {posts.find((p) => p.id === r.id)?.caption?.slice(0, 60)}
              </label>
            ))}
          </div>
          <p>
            {pairs.length} pairs matched by account, format, weekday vs weekend,
            three-hour time slot, publication within 28 days and observation age
            within three hours. Content and audience changes can affect results.
          </p>
          {pairs.length >= 5 && showwork != null && direct != null ? (
            <p>
              Median {measures[metric].toLowerCase()} · Showwork {fmt(showwork)}{" "}
              · Direct {fmt(direct)}. Showwork was lower in {lower} of{" "}
              {pairs.length} pairs.
            </p>
          ) : (
            <p>Confirm at least five matched pairs to compare medians.</p>
          )}
          {alert && (
            <p role="alert" className="rounded-xl bg-amber-50 p-3">
              Review publishing quality. Across at least ten pairs, Showwork was
              lower in at least 80% and its median was at least 20% lower. Check
              creative, covers and publication times before attributing this to
              scheduling.
            </p>
          )}
        </>
      )}
    </section>
  );
}
