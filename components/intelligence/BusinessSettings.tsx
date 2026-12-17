"use client";
import { useEffect, useState } from "react";
import Classification, { type Business } from "./Classification";
import { blank, type Profile } from "@/lib/intelligence/profile";
import Questions from "./Questions";
import { purposes, readAnswers, type Survey } from "@/lib/intelligence/pulse";
const endpoint = "/api/intelligence/business";
export default function BusinessSettings({
  calendar,
  initial,
}: {
  calendar: string;
  initial: string;
}) {
  const [permissions, grants] = useState<
    { purpose: string; granted: string; version: number }[]
  >([]);
  const [name, rename] = useState(initial),
    [value, set] = useState<Profile>(blank),
    [b, link] = useState<Business>(),
    [pulse, list] = useState<
      (Survey & {
        answered: boolean;
        textEnabled: boolean;
        commercial: boolean;
      })[]
    >([]),
    [msg, say] = useState(""),
    [busy, wait] = useState(false),
    [projects, setProjects] = useState<
      { id: string; name: string; linked: boolean }[]
    >([]),
    [ready, show] = useState(false);
  async function read() {
    const r = await fetch(
      endpoint + "?calendar=" + encodeURIComponent(calendar),
      { cache: "no-store" },
    );
    if (!r.ok) throw Error();
    const data = await r.json();
    link(data.business);
    list(data.surveys);
    grants(data.permissions || []);
    setProjects(data.projects);
    if (data.business) {
      set(data.business);
      rename(data.business.name);
    }
    show(true);
  }
  useEffect(() => {
    read().catch(() => say("Business settings unavailable."));
  }, [calendar]);
  async function send(action: string, extra = {}) {
    wait(true);
    try {
      const r = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          calendar,
          name,
          profile: value,
          ...extra,
        }),
      });
      if (!r.ok) throw Error();
      await read();
      say("Saved.");
    } catch {
      say("Could not save. Check the selection and try again.");
    } finally {
      wait(false);
    }
  }
  return (
    <details className="mb-4 rounded-xl border bg-white p-4 text-sm text-slate-800">
      <summary className="cursor-pointer font-semibold text-blue-700">
        {b ? "Business profile" : "Complete your business profile"} · Research
        Participation
      </summary>
      <p role="status">{msg}</p>
      {ready && (
        <fieldset
          disabled={busy}
          className="mt-4 max-w-xl space-y-3 [&_button]:rounded-lg [&_button]:bg-blue-50 [&_button]:p-3 [&_button]:text-blue-800"
        >
          <label>
            Company Name
            <input
              className="block w-full rounded-lg border p-3"
              value={name}
              onChange={(e) => rename(e.target.value)}
            />
          </label>
          <Classification
            locked={!!b}
            value={value}
            change={set}
            name={name}
            rename={rename}
          />
          {b && (
            <p>
              Changes apply to all linked workspaces and reset survey answers
              and verification. Your workspace links stay the same.
            </p>
          )}
          <button type="button" onClick={() => send("save")}>
            Save business profile
          </button>
          {b && (
            <>
              <h3 className="text-lg font-bold">Research Participation</h3>
              <p>
                Optional for all linked workspaces. Your subscription is
                unaffected. Allow grouped research only for the purposes below.
                Workflow records cover activity and timing. Benchmarks use
                eligible content volumes and permitted social statistics.
                Consumer research covers authorised purchase counts. Commercial
                release requires separate survey consent and approval. No
                private messages.
              </p>
              <small>
                Policy v1 · Raw records up to 92 days, monthly summaries up to
                13 months. Withdrawal stops future use and deletes
                purpose-specific records. Previously distributed files cannot be
                recalled.
              </small>
              {Object.entries(purposes).map(([purpose, label]) => {
                const grant = permissions.find((p) => p.purpose === purpose);
                return (
                  <div
                    key={purpose}
                    className="flex justify-between items-center gap-2 border-t pt-2"
                  >
                    <div>
                      {label}
                      <small className="block">
                        {grant
                          ? "Allowed " +
                            grant.granted.slice(0, 10) +
                            " · v" +
                            grant.version
                          : "Off"}
                      </small>
                    </div>
                    <button
                      aria-label={(grant ? "Withdraw " : "Allow ") + label}
                      onClick={() =>
                        send("permission", { purpose, approved: !grant })
                      }
                    >
                      {grant ? "Withdraw" : "Allow"}
                    </button>
                  </div>
                );
              })}
              <button onClick={() => send("withdraw")}>
                Withdraw and erase research data
              </button>
              {b.participating && projects.length > 0 && (
                <details>
                  <summary>Project Delivery research</summary>
                  <p>
                    Link projects only with client authority. Include completion
                    times and delays for projects and tasks created after
                    enrolment.
                  </p>
                  {projects.map((p) => (
                    <div key={p.id}>
                      {p.name}{" "}
                      <button
                        type="button"
                        onClick={() =>
                          send(p.linked ? "unlinkProject" : "linkProject", {
                            project: p.id,
                          })
                        }
                      >
                        {p.linked ? "Unlink" : "Include in research"}
                      </button>
                    </div>
                  ))}
                </details>
              )}
              {pulse.map((s) => (
                <form
                  key={s.id}
                  className="space-y-3 border-t pt-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const data = new FormData(e.currentTarget);
                    send("answer", {
                      survey: s.id,
                      commercial: data.has("commercial"),
                      answers: readAnswers(s.questions, data),
                    });
                  }}
                >
                  <strong>Showwork Business Pulse · {s.title}</strong>
                  <p>
                    Voluntary internal research until {s.ends}. Only grouped
                    choices appear in reports. Avoid sensitive or identifying
                    text.
                  </p>
                  {s.answered ? (
                    <button
                      type="button"
                      onClick={() => send("removeAnswer", { survey: s.id })}
                    >
                      Remove response
                    </button>
                  ) : (
                    <>
                      <Questions questions={s.questions} />
                      {s.commercial &&
                        permissions.some((p) => p.purpose === "commercial") && (
                          <label>
                            <input
                              style={{ width: "auto" }}
                              type="checkbox"
                              name="commercial"
                            />{" "}
                            Optional · Also allow grouped choices in commercial
                            reports sold to third parties for this survey. No
                            text answers. Withdrawal blocks future downloads,
                            not previously distributed copies.
                          </label>
                        )}
                      <button>Agree and submit this survey</button>
                    </>
                  )}
                </form>
              ))}
            </>
          )}
        </fieldset>
      )}
    </details>
  );
}
