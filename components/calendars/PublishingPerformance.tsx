"use client";
import { useState } from "react";
import {
  BarChart3,
  Clock3,
  CalendarDays,
  Layers3,
  TrendingUp,
  Info,
  ChevronDown,
  CheckCircle2,
} from "lucide-react";
import styles from "./PublishingPerformance.module.css";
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

  const coverage = posts.length
    ? Math.round((all.length / posts.length) * 100)
    : 0;

  const ready = pairs.length >= 5 &&
    showwork != null && direct != null;

  const linkedCount = rows.filter(r => r.linked).length;
  const confirmedDirect = rows.filter(
    r => !r.linked && selected.has(r.id)
  ).length;

  const recommendationIcons = {
    Format: Layers3,
    Day: CalendarDays,
    Time: Clock3,
    Spacing: TrendingUp,
  };

  const recommendationTitles = {
    Format: "Content format",
    Day: "Publishing day",
    Time: "Publishing time",
    Spacing: "Posting frequency",
  };

  const checkpoint = age === 168
    ? "7 days"
    : `${age} hours`;

  return (
    <section className={styles.panel}>
      <header className={styles.header}>
        <div className={styles.identity}>
          <span className={styles.icon}>
            <BarChart3 size={20} />
          </span>
          <div>
            <h3>Publishing intelligence</h3>
            <p>Understand what works and what to publish next.</p>
          </div>
        </div>
        <span className={styles.period}>
          <Clock3 size={14} />
          First {checkpoint}
        </span>
      </header>

      <div className={styles.filters}>
        <label>
          Social account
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
            {connections.map(c => (
              <option key={c.id} value={c.id}>
                {c.platform} · {c.username || c.accountName || c.platformAccountId}
              </option>
            ))}
          </select>
        </label>

        <label>
          Measure after
          <select
            aria-label="Post age"
            value={age}
            onChange={e => setAge(+e.target.value)}
          >
            {[24, 72, 168].map(h => (
              <option key={h} value={h}>
                {h === 168 ? "7 days" : h + " hours"}
              </option>
            ))}
          </select>
        </label>

        <label>
          Performance metric
          <select
            aria-label="Performance measure"
            value={metric}
            onChange={e => setMetric(e.target.value as Measure)}
          >
            {Object.entries(measures).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>

        <label>
          Content format
          <select
            aria-label="Post format"
            value={chosen || ""}
            disabled={!formats.length}
            onChange={e => setFormat(e.target.value)}
          >
            {!formats.length && (
              <option value="">No measured formats</option>
            )}
            {formats.map(f => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
        </label>
      </div>

      <div className={styles.metrics}>
        <article className={styles.metric}>
          <span>Posts in this period</span>
          <strong>{fmt(posts.length)}</strong>
          <small>Across all content formats</small>
        </article>

        <article className={styles.metric}>
          <span>Posts with comparable data</span>
          <strong>{fmt(all.length)}</strong>
          <small>Measured around {checkpoint}</small>
        </article>

        <article className={styles.metric}>
          <span>Data coverage</span>
          <strong>{posts.length ? `${coverage}%` : "—"}</strong>
          <progress
            className={styles.progress}
            max={100}
            value={coverage}
            aria-label="Performance data coverage"
          />
          <small>{all.length} of {posts.length} posts measured</small>
        </article>
      </div>

      <div className={styles.sectionHeading}>
        <h4>What to publish next</h4>
        <p>Patterns worth testing in your upcoming content.</p>
      </div>

      <div className={styles.recommendations}>
        {rankings.map(([name, list]) => {
          const Icon = recommendationIcons[name];

          return (
            <article key={name} className={styles.recommendation}>
              <div className={styles.recommendationHeading}>
                <Icon size={17} />
                <h5>{recommendationTitles[name]}</h5>
              </div>

              {list.length >= 2 ? (
                <>
                  <strong>Test {list[0].name}</strong>
                  <p>Compare against {list[1].name}.</p>
                  <div className={styles.evidence}>
                    <span>{list[0].name}</span>
                    <b>{fmt(list[0].score)}</b>
                    <span>{list[1].name}</span>
                    <b>{fmt(list[1].score)}</b>
                  </div>
                  <small>
                    Median {measures[metric].toLowerCase()} ·
                    {list[0].count} vs {list[1].count} posts
                  </small>
                </>
              ) : (
                <>
                  <strong>Still learning</strong>
                  <p>Not enough comparable posts to identify a useful pattern.</p>
                </>
              )}
            </article>
          );
        })}
      </div>

      <p className={styles.note}>
        These are observed patterns, not guaranteed results.
        Try a longer reporting period if data is limited.
      </p>

      <div className={styles.comparison}>
        <div className={styles.sectionHeading}>
          <h4>Showwork vs direct publishing</h4>
          <p>Compare similar posts published using both methods.</p>
        </div>

        {platform === "LINKEDIN" ? (
          <div className={styles.empty}>
            <Info size={19} />
            <div>
              <strong>Comparison unavailable</strong>
              <p>LinkedIn does not currently provide independent feed history through this connector.</p>
            </div>
          </div>
        ) : (
          <>
            <div className={styles.sourceGrid}>
              <article className={styles.metric}>
                <span>Showwork-linked posts</span>
                <strong>{linkedCount}</strong>
                <small>Identified automatically</small>
              </article>
              <article className={styles.metric}>
                <span>Confirmed direct posts</span>
                <strong>{confirmedDirect}</strong>
                <small>Confirmed by you</small>
              </article>
            </div>

            <div className={styles.readiness}>
              <div>
                <strong>Comparison readiness</strong>
                <span>{pairs.length} matched pairs · 5 required</span>
              </div>
              <progress
                className={styles.progress}
                max={5}
                value={Math.min(pairs.length, 5)}
                aria-label="Comparison readiness"
              />
              <p>
                {ready
                  ? "Enough matched posts to compare recorded performance."
                  : "More comparable posts are needed before drawing a conclusion."}
              </p>
            </div>

            {ready && showwork != null && direct != null && (
              <>
                <div className={styles.sourceGrid}>
                  <article className={styles.metric}>
                    <span>Showwork median</span>
                    <strong>{fmt(showwork)}</strong>
                    <small>{measures[metric]}</small>
                  </article>
                  <article className={styles.metric}>
                    <span>Direct publishing median</span>
                    <strong>{fmt(direct)}</strong>
                    <small>{measures[metric]}</small>
                  </article>
                </div>
                <p className={styles.note}>
                  Showwork recorded a lower result in {lower} of {pairs.length} matched pairs.
                  This does not establish that scheduling caused the difference.
                </p>
              </>
            )}

            {alert && (
              <div role="alert" className={styles.warning}>
                <strong>Review publishing performance</strong>
                <p>
                  Across at least ten pairs, Showwork was lower in at least 80%
                  and its median was at least 20% lower. Review content quality,
                  covers and publishing times before attributing this to scheduling.
                </p>
              </div>
            )}

            {!!rows.length && (
              <details className={styles.details}>
                <summary>
                  Review publishing sources
                  <ChevronDown size={16} />
                </summary>

                <p>
                  Select only unpromoted posts with similar topics, the same
                  format and comparable follower counts. For posts not linked
                  to Showwork, confirm that you published directly in the
                  platform app. Leave unknown sources and other schedulers
                  unchecked. Selections stay in this session.
                </p>

                <div className={styles.postList}>
                  {rows.map(r => (
                    <label key={r.id} className={styles.post}>
                      <input
                        type="checkbox"
                        checked={selected.has(r.id)}
                        onChange={() =>
                          setSelected(prev => {
                            const next = new Set(prev);
                            if (next.has(r.id)) next.delete(r.id);
                            else next.add(r.id);
                            return next;
                          })
                        }
                      />
                      <div>
                        <strong>
                          {posts.find(p => p.id === r.id)?.caption?.slice(0, 100)
                            || "Untitled post"}
                        </strong>
                        <small>
                          {r.date.toLocaleString()} · {fmt(r.value)} {measures[metric].toLowerCase()}
                          {" "}at {fmt(r.hours)}h
                        </small>
                        <span className={styles.source}>
                          {r.linked ? (
                            <><CheckCircle2 size={13} /> Showwork-linked · confirm comparability</>
                          ) : selected.has(r.id) ? (
                            <><CheckCircle2 size={13} /> Direct publishing confirmed</>
                          ) : "Confirm direct publishing"}
                        </span>
                      </div>
                    </label>
                  ))}
                </div>
              </details>
            )}
          </>
        )}
      </div>

      <details className={styles.details}>
        <summary>
          <span><Info size={15} /> How these insights are calculated</span>
          <ChevronDown size={16} />
        </summary>

        <p>
          {all.length} of {posts.length} posts have a format and a reading
          within six hours of the selected checkpoint. Missing observations
          stay blank. Times use {Intl.DateTimeFormat().resolvedOptions().timeZone}.
        </p>
        <p>
          Recommendations require two groups of at least five measured posts
          with different medians. Format comparisons include all observed
          formats. Timing uses the selected format. Spacing uses the previous
          visible post. Observations may include promoted content.
        </p>
        <p>
          Publishing comparisons match posts by account, format, weekday
          versus weekend, three-hour time slot, publication within 28 days
          and observation age within three hours. At least five matched pairs
          are required. Content and audience changes can affect results.
        </p>

        {platform === "FACEBOOK" && (
          <p>
            Facebook groups formats as posts. Confirm only one format at a
            time. Use likes and comments or shares for Page posts.
          </p>
        )}
      </details>
    </section>
  );
}
