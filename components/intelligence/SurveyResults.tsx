import { useState } from "react";
import type { Cell } from "@/lib/intelligence/catalog";
import s from "./Studio.module.css";

export default function SurveyResults({
  rows,
  title,
  by,
}: {
  rows: Cell[];
  title: string;
  by: string;
}) {
  const [selection, select] = useState("");
  const groups = new Map<string, Cell[]>();
  for (const row of rows) {
    if (row.metric !== "pulse" && row.metric!=="consumer") continue;
    const boundary = row.label.indexOf(" · " + title + " / ");
    if (boundary === -1) continue;
    const group = row.label.slice(0, boundary);
    const list = groups.get(group) ?? [];
    list.push({
      ...row,
      label: row.label.slice(boundary + 3 + title.length + 3),
    });
    groups.set(group, list);
  }
  const key = groups.has(selection) ? selection : groups.keys().next().value;
  if (!key) return null;
  const entries = groups.get(key)!.sort((a, b) => b.value - a.value);
  const question = entries[0].label.split(" / ")[0];
  const same = entries.filter((r) => r.label.startsWith(question + " / "));
  if (!same.length) return null;
  const top = same[0];
  const answer = (x: Cell) => x.label.slice(question.length + 3);
  return (
    <section className={s.panel}>
      <div className={s.heading}>
        <h2>{title}</h2>
        <label>
          Explore by {by}
          <select value={key} onChange={(e) => select(e.target.value)}>
            {Array.from(groups.keys(), (k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
      </div>
      <p>{question.replace(/^Q1 /, "")}</p>
      <div className={s.responseChart}>
        {same.map((x) => (
          <div key={x.label}>
            <span>{answer(x)}</span>
            <i>
              <b style={{ width: (100 * x.value) / top.value + "%" }} />
            </i>
            <strong>{x.value.toLocaleString("en-US")}</strong>
          </div>
        ))}
      </div>
      <p>
        <b>{key}</b> · {answer(top)}{" "}
        {same[1]?.value === top.value
          ? "ties for the highest count"
          : "has the highest count"}{" "}
        among displayed answers, selected by {top.value} respondents.
      </p>
      <small>
        Showwork Pulse · Respondents per answer. Only groups meeting
        privacy thresholds appear. See the full comparison below for all
        results.
      </small>
    </section>
  );
}
