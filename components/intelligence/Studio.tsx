"use client";
import { useState, useEffect, useRef } from "react";
import {
  Toolbar,
  Findings,
  Statistics,
  OverviewSignals,
} from "./ResearchTools";
import Questions from "./Questions";
import SocialDesk from "./SocialDesk";
import { programmes, lenses } from "@/lib/intelligence/social";
import { socialMetrics } from "@/lib/intelligence/catalog";
import SurveyResults from "./SurveyResults";
import Overview, { type Breakdown } from "./Overview";
import {
  ChartNoAxesCombined,
  FileSpreadsheet,
  FileImage,
  FileText,
  LockKeyhole,
  LayoutGrid,
  Building2,
  Factory,
  Share2,
  Users,
  Workflow,
  Radar,
  ClipboardList,
  Sparkles,
  Files,
  Download,
  ShieldCheck,
  Settings,
  ArrowLeft,
  SlidersHorizontal,
} from "lucide-react";
import {
  metrics,
  sections,
  summary,
  caveat,
  exclusions,
  dimensions,
  defaults,
  type Filters,
  type Cell,
  type Capability,
} from "@/lib/intelligence/catalog";
import { industries, countries, cityKey } from "@/lib/intelligence/profile";
import {
  topics,
  options,
  kinds,
  type Survey,
  type Question,
} from "@/lib/intelligence/pulse";
import type { Report } from "@/lib/intelligence/render";
import { groups, measures, finding } from "@/lib/intelligence/findings";
import { connectors, type Health } from "@/lib/intelligence/sources";
import s from "./Studio.module.css";

