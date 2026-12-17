import { useRef, useState, useEffect } from "react";
import {
  Search,
  Bell,
  UserRound,
  CalendarDays,
  X,
  PanelLeft,
  ChevronRight,
  FileText,
} from "lucide-react";
import {
  sections,
  metrics,
  type Filters,
  type Cell,
} from "@/lib/intelligence/catalog";
import s from "./Studio.module.css";

export function Toolbar({
  page,
  synthetic,
  filters,
  apply,
  navigate,
  allowed,
  alerts,
  collapse,
  collapsed,
  busy,
  labels,
  profile,
}: {
  page: number;
  synthetic?: boolean;
  filters?: Filters;
  apply: (f: Filters) => void;
  navigate: (i: number) => void;
  allowed: (i: number) => boolean;
  alerts: string[];
  collapse: () => void;
  collapsed: boolean;
  busy: boolean;
  labels: { name: string; open: () => void }[];
  profile: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    [mode, set] = useState(""),
    [query, search] = useState("");
  function open(name: string) {
    set(name);
    search("");
    dialog.current?.showModal();
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        open("Search Intelligence");
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const results = [
    ...sections.flatMap((name, i) =>
      allowed(i) ? [{ name, open: () => navigate(i) }] : [],
    ),
    ...labels,
  ].filter((x) => x.name.toLowerCase().includes(query.toLowerCase()));
  return (
    <div className={s.top}>
      <button
        className={s.collapse}
        onClick={collapse}
        aria-label="Toggle navigation"
        aria-expanded={!collapsed}
      >
        <PanelLeft size={17} />
      </button>
      <span className={s.crumb}>
        Intelligence <ChevronRight size={14} />{" "}
        <strong>{sections[page]}</strong>
      </span>
      <button
        onClick={() => open("Search Intelligence")}
        aria-label="Search Intelligence"
      >
        <Search size={16} />
        <span>Search</span>
        <kbd>⌘ K</kbd>
      </button>
      {filters && (
        <button
          onClick={() => open("Research period")}
          aria-label="Research period"
        >
          <CalendarDays size={16} />
          <span>
            {filters.from} – {filters.to}
          </span>
        </button>
      )}
      <b>
        {synthetic
          ? "Synthetic data · Local demo"
          : synthetic === false
            ? "Research data"
            : "Intelligence"}
      </b>
      <button onClick={() => open("Notifications")} aria-label="Notifications">
        <Bell size={16} />
        {alerts.length || null}
      </button>
      <button
        onClick={() => open("Administrator")}
        aria-label="Administrator profile"
      >
        <UserRound size={17} />
      </button>
      <dialog
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.currentTarget.close();
          }
        }}
        ref={dialog}
        className={s.dialog}
        aria-label={mode}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current?.close();
        }}
      >
        <div>
          <div className={s.heading}>
            <h2>{mode}</h2>
            <button aria-label="Close" onClick={() => dialog.current?.close()}>
              <X size={16} />
            </button>
          </div>
          {mode === "Search Intelligence" ? (
            <>
              <input
                ref={(el) => el?.focus()}
                type="search"
                placeholder="Find sections, surveys and reports"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {results.slice(0, 40).map((x, i) => (
                <button
                  disabled={busy}
                  key={i}
                  onClick={() => {
                    dialog.current?.close();
                    x.open();
                  }}
                >
                  <FileText size={15} />
                  {x.name}
                </button>
              ))}
              {!results.length && <p>No matching records in this workspace.</p>}
            </>
          ) : mode === "Research period" && filters ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const d = new FormData(e.currentTarget);
                const end = e.currentTarget.elements.namedItem(
                  "to",
                ) as HTMLInputElement;
                const days =
                  (Date.parse(end.value) - Date.parse(String(d.get("from")))) /
                  86400000;
                if (days < 0 || days > 366) {
                  end.setCustomValidity(
                    "Choose a period of up to one year ending on or after the first month.",
                  );
                  end.reportValidity();
                  return;
                }
                dialog.current?.close();
                apply({
                  ...filters,
                  from: String(d.get("from")),
                  to: String(d.get("to")),
                });
              }}
            >
              {(["from", "to"] as const).map((k) => (
                <label key={k}>
                  {k === "from" ? "First month" : "Last month"}
                  <input
                    name={k}
                    onInput={(e) => {
                      const end = e.currentTarget.form?.elements.namedItem(
                        "to",
                      ) as HTMLInputElement;
                      end.setCustomValidity("");
                    }}
                    type="month"
                    required
                    defaultValue={filters[k]}
                  />
                </label>
              ))}
              <button className={s.primary} disabled={busy}>
                Apply period
              </button>
            </form>
          ) : mode === "Administrator" ? (
            <>
              <strong>{profile}</strong>
              <p>Showwork Intelligence</p>
              {allowed(12) && (
                <button
                  disabled={busy}
                  onClick={() => {
                    dialog.current?.close();
                    navigate(12);
                  }}
                >
                  My preferences
                </button>
              )}
              <a href="/admin">Back to admin</a>
            </>
          ) : alerts.length ? (
            alerts.map((a, i) => <p key={i}>{a}</p>)
          ) : (
            <p>No pending exports or connection warnings in this view.</p>
          )}
        </div>
      </dialog>
    </div>
  );
}
export function Findings({ text }: { text: string }) {
  const [context, observed, hypothesis, next, limits, ...notes] =
    text.split("\n");
  return (
    <div className={s.insights}>
      <strong>{observed?.split(". ")[0] || context}</strong>
      {hypothesis && <p>{hypothesis}</p>}
      <small>{limits}</small>
      <details>
        <summary>Interpretation and methodology</summary>
        <p>{context}</p>
        <p>{observed?.split(". ").slice(1).join(". ")}</p>
        <p>
          These differences describe the displayed groups. Their composition can
          affect the ranking.
        </p>
        <p>{next}</p>
        {notes.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </details>
    </div>
  );
}
export function Statistics({ rows }: { rows: Cell[] }) {
  const [order, sort] = useState<{ key: keyof Cell; direction: number }>(),
    [q, search] = useState("");
  const cols = [
    ["label", "Cohort"],
    ["value", "Value"],
    ["sample", "Sample"],
    ["p25", "P25"],
    ["median", "Median"],
    ["p75", "P75"],
    ["p90", "P90"],
    ["coverage", "Coverage"],
    ["asOf", "Updated UTC"],
  ] as const;
  const visible = rows.filter((r) =>
    r.label.toLowerCase().includes(q.toLowerCase()),
  );
  if (order)
    visible.sort(
      (a, b) =>
        order.direction *
        (typeof a[order.key] === "number" && typeof b[order.key] === "number"
          ? Number(a[order.key]) - Number(b[order.key])
          : String(a[order.key] ?? "").localeCompare(
              String(b[order.key] ?? ""),
              "en",
              { numeric: true },
            )),
    );
  return (
    <div className={s.stats}>
      <input
        type="search"
        placeholder="Find a cohort"
        aria-label="Filter statistical table"
        value={q}
        onChange={(e) => search(e.target.value)}
      />
      <table>
        <thead>
          <tr>
            {cols.map(([k, label]) => (
              <th
                key={k}
                aria-sort={
                  order?.key !== k
                    ? "none"
                    : order.direction === 1
                      ? "ascending"
                      : "descending"
                }
              >
                <button
                  onClick={() =>
                    sort({
                      key: k,
                      direction: order?.key === k ? -order.direction : 1,
                    })
                  }
                >
                  {label}{" "}
                  {order?.key === k ? (order.direction === 1 ? "↑" : "↓") : "↕"}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visible.map((r) => (
            <tr key={r.label}>
              {cols.map(([k]) => (
                <td key={k}>{r[k]?.toLocaleString("en-US") ?? "—"}</td>
              ))}
            </tr>
          ))}
          {!visible.length && (
            <tr>
              <td colSpan={9}>No matching cohorts</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
export function OverviewSignals({
  rows,
  go,
}: {
  rows: { label: string; data: Cell[]; page: number; failed?: boolean }[];
  go: (page: number) => void;
}) {
  return (
    <div className={s.signals}>
      {rows.map(({ label, data, page, failed }) => {
        const first = [...data].sort((a, b) => b.value - a.value)[0];
        return (
          <button key={label} onClick={() => go(page)}>
            <small>{label} ↗</small>
            <strong>
              {first ? first.value.toLocaleString("en-US") : "Explore coverage"}
            </strong>
            {first ? (
              <span>
                {first.label} · n = {first.sample.toLocaleString()} · Updated{" "}
                {first.asOf.slice(0, 10)}
              </span>
            ) : failed ? (
              "Results could not load. Run analysis to retry."
            ) : (
              "No eligible highlight for this selection"
            )}
          </button>
        );
      })}
    </div>
  );
}
