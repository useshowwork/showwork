"use client";
import { useState, useEffect, useRef } from "react";
import { X, ArrowUpRight, BookOpen, Radio, Zap, Check } from "lucide-react";
import type { Feed, useFeed } from "./commentData";
import s from "./CommentSetup.module.css";

const steps = [
  {
    title: "Check your channels",
    icon: Radio,
    copy: "Showwork collects comments from connected accounts with comment access.",
  },
  {
    title: "Choose how to reply",
    icon: Zap,
    copy: "Set the workspace default. Individual account and post rules still take priority.",
  },
  {
    title: "Add Business Knowledge",
    icon: BookOpen,
    copy: "Add your website, prices, services and FAQs so Showwork can answer from reliable information. Review existing sources if you’ve already added them.",
  },
];
const modes = [
  ["Manual", "Review and send every reply yourself."],
  [
    "Smart",
    "Automate verified routine answers. Review buying and availability questions yourself.",
  ],
  [
    "Full",
    "Allow verified replies across eligible categories, subject to your rules and safety checks.",
  ],
];
export default function CommentSetup({
  data,
  feed,
  calendarId,
}: {
  data: Feed;
  feed: ReturnType<typeof useFeed>;
  calendarId: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [step, go] = useState(0);
  const [draft, setDraft] = useState(data.config.workspace);
  const [revision, setRevision] = useState(data.revision);
  const [saved, finish] = useState(false);
  const key = "comments-setup:" + calendarId + ":" + data.actor;
  const { icon: Icon, title, copy } = steps[step];
  const blocked = data.readOnly
    ? "This connection is read-only. Open a writable workspace to save automation."
    : !data.canManage || !data.canReply
      ? "Saving requires workspace management and reply permissions."
      : !data.auto
        ? "Automation is unavailable on this workspace plan."
        : "";
  const ready = data.channels.some((c) => c.available && c.ai);
  function open() {
    setDraft(data.config.workspace);
    setRevision(data.revision);
    finish(false);
    go(0);
    ref.current?.showModal();
  }
  const checked = useRef(false);
  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    const params = new URLSearchParams(location.search);
    if (
      data.revision ||
      params.has("comment") ||
      ref.current?.closest("[hidden]")
    )
      return;
    try {
      if (localStorage.getItem(key)) return;
    } catch {
      /* Browser storage is optional. */
    }
    ref.current?.showModal();
  }, [data.revision, key]);
  function dismiss() {
    try {
      localStorage.setItem(key, "dismissed");
    } catch {
      /* Browser storage is optional. */
    }
    ref.current?.close();
  }
  async function save() {
    if (blocked || feed.busy || revision !== data.revision) return;
    if (
      !window.confirm(
        "Apply these settings to new comments? This replaces legacy per-post controls and resumes eligible rules across the workspace. Automatic replies are public.",
      )
    )
      return;
    const result = await feed.act("policy", {
      scope: "workspace",
      key: "",
      profile: draft,
      revision,
      confirm: true,
    });
    if (result?.ok) finish(true);
  }
  return (
    <>
      <button className={s.launch} onClick={open}>
        Set up comments
      </button>
      <dialog
        ref={ref}
        className={s.dialog}
        aria-labelledby="comments-setup-heading"
        onCancel={(e) => {
          e.preventDefault();
          dismiss();
        }}
      >
        <header>
          <strong>Set up comments</strong>
          <span>{saved ? "Saved" : `Step ${step + 1} of 3`}</span>
          <button aria-label="Close comment setup" onClick={dismiss}>
            <X size={18} />
          </button>
        </header>
        <div className={s.progress}>
          <div style={{ width: ((step + 1) * 100) / 3 + "%" }} />
        </div>
        <section key={saved ? "saved" : step} aria-live="polite">
          {saved ? <Check size={24} /> : <Icon size={24} />}
          <h2 id="comments-setup-heading">
            {saved ? "Settings saved" : title}
          </h2>
          <p>
            {saved
              ? "Your workspace defaults apply to new comments. Only eligible channels and rules can send public replies."
              : copy}
          </p>
          {!saved && step === 0 && (
            <>
              {data.channels.length === 0 && (
                <p>
                  No channels connected yet. Connect an account to receive
                  comments.
                </p>
              )}
              {data.channels.map((c) => (
                <div className={s.row} key={c.id}>
                  <strong>
                    {c.name} · {c.platform}
                  </strong>
                  <span>
                    {!c.available
                      ? "Check permissions"
                      : c.ai
                        ? "Comment access · AI approved"
                        : "Comment access · AI unavailable"}
                  </span>
                </div>
              ))}
              <a href="?view=channels" target="_blank" rel="noreferrer">
                Manage channels <ArrowUpRight size={15} />
              </a>
            </>
          )}
          {!saved && step === 1 && (
            <>
              {modes.map(([mode, description]) => (
                <button
                  key={mode}
                  aria-pressed={draft.mode === mode}
                  onClick={() => setDraft({ ...draft, mode })}
                >
                  <strong>{mode}</strong>
                  {description}
                </button>
              ))}
              <label>
                Apply to{" "}
                <select
                  value={draft.scope}
                  onChange={(e) =>
                    setDraft({ ...draft, scope: e.target.value })
                  }
                >
                  {["All posts", "Future posts", "Selected posts"].map(
                    (scope) => (
                      <option key={scope}>{scope}</option>
                    ),
                  )}
                </select>
              </label>
              {draft.scope === "Selected posts" && (
                <p>
                  Choose individual posts in Automation and save their rules.
                </p>
              )}
            </>
          )}
          {!saved && step === 2 && (
            <>
              <a href="?view=knowledge" target="_blank" rel="noreferrer">
                Open Business Knowledge <ArrowUpRight size={15} />
              </a>
              <div className={s.row}>
                <strong>
                  {draft.mode} · {draft.scope}
                </strong>
                <span>
                  {data.channels.filter((c) => c.available).length} channels
                  with comment access
                </span>
              </div>
              {draft.mode !== "Manual" && !ready && (
                <p>
                  No connected channel currently has both comment access and AI
                  approval. Automatic replies cannot run yet.
                </p>
              )}
              {revision !== data.revision && (
                <p role="alert">
                  Settings changed. Close and reopen setup to load the latest
                  version.
                </p>
              )}
              {feed.error && <p role="alert">{feed.error}</p>}
            </>
          )}
          {!saved && blocked && <p>{blocked}</p>}
        </section>
        <footer>
          {!saved && (
            <button
              onClick={() => (step ? go(step - 1) : dismiss())}
              disabled={feed.busy}
            >
              {step ? "Back" : "Maybe later"}
            </button>
          )}
          {saved || (step === 2 && blocked) ? (
            <button onClick={dismiss}>Done</button>
          ) : step === 2 ? (
            <button
              disabled={feed.busy || revision !== data.revision}
              onClick={save}
            >
              {feed.busy
                ? "Please wait…"
                : data.config.paused
                  ? "Save and resume"
                  : "Save settings"}
            </button>
          ) : (
            <button onClick={() => go(step + 1)}>Next</button>
          )}
        </footer>
      </dialog>
    </>
  );
}
