import { useState } from "react";
import { Building2, Activity, Globe2, Sparkles, Lightbulb } from "lucide-react";
import { metrics, type Cell, type Filters } from "@/lib/intelligence/catalog";
import s from "./Studio.module.css";

export type Breakdown = Record<"month" | "industry" | "country", Cell[]> & {
  failed: string[];
};
const fmt = (n: number) => n.toLocaleString("en-US");
const month = (label: string) =>
  new Date(label + "-01").toLocaleDateString("en-GB", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  });
const tiles = [
  ["Classified participants", "Verified businesses", Building2],
  ["Active participants", "Active businesses", Activity],
  ["AI adopters", "AI adopters", Sparkles],
  ["Countries", "Countries represented", Globe2],
] as const;

function Trend({ rows, filters }: { rows: Cell[]; filters: Filters }) {
  const [hover, set] = useState<string>();
  const dates: string[] = [];
  for (
    let d = new Date(filters.from + "-01");
    d <= new Date(filters.to + "-01");
    d.setUTCMonth(d.getUTCMonth() + 1)
  )
    dates.push(d.toISOString().slice(0, 7));
  const high = Math.max(1, ...rows.map((x) => x.value));
  const step = Math.pow(10, Math.floor(Math.log10(high)) - 1);
  const max = Math.ceil(high / (4 * step)) * 4 * step;
  const point = (r: Cell) => ({
    x:
      56 +
      640 *
        (dates.length === 1
          ? 0.5
          : dates.indexOf(r.label) / (dates.length - 1)),
    y: 218 - (196 * r.value) / max,
    ...r,
  });
  const dots = rows.map(point);
  const selected = dots.find((x) => x.label === hover) ?? dots.at(-1);
  const lines: (typeof dots)[] = [];
  for (const d of dots) {
    const last = lines.at(-1)?.at(-1);
    if (!last || dates.indexOf(d.label) !== dates.indexOf(last.label) + 1)
      lines.push([]);
    lines.at(-1)!.push(d);
  }
  return (
    <div className={s.trend}>
      <div className={s.heading}>
        <h2>Historical trend</h2>
        {selected && (
          <span>
            {month(selected.label)} · <b>{fmt(selected.value)}</b> · n=
            {fmt(selected.sample)}
          </span>
        )}
      </div>
      <p>{metrics[filters.metric].split(" · ")[0]} by month</p>
      {!dots.length ? (
        <p>No eligible monthly results</p>
      ) : (
        <svg
          viewBox="0 0 738 251"
          width="100%"
          aria-label="Monthly values. Focus each point for its sample."
          onMouseLeave={() => set(undefined)}
        >
          <defs>
            <linearGradient id="swTrend" x2="0" y2="1">
              <stop stopColor="#2262dc" stopOpacity=".19" />
              <stop offset="100%" stopColor="#2262dc" stopOpacity=".01" />
            </linearGradient>
          </defs>
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={i}>
              <path
                d={`M56 ${218 - i * 49}H696`}
                stroke="#e6ecf5"
                strokeDasharray="4 4"
              />
              <text x="46" y={222 - i * 49} textAnchor="end">
                {fmt((max * i) / 4)}
              </text>
            </g>
          ))}
          {dates.map((d, i) => (
            <text
              key={d}
              x={point({ label: d, value: 0 } as Cell).x}
              y={243}
              textAnchor="middle"
            >
              {month(d).slice(0, 3)}
            </text>
          ))}
          {lines.map((line) => {
            const path = line.map((d) => d.x + "," + d.y).join(" ");
            return (
              <g key={line[0].label}>
                <polygon
                  points={
                    line[0].x + ",218 " + path + " " + line.at(-1)!.x + ",218"
                  }
                  fill="url(#swTrend)"
                />
                <polyline
                  points={path}
                  fill="none"
                  stroke="#2262dc"
                  strokeWidth="3.5"
                  strokeLinejoin="round"
                />
              </g>
            );
          })}
          {dots.map((d) => (
            <g
              key={d.label}
              tabIndex={0}
              onFocus={() => set(d.label)}
              onMouseEnter={() => set(d.label)}
              onClick={() => set(d.label)}
              aria-label={
                month(d.label) + " " + d.value + " sample " + d.sample
              }
            >
              {d === selected && (
                <path
                  d={`M${d.x} 22V218`}
                  stroke="#8ab5fc"
                  strokeDasharray="4 4"
                />
              )}
              <circle
                cx={d.x}
                cy={d.y}
                r={d === selected ? 6 : 3.5}
                fill="#2262dc"
                stroke="white"
                strokeWidth="2"
              />
              <rect
                x={d.x - 23}
                y="0"
                width="46"
                height="220"
                fill="transparent"
              />
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}
export default function Overview({
  drill,
  cards,
  series,
  filters,
  focus,
}: {
  drill: (key: string) => void;
  cards: { label: string; value: number; n: number }[];
  series: Breakdown;
  filters: Filters;
  focus: (key: "industry" | "country", label: string) => void;
}) {
  const sorted = (k: "country" | "industry") =>
    [...series[k]].sort((a, b) => b.value - a.value);
  const lead = sorted("industry")[0],
    peak = [...series.month].sort((a, b) => b.value - a.value)[0];
  const metric = metrics[filters.metric].split(" · ")[0];
  return (
    <>
      <div className={s.tiles}>
        {tiles.map(([key, label, Icon]) => {
          const c = cards.find((x) => x.label === key);
          return (
            <button
              className={s.tile}
              key={key}
              onClick={() => drill(key)}
              title={
                key === "Countries"
                  ? "Explore active businesses by country"
                  : key === "Classified participants"
                    ? "Explore enrolments by month"
                    : key + " · Explore monthly activity"
              }
            >
              <Icon size={18} />
              {label}
              <strong>{c ? fmt(c.value) : "—"}</strong>
              <small>
                {c ? "n = " + fmt(c.n) : "Unavailable for this cohort"}
              </small>
            </button>
          );
        })}
      </div>
      <div className={s.dashboard}>
        <section className={s.box}>
          {series.failed.includes("month") ? (
            <>
              <h2>Historical trend</h2>
              <p>Monthly results failed to load. Run analysis to retry.</p>
            </>
          ) : (
            <Trend rows={series.month} filters={filters} />
          )}
        </section>
        <section className={s.box}>
          <h2>
            <Lightbulb size={19} /> Research findings
          </h2>
          {lead && (
            <p>
              <span className={s.kicker}>Industry leader</span>
              <b>{lead.label}</b> ranks first among displayed industries for{" "}
              {metric.toLowerCase()} at <b>{fmt(lead.value)}</b> (n=
              {fmt(lead.sample)}).
            </p>
          )}
          {peak && (
            <p>
              <span className={s.kicker}>Monthly peak</span>The highest reported
              monthly value was <b>{fmt(peak.value)}</b> in {month(peak.label)}{" "}
              (n={fmt(peak.sample)}).
            </p>
          )}
          <small>
            Verified panel only. Groups can change over time. The current month
            may be incomplete.
          </small>
        </section>
        {(["industry", "country"] as const).map((k) => {
          const items = sorted(k);
          return (
            <section key={k} className={s.box}>
              <h2>
                {k === "industry"
                  ? "Industry comparison"
                  : "Geographical distribution"}
              </h2>
              <p>{metric} · select a group to filter</p>
              {items.length === 0 && (
                <small>
                  {series.failed.includes(k)
                    ? "Results failed to load. Run analysis to retry."
                    : "No qualifying groups"}
                </small>
              )}
              {items.map((d) => (
                <button
                  type="button"
                  className={s.rank}
                  key={d.label}
                  onClick={() => focus(k, d.label)}
                  title={"n = " + d.sample}
                >
                  <span>{d.label}</span>
                  <i>
                    <i
                      style={{
                        width: (100 * d.value) / (items[0].value || 1) + "%",
                      }}
                    />
                  </i>
                  <b>{fmt(d.value)}</b>
                </button>
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}
