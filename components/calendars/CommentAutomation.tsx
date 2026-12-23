"use client";
import { useState } from "react";
import PlatformBrandIcon from "./PlatformBrandIcon";
import {
  UserRound, Sparkles, Zap, CheckCircle2,
  ChevronDown
} from "lucide-react";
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
  const [resultScope, setResultScope] = useState("");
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
  const playgroundScope = JSON.stringify([
    target, sample?.id, text, profile, config
  ]);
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
          <div className={s.automationHeading}>
            <h2>Comment automation</h2>
            <p>Choose how Showwork responds to your audience.</p>
          </div>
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
            ? "You are viewing a read-only preview. Changes cannot be saved here."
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
        <h3>How should Showwork respond?</h3>
        <p>Choose the level of control that works for your team.</p>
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
        <div className={s.modeGrid}>
          {[
            {
              mode: "Manual",
              title: "Manual",
              description: "Your team reviews and sends every reply.",
              Icon: UserRound,
            },
            {
              mode: "Smart",
              title: "Smart",
              description: "AI handles verified routine answers. Your team reviews availability and buying enquiries.",
              Icon: Sparkles,
            },
            {
              mode: "Full",
              title: "Full automation",
              description: "AI handles eligible replies. Verification and safety checks still apply.",
              Icon: Zap,
            },
          ].map(({ mode, title, description, Icon }) => (
            <button
              key={mode}
              className={s.modeCard}
              aria-pressed={profile.mode === mode}
              onClick={() => patch({ mode })}
            >
              <span className={s.modeCardTop}>
                <span className={s.modeIcon}><Icon size={21} /></span>
                {profile.mode === mode && <CheckCircle2 size={19} />}
              </span>
              <strong>{title}</strong>
              <span>{description}</span>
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
        <h3>Connected accounts</h3>
        <p>Choose where your automation rules apply.</p>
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
          <div key={c.id} className={s.automationAccount}>
            <span className={s.accountPlatform}>
              <PlatformBrandIcon platform={c.platform} size={22} />
            </span>
            <div className={s.accountIdentity}>
              <strong>{c.name}</strong>
              <small>{c.platform}</small>
            </div>
            <span className={s.accountStatus}>
              {!c.available
                ? "Check permissions"
                : !c.ai
                  ? "AI approval unavailable"
                  : config.paused
                    ? "Paused"
                    : (config.accounts[c.id] ?? config.workspace).mode}
            </span>
          </div>
        ))}
      </section>
      <details className={s.automationFold} open>
        <summary>
          <span>
            <strong>Response rules</strong>
            <small>Choose how Showwork handles different types of comments.</small>
          </span>
          <ChevronDown size={18} />
        </summary>
        <div className={s.automationFoldBody}>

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
        </div>
      </details>
      <details className={s.automationFold}>
        <summary>
          <span>
            <strong>Private replies</strong>
            <small>Manage availability of comment-to-message features.</small>
          </span>
          <ChevronDown size={18} />
        </summary>
        <div className={s.automationFoldBody}>

        <p>
          Private replies from comments are unavailable. Connected inbox
          messaging does not establish permission to start a private thread from
          a comment.
        </p>
        </div>
      </details>
      <details className={s.automationFold}>
        <summary>
          <span>
            <strong>Human handover</strong>
            <small>Choose who handles comments that need personal attention.</small>
          </span>
          <ChevronDown size={18} />
        </summary>
        <div className={s.automationFoldBody}>

        <label>
          Assign comments to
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
        </div>
      </details>
      <details className={s.automationFold}>
        <summary>
          <span>
            <strong>Advanced settings</strong>
            <small>Configure reply limits, operating hours and language.</small>
          </span>
          <ChevronDown size={18} />
        </summary>
        <div className={s.automationFoldBody}>

        <div className={s.ruleGrid}>
          {(
            [
              ["limit", "Daily attempts per account", 1, 200],
              ["delay", "Reply delay (minutes)", 0, 1440],
              ["length", "Maximum reply length", 30, 1000],
              ["start", "Start hour (UTC)", 0, 23],
              ["end", "End hour (UTC)", 1, 24],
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
        </div>
      </details>
      <details className={s.automationFold} open>
        <summary>
          <span>
            <strong>AI response playground</strong>
            <small>Explore how Showwork handles customer comments before going live.</small>
          </span>
          <ChevronDown size={18} />
        </summary>
        <div className={s.automationFoldBody}>

        <div className={s.playgroundIntro}>
          <span className={s.playgroundIcon}>
            <Sparkles size={23} aria-hidden="true" />
          </span>
          <div>
            <h3>See your automation in action</h3>
            <p>
              Choose a post and try a customer comment.
              Nothing will be published from this playground.
            </p>
          </div>
        </div>

        <div className={s.playgroundGrid}>
          <div className={s.playgroundInput}>
            <h3>Customer comment</h3>
            <label className={s.playgroundField}>
              Post context
              <select
                value={sample?.id ?? ""}
                disabled={feed.busy || !posts.length}
                onChange={(e) => {
                  choose(e.target.value);
                  show("");
                }}
              >
                {!posts.length && (
                  <option value="">No eligible post context</option>
                )}
                {posts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.channel.name} · {p.caption?.slice(0, 64)}
                  </option>
                ))}
              </select>
            </label>

            <small>Try an example</small>
            <div className={s.sampleComments}>
              {[
                ["Pricing", "How much does this cost?"],
                ["Availability", "Is this still available?"],
                ["Compliment", "I love this!"],
                ["Complaint", "I am not happy with my order."],
                ["Purchase", "I want to buy this. How do I order?"],
              ].map(([name, example]) => (
                <button
                  key={name}
                  type="button"
                  disabled={feed.busy}
                  onClick={() => {
                    write(example);
                    show("");
                  }}
                >
                  {name}
                </button>
              ))}
            </div>

            <textarea
              aria-label="Test comment"
              placeholder="Write a sample customer comment..."
              maxLength={700}
              value={text}
              disabled={feed.busy}
              onChange={(e) => {
                write(e.target.value);
                show("");
              }}
            />
            <small className={s.playgroundCounter}>
              {text.length}/700 characters
            </small>

            {!data.readOnly &&
            sample &&
            sample.channel.ai &&
            sample.channel.available &&
            data.canReply ? (
              <button
                type="button"
                className={s.primary}
                disabled={feed.busy || !text.trim()}
                onClick={async () => {
                  const currentScope = playgroundScope;
                  show("");
                  const response = await feed.act("test", {
                    postId: sample.id,
                    text,
                  });
                  if (!response) return;
                  setResultScope(currentScope);
                  show(response.draft ??
                    "No verified answer. Review manually.");
                }}
              >
                <Sparkles size={16} aria-hidden="true" />
                {feed.busy ? "Please wait..." : "Generate AI preview"}
              </button>
            ) : (
              <small className={s.playgroundUnavailable}>
                {data.readOnly
                  ? "AI generation is unavailable in read-only preview."
                  : "AI generation requires an eligible post, platform approval and reply permission."}
              </small>
            )}
            <small>Generating an AI preview uses your AI allowance.</small>
          </div>

          <div className={s.playgroundOutput}>
            <h3>How Showwork would respond</h3>
            {text.trim() ? (
              <>
                <div className={s.playgroundAnalysis}>
                  <div>
                    <small>Comment type</small>
                    <strong>{analysis.kind.replace(/_/g, " ")}</strong>
                  </div>
                  <div>
                    <small>Sentiment</small>
                    <strong>{analysis.sentiment}</strong>
                  </div>
                  <div>
                    <small>Buying signal</small>
                    <strong>
                      {analysis.intent === "PURCHASE_INTENT"
                        ? "Detected"
                        : "Not detected"}
                    </strong>
                  </div>
                  <div>
                    <small>Rule source</small>
                    <strong>{preview.source}</strong>
                  </div>
                </div>

                <div className={s.playgroundDecision}>
                  <small>Estimated automation action</small>
                  <strong>
                    {!sample
                      ? "No post context"
                      : !preview.active
                        ? "Manual or outside active scope"
                        : proposed}
                  </strong>
                  <small>
                    Based on your current settings. Live replies
                    remain subject to verification, permissions,
                    usage limits and safety checks.
                  </small>
                </div>

                <div className={s.playgroundResponse} role="status">
                  <small>AI response preview</small>
                  {result && resultScope === playgroundScope ? (
                    <p>{result}</p>
                  ) : (
                    <p>
                      Generate a preview to see a verified draft,
                      when AI generation is available.
                    </p>
                  )}
                </div>
              </>
            ) : (
              <div className={s.playgroundEmpty}>
                <Sparkles size={28} aria-hidden="true" />
                <strong>Try a customer comment</strong>
                <p>
                  Comment classification and the estimated
                  automation action will appear here.
                </p>
              </div>
            )}
          </div>
        </div>

        <small className={s.playgroundSafety}>
          Simulation only. No public reply will be sent.
          AI drafts do not guarantee live delivery.
        </small>
        </div>
      </details>
      <details className={s.automationFold}>
        <summary>
          <span>
            <strong>Activity history</strong>
            <small>Review automation attempts and confirmed replies.</small>
          </span>
          <ChevronDown size={18} />
        </summary>
        <div className={s.automationFoldBody}>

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
        {!log.length && <p>No automation activity matches this selection.</p>}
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
        </div>
      </details>
    </div>
  );
}
