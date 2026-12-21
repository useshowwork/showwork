"use client";
import { useState } from "react";
import { Sparkles } from "lucide-react";
import { useFeed, Notice, label } from "./commentData";
import { counts, responseStats, trends } from "@/lib/socialComments/metrics";
import s from "./Comments.module.css";

function chart(
  title: string,
  list: [string, number][],
  empty = "No observations in this selection",
) {
  const max = Math.max(1, ...list.map((x) => x[1]));
  return (
    <section>
      <h3>{title}</h3>
      {list.length ? (
        list.slice(0, 6).map(([key, value]) => (
          <div key={key} className={s.rank}>
            <span title={key}>{key}</span>
            <div>
              <i style={{ width: (100 * value) / max + "%" }} />
            </div>
            <strong>{value}</strong>
          </div>
        ))
      ) : (
        <small>{empty}</small>
      )}
    </section>
  );
}
const duration = (ms: number | null) =>
  ms == null
    ? "—"
    : ms < 60000
      ? "<1 min"
      : ms < 3600000
        ? Math.round(ms / 60000) + " min"
        : (ms / 3600000).toFixed(1) + " h";
export default function ReportingComments({
  calendarId,
  platform,
  from,
  to,
}: {
  calendarId: string;
  platform: string;
  from: string;
  to: string;
}) {
  const end = Date.parse(to);
  const query = new URLSearchParams({
    platform,
    from,
    to: Number.isFinite(end) ? new Date(end + 86400000).toISOString() : "",
  });
  const feed = useFeed(calendarId, query.toString()),
    { data, act, busy } = feed;
  const [advice, set] = useState<{ text: string; sample: number }>();
  const rows = data?.posts.flatMap((p) => p.comments) ?? [];
  const stats = responseStats(rows);
  const bars = trends(rows, from, to);
  const max = Math.max(1, ...bars.map((b) => b.value));
  const topics = (kind: string) =>
    counts(
      rows
        .filter((r) => r.intent === kind)
        .map((r) => r.topic || r.text.trim().toLowerCase())
        .filter(Boolean),
    );
  const classified = rows.filter((r) => r.intent);
  const purchase = rows.filter((r) => r.intent === "PURCHASE_INTENT");
  const sentiments = counts(
    rows.filter((r) => r.sentiment).map((r) => label(r.sentiment!)),
  );
  const people = counts(
    rows.flatMap((r) =>
      r.replyBy ? [r.replyBy] : r.automatic ? ["auto"] : [],
    ),
  );
  const hasData = !!data?.channels.length;
  return (
    <div className={s.root}>
      <header className={s.top}>
        <div>
          <h2>Audience feedback</h2>
          <small>
            Top-level comments synced for the selected period · UTC
            {rows.some((r) => r.estimatedFields) &&
              " · Includes estimates from comment wording"}
          </small>
        </div>
      </header>
      <Notice feed={feed} />
      {hasData && (
        <>
          <div className={s.kpis}>
            {[
              ["Synced comments", stats.total],
              [
                "Automated replies",
                data.readOnly ? "—" : rows.filter((r) => r.automatic).length,
              ],
              [
                "Team replies",
                data.readOnly ? "—" : rows.filter((r) => r.replyBy).length,
              ],
              [
                "Needs review",
                data.readOnly
                  ? "—"
                  : rows.filter((r) => r.requiresReview).length,
              ],
              [
                "Linked leads",
                rows.some((r) => r.converted != null)
                  ? rows.filter((r) => r.converted).length
                  : "—",
              ],
              ["Unanswered", stats.open],
              [
                "Response rate",
                stats.rate == null ? "—" : stats.rate.toFixed(1) + "%",
              ],
              ["Avg. first response", duration(stats.mean)],
              ["Purchase intent", classified.length ? purchase.length : "—"],
            ].map(([name, value]) => (
              <div key={name}>
                <small>{name}</small>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <small>
            {stats.answered} confirmed replies · {stats.timed} timed ·{" "}
            {stats.unknown} unconfirmed · {classified.length} classified.
            Resolved without a reply does not count as answered. A dash means
            unavailable.
          </small>
          {!rows.length ? (
            <p className={s.empty}>
              No synced comments in this period. Check the date range and
              account permissions.
            </p>
          ) : (
            <div className={s.charts}>
              <section>
                <h3>Conversation volume</h3>
                <small>
                  {from} – {to} ·{" "}
                  {bars.length > 1
                    ? Math.round(
                        (Date.parse(bars[1].day) - Date.parse(bars[0].day)) /
                          86400000,
                      )
                    : 1}{" "}
                  day intervals · peak {max}
                </small>
                <div className={s.plot}>
                  {bars.map((b) => (
                    <div
                      key={b.day}
                      title={b.day + " · " + b.value + " synced"}
                      tabIndex={0}
                      aria-label={b.day + " · " + b.value + " synced"}
                      style={{
                        height: Math.max(1, (100 * b.value) / max) + "%",
                      }}
                    />
                  ))}
                </div>
                <small>
                  Gaps indicate no synced records. Coverage depends on channel
                  access.
                </small>
              </section>
              {chart(
                "Sentiment · " +
                  rows.filter((r) => r.sentiment).length +
                  " assessed",
                sentiments,
                "No sentiment data yet",
              )}
              {chart(
                "Frequently asked questions",
                topics("ENQUIRY"),
                "No classified enquiries",
              )}
              {chart(
                "Common complaints",
                topics("COMPLAINT"),
                "No classified complaints",
              )}
              {chart(
                "Purchase intent · potential leads",
                topics("PURCHASE_INTENT"),
                "No purchase signals classified",
              )}
              {chart(
                "Most discussed posts",
                data.posts
                  .filter((p) => p.comments.length)
                  .sort((a, b) => b.comments.length - a.comments.length)
                  .slice(0, 5)
                  .map((p, i) => [
                    i +
                      1 +
                      ". " +
                      p.channel.name +
                      " · " +
                      (p.caption || p.platformPostId),
                    p.comments.length,
                  ]),
              )}
              {(["PURCHASE_INTENT", "ENQUIRY", "COMPLAINT"] as const).map(
                (k) => (
                  <div key={k}>
                    {chart(
                      "Posts · " + label(k),
                      data.posts
                        .map(
                          (p) =>
                            [
                              p.caption || p.platformPostId,
                              p.comments.filter((r) => r.intent === k).length,
                            ] as [string, number],
                        )
                        .filter(([, n]) => n > 0)
                        .sort((a, b) => b[1] - a[1])
                        .slice(0, 5),
                    )}
                  </div>
                ),
              )}
              <section>
                <h3>Team responses</h3>
                <small>
                  Replies sent through Showwork · count and average reply time
                </small>
                {!people.length && <p>No attributed replies available.</p>}
                {people.map(([id, count]) => (
                  <div className={s.bar} key={id}>
                    <span>
                      {id === "auto"
                        ? "Automation"
                        : (data.team.find((m) => m.id === id)?.name ??
                          "Former member")}
                    </span>
                    <strong>
                      {count} ·{" "}
                      {duration(
                        responseStats(
                          rows
                            .filter((r) =>
                              id === "auto" ? r.automatic : r.replyBy === id,
                            )
                            .map((r) => ({ ...r, answeredAt: r.teamReplyAt })),
                        ).mean,
                      )}
                    </strong>
                  </div>
                ))}
              </section>
              <section>
                <h3>Recommended actions</h3>
                {purchase.some((r) => r.status === "Unanswered") ? (
                  <p>
                    {purchase.filter((r) => r.status === "Unanswered").length}{" "}
                    unanswered purchase signals. Review these before less urgent
                    questions.
                  </p>
                ) : stats.open ? (
                  <p>
                    Review {stats.open} unanswered comments. Resolve threads
                    that need no public reply.
                  </p>
                ) : (
                  <p>
                    Review recurring questions for additions to Business
                    Knowledge.
                  </p>
                )}
                {topics("COMPLAINT").length > 0 && (
                  <p>
                    Review the leading complaint with the team and update the
                    relevant guidance in Business Knowledge.
                  </p>
                )}
                {data.analyze &&
                data.posts.some((p) => p.channel.ai && p.comments.length) ? (
                  <>
                    <button
                      disabled={busy}
                      onClick={async () => {
                        const result = await act("recommend");
                        if (result?.recommendation)
                          set({
                            text: result.recommendation,
                            sample: result.sample!,
                          });
                      }}
                    >
                      <Sparkles size={15} />
                      Generate AI recommendations
                    </button>
                    {advice && (
                      <>
                        <p>{advice.text}</p>
                        <small>
                          AI analysis of {advice.sample} eligible comments ·
                          aggregate counts only
                        </small>
                      </>
                    )}
                  </>
                ) : (
                  <small>
                    AI recommendations require eligible channels, plan and
                    analytics permissions.
                  </small>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
