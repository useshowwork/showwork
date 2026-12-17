import { useState } from "react";
import { ArrowUpRight, ScanLine, Lightbulb, FlaskConical } from "lucide-react";
import { decisionBrief, lenses } from "@/lib/intelligence/social";
import {
  metrics,
  socialMetrics,
  type Cell,
  type Filters,
} from "@/lib/intelligence/catalog";
import type { Survey } from "@/lib/intelligence/pulse";
import { groups } from "@/lib/intelligence/findings";
import s from "./Studio.module.css";

type Props = {
  lens: number;
  surveys: Survey[];
  filters: Filters;
  rows: Cell[];
  busy: boolean;
  choose: (i: number, k?: string, id?: string) => void;
  apply: (f: Filters) => void;
  draft?: () => void;
  assist?: (q: string) => void;
};
export default function SocialDesk({
  lens,
  surveys,
  filters: f,
  rows,
  busy,
  choose,
  apply,
  draft,
  assist,
}: Props) {
  const current = lenses[lens];
  const [selected, set] = useState("");
  const entries = decisionBrief(rows, f);
  const item = entries.find((x) => x.name === selected) || entries[0];
  const survey = ["pulse", "consumer"].includes(f.metric);
  const network = socialMetrics.includes(f.metric);
  const published = surveys.filter(
    (x) =>
      x.published &&
      (x.target.audience === "public") === (f.metric === "consumer"),
  );
  const fmt = (n: number) =>
    n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  const suggested: Record<string, string> = {
    followers: "Compare social followers",
    observedReach: "Compare observed reach",
    observedViews: "Compare observed views",
    observedInteractions: "Compare observed interactions",
    purchases: "Compare verified purchases",
    ai: "Compare AI adoption",
    benchmark: "Compare industry benchmarks",
    consumer: "Compare consumer survey responses",
    pulse: "Compare Pulse responses",
    active: "Compare active businesses",
    content: "Compare content output",
    published: "Compare published posts",
    joined: "Compare enrolments",
  };
  return (
    <>
      <div className={s.lenses} role="group" aria-label="Social research areas">
        {lenses.map((l, i) => (
          <button
            key={l.name}
            aria-pressed={lens === i}
            disabled={busy}
            onClick={() => choose(i)}
          >
            {l.name}
          </button>
        ))}
      </div>
      <div className={s.row}>
        {current.keys.map((k) => (
          <button
            key={k}
            disabled={busy}
            aria-pressed={k === f.metric}
            className={f.metric === k ? s.primary : undefined}
            onClick={() => choose(lens, k)}
          >
            {k === "followers"
              ? "Compare social followers"
              : metrics[k].split(" · ")[0]}
          </button>
        ))}
        <label>
          Compare by
          <select
            aria-label="Social breakdown"
            disabled={busy}
            value={f.by}
            onChange={(e) =>
              apply({
                ...f,
                by: e.target.value as Filters["by"],
                compare: false,
              })
            }
          >
            {["industry", "country", "city", "month"].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        {survey && (
          <label>
            Study
            <select
              disabled={busy}
              value={f.survey}
              onChange={(e) => choose(lens, f.metric, e.target.value)}
            >
              <option disabled value="">
                Select study
              </option>
              {published.map((x) => (
                <option value={x.id} key={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <section className={s.brief}>
        <div className={s.heading}>
          <h2>{current.question}</h2>
          {entries.length > 1 && (
            <label>
              {network ? "Network" : "Question and group"}
              <select
                disabled={busy}
                value={item.name}
                onChange={(e) => set(e.target.value)}
              >
                {entries.map((x) => (
                  <option key={x.name}>{x.name}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        <small>
          {groups(rows, f)[0].source} · {metrics[f.metric]} · {f.from} – {f.to}
          {entries.length > 1 &&
            " · Selection focuses the insight. Reports include all eligible groups."}
        </small>
        {item ? (
          <>
            <div className={s.evidence}>
              <div>
                <span>Observed · {item.name}</span>
                <h3>{item.lead}</h3>
                <div className={s.pairs}>
                  {item.rows.slice(0, 2).map((r) => (
                    <div key={r.label}>
                      <strong>{fmt(r.value)}</strong>
                      {r.label}
                      <small>
                        n = {fmt(r.sample)}
                        {r.median != null ? " · median " + fmt(r.median) : ""}
                      </small>
                    </div>
                  ))}
                </div>
                {item.index !== undefined && (
                  <p>
                    Exploratory index <b>{fmt(item.index)}</b> ·{" "}
                    {item.rows.at(-1)?.label} = 100. Each month uses its own
                    eligible panel.
                  </p>
                )}
                {f.by === "month" && !survey && (
                  <p>
                    Open month excluded from this brief. Missing months are not
                    interpolated.
                  </p>
                )}
                {item.top.p25 != null && item.top.p75 != null && (
                  <p>
                    Middle 50% for {item.top.label} · {fmt(item.top.p25)} –{" "}
                    {fmt(item.top.p75)}
                  </p>
                )}
                <p>{item.interpretation}</p>
              </div>
              <div>
                <span>
                  <Lightbulb size={15} /> Working hypothesis
                </span>
                <p>{item.hypothesis}</p>
                <span>
                  <FlaskConical size={15} /> Decision test
                </span>
                <p>{item.test}</p>
              </div>
            </div>
            <small>
              {item.limit} Latest update for {item.top.label} · {item.top.asOf}{" "}
              UTC. {item.top.coverage}
            </small>
            <div className={s.row}>
              {draft && (
                <button disabled={busy} onClick={draft}>
                  Build research brief <ArrowUpRight size={14} />
                </button>
              )}
              {assist && suggested[f.metric] && (
                <button
                  disabled={busy}
                  onClick={() => assist(suggested[f.metric] + " by " + f.by)}
                >
                  Explore with assistant
                </button>
              )}
            </div>
          </>
        ) : (
          <p>
            <ScanLine size={16} />{" "}
            {busy
              ? "Checking eligible observations…"
              : rows.length
                ? "No comparable complete period available. Review the released table below."
                : "No released comparison. Check the selected period, study, permissions and sample coverage."}
          </p>
        )}
      </section>
    </>
  );
}