type Item = {
  id: string;
  actor: string;
  expires?: string;
  config: Report & {
    format: string;
    chart: string;
    cost: number | null;
    tokens: number;
  };
  kind: string;
  status: string;
  created: string;
};
const icons = [
  LayoutGrid,
  Building2,
  Factory,
  Share2,
  Users,
  Workflow,
  Radar,
  ClipboardList,
  Sparkles,
  Files,
  Download,
  ShieldCheck,
  Settings,
];
function initialPeriod() {
  const now = new Date();
  return {
    ...defaults(now),
    from: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1))
      .toISOString()
      .slice(0, 7),
  };
}
type State = {
  synthetic?: boolean;
  documents: Item[];
  businesses: {
    id: string;
    name: string;
    country: string;
    industry: string;
    city: string;
    verified: boolean;
    participating: boolean;
  }[];
  policies: { source: string; enabled: boolean; expires: string }[];
  audit: { action: string; actor: string; created: string }[];
  surveys: (Survey & {
    commercial: boolean;
    rate?: { percent: number; responses: number; eligible: number };
  })[];
};
const charts = ["bar", "line", "area", "donut", "heatmap", "scatter"];
const template = {
  title: "Showwork research brief",
  description: "",
  commentary: "",
  blocks: ["Highlights", "Chart", "Comparison table", "Commentary"],
};
const endpoint = "/api/admin/intelligence";
async function api(action: string, args: object = {}) {
  const r = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...args }),
    cache: "no-store",
  });
  if (r.status === 401) window.location.reload();
  if (!r.ok)
    throw Error(
      (await r.json().catch(() => null))?.error ||
        "Action unavailable for this role.",
    );
  return ["download", "release"].includes(action) ? r.blob() : r.json();
}
function Choices({ items }: { items: Record<string, string> }) {
  // ICU region names vary across server and browser versions.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return (
    <>
      {Object.entries(items)
        .sort((a, b) => a[1].localeCompare(b[1]))
        .map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
    </>
  );
}
function Geography({
  rows,
  focus,
}: {
  rows: Cell[];
  focus: (x: Cell) => void;
}) {
  const [outlines, set] = useState<Record<string, string>>({});
  useEffect(() => {
    fetch("/showwork-geography.json")
      .then((r) => r.json())
      .then(set)
      .catch(() => set({}));
  }, []);
  const max = Math.max(1, ...rows.map((x) => x.value));
  return (
    <figure>
      <svg width="100%" viewBox="0 0 720 360" aria-label="Country comparison">
        {Object.entries(outlines).map(([code, d]) => {
          const r = rows.find((x) => x.label === countries[code]);
          return (
            <path
              key={code}
              d={d}
              fill={r ? "#2262DC" : "#e3eaf3"}
              fillOpacity={r?.value ? 0.22 + (0.78 * r.value) / max : 1}
              stroke="white"
              strokeWidth={0.45}
              onClick={() => r && focus(r)}
            >
              <title>
                {r
                  ? r.label + " · " + r.value + " · n=" + r.sample
                  : "No eligible result"}
              </title>
            </path>
          );
        })}
      </svg>
      <small>
        Country outlines adapted from Natural Earth. Darker blue represents
        larger values. Small territories may only appear in the table.
      </small>
    </figure>
  );
}
function Plot({
  rows,
  chart,
  focus,
}: {
  rows: Cell[];
  chart: string;
  focus: (x: Cell) => void;
}) {
  const max = Math.max(...rows.map((r) => r.value), 1),
    total = rows.reduce((a, b) => a + b.value, 0);
  const lo = Math.min(...rows.map((r) => r.sample)),
    hi = Math.max(...rows.map((r) => r.sample));
  const scatter = chart === "scatter" && hi > lo;
  const points = rows.map((r, i) => [
    40 +
      680 *
        (scatter
          ? (r.sample - lo) / (hi - lo)
          : i / Math.max(1, rows.length - 1)),
    195 - (165 * r.value) / max,
  ]);
  const tip = (x: Cell) => x.label + " · " + x.value + " · n=" + x.sample;
  if (chart === "columns")
    return (
      <div className={s.columns}>
        {rows.map((r) => (
          <button
            title={tip(r)}
            aria-label={tip(r)}
            key={r.label}
            onClick={() => focus(r)}
          >
            <b>{r.value.toLocaleString()}</b>
            <i style={{ height: (150 * r.value) / max }} />
            <span>{r.label}</span>
          </button>
        ))}
      </div>
    );
  if (chart === "map") return <Geography rows={rows} focus={focus} />;
  if (chart === "stacked" && total > 0)
    return (
      <div>
        <div className="flex h-10 overflow-hidden rounded-lg">
          {rows.map((x, i) => (
            <button
              key={x.label}
              title={tip(x)}
              onClick={() => focus(x)}
              style={{
                padding: 0,
                border: 0,
                borderRadius: 0,
                width: (100 * x.value) / total + "%",
                background: "hsl(" + (210 + i * 53) + ",65%,48%)",
              }}
              aria-label={tip(x)}
            />
          ))}
        </div>
        {rows.map((x) => (
          <small key={x.label}>{tip(x)}</small>
        ))}
      </div>
    );
  if (chart === "bar" || chart === "heatmap")
    return (
      <div className={chart === "heatmap" ? s.grid : ""}>
        {rows.map((x) => (
          <button
            title={tip(x)}
            className={chart === "bar" ? s.bar : ""}
            key={x.label}
            onClick={() => focus(x)}
            style={
              chart === "heatmap"
                ? {
                    background: `rgba(34,98,220,${0.08 + (0.32 * x.value) / max})`,
                  }
                : undefined
            }
          >
            {x.label}
            <span style={{ width: (x.value / max) * 100 + "%" }} /> {x.value}
          </button>
        ))}
      </div>
    );
  if ((chart === "donut" || chart === "pie") && total) {
    let offset = 0;
    return (
      <div className={s.row}>
        <svg width="200" viewBox="0 0 120 120">
          {rows.map((x, i) => {
            const len = (100 * x.value) / total;
            offset += len;
            return (
              <circle
                key={x.label}
                cx="60"
                cy="60"
                r={chart === "pie" ? 27 : 45}
                pathLength="100"
                fill="none"
                strokeWidth={chart === "pie" ? 54 : 18}
                stroke={`hsl(${210 + i * 53},65%,48%)`}
                strokeDasharray={len + " " + (100 - len)}
                strokeDashoffset={len - offset}
                onClick={() => focus(x)}
              >
                <title>{tip(x)}</title>
              </circle>
            );
          })}
        </svg>
        <div>
          {rows.map((x) => (
            <small key={x.label}>
              {x.label} · {((100 * x.value) / total).toFixed(1)}% of plotted
              values
            </small>
          ))}
        </div>
      </div>
    );
  }
  return (
    <svg viewBox="0 0 760 230" width="100%">
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <g key={f}>
          <line
            x1={30}
            x2={730}
            y1={195 - f * 165}
            y2={195 - f * 165}
            stroke="#e5e7eb"
          />
          <text fontSize={10} y={190 - f * 165}>
            {Number((max * f).toFixed(2)).toLocaleString()}
          </text>
        </g>
      ))}
      <path d="M30 10V195H730" fill="none" stroke="#dce4ef" />
      {chart !== "scatter" && (
        <polyline
          points={points.join(" ")}
          fill="none"
          stroke="#2262dc"
          strokeWidth="3"
        />
      )}
      {chart === "area" && (
        <polygon
          points={"40,195 " + points.join(" ") + " 720,195"}
          fill="#2262dc22"
        />
      )}
      {scatter && (
        <text textAnchor="middle" x={380} y={218} fontSize={12}>
          Sample size · {lo.toLocaleString()} – {hi.toLocaleString()}
        </text>
      )}
      {points.map(([x, y], i) => (
        <g
          key={i}
          tabIndex={0}
          role="button"
          aria-label={tip(rows[i])}
          className={s.dot}
          onKeyDown={(e) => {
            if (e.key === "Enter") focus(rows[i]);
          }}
        >
          <path
            d={"M" + x + " 16V195"}
            stroke="#667085"
            strokeDasharray="3 4"
          />
          <circle
            cx={x}
            cy={y}
            r="6"
            fill="#2262dc"
            onClick={() => focus(rows[i])}
          >
            <title>{tip(rows[i])}</title>
          </circle>
          {!scatter && i % Math.ceil(rows.length / 6) === 0 && (
            <text textAnchor="middle" x={x} y="218" fontSize="11">
              {rows[i].label.slice(0, 10)}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}
function Pulse({ run }: { run: (a: string, args: object) => void }) {
  const [programme, pick] = useState(-1);
  const preset = programmes[programme];
  const day = (n: number) =>
    new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const newQ: Question = { type: "Yes or no", title: "", options: [] };
  const [qs, set] = useState([newQ]);
  const preview = useRef<HTMLDialogElement>(null);
  return (
    <>
      <form
        className={s.panel}
        onSubmit={(e) => {
          e.preventDefault();
          const d = Object.fromEntries(new FormData(e.currentTarget));
          run("create", {
            survey: {
              title: d.title,
              questions: qs,
              starts: d.starts,
              ends: d.ends,
              target: {
                audience: d.audience,
                topic: d.topic,
                limit: Number(d.cap),
                repeat: Number(d.repeat),
                industry: d.industry,
                country: d.country,
                city: d.city,
              },
            },
          });
        }}
      >
        <h2>Showwork Pulse</h2>
        <p>
          Voluntary research for businesses or the public. Keep questions free
          of personal or confidential information.
        </p>
        <label>
          Research programme
          <select
            value={programme}
            onChange={(e) => {
              const index = Number(e.target.value);
              if (
                (qs.some((x) => x.title) ||
                  new FormData(e.target.form!).get("title")) &&
                !window.confirm(
                  "Replace the current survey draft with this research programme?",
                )
              )
                return;
              pick(index);
              if (index < 0) {
                set([newQ]);
                return;
              }
              const [, , , , title, ...options] = programmes[index];
              set([{ type: "Single choice", title, options, required: true }]);
            }}
          >
            <option value={-1}>Custom study</option>
            {programmes.map(([name, , , repeat], i) => (
              <option key={name} value={i}>
                {name} · {repeat ? "every " + repeat + " days" : "one wave"}
              </option>
            ))}
          </select>
        </label>
        {preset && (
          <p>
            Review wording, recruitment and timing before publishing. A
            recurring wave requires the collection worker and an active policy.
          </p>
        )}
        <div key={programme} className={s.grid}>
          <label>
            Participants
            <select name="audience" defaultValue={preset?.[1]}>
              <option value="business">Workspace owners</option>
              <option value="public">Public · anonymous</option>
            </select>
          </label>
          <label>
            Study type
            <select name="topic" defaultValue={preset?.[2]}>
              {topics.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Response limit
            <input
              type="number"
              min={1}
              max={100000}
              defaultValue={1000}
              required
              name="cap"
            />
          </label>
          <label>
            Repeat
            <select name="repeat" defaultValue={preset?.[3]}>
              <option value="0">Once</option>
              {[7, 30, 90].map((d) => (
                <option key={d} value={d}>
                  Every {d} days
                </option>
              ))}
            </select>
          </label>
          <label>
            Survey title
            <input required name="title" defaultValue={preset?.[0]} />
          </label>
          <label>
            From
            <input
              type="date"
              required
              name="starts"
              defaultValue={preset ? day(0) : undefined}
            />
          </label>
          <label>
            Through
            <input
              type="date"
              required
              name="ends"
              defaultValue={preset ? day(13) : undefined}
            />
          </label>
          <label>
            Industry
            <select name="industry">
              <option value="">All</option>
              <Choices items={industries} />
            </select>
          </label>
          <label>
            Country
            <select name="country">
              <option value="">All</option>
              <Choices items={countries} />
            </select>
          </label>
          <label>
            City
            <input name="city" />
          </label>
        </div>
        {qs.map((q, i) => {
          const update = (v: Partial<Question>) =>
            set(qs.map((x, j) => (j === i ? { ...x, ...v } : x)));
          return (
            <div className={s.grid} key={programme + "-" + i}>
              <label>
                Question {i + 1}
                <input
                  required
                  value={q.title}
                  onChange={(e) => update({ title: e.target.value })}
                />
              </label>
              <label>
                Type
                <select
                  value={q.type}
                  onChange={(e) =>
                    update({ type: e.target.value as Question["type"] })
                  }
                >
                  {kinds.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label>
                Answer
                <select
                  value={
                    (q.required ?? q.type !== "Optional text")
                      ? "required"
                      : "optional"
                  }
                  onChange={(e) =>
                    update({ required: e.target.value === "required" })
                  }
                >
                  <option value="required">Required</option>
                  <option value="optional">Optional</option>
                </select>
              </label>
              {i > 0 && (
                <label>
                  Display when
                  <select
                    value={q.when ? JSON.stringify(q.when) : ""}
                    onChange={(e) =>
                      update({
                        when: e.target.value
                          ? JSON.parse(e.target.value)
                          : undefined,
                      })
                    }
                  >
                    <option value="">Always</option>
                    {qs.slice(0, i).flatMap((prev, index) =>
                      options(prev).map((choice, n) => (
                        <option
                          key={index + "-" + n}
                          value={JSON.stringify({ index, choice })}
                        >
                          Q{index + 1} · {choice}
                        </option>
                      )),
                    )}
                  </select>
                </label>
              )}
              {kinds.indexOf(q.type) < 3 && (
                <label>
                  Choices or ranges, comma separated
                  <input
                    defaultValue={q.options.join(", ")}
                    required
                    onChange={(e) =>
                      update({
                        options: e.target.value.split(",").map((v) => v.trim()),
                      })
                    }
                  />
                </label>
              )}
            </div>
          );
        })}
        <div className={s.row}>
          <button type="button" onClick={() => set([...qs, newQ])}>
            Add question
          </button>
          <button type="button" onClick={() => preview.current?.showModal()}>
            Preview survey
          </button>
          {qs.length > 1 && (
            <button type="button" onClick={() => set(qs.slice(0, -1))}>
              Remove last question
            </button>
          )}
          <button className={s.primary}>Save survey</button>
        </div>
      </form>
      <dialog className={s.dialog} ref={preview} aria-label="Survey preview">
        <div>
          <h2>Survey preview</h2>
          <form onSubmit={(e) => e.preventDefault()}>
            <Questions key={JSON.stringify(qs)} questions={qs} />
          </form>
          <button onClick={() => preview.current?.close()}>
            Return to editor
          </button>
        </div>
      </dialog>
    </>
  );
}
export default function Studio({
  roles,
  profile = "Administrator",
}: {
  roles: Capability[];
  profile?: string;
}) {
  const [answered, answer] = useState(""),
    [collapsed, collapse] = useState(false),
    [record, find] = useState(""),
    [lookup, search] = useState(""),
    [history, remember] = useState<string[]>([]),
    [signals, setSignals] = useState<
      { label: string; data: Cell[]; page: number; failed?: boolean }[]
    >([]);
  const allowedPage = (i: number) =>
    (i !== 8 || has("assistant")) &&
    (i !== 9 || has("reports")) &&
    (i !== 10 || has("export") || has("approve")) &&
    (i !== 11 || has("governance")) &&
    (i !== 12 || has("settings"));

  const [series, setSeries] = useState<Breakdown>();
  const [expanded, expand] = useState(false);
  const [health, status] = useState<Health[]>([]);
  const [review, inspect] = useState<{ id: string; rows: Cell[] }>();
  const [page, go] = useState(0),
    [data, load] = useState<State>({
      documents: [],
      businesses: [],
      policies: [],
      surveys: [],
      audit: [],
    }),
    [filters, change] = useState(initialPeriod),
    [rows, show] = useState<Cell[]>([]),
    [cards, kpis] = useState<{ label: string; value: number; n: number }[]>([]),
    [chart, style] = useState("bar"),
    [draft, edit] = useState(template),
    [busy, wait] = useState(false),
    [msg, notice] = useState(""),
    [question, ask] = useState(""),
    [index, paginate] = useState(0);
  const version = useRef(0),
    highlights = useRef<HTMLDivElement>(null);
  const has = (c: Capability) => roles.includes(c);
  const analytical = [0, 1, 2, 3, 4, 5, 6, 8, 9].includes(page);
  const update = (v: Partial<Filters>) => {
    answer("");
    version.current++;
    setSeries(undefined);
    setSignals([]);
    change({ ...filters, ...v });
    show([]);
    kpis([]);
    notice("");
  };
  const dashboard = async (
    f: Filters,
    result: { rows: Cell[]; overview: typeof cards },
    key: number,
  ) => {
    if (
      !["pulse", "consumer", ...socialMetrics].includes(f.metric) &&
      result.overview.length + result.rows.length > 0
    ) {
      const parts: Breakdown = {
        industry: [],
        month: [],
        country: [],
        failed: [],
      };
      // Bound concurrency on large panels and distinguish a failed request from suppression.
      for (const by of ["industry", "month", "country"] as const) {
        if (version.current !== key) return;
        try {
          const records: Cell[] =
            by === f.by
              ? result.rows
              : (
                  await api("query", {
                    filters: { ...f, by, compare: false, additional: [] },
                  })
                ).rows;
          parts[by] = records.filter((x) => x.metric === f.metric);
        } catch {
          parts.failed.push(by);
        }
      }
      if (version.current !== key) return;
      if (parts.failed.length)
        notice(
          "Some breakdowns could not load. Run analysis again to refresh.",
        );
      setSeries(parts);
    } else setSeries(undefined);
    show(result.rows);
    kpis(result.overview);
  };
  const run = async (action: string, args: object = {}, target = page) => {
    if (action === "query" || action === "ask") answer("");
    if (action === "ask") {
      show([]);
      kpis([]);
    }
    const key = ++version.current;
    wait(true);
    notice("");
    try {
      const result = await api(action, {
        filters: { ...filters, city: filters.city.map(cityKey) },
        overview: [0, 1, 2].includes(target),
        report: draft,
        ...args,
      });
      if (version.current !== key) return;
      if (action === "health") {
        status(result.sources);
        return;
      }
      if (action === "inspect") {
        inspect({ id: (args as { id: string }).id, rows: result.rows });
        return;
      }
      if (action === "load") {
        load(result);
        if (page === 0) {
          const initial = await api("query", { filters, overview: true });
          if (key === version.current) await dashboard(filters, initial, key);
        }
        style(
          result.documents.find((x: Item) => x.kind === "settings")?.config
            .chart || "bar",
        );
      } else if (action === "query" || action === "ask") {
        if (target === 0 && action === "query") {
          await dashboard(
            (args as { filters?: Filters }).filters || {
              ...filters,
              city: filters.city.map(cityKey),
            },
            result,
            key,
          );
        } else {
          show(result.rows);
          kpis(result.overview || []);
        }
        if (result.ai) {
          answer(question);
          remember((prev) =>
            [question, ...prev.filter((x) => x !== question)].slice(0, 10),
          );
          change(result.ai.filters);
          notice(
            result.ai.engine +
              " · " +
              result.ai.tokens +
              " tokens · " +
              (result.ai.cost === null
                ? "cost unavailable"
                : "$" + result.ai.cost),
          );
        } else if (!result.rows.length)
          notice(
            "No releasable results. At least 30 verified contributors and an active data policy are required.",
          );
      } else {
        if (["download", "release"].includes(action)) {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(result);
          a.download =
            "Showwork-" +
            (args as { id: string }).id +
            "." +
            (args as { format: string }).format.toLowerCase();
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        }
        if (action === "queue") {
          go(10);
          kpis([]);
        }
        load(await api("load", { page: index }));
        notice("Saved.");
      }
    } catch (e) {
      if (action === "health") {
        notice("Unable to refresh connected services.");
        return;
      }
      setSeries(undefined);
      notice(e instanceof Error ? e.message : "Request failed.");
      show([]);
      kpis([]);
    } finally {
      wait(false);
    }
  };
  useEffect(() => {
    void run("load", { page: index });
  }, [index]);
  const [lens, setLens] = useState(0);
  function chooseLens(i: number, metric = lenses[i].keys[0], id?: string) {
    setLens(i);
    const studies = data.surveys.filter(
      (x) =>
        x.published &&
        (x.target.audience === "public") === (metric === "consumer"),
    );
    const topic =
      i === 3
        ? /barrier|purchase intention|price sensitivity/i
        : /discovery|trust|preferences/i;
    const survey = ["pulse", "consumer"].includes(metric)
      ? (id ??
        (
          studies.find((x) =>
            i === 3
              ? /checkout barriers/i.test(x.title)
              : /discovery/i.test(x.title),
          ) ??
          studies.find((x) => topic.test(x.title)) ??
          studies[0]
        )?.id ??
        "")
      : "";
    const next: Filters = {
      ...filters,
      city: filters.city.map(cityKey),
      metric,
      survey,
      additional: [],
      compare: false,
      by:
        i === 6
          ? "month"
          : survey && metric === "consumer"
            ? "country"
            : "industry",
    };
    update(next);
    if (!survey && ["pulse", "consumer"].includes(metric)) return;
    void run("query", { filters: next, overview: false }, 3);
  }
  const navigate = (i: number) => {
    go(i);
    find("");
    expand(false);
    search("");
    window.scrollTo(0, 0);
    if (i <= 2) {
      const next =
        i === 0
          ? {
              ...initialPeriod(),
              from: filters.from,
              to: filters.to,
              country: filters.country,
              industry: filters.industry,
              city: filters.city,
            }
          : {
              ...filters,
              city: filters.city.map(cityKey),
              ...(["pulse", "consumer", ...socialMetrics].includes(
                filters.metric,
              )
                ? { metric: "active", additional: [] }
                : {}),
            };
      update(next);
      expand(false);
      void run("query", { filters: next, overview: true }, i);
      return;
    }
    if (i === 3) {
      chooseLens(0);
      return;
    }
    if (i === 4) {
      const published = data.surveys.filter((s) => s.published);
      const study =
        published.find(
          (x) =>
            x.target.audience === "public" &&
            x.target.topic === "Purchase intention",
        ) ??
        published.find((x) => x.target.audience === "public") ??
        published.find((x) => /consumer|customer preference/i.test(x.title)) ??
        published[0];
      const next = {
        ...filters,
        additional: [],
        compare: false,
        by: "industry" as const,
        metric:
          study?.target.audience === "public"
            ? "consumer"
            : study || i === 4
              ? "pulse"
              : "content",
        survey: study?.id ?? "",
      };
      update(next);
      expand(!study && i === 4);
      if (study) void run("query", { filters: next, overview: false }, i);
      return;
    }
    if (i === 5 || i === 6) {
      const next: Filters = {
        ...filters,
        by: i === 6 ? "country" : "industry",
        metric: i === 5 ? "approval" : "active",
        compare: i === 6,
        additional: i === 5 ? [] : ["ai", "content", "approval"],
      };
      update(next);
      const requested = version.current;
      window.setTimeout(() => {
        if (requested === version.current)
          void run("query", { filters: next }, i);
      }, 300);
      return;
    }
    update({});
  };
  const apply = (r: Report) => {
    update(r.filters);
    edit(r);
  };
  const docs = data.documents;
  const selected = measures(filters).some(
    (m) => m === "pulse" || m === "consumer",
  );
  const chartChoices = (metric: string) => [
    ...charts.filter(
      (c) =>
        !["line", "area", "donut"].includes(c) ||
        (["line", "area"].includes(c) &&
          ![...socialMetrics, "consumer", "pulse"].includes(metric)) ||
        (["active", "ai", "joined"].includes(metric) && filters.by !== "month"),
    ),
    ...(["active", "ai", "joined"].includes(metric) && filters.by !== "month"
      ? ["pie", "stacked"]
      : []),
    ...(filters.by === "country" && !selected ? ["map"] : []),
  ];
  const compact = page <= 6;
  const execute = (next: Filters) => {
    update(next);
    void run("query", { filters: next });
  };
  useEffect(() => {
    if (page !== 0 || !series) return;
    let live = true;
    const survey = data.surveys.find(
      (x) => x.published && x.target.audience === "public",
    );
    const requests = [
      {
        page: 3,
        label: "Highest mean followers",
        metric: "followers",
        survey: "",
      },
      {
        page: 4,
        label: "Most selected public response",
        metric: "consumer",
        survey: survey?.id || "",
      },
    ];
    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting || !live) return;
      observer.disconnect();
      const responses: typeof signals = [];
      for (const r of requests) {
        if (!live) return;
        const f = {
          ...filters,
          by: "industry",
          compare: false,
          additional: [],
          survey: r.survey,
          metric: r.metric,
        };
        try {
          const data: Cell[] =
            r.page === 4 && !r.survey
              ? []
              : (await api("query", { filters: f })).rows;
          responses.push({ ...r, data });
        } catch {
          responses.push({ ...r, data: [], failed: true });
        }
        if (live) setSignals([...responses]);
      }
    });
    if (highlights.current) observer.observe(highlights.current);
    return () => {
      observer.disconnect();
      live = false;
    };
  }, [page, series, filters, data.surveys]);
  const modes: Record<number, string[]> = {
    1: ["active", "joined", "ai"],
    2: ["active", "benchmark", "content"],
    3: [],
    4: ["consumer", "purchases"],
    5: ["approval", "revision", "late", "project", "ai"],
    6: ["active", "content", "benchmark"],
  };

  const study = data.surveys.find((x) => x.id === filters.survey);
  const audiencePage = page === 3 || page === 4;
  const prompt = page === 8 || page === 9;
  const preview =
    page === 9
      ? draft.blocks
      : [2, 3, 5].includes(page)
        ? ["Chart", "Highlights", "Comparison table"]
        : template.blocks.slice(0, 3);
  return (
    <div
      className={s.app}
      data-collapsed={collapsed}
      data-page={page}
      aria-busy={busy}
    >
      <aside className={s.sidebar}>
        <header>
          <ChartNoAxesCombined />
          <div>
            Showwork <small>Intelligence</small>
          </div>
        </header>
        <nav aria-label="Intelligence" className={s.nav}>
          {sections.map((label, i) => {
            const Icon = icons[i];
            const allowed = allowedPage(i);
            return (
              <div key={label}>
                {[0, 7, 11].includes(i) && (
                  <div className={s.group}>
                    {i === 0
                      ? "Intelligence"
                      : i === 7
                        ? "Research tools"
                        : "Administration"}
                  </div>
                )}
                <button
                  key={label}
                  aria-label={label}
                  title={
                    allowed
                      ? label
                      : "Requires additional administrator permission"
                  }
                  disabled={busy || !allowed}
                  aria-current={i === page ? "page" : undefined}
                  onClick={() => navigate(i)}
                >
                  <Icon size={17} />
                  <span>{label}</span>
                  {!allowed && <LockKeyhole size={13} />}
                </button>
              </div>
            );
          })}
        </nav>
        <a
          href="/admin"
          aria-label="Back to admin"
          title="Back to admin"
          className={s.back}
        >
          <ArrowLeft size={16} />
          <span>Back to admin</span>
        </a>
      </aside>
      <main className={s.main}>
        <Toolbar
          page={page}
          profile={profile}
          synthetic={data.synthetic}
          filters={analytical ? filters : undefined}
          apply={execute}
          navigate={navigate}
          allowed={allowedPage}
          busy={busy}
          collapsed={collapsed}
          collapse={() => collapse(!collapsed)}
          alerts={[
            ...docs
              .filter(
                (d) =>
                  ["internal", "commercial"].includes(d.kind) &&
                  ["pending", "failed"].includes(d.status),
              )
              .map((d) => d.config.title + " · " + d.status),
            ...health
              .filter((x) => x.missing.length)
              .map((x) => x.platform + " · Check permissions"),
          ]}
          labels={[
            ...docs
              .filter(
                (d) =>
                  ["draft", "template", "preset"].includes(d.kind) &&
                  d.config.title,
              )
              .map((d) => ({
                name: d.config.title,
                open: () => {
                  go(d.kind === "preset" || !has("reports") ? 1 : 9);
                  apply(d.config);
                  expand(true);
                },
              })),
            ...data.surveys.map((x) => ({
              name: x.title,
              open: () => {
                navigate(7);
                find(x.title);
              },
            })),
          ]}
        />
        <div className={s.heading}>
          <h1>{sections[page]}</h1>
          {compact && (
            <div className={s.tools}>
              <button
                aria-expanded={expanded}
                onClick={() => expand(!expanded)}
              >
                <SlidersHorizontal size={15} /> Research filters
              </button>
              <button
                className={s.primary}
                disabled={busy || (selected && !filters.survey)}
                onClick={() => run("query")}
              >
                Run analysis
              </button>
            </div>
          )}
        </div>
        {busy && (
          <div className={s.skeleton} role="status">
            Processing…
          </div>
        )}
        {msg && (
          <div className={s.note} role="status">
            {msg}
          </div>
        )}
        {compact && (
          <p>
            {filters.from} — {filters.to} ·{" "}
            {metrics[filters.metric].split(" · ")[0]} ·{" "}
            {[
              ...filters.industry.map((v) => industries[v]),
              ...filters.country.map((v) => countries[v]),
              ...filters.city,
            ].join(", ") || "All markets"}
          </p>
        )}
        {compact && (
          <div className={s.switches}>
            {(modes[page] || [])
              .filter((k) => metrics[k])
              .map((k) => (
                <button
                  disabled={busy}
                  aria-pressed={filters.metric === k}
                  key={k}
                  onClick={() => {
                    const survey =
                      k === "consumer"
                        ? data.surveys.find(
                            (x) =>
                              x.published && x.target.audience === "public",
                          )?.id || ""
                        : "";
                    if (k === "consumer" && !survey) {
                      expand(true);
                      update({ metric: k, survey });
                      return;
                    }
                    execute({ ...filters, metric: k, additional: [], survey });
                  }}
                >
                  {metrics[k].split(" · ")[0]}
                </button>
              ))}
            {(["industry", "country", "city"] as const).flatMap((k) =>
              filters[k].map((v) => (
                <button
                  key={k + v}
                  onClick={() =>
                    execute({
                      ...filters,
                      [k]: filters[k].filter((x) => x !== v),
                    })
                  }
                >
                  {k === "industry"
                    ? industries[v]
                    : k === "country"
                      ? countries[v]
                      : v}{" "}
                  ×
                </button>
              )),
            )}
          </div>
        )}
        {page === 4 && (
          <p>
            {filters.metric === "consumer"
              ? "Voluntary public responses · self-reported preferences, not verified transactions."
              : filters.metric === "followers"
                ? "Monthly social snapshots · one network per series. Provider usage restrictions apply."
                : filters.metric === "pulse"
                  ? "Business Pulse survey responses from participating businesses. These reflect business perspectives, not direct consumer interviews, purchases or measured platform activity."
                  : "Showwork workflow activity only. Platform reach, engagement and private conversations are excluded."}
          </p>
        )}
        {page === 3 && (
          <SocialDesk
            lens={lens}
            filters={filters}
            rows={rows}
            surveys={data.surveys}
            busy={busy}
            choose={chooseLens}
            apply={execute}
            draft={
              has("reports")
                ? () => {
                    edit({
                      ...template,
                      title:
                        lenses[lens].name +
                        " · " +
                        metrics[filters.metric].split(" · ")[0],
                      description: lenses[lens].question,
                    });
                    go(9);
                    window.scrollTo(0, 0);
                  }
                : undefined
            }
            assist={
              has("assistant")
                ? (q) => {
                    ask(q);
                    navigate(8);
                  }
                : undefined
            }
          />
        )}
        {page === 1 && cards.length > 0 && (
          <section className={s.panel}>
            <h2>
              Enrolled panel · {filters.from} — {filters.to}
            </h2>
            <p>
              Current verified classifications of participants enrolled by
              period end. Activity and AI counts use recorded actions within the
              period. Only qualifying groups appear.
            </p>
            <div className={s.grid}>
              {cards.map((c) => (
                <div className={s.card} key={c.label}>
                  {c.label}
                  <strong>{c.value.toLocaleString()}</strong>
                  <small>n = {c.n.toLocaleString()}</small>
                </div>
              ))}
            </div>
          </section>
        )}
        {analytical && (
          <>
            <section
              hidden={compact && !expanded}
              className={s.panel + " " + s.filters}
            >
              {prompt ? (
                <button
                  aria-expanded={expanded}
                  onClick={() => expand(!expanded)}
                >
                  <SlidersHorizontal size={15} /> Research filters ·{" "}
                  {metrics[filters.metric].split(" · ")[0]}
                </button>
              ) : (
                <h2>Research filters</h2>
              )}
              <div hidden={prompt && !expanded}>
                <div className={s.row}>
                  <input
                    placeholder="Search countries, industries or measures"
                    type="search"
                    aria-label="Search filter choices"
                    value={lookup}
                    onChange={(e) => search(e.target.value)}
                  />
                  <label>
                    Data source
                    <select
                      value={groups([], filters)[0].source}
                      onChange={(e) => {
                        const metric = Object.keys(metrics).find(
                          (k) =>
                            groups([], {
                              ...filters,
                              metric: k,
                              additional: [],
                            })[0].source === e.target.value,
                        );
                        if (metric)
                          update({ metric, additional: [], survey: "" });
                      }}
                    >
                      {[
                        ...new Set(
                          Object.keys(metrics).map(
                            (metric) =>
                              groups([], {
                                ...filters,
                                metric,
                                additional: [],
                              })[0].source,
                          ),
                        ),
                      ].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                </div>
                {lookup && (
                  <div className={s.row}>
                    {[industries, countries, metrics].flatMap((list, i) =>
                      Object.entries(list)
                        .filter(([, v]) =>
                          v.toLowerCase().includes(lookup.toLowerCase()),
                        )
                        .slice(0, 4)
                        .map(([k, v]) => (
                          <button
                            key={i + k}
                            onClick={() => {
                              const field = i ? "country" : "industry";
                              update(
                                i === 2
                                  ? { metric: k, additional: [] }
                                  : {
                                      [field]: [
                                        ...new Set([...filters[field], k]),
                                      ],
                                    },
                              );
                              search("");
                            }}
                          >
                            {v.split(" · ")[0]}
                          </button>
                        )),
                    )}
                  </div>
                )}
                <div className={s.grid}>
                  <label>
                    Measure
                    <select
                      value={filters.metric}
                      onChange={(e) =>
                        update({
                          metric: e.target.value,
                          additional: filters.additional?.filter(
                            (x) => x !== e.target.value,
                          ),
                        })
                      }
                    >
                      {Object.entries(metrics).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.split(" · ")[0]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Add a measure
                    <select
                      value=""
                      onChange={(e) =>
                        update({
                          additional: [
                            ...(filters.additional || []),
                            e.target.value,
                          ],
                        })
                      }
                    >
                      <option value="" disabled>
                        Select another measure
                      </option>
                      {Object.entries(metrics)
                        .filter(([k]) => !measures(filters).includes(k))
                        .map(([k, v]) => (
                          <option key={k} value={k}>
                            {v.split(" · ")[0]}
                          </option>
                        ))}
                    </select>
                  </label>
                  {selected && (
                    <label>
                      Pulse survey
                      <select
                        value={filters.survey}
                        onChange={(e) =>
                          update({
                            survey: e.target.value,
                            metric:
                              data.surveys.find((x) => x.id === e.target.value)
                                ?.target.audience === "public"
                                ? "consumer"
                                : "pulse",
                            additional: [],
                          })
                        }
                      >
                        <option value="">Choose a survey</option>
                        {data.surveys
                          .filter((x) => x.published)
                          .map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.title}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                  <label>
                    Compare by
                    <select
                      value={filters.by}
                      onChange={(e) =>
                        update({ by: e.target.value as Filters["by"] })
                      }
                    >
                      {dimensions.map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                  {(["from", "to"] as const).map((k) => (
                    <label key={k}>
                      {k === "from" ? "From" : "Through"}
                      <input
                        type="month"
                        value={filters[k]}
                        onChange={(e) => update({ [k]: e.target.value })}
                      />
                    </label>
                  ))}
                  {(["industry", "country"] as const).map((k) => (
                    <label key={k}>
                      Add {k}
                      <select
                        value=""
                        onChange={(e) =>
                          update({
                            [k]: [...new Set([...filters[k], e.target.value])],
                          })
                        }
                      >
                        <option disabled value="">
                          All
                        </option>
                        <Choices
                          items={k === "industry" ? industries : countries}
                        />
                      </select>
                    </label>
                  ))}
                  {filters.by !== "month" && (
                    <label>
                      Previous period
                      <select
                        value={filters.compare ? "yes" : "no"}
                        onChange={(e) =>
                          update({ compare: e.target.value === "yes" })
                        }
                      >
                        <option value="no">Off</option>
                        <option value="yes">Compare equal periods</option>
                      </select>
                    </label>
                  )}
                  <label>
                    Cities, comma separated
                    <input
                      value={filters.city.join(",")}
                      onChange={(e) =>
                        update({
                          city: e.target.value
                            ? e.target.value
                                .split(",")
                                .map((x) => x.toLowerCase())
                            : [],
                        })
                      }
                    />
                  </label>
                </div>
              </div>
              <div className={s.row}>
                {filters.additional?.map((k, i) => (
                  <span key={k}>
                    <button
                      type="button"
                      onClick={() =>
                        update({
                          additional: filters.additional?.filter(
                            (x) => x !== k,
                          ),
                        })
                      }
                    >
                      {metrics[k].split(" · ")[0]} ×
                    </button>
                    {i > 0 && (
                      <button
                        onClick={() => {
                          const a = filters.additional!.slice();
                          a.splice(i, 1);
                          a.splice(i - 1, 0, k);
                          update({ additional: a });
                        }}
                      >
                        ↑
                      </button>
                    )}
                  </span>
                ))}
                {(["industry", "country"] as const).flatMap((k) =>
                  filters[k].map((x) => (
                    <button
                      key={k + x}
                      onClick={() =>
                        update({ [k]: filters[k].filter((y) => y !== x) })
                      }
                    >
                      {(k === "industry" ? industries : countries)[x]} ×
                    </button>
                  )),
                )}
                {!compact && (
                  <button
                    className={s.primary}
                    disabled={busy || (selected && !filters.survey)}
                    onClick={() => run("query")}
                  >
                    Run analysis
                  </button>
                )}
                <button
                  onClick={() =>
                    page === 3
                      ? chooseLens(0)
                      : page === 0 || audiencePage
                        ? update(initialPeriod())
                        : update(defaults())
                  }
                >
                  Reset
                </button>
                <button onClick={() => run("preset")}>Save filters</button>
                <select
                  style={{ width: "auto" }}
                  value=""
                  onChange={(e) =>
                    apply(docs.find((d) => d.id === e.target.value)!.config)
                  }
                >
                  <option value="" disabled>
                    Saved configurations
                  </option>
                  {docs
                    .filter((d) =>
                      ["template", "draft", "preset"].includes(d.kind),
                    )
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.config.title} · {d.config.filters.metric} ·{" "}
                        {d.config.filters.from}
                      </option>
                    ))}
                </select>
              </div>
              <p>
                {metrics[filters.metric]} · {groups([], filters)[0].source} ·
                Lagos time
              </p>
              <small>{caveat}</small>
            </section>
            {page === 4 && study && selected && rows.length > 0 && (
              <SurveyResults
                key={filters.survey}
                title={study.title}
                rows={rows}
                by={filters.by}
              />
            )}
            {page === 0 && series && (
              <Overview
                drill={(key) => {
                  if (key === "Countries") {
                    execute({
                      ...filters,
                      by: "country",
                      metric: "active",
                      additional: [],
                    });
                  } else
                    execute({
                      ...filters,
                      metric:
                        key === "AI adopters"
                          ? "ai"
                          : key === "Classified participants"
                            ? "joined"
                            : "active",
                      additional: [],
                      by: "month",
                    });
                }}
                cards={cards}
                filters={filters}
                series={series}
                focus={(k, label) => {
                  const code = Object.entries(
                    k === "country" ? countries : industries,
                  ).find(([, name]) => name === label)?.[0];
                  if (!code || busy) return;
                  const next = {
                    ...filters,
                    [k]: [code],
                    city: filters.city.map(cityKey),
                  };
                  update(next);
                  void run("query", { filters: next });
                }}
              />
            )}
            {page === 0 && series && (
              <div ref={highlights}>
                <OverviewSignals
                  go={navigate}
                  rows={[
                    ...signals,
                    {
                      page: 6,
                      label: "Opportunity to investigate · leading market",
                      data: series.country,
                      failed: series.failed.includes("country"),
                    },
                  ]}
                />
              </div>
            )}
            {page === 8 && has("assistant") && (
              <section className={s.panel}>
                <div className={s.assistantIntro}>
                  <Sparkles size={24} />
                  <div>
                    <h2>Research question</h2>
                    <small>
                      Explore approved data with the current filters
                    </small>
                  </div>
                </div>
                <div className={s.switches}>
                  {[
                    "Compare content and approvals by industry",
                    "Show active businesses by month",
                    "Compare social followers by industry",
                    "Compare observed views by month",
                  ].map((x) => (
                    <button key={x} onClick={() => ask(x)}>
                      {x}
                    </button>
                  ))}
                </div>
                {history.length > 0 && (
                  <details>
                    <summary>Session questions · {history.length}</summary>
                    {history.map((x) => (
                      <button key={x} onClick={() => ask(x)}>
                        {x}
                      </button>
                    ))}
                  </details>
                )}
                <p>
                  Only the question goes to the configured model. Keep
                  confidential information out.
                </p>
                <textarea
                  aria-label="Research question"
                  placeholder="What would you like to investigate?"
                  value={question}
                  onChange={(e) => ask(e.target.value)}
                  maxLength={500}
                />
                <button
                  className={s.primary}
                  disabled={busy || !question.trim()}
                  onClick={() => run("ask", { question })}
                >
                  Analyse approved measures
                </button>
              </section>
            )}
            {page === 9 && (
              <section className={s.panel}>
                <div className={s.heading}>
                  <h2>Report design</h2>
                  {rows.length > 0 && (
                    <a href="#research-preview">Preview report ↓</a>
                  )}
                </div>
                <div className={s.switches}>
                  {[
                    "Executive brief",
                    "Industry comparison",
                    "Research memorandum",
                  ].map((name, i) => (
                    <button
                      key={name}
                      onClick={() =>
                        edit({
                          ...draft,
                          title: name,
                          blocks:
                            i === 0
                              ? ["Highlights", "Chart", "Commentary"]
                              : i === 1
                                ? ["Chart", "Comparison table", "Highlights"]
                                : template.blocks,
                        })
                      }
                    >
                      {name}
                    </button>
                  ))}
                </div>
                {(["title", "description", "commentary"] as const).map((k) => (
                  <label key={k}>
                    {k}
                    <textarea
                      aria-label={k}
                      value={draft[k]}
                      onChange={(e) => edit({ ...draft, [k]: e.target.value })}
                    />
                  </label>
                ))}
                <div className={s.row}>
                  {draft.blocks.map((b, i) => (
                    <button
                      key={b}
                      onClick={() => {
                        const a = draft.blocks.slice();
                        a.splice(i, 1);
                        a.splice(Math.max(0, i - 1), 0, b);
                        edit({ ...draft, blocks: a });
                      }}
                    >
                      ↑ {b}
                    </button>
                  ))}
                </div>
                <div className={s.row}>
                  {template.blocks.map((b) => (
                    <button
                      key={b}
                      onClick={() =>
                        edit({
                          ...draft,
                          blocks: draft.blocks.includes(b)
                            ? draft.blocks.filter((x) => x !== b)
                            : [...draft.blocks, b],
                        })
                      }
                    >
                      {draft.blocks.includes(b) ? "Remove" : "Add"} {b}
                    </button>
                  ))}
                </div>
                <div className={s.row}>
                  <button className={s.primary} onClick={() => run("draft")}>
                    Save draft
                  </button>
                  <button onClick={() => run("template")}>Save template</button>
                </div>
              </section>
            )}
            {!rows.length && (msg || busy) ? null : !rows.length ? (
              <div className={s.panel}>
                {selected && !filters.survey
                  ? "Choose a published survey to analyse Business Pulse."
                  : "Run an analysis to view eligible comparisons."}{" "}
                Suppressed and unavailable values are never filled with zero.
              </div>
            ) : (
              <section className={s.panel} id="research-preview">
                {page === 8 && answered && (
                  <blockquote className={s.question}>{answered}</blockquote>
                )}
                <h2>
                  {page === 9
                    ? draft.title
                    : metrics[filters.metric].split(" · ")[0]}
                </h2>
                <p>
                  {page === 9 && draft.description
                    ? draft.description + " · "
                    : ""}
                  {filters.from} — {filters.to} · {rows.length} displayed groups
                </p>
                {groups(rows, filters).map(
                  ({ metric, rows: series, title, source }, i) => (
                    <article key={metric} className={s.panel}>
                      {i > 0 || page === 9 ? (
                        <h3>{title.split(" · ")[0]}</h3>
                      ) : null}
                      <small>
                        {source} · n counts{" "}
                        {metric === "consumer"
                          ? "distinct responses"
                          : "distinct businesses"}{" "}
                        per result
                      </small>
                      <details>
                        <summary>Metric definition and coverage</summary>
                        <p>
                          {title} · {filters.from} — {filters.to} ·{" "}
                          {[
                            ...filters.country.map((x) => countries[x]),
                            ...filters.city,
                          ].join(", ") || "All eligible locations"}
                        </p>
                        <small>{caveat}</small>
                      </details>
                      {!series.length ? (
                        <p>
                          No eligible group reached the privacy and permission
                          requirements for this measure.
                        </p>
                      ) : (
                        preview.map((b) => (
                          <div key={b}>
                            {b === "Highlights" ? (
                              <>
                                <div className={s.grid}>
                                  {!["consumer", "pulse"].includes(metric) &&
                                    series.slice(0, 3).map((x) => (
                                      <div key={x.label} className={s.card}>
                                        {x.label}
                                        <strong>
                                          {x.value.toLocaleString()}
                                        </strong>
                                        {x.change != null && (
                                          <small>
                                            {x.change > 0 ? "+" : ""}
                                            {x.change}% vs previous period
                                          </small>
                                        )}
                                        <small>n = {x.sample}</small>
                                      </div>
                                    ))}
                                </div>
                                <Findings
                                  text={finding(series, { ...filters, metric })}
                                />
                              </>
                            ) : b === "Chart" ? (
                              <>
                                <label className={s.selector}>
                                  Chart type
                                  <select
                                    value={
                                      chartChoices(metric).includes(chart) ||
                                      chart === "columns"
                                        ? chart
                                        : "bar"
                                    }
                                    onChange={(e) => style(e.target.value)}
                                  >
                                    {[...chartChoices(metric), "columns"].map(
                                      (c) => (
                                        <option key={c}>{c}</option>
                                      ),
                                    )}
                                  </select>
                                </label>
                                <Plot
                                  rows={series}
                                  chart={
                                    chartChoices(metric).includes(chart) ||
                                    chart === "columns"
                                      ? chart
                                      : "bar"
                                  }
                                  focus={(x) =>
                                    notice(
                                      x.label +
                                        " · " +
                                        x.value +
                                        " · " +
                                        x.sample +
                                        " contributors · " +
                                        x.coverage,
                                    )
                                  }
                                />
                              </>
                            ) : b === "Commentary" ? (
                              i === 0 ? (
                                <p style={{ whiteSpace: "pre-line" }}>
                                  {draft.commentary}
                                </p>
                              ) : null
                            ) : (
                              <Statistics rows={series} />
                            )}
                          </div>
                        ))
                      )}
                    </article>
                  ),
                )}
                <div className={s.row}>
                  {has("reports") && page !== 9 && page !== 3 && (
                    <button
                      onClick={() => {
                        edit({
                          ...template,
                          title:
                            question.trim().slice(0, 100) || template.title,
                          description:
                            "Analysis of eligible Showwork participants. Commentary is recalculated from the current selection.",
                        });
                        go(9);
                      }}
                    >
                      Draft report
                    </button>
                  )}
                  {has("export") &&
                    ["CSV", "XLSX", "PDF", "PNG", "SVG"].map((format) => (
                      <button
                        key={format}
                        disabled={busy}
                        onClick={() =>
                          run("queue", {
                            format,
                            scope: "internal",
                            report: page === 9 ? draft : template,
                          })
                        }
                      >
                        Export {format}
                      </button>
                    ))}
                </div>
                <small>
                  PNG and SVG use a labelled bar chart. Files are for internal
                  use only.
                </small>
              </section>
            )}
          </>
        )}
        {page === 3 && (
          <details className={s.panel}>
            <summary>Connected services and permissions</summary>
            <p>
              Workspace grants alone do not allow pooled research. Each metric
              requires separate reviewed rights. Provider data stays out of
              commercial reports. Scope names reflect stored grants common to
              active links. A token may have changed since the last check.
            </p>
            {has("operations") ? (
              <button onClick={() => run("health")} disabled={busy}>
                Refresh recorded access
              </button>
            ) : (
              <p>
                Operations permission is required to inspect recorded grants and
                sync health.
              </p>
            )}
            {connectors.map((c) => {
              const h = health.find((x) => x.platform === c.platform);
              return (
                <article key={c.platform} className={s.panel}>
                  <h3>{c.label}</h3>
                  <div className={s.grid}>
                    <div>
                      Workspace metrics<small>{c.metrics}</small>
                    </div>
                    <div>
                      Collection<small>{h?.state || "Not inspected"}</small>
                    </div>
                    <div>
                      Most recent successful sync
                      <small>
                        {h?.sync
                          ? new Date(h.sync).toUTCString()
                          : "No timestamp available"}
                      </small>
                    </div>
                    <div>
                      Common recorded scopes
                      <small>{h?.scopes.join(", ") || "Unavailable"}</small>
                    </div>
                    <div>
                      {h ? "Missing or unverified" : "Required scopes"}
                      <small>
                        {(h?.missing || c.requires).join(
                          c.alternative ? " or " : ", ",
                        ) || "All listed scopes recorded"}
                      </small>
                    </div>
                    <div>
                      Commercial use
                      <small>Blocked · separate rights required</small>
                    </div>
                  </div>
                </article>
              );
            })}
          </details>
        )}
        {(page === 3 || page === 11 || page === 4) && (
          <details className={s.panel}>
            <summary>Source eligibility</summary>
            {Object.entries(exclusions).map(([k, v]) => (
              <p key={k}>
                <b>{k} · Restricted</b> {v}
              </p>
            ))}
          </details>
        )}
        {page === 7 && (
          <>
            {has("surveys") && <Pulse run={run} />}
            <section className={s.panel}>
              <h2>Survey library</h2>
              <input
                aria-label="Search campaigns"
                type="search"
                value={record}
                onChange={(e) => find(e.target.value)}
                placeholder="Search campaigns"
              />
              {!data.surveys.length && (
                <p>
                  No surveys available. Responses require a published survey and
                  an approved Pulse policy.
                </p>
              )}
              {data.surveys
                .filter((x) =>
                  x.title.toLowerCase().includes(record.toLowerCase()),
                )
                .map((x) => (
                  <div key={x.id} className={s.row}>
                    <b>{x.title}</b>
                    <span className={s.badge}>
                      {!x.published
                        ? "Unpublished"
                        : x.starts > new Date().toISOString().slice(0, 10)
                          ? "Scheduled"
                          : x.ends < new Date().toISOString().slice(0, 10)
                            ? "Closed"
                            : "Open"}
                    </span>
                    {x.starts} — {x.ends} · {x.target.topic || "Business Pulse"}
                    {x.published && x.target.audience === "public" && (
                      <div className={s.row}>
                        <a
                          className="text-blue-700 underline"
                          target="_blank"
                          rel="noreferrer"
                          href={"/pulse/" + x.id}
                        >
                          Open public link
                        </a>
                        <a href={"/api/pulse/" + x.id + "?qr=1"} download>
                          Download QR code
                        </a>
                        <label>
                          Website embed
                          <input
                            readOnly
                            onFocus={(e) => e.target.select()}
                            value={
                              '<iframe title="Showwork Pulse" width="100%" height="780" src="' +
                              window.location.origin +
                              "/pulse/" +
                              x.id +
                              '"></iframe>'
                            }
                          />
                        </label>
                      </div>
                    )}
                    {x.rate && (
                      <small>
                        Pre-enrolled panel · {x.rate.responses} of{" "}
                        {x.rate.eligible} responded ({x.rate.percent}%)
                      </small>
                    )}
                    {has("surveys") && (
                      <button onClick={() => run("publish", { id: x.id })}>
                        {x.published ? "Unpublish" : "Publish"}
                      </button>
                    )}
                    {x.published && (
                      <button
                        onClick={() => {
                          go(4);
                          expand(true);
                          const next = {
                            ...initialPeriod(),
                            metric:
                              x.target.audience === "public"
                                ? "consumer"
                                : "pulse",
                            survey: x.id,
                          };
                          update(next);
                          void run(
                            "query",
                            { filters: next, overview: false },
                            4,
                          );
                        }}
                      >
                        Review responses
                      </button>
                    )}
                  </div>
                ))}
            </section>
          </>
        )}
        {page === 10 && (
          <section className={s.panel}>
            <h2>Commercial review</h2>
            <p>
              Only separately authorised closed Pulse surveys with at least 100
              businesses per result and complement can be submitted for
              independent review.
            </p>
            {has("export") &&
              data.surveys
                .filter((x) => x.commercial)
                .map((x) => (
                  <button
                    key={x.id}
                    onClick={() => run("nominate", { id: x.id })}
                  >
                    Request release · {x.title}
                  </button>
                ))}
            {docs
              .filter((d) => d.kind === "commercial")
              .map((d) => (
                <div key={d.id} className={s.note}>
                  {d.config.description} · {d.actor} · {d.status}
                  {d.status === "pending" && has("approve") && (
                    <>
                      <button onClick={() => run("inspect", { id: d.id })}>
                        Inspect
                      </button>
                      {review?.id === d.id && (
                        <>
                          {review.rows.map((x) => (
                            <p key={x.label}>
                              {x.label} · {x.value}
                            </p>
                          ))}
                          <button onClick={() => run("approve", { id: d.id })}>
                            Approve reviewed figures
                          </button>
                          <button onClick={() => run("reject", { id: d.id })}>
                            Reject
                          </button>
                        </>
                      )}
                    </>
                  )}
                  {d.status === "approved" && has("export") && (
                    <button
                      onClick={() =>
                        run("release", { id: d.id, format: "PDF" })
                      }
                    >
                      Download approved PDF
                    </button>
                  )}
                </div>
              ))}
            <h2>Internal downloads</h2>
            <input
              aria-label="Search exports"
              type="search"
              value={record}
              onChange={(e) => find(e.target.value)}
              placeholder="Find by title, format or status"
            />
            <p>
              Background renders are available when configured. Pending files
              can also be rendered on request. Availability expires after seven
              days. A change to the eligible results invalidates a download.
              Commercial files require separate approval.
            </p>
            {!docs.some((x) => x.kind === "internal") && (
              <div className={s.empty}>
                <Download size={22} />
                <h3>No internal downloads yet</h3>
                <p>Queue a file from a completed analysis to see it here.</p>
                {has("reports") && (
                  <button onClick={() => navigate(9)}>
                    Open report builder
                  </button>
                )}
              </div>
            )}
            {docs
              .filter(
                (x) =>
                  x.kind === "internal" &&
                  [x.config.title, x.config.format, x.status]
                    .join(" ")
                    .toLowerCase()
                    .includes(record.toLowerCase()),
              )
              .map((d) => (
                <div key={d.id} className={s.panel}>
                  <h3>
                    {["XLSX", "CSV"].includes(d.config.format) ? (
                      <FileSpreadsheet size={18} />
                    ) : ["PNG", "SVG"].includes(d.config.format) ? (
                      <FileImage size={18} />
                    ) : (
                      <FileText size={18} />
                    )}{" "}
                    {d.config.title} · {d.config.format}
                  </h3>
                  <small>
                    {d.created} · {d.actor} · {d.status} · internal
                  </small>
                  <p>
                    {d.config.filters.metric} · {d.config.filters.from} –{" "}
                    {d.config.filters.to}
                  </p>
                  <span className={s.badge}>
                    {d.config.format} · Expires{" "}
                    {new Date(
                      d.expires
                        ? Date.parse(d.expires)
                        : Date.parse(d.created) + 604800000,
                    ).toLocaleDateString("en-GB")}
                  </span>
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(d.status === "failed" ? "retry" : "download", {
                        id: d.id,
                        format: d.config.format,
                      })
                    }
                  >
                    {d.status === "failed" ? "Retry" : "Download"}
                  </button>
                </div>
              ))}
          </section>
        )}
        {page === 11 && (
          <>
            <section className={s.panel}>
              <h2>Research permissions</h2>
              <div className={s.switches}>
                {data.policies.map((x) => (
                  <span key={x.source} className={s.badge}>
                    {x.source} ·{" "}
                    {x.enabled && Date.parse(x.expires) > Date.now()
                      ? "Active until " +
                        new Date(x.expires).toLocaleDateString("en-GB")
                      : "Off"}
                  </span>
                ))}
              </div>
              <p>
                Verified participants only. Raw workflow events expire after 92
                days, responses after 90 days and monthly facts after 13
                calendar months. Internal downloads expire after seven days.
              </p>
              {data.policies.map((x) => (
                <form
                  key={x.source}
                  className={s.row}
                  onSubmit={(e) => {
                    e.preventDefault();
                    run("policy", {
                      source: x.source,
                      enabled: true,
                      ...Object.fromEntries(new FormData(e.currentTarget)),
                    });
                  }}
                >
                  <b>
                    {x.source} ·{" "}
                    {x.enabled && Date.parse(x.expires) > Date.now()
                      ? "Active"
                      : "Off"}
                  </b>
                  <label>
                    Approval reference
                    <input name="evidence" required minLength={8} />
                  </label>
                  <label>
                    Expires
                    <input name="expires" type="date" required />
                  </label>
                  <button disabled={!has(("policy." + x.source) as Capability)}>
                    Enable
                  </button>
                  <button
                    type="button"
                    disabled={!has(("policy." + x.source) as Capability)}
                    onClick={() =>
                      run("policy", { source: x.source, enabled: false })
                    }
                  >
                    Suspend
                  </button>
                </form>
              ))}
            </section>
            {has("operations") && (
              <section className={s.panel}>
                <h2>Identity review</h2>
                <p>
                  Verify only after confirming an independent business and
                  authority to participate. Leave unresolved duplicates
                  unverified.
                </p>
                {data.businesses.map((b) => (
                  <div key={b.id} className={s.row}>
                    {b.name} · {industries[b.industry]} · {b.city}, {b.country}{" "}
                    · {b.participating ? "Joined" : "No workflow grant"}
                    <button
                      onClick={() =>
                        run("verify", { id: b.id, verified: !b.verified })
                      }
                    >
                      {b.verified ? "Revoke verification" : "Verify identity"}
                    </button>
                  </div>
                ))}
                <button disabled={!index} onClick={() => paginate(index - 1)}>
                  Previous
                </button>
                <button
                  disabled={data.businesses.length < 100}
                  onClick={() => paginate(index + 1)}
                >
                  Next
                </button>
              </section>
            )}
            <section className={s.panel}>
              <h2>Recent access and actions</h2>
              {data.audit.map((x, i) => (
                <p key={i}>
                  {x.created} · {x.action} · {x.actor}
                </p>
              ))}
            </section>
          </>
        )}
        {page === 12 && (
          <section className={s.panel}>
            <h2>My preferences</h2>
            <p>Assigned permissions · {roles.join(", ")}</p>
            <label>
              Default visualisation
              <select
                value={charts.includes(chart) ? chart : ""}
                onChange={(e) => style(e.target.value)}
              >
                {!charts.includes(chart) && (
                  <option value="">Choose a supported default</option>
                )}
                {charts.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <button
              disabled={!charts.includes(chart)}
              onClick={() => run("settings", { chart })}
            >
              Save preference
            </button>
            <h3>Recent assistant usage</h3>
            {docs
              .filter((d) => d.kind === "usage")
              .map((d) => (
                <p key={d.id}>
                  {d.created} · {d.config.tokens} tokens ·{" "}
                  {d.config.cost === null
                    ? "Rate unavailable"
                    : "$" + d.config.cost}
                </p>
              ))}
          </section>
        )}
      </main>
    </div>
  );
}
