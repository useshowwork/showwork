"use client";
import { useState } from "react";
import {
  classify,
  defaults,
  decision,
  kinds,
  actions,
  effective,
  type Profile,
} from "@/lib/socialComments/automation";
import { when, type Feed, type useFeed } from "./commentData";
import s from "./Comments.module.css";

export default function CommentAutomation({
  data,
  feed,
  initial,
}: {
  data: Feed;
  feed: ReturnType<typeof useFeed>;
  initial: string;
}) {
  const config = data.config ?? defaults();
  const [target, setTarget] = useState(initial);
  const [text, write] = useState("");
  const [query, search] = useState("");
  const [filter, setFilter] = useState("");
  const [testPost, choose] = useState("");
  const [result, show] = useState("");
  const [message, notify] = useState("");
  const [scope, key] = target.startsWith("p/")
    ? ["posts", target.slice(2)]
    : target.startsWith("a/")
      ? ["accounts", target.slice(2)]
      : ["workspace", ""];
  const account =
    scope === "accounts"
      ? key
      : data.posts.find((p) => p.id === key)?.channel.id;
  const inherited =
    (scope === "posts" && account && config.accounts[account]) ||
    config.workspace;
  const saved =
    scope === "workspace"
      ? config.workspace
      : scope === "posts"
        ? config.posts[key]
        : config.accounts[key];
  const [edits, set] = useState<Record<string, Profile>>({});
  const profile = edits[target] ?? saved ?? inherited;
  function patch(v: Partial<Profile>) {
    set({ ...edits, [target]: { ...profile, ...v } });
    show("");
    notify("");
  }
  const eligible = data.canManage && data.canReply && data.auto;
  const posts = data.posts.filter(
    (p) =>
      scope === "workspace" ||
      (scope === "posts" ? p.id === key : p.channel.id === account),
  );
  const sample = posts.find((p) => p.id === testPost) ?? posts[0];
  const analysis = classify(text);
  const preview = effective(
    {
      ...config,
      ...(scope === "workspace"
        ? { workspace: profile }
        : {
            [scope]: {
              ...(scope === "posts" ? config.posts : config.accounts),
              [key]: profile,
            },
          }),
    },
    sample?.channel.id ?? "",
    sample?.platformPostId ?? "",
    Date.parse(sample?.date ?? ""),
    Date.now(),
  );
  const proposed = decision(
    preview.profile,
    analysis.kind,
    !!sample?.channel.ai && !!sample.channel.available,
  );
  async function save(reset = false) {
    if (
      !window.confirm(
        "Apply these settings to new comments? This replaces legacy per-post controls and resumes eligible rules across the workspace. Automatic replies are public.",
      )
    )
      return;
    const ok = await feed.act("policy", {
      scope,
      key,
      profile: reset ? null : profile,
      revision: data.revision,
      confirm: true,
    });
    if (ok?.ok) {
      set({});
      notify("Settings saved. Only new comments are eligible.");
    }
  }
  const log = (data.activity ?? []).filter(
    (a) =>
      (!filter || a.action === filter) &&
      [
        a.input,
        a.response,
        a.reason,
        a.action,
        data.channels.find((c) => c.id === a.connectionId)?.name,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <div className={s.automation}>
      <section>
        <div className={s.line}>
          <h2>Comment automation</h2>
          {eligible && (
            <button
              disabled={feed.busy}
              className={s.primary}
              onClick={() => void save()}
            >
              Save settings
            </button>
          )}
        </div>
        <span role="status">{message}</span>
        <p>
          {data.readOnly
            ? "This connection is read-only. Saving requires a writable database with the Comments migrations."
            : config.paused
              ? "All automation paused"
              : !data.revision
                ? "Existing per-post settings apply. New posts default to manual."
                : "Workspace mode · " + config.workspace.mode}
        </p>
        <div className={s.line}>
          <b>{data.channels.length} accounts</b>
          <span>Workspace AI usage · {data.usage ?? "Unavailable"}</span>
          <span>
            Latest activity ·{" "}
            {data.activity?.[0]
              ? when(data.activity[0].createdAt)
              : "None recorded"}
          </span>
          {data.canManage && !config.paused && (
            <button disabled={feed.busy} onClick={() => void feed.act("pause")}>
              Pause all automation
            </button>
          )}
        </div>
        {!eligible && !data.readOnly && (
          <p>Saving requires publishing, reply and AI automation access.</p>
        )}
      </section>
      <section>
        <h3>Automation mode</h3>
        <label>
          Configure
          <select
            value={target}
            onChange={(e) => {
              if (
                edits[target] &&
                !window.confirm("Discard unsaved changes to this scope?")
              )
                return;
              set({});
              setTarget(e.target.value);
              choose("");
              show("");
              notify("");
            }}
          >
            <option value="">Workspace defaults</option>
            <optgroup label="Accounts">
              {data.channels.map((c) => (
                <option key={c.id} value={"a/" + c.id}>
                  {c.platform} · {c.name}
                  {config.accounts[c.id] ? " · Custom" : ""}
                </option>
              ))}
            </optgroup>
            <optgroup label="Posts">
              {data.posts.map((p) => (
                <option key={p.id} value={"p/" + p.id}>
                  {p.channel.name} ·{" "}
                  {(p.caption || p.platformPostId).slice(0, 52)}
                  {config.posts[p.id] ? " · Custom" : ""}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <div className={s.line}>
          {["Manual", "Smart", "Full"].map((m) => (
            <button
              key={m}
              aria-pressed={profile.mode === m}
              onClick={() => patch({ mode: m })}
            >
              {m}
            </button>
          ))}
        </div>
        <p>
          {profile.mode === "Manual"
            ? "Review and send each reply yourself."
            : profile.mode === "Smart"
              ? "Automate verified routine answers. Review availability and buying enquiries personally."
              : "Allow verified answers for every eligible category. Safety checks still apply."}
        </p>
        {target && (
          <small>
            {saved ? "Custom rules" : "Inherits parent settings"} · Saving
            creates a complete override.
          </small>
        )}
      </section>
      <section>
        <h3>Connected accounts and scope</h3>
        {scope !== "posts" && (
          <label>
            Apply to
            <select
              value={profile.scope}
              onChange={(e) => patch({ scope: e.target.value })}
            >
              {["All posts", "Future posts", "Selected posts"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        )}
        <p>
          Select a post above to override its rules.{" "}
          {data.readOnly
            ? "Settings cannot be saved on this connection."
            : "Only comments received after saving are eligible. Future posts use the latest save time."}
        </p>
        {data.channels.map((c) => (
          <p key={c.id}>
            <b>{c.name}</b> · {c.platform} ·{" "}
            {!c.available
              ? "Check channel permissions"
              : !c.ai
                ? "AI approval unavailable"
                : config.paused
                  ? "Paused"
                  : (config.accounts[c.id] ?? config.workspace).mode}
          </p>
        ))}
      </section>
      <section>
        <h3>Intelligent response rules</h3>
        <div className={s.ruleGrid}>
          {kinds.map((k) => (
            <label key={k}>
              {k}
              <select
                value={profile.rules[k]}
                onChange={(e) =>
                  patch({ rules: { ...profile.rules, [k]: e.target.value } })
                }
              >
                {actions
                  .filter(
                    (a) =>
                      a !== "Create lead" ||
                      [
                        "Pricing",
                        "Product",
                        "Availability",
                        "Purchase intent",
                      ].includes(k),
                  )
                  .filter(
                    (a) =>
                      a !== "Reply" ||
                      decision(
                        { ...profile, mode: "Full", rules: { [k]: "Reply" } },
                        k,
                        true,
                      ) === "Reply",
                  )
                  .map((a) => (
                    <option key={a}>{a}</option>
                  ))}
              </select>
            </label>
          ))}
        </div>
      </section>
      <section>
        <h3>Comment to DM</h3>
        <p>
          Private replies from comments are unavailable. Connected inbox
          messaging does not establish permission to start a private thread from
          a comment.
        </p>
      </section>
      <section>
        <h3>Human escalation</h3>
        <label>
          Team member for Assign rules
          <select
            value={profile.assignee}
            onChange={(e) => patch({ assignee: e.target.value })}
          >
            <option value="">Select a responder</option>
            {data.team.map((m) => (
              <option value={m.id} key={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <p>
          Complaints and sensitive questions require review. Take over a
          conversation to stop automation.
        </p>
      </section>
      <section>
        <h3>Usage and safety limits</h3>
        <div className={s.ruleGrid}>
          {(
            [
              ["limit", "Attempts per account · 24h", 1, 200],
              ["delay", "Minimum delay · minutes", 0, 1440],
              ["length", "Maximum characters", 30, 1000],
              ["start", "Opening hour · UTC", 0, 23],
              ["end", "Closing hour · UTC", 1, 24],
            ] as const
          ).map(([k, title, min, max]) => (
            <label key={k}>
              {title}
              <input
                type="number"
                min={min}
                max={max}
                value={profile[k]}
                onChange={(e) => patch({ [k]: Number(e.target.value) })}
              />
            </label>
          ))}
          <label>
            Response language
            <select
              value={profile.language}
              onChange={(e) => patch({ language: e.target.value })}
            >
              {[
                "Match customer",
                "English",
                "French",
                "Spanish",
                "Portuguese",
              ].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          <input
            type="checkbox"
            checked={profile.emoji}
            onChange={(e) => patch({ emoji: e.target.checked })}
          />{" "}
          Allow emoji
        </label>
        <p>
          Uses workspace Business Knowledge, Inbox tone and plan AI allowance.
          Delayed replies run on eligible syncs.
        </p>
        {eligible && (
          <div className={s.line}>
            <button
              className={s.primary}
              disabled={feed.busy}
              onClick={() => void save()}
            >
              {!data.readOnly && config.paused
                ? "Save and resume"
                : "Save settings"}
            </button>
            {target && saved && (
              <button disabled={feed.busy} onClick={() => void save(true)}>
                Restore inheritance
              </button>
            )}
          </div>
        )}
        <span role="status">{message}</span>
      </section>
      <section>
        <h3>Test automation</h3>
        <label>
          Post context
          <select
            value={sample?.id ?? ""}
            onChange={(e) => {
              choose(e.target.value);
              show("");
            }}
          >
            {posts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.channel.name} · {p.caption?.slice(0, 64)}
              </option>
            ))}
          </select>
        </label>
        <textarea
          aria-label="Test comment"
          placeholder="Enter a sample customer comment"
          maxLength={700}
          value={text}
          onChange={(e) => {
            write(e.target.value);
            show("");
          }}
        />
        {text.trim() && (
          <>
            <p>
              <b>{analysis.kind}</b> · {analysis.sentiment} ·{" "}
              {analysis.intent === "PURCHASE_INTENT"
                ? "Buying signal"
                : "No explicit buying signal"}
            </p>
            <p>
              {preview.source} ·{" "}
              {!preview.active ? "Manual or outside active scope" : proposed} ·
              Public replies always require a verified answer and available
              allowance.
            </p>
            {sample &&
            sample.channel.ai &&
            sample.channel.available &&
            data.canReply ? (
              <button
                disabled={feed.busy}
                onClick={async () => {
                  const r = await feed.act("test", { postId: sample.id, text });
                  show(r?.draft ?? "No verified answer. Review manually.");
                }}
              >
                Preview grounded answer · uses AI allowance
              </button>
            ) : (
              <small>
                AI drafts unavailable in preview or without platform approval.
              </small>
            )}
            <p role="status">{result}</p>
          </>
        )}
      </section>
      <section>
        <h3>Automation Activity</h3>
        <p>
          Latest 200 events. An attempt records a draft. Sent means the platform
          confirmed delivery.
        </p>
        <div className={s.line}>
          <input
            aria-label="Search activity"
            placeholder="Search recent activity"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label="Activity type"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">All actions</option>
            {Array.from(new Set(data.activity?.map((a) => a.action))).map(
              (v) => (
                <option key={v}>{v}</option>
              ),
            )}
          </select>
        </div>
        {!log.length && <p>No matching activity recorded.</p>}
        {log.map((a) => (
          <p key={a.id}>
            {when(a.createdAt)} ·{" "}
            {data.channels.find((c) => c.id === a.connectionId)?.name} ·{" "}
            <b>{a.action}</b> · {a.reason} · v{a.revision}
            {a.input && (
              <>
                <br />
                Comment · {a.input}
              </>
            )}
            {a.response && (
              <>
                <br />
                {a.action === "Sent" ? "Published reply" : "Draft"} ·{" "}
                {a.response}
              </>
            )}
          </p>
        ))}
      </section>
    </div>
  );
}
