"use client";
import { useEffect, useState } from "react";
import { markets, type Preferences } from "@/lib/occasions/preferences";
import { calendarMutationFetch } from "@/lib/publishing/clientRequests";
type Snapshot = {
  preferences: Preferences | null;
  years: {
    year: number;
    status: string;
    refreshedAt: string | null;
    withheld: number;
  }[];
};
export default function OccasionSettings({
  calendarId,
  canEdit,
}: {
  calendarId: string;
  canEdit: boolean;
}) {
  const url = "/api/calendars/" + encodeURIComponent(calendarId) + "/occasions";
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    let live = true;
    const load = async () => {
      try {
        const r = await fetch(url, { cache: "no-store" });
        if (!r.ok) throw Error();
        const data: Snapshot = await r.json();
        if (live && !busy) setSnapshot(data);
      } catch {
        if (live) setMessage("Could not refresh. Close and reopen to retry.");
      }
    };
    if (busy) return;
    void load();
    const timer = setInterval(load, 30000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [url, open, busy]);
  const p = snapshot?.preferences;
  const style = "block w-full rounded-lg border border-slate-200 p-2 mt-1";
  return (
    <details
      className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer font-semibold">
        Holidays and occasions
      </summary>
      <p className="mt-3 text-slate-600">
        Choose your audience’s market. Showwork considers relevant dates when
        drafting content. Tentative and unverified dates are withheld.
      </p>
      {snapshot && (
        <form
          className="mt-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const country = String(data.get("country"));
            const sub = String(data.get("region")).trim().toUpperCase();
            const list = (k: string) =>
              String(data.get(k))
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean);
            const body = {
              market: country + (sub ? "-" + sub : ""),
              priorities: list("priorities"),
              exclude: list("exclude"),
              publicHolidays: data.has("publicHolidays"),
              international: data.has("international"),
            };
            setBusy(true);
            setMessage("");
            try {
              const r = await calendarMutationFetch(url, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
              });
              if (!r.ok) {
                setMessage(
                  r.status === 400
                    ? "Check the subdivision and enter up to 15 names per list."
                    : "Could not save preferences. Please retry.",
                );
                return;
              }
              setSnapshot(await r.json());
              setMessage("Preferences saved.");
            } catch {
              setMessage("Could not save preferences. Please retry.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={!canEdit || busy} className="grid gap-3">
            <label>
              Country or territory
              <select
                required
                name="country"
                defaultValue={p?.market.split("-")[0] ?? ""}
                className={style}
              >
                <option value="">Select a market</option>
                {markets.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Subdivision code (optional)
              <input
                name="region"
                className={style}
                maxLength={3}
                pattern="[A-Za-z0-9]{1,3}"
                placeholder="CA for California, SCT for Scotland"
                defaultValue={p?.market.split("-")[1]}
              />
            </label>
            <label>
              <input
                type="checkbox"
                name="publicHolidays"
                defaultChecked={p?.publicHolidays ?? true}
              />{" "}
              Public holidays
            </label>
            <label>
              <input
                type="checkbox"
                name="international"
                defaultChecked={p?.international ?? true}
              />{" "}
              International awareness days
            </label>
            <label>
              Prioritise when relevant
              <input
                className={style}
                name="priorities"
                placeholder="Back to school, book fairs"
                defaultValue={p?.priorities.join(", ")}
              />
            </label>
            <label>
              Skip these occasions
              <input
                className={style}
                name="exclude"
                placeholder="Black Friday, Boxing Day"
                defaultValue={p?.exclude.join(", ")}
              />
            </label>
            <p>
              Separate names with commas. Add launch dates and milestones to
              Business Knowledge.
            </p>
            {canEdit && (
              <button
                type="submit"
                className="justify-self-start rounded-lg bg-[#2262DC] px-4 py-2 text-white"
              >
                {busy ? "Saving…" : "Save occasions"}
              </button>
            )}
          </fieldset>
          {snapshot.years.map((y) => (
            <p key={y.year} className="mt-2 text-xs text-slate-600">
              {y.year} · {y.status}
              {y.refreshedAt
                ? " · Last checked " +
                  new Date(y.refreshedAt).toLocaleDateString()
                : ""}
              {y.withheld ? " · " + y.withheld + " dates withheld" : ""}
            </p>
          ))}
        </form>
      )}
      <p role="status">{message}</p>
    </details>
  );
}
