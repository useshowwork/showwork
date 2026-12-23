"use client";
import { automationStatus, deliveryStatus } from "@/lib/socialComments/status";
import CommentSetup from "./CommentSetup";
import CommentAutomation from "./CommentAutomation";
import ReportingComments from "./ReportingComments";
import { useState, useEffect, useRef } from "react";
import { Caption, Divider } from "./CommentPanels";
import { PanelLeft } from "lucide-react";
import {
  Clock,
  Heart,
  Zap,
  ArrowDownWideNarrow,
  CalendarDays,
  Search,
  RefreshCw,
  Send,
  Ellipsis,
  ArrowUpRight,
  Sparkles,
  ChevronLeft,
  SlidersHorizontal,
  MessageCircle,
} from "lucide-react";
import CommentAutoReplyToggle from "./CommentAutoReplyToggle";
import { categories, sentiments } from "@/lib/socialComments/policy";
import {
  useFeed,
  Notice,
  Photo,
  label,
  when,
  safe,
  type Entry,
  type Post,
} from "./commentData";
import PlatformBrandIcon from "./PlatformBrandIcon";
import { responseStats } from "@/lib/socialComments/metrics";
import s from "./Comments.module.css";
function placeMenu(event: React.SyntheticEvent<HTMLDetailsElement>) {
  const menu = event.currentTarget;
  if (!menu.open) return;
  const panel = menu.closest("aside,main");
  const items = menu.querySelector("div");
  if (!panel || !items) return;
  const bounds = panel.getBoundingClientRect(),
    trigger = menu.getBoundingClientRect();
  const above =
    trigger.top - bounds.top - (panel.firstElementChild?.clientHeight ?? 0) - 6;
  const below = bounds.bottom - trigger.bottom - 6;
  const up = below < items.scrollHeight && above > below;
  items.style.top = up ? "auto" : "100%";
  items.style.bottom = up ? "100%" : "auto";
  items.style.maxHeight = Math.max(80, up ? above : below) + "px";
}

const urgent = (r: Entry) =>
  r.status === "Unanswered"
    ? ["COMPLAINT", "ENQUIRY", "PURCHASE_INTENT"].includes(r.intent || "")
      ? 3
      : 2
    : r.status === "Unconfirmed"
      ? 1
      : 0;
const empty = {
  platform: "",
  account: "",
  sentiment: "",
  category: "",
  status: "",
  member: "",
  from: "",
  to: "",
  q: "",
};
export default function CommentDesk({ calendarId }: { calendarId: string }) {
  const feed = useFeed(calendarId, "view=inbox"),
    { data, busy, act } = feed;
  const [view, changeView] = useState("By post"),
    [target, configure] = useState(""),
    [range, setRange] = useState(30),
    [seen, mark] = useState<string[]>([]),
    [days, period] = useState(0),
    [suggestions, suggest] = useState<Record<string, string>>({}),
    all = view !== "By post",
    [postId, selectPost] = useState(""),
    [selected, select] = useState(""),
    [collapsed, collapse] = useState(true),
    [filters, expand] = useState(false),
    [priority, sort] = useState(true),
    [mobile, page] = useState("posts");
  const primary = ["By post", "All comments", "Automation", "Insights"];
  function setView(name: string) {
    expand(false);
    hide(false);
    page("posts");
    const url = new URL(location.href);
    url.searchParams.set("commentsTab", name);
    url.searchParams.delete("comment");
    window.history.pushState(null, "", url);
    changeView(name);
  }
  useEffect(() => {
    function read() {
      const requested = new URL(location.href).searchParams.get("comment");
      if (requested) {
        select(requested);
        page("feed");
      }
      changeView(
        new URL(location.href).searchParams.get("commentsTab") ||
          (requested ? "All comments" : "By post"),
      );
    }
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, [calendarId]);
  const readKey = data?.actor
    ? "seen-comments-" + calendarId + "-" + data.actor
    : "";
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(readKey) || "[]");
      mark(Array.isArray(stored) ? stored : []);
    } catch {
      mark([]);
    }
  }, [readKey]);
  const [f, update] = useState(empty),
    [drafts, write] = useState<Record<string, string>>({});
  const change = (key: keyof typeof f, v: string) =>
    update((old) => ({
      ...old,
      [key]: v,
      ...(key === "platform" ? { account: "" } : {}),
    }));
  const team = (id: string) =>
    data?.team.find((t) => t.id === id)?.name ?? "Former team member";
  const filter = (
    key: keyof typeof f,
    title: string,
    options: string[] | { id: string; name: string }[],
  ) => (
    <select
      aria-label={title}
      value={f[key]}
      onChange={(e) => change(key, e.target.value)}
    >
      <option value="">{title}</option>
      {options.map((x) =>
        typeof x === "string" ? (
          <option key={x} value={x}>
            {label(x)}
          </option>
        ) : (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ),
      )}
    </select>
  );
  const filtered = (data?.posts ?? [])
    .filter(
      (p) =>
        (!f.account || p.channel.id === f.account) &&
        (!f.platform || p.channel.platform === f.platform),
    )
    .map((p) => {
      const comments = p.comments.filter(
        (r) =>
          (!f.status || r.status === f.status) &&
          (!f.sentiment || r.sentiment === f.sentiment) &&
          (!f.category || r.intent === f.category) &&
          (!f.member || (r.assignedTo ?? "none") === f.member) &&
          (!f.from || Date.parse(r.at) >= Date.parse(f.from + "T00:00:00")) &&
          (!f.to || Date.parse(r.at) <= Date.parse(f.to + "T23:59:59.999")) &&
          [
            p.caption,
            r.text,
            r.author,
            p.channel.name,
            ...r.replies.map((a) => a.text),
          ]
            .join(" ")
            .toLowerCase()
            .includes(f.q.trim().toLowerCase()),
      );
      return { p, comments, score: Math.max(0, ...comments.map(urgent)) };
    })
    .filter(
      ({ p, comments }) =>
        comments.length ||
        (!f.member &&
          !f.status &&
          !f.category &&
          !f.sentiment &&
          !f.from &&
          !f.to &&
          p.caption.toLowerCase().includes(f.q.toLowerCase())),
    )
    .sort((a, b) => (priority ? b.score - a.score : 0));
  const boundary = new Date();
  boundary.setHours(0, 0, 0, 0);
  boundary.setDate(boundary.getDate() - days + 1);
  const start = boundary.getTime();
  const previous = new Date(boundary);
  previous.setDate(previous.getDate() - days);
  const within = (r: Entry) => !days || Date.parse(r.at) >= start;
  const review = (r: Entry) =>
    r.status !== "Resolved" &&
    (r.requiresReview || r.state === "UNKNOWN" || r.state === "FAILED");
  const purchase = (r: Entry) => r.intent === "PURCHASE_INTENT";
  const records = filtered.flatMap((x) => x.comments);
  const recent = records.filter(within);
  const stats = responseStats(recent);
  const purchases =
    recent.length && !recent.some((r) => r.intent)
      ? null
      : recent.filter(purchase).length;
  const before = records.filter(
    (r) => Date.parse(r.at) >= previous.getTime() && Date.parse(r.at) < start,
  );
  const past = responseStats(before);
  const duration = (v: number) =>
    v < 60000
      ? Math.round(v / 1000) + " sec"
      : v < 3600000
        ? Math.round(v / 60000) + " min"
        : (v / 3600000).toFixed(1) + " hr";
  const tiles = [
    {
      title: "Total comments",
      icon: MessageCircle,
      value: stats.total,
      prior: past.total,
    },
    { title: "Response rate", icon: Zap, value: stats.rate, prior: past.rate },
    {
      title: "Avg. response time",
      icon: Clock,
      value: stats.mean,
      prior: past.mean,
    },
    {
      title: "Purchase intent",
      icon: Heart,
      value: purchases,
      prior: before.filter(purchase).length,
    },
  ];
  const tabs = [
    ["All comments", null],
    ["Assigned to me", null],
    ["Resolved", null],
    ["Unanswered", stats.open],
    ["Needs review", recent.filter(review).length],
    ["Purchase intent", purchases],
  ] as const;
  const visible = filtered
    .map((x) => ({
      ...x,
      comments: x.comments.filter(
        (r) =>
          within(r) &&
          (view === "Assigned to me"
            ? r.assignedTo === data?.actor
            : view === "Resolved"
              ? r.status === "Resolved"
              : view === "Unanswered"
                ? r.status === "Unanswered"
                : view === "Needs review"
                  ? review(r)
                  : view === "Purchase intent"
                    ? purchase(r)
                    : true),
      ),
    }))
    .filter(
      (x) =>
        x.comments.length ||
        (!all && (!days || Date.parse(x.p.date || "") >= start)),
    );
  const current = visible.find((x) => x.p.id === postId) ?? visible[0];
  const rows = (all ? visible : current ? [current] : [])
    .flatMap(({ p, comments }) => comments.map((r) => ({ p, r })))
    .sort(
      (a, b) =>
        (priority ? urgent(b.r) - urgent(a.r) : 0) ||
        Date.parse(b.r.at) - Date.parse(a.r.at),
    );
  const active = rows.find((x) => x.r.id === selected) ?? rows[0],
    post = active?.p ?? (all ? undefined : current?.p),
    entry = active?.r;
  const draft = (k: string, v: string) => {
    if (!k.startsWith("note")) select(k);
    write((old) => ({ ...old, [k]: v }));
  };
  const pick = (id: string) => {
    select(id);
    collapse(false);
    page("feed");
    requestAnimationFrame(() => {
      const details =
        desk.current?.querySelector<HTMLDetailsElement>("[data-details]");
      if (details) {
        details.open = true;
        details.scrollIntoView({ block: "start" });
      }
    });
  };
  const sync = (p?: Post) =>
    act(
      "sync",
      p
        ? { connectionId: p.channel.id, platformPostId: p.platformPostId }
        : f.account
          ? { connectionId: f.account }
          : { platform: f.platform },
    );
  const channels =
    data?.channels.filter(
      (c) =>
        (!f.platform || c.platform === f.platform) &&
        (!f.account || f.account === c.id),
    ) ?? [];
  const last = channels
    .map((c) => c.synced)
    .filter(Boolean)
    .sort()
    .at(-1);
  useEffect(() => {
    if (
      !entry ||
      entry.id !== selected ||
      !readKey ||
      !data ||
      ["Automation", "Insights"].includes(view) ||
      seen.includes(entry.id)
    )
      return;
    const next = [entry.id, ...seen].slice(0, 500);
    mark(next);
    try {
      localStorage.setItem(readKey, JSON.stringify(next));
    } catch {
      /* Storage may be unavailable in a private browsing session. */
    }
  }, [entry, view, readKey, selected, seen, data]);
  const unread = recent.filter((r) => !seen.includes(r.id)).length;
  const automated = data
    ? automationStatus(
        data.config,
        data.channels,
        !!data.auto && !data.readOnly,
      )
    : null;
  const attention = recent.filter(review).length;
  const reviewIds = useRef<Set<string> | null>(null);
  const [alertId, alertReview] = useState("");
  useEffect(() => {
    if (!data) {
      reviewIds.current = null;
      alertReview("");
      return;
    }
    const ids = new Set(
      data.posts.flatMap((p) =>
        p.comments
          .filter(
            (r) =>
              r.status !== "Resolved" &&
              (r.requiresReview ||
                r.state === "UNKNOWN" ||
                r.state === "FAILED"),
          )
          .map((r) => r.id),
      ),
    );
    const prior = reviewIds.current;
    const newest = prior && [...ids].find((id) => !prior.has(id));
    if (newest) {
      alertReview(newest);
      window.dispatchEvent(new Event("showwork:comment-review"));
    } else alertReview((current) => (ids.has(current) ? current : ""));
    reviewIds.current = ids;
  }, [data]);

  const [left, setLeft] = useState(28),
    [hidden, hide] = useState(false);
  const desk = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function close(e: Event) {
      const escape = e instanceof KeyboardEvent;
      if (escape && e.key !== "Escape") return;
      const root = desk.current;
      if (!root) return;
      root
        .querySelectorAll<HTMLDetailsElement>("details[data-popup][open]")
        .forEach((menu) => {
          if (!escape && menu.contains(e.target as Node)) return;
          if (escape && menu.contains(document.activeElement))
            menu.querySelector("summary")?.focus();
          menu.open = false;
        });
      if (escape || !(e.target as Element).closest?.("[data-filter]")) {
        if (escape && root.querySelector("[data-filter][aria-expanded=true]"))
          root.querySelector<HTMLButtonElement>("button[data-filter]")?.focus();
        expand(false);
      }
    }
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  const navigation = (
    <>
      {" "}
      <nav className={s.views} aria-label="Comments workspace">
        {primary.map((name) => (
          <button
            key={name}
            aria-pressed={
              name === (primary.includes(view) ? view : "All comments")
            }
            onClick={() => {
              configure("");
              setView(name);
              select("");
              page("posts");
              collapse(true);
            }}
          >
            {name}
            {name === "All comments" && unread > 0 && (
              <span aria-label={unread + " unread comments"}>
                {unread} unread
              </span>
            )}
          </button>
        ))}
      </nav>
      {alertId && (
        <div className={s.reviewAlert} role="status">
          <button
            onClick={() => {
              update(empty);
              period(0);
              setView("Needs review");
              select(alertId);
              page("feed");
              alertReview("");
            }}
          >
            A comment needs your attention · Review now
          </button>
          <button
            aria-label="Dismiss review notice"
            onClick={() => alertReview("")}
          >
            ×
          </button>
        </div>
      )}
    </>
  );
  if (view === "Automation")
    return (
      <div className={s.root}>
        {navigation}
        <Notice feed={feed} />
        {data && (
          <CommentAutomation
            key={JSON.stringify([
              calendarId,
              data.actor,
              data.readOnly,
              data.revision,
            ])}
            initial={target}
            data={data}
            feed={feed}
          />
        )}
      </div>
    );
  if (view === "Insights")
    return (
      <div className={s.root}>
        {navigation}
        <select
          aria-label="Insights period"
          value={range}
          onChange={(e) => setRange(Number(e.target.value))}
        >
          {[7, 30, 90].map((n) => (
            <option key={n} value={n}>
              Last {n} days
            </option>
          ))}
        </select>
        <ReportingComments
          key={range}
          calendarId={calendarId}
          platform=""
          from={new Date(Date.now() - (range - 1) * 86400000)
            .toISOString()
            .slice(0, 10)}
          to={new Date().toISOString().slice(0, 10)}
        />
      </div>
    );
  return (
    <div className={s.root} ref={desk}>
      <header className={s.top}>
        <h2>Comments</h2>{" "}
        {data && (
          <div className={s.syncStatus}>
            <details data-popup>
              <summary>
                <span className={s.signal} data-ok={feed.live && !feed.error} />
                {feed.error
                  ? "Refresh failed"
                  : feed.refreshing
                    ? "Syncing…"
                    : data.readOnly
                      ? "Local preview"
                      : feed.live
                        ? "Live updates"
                        : "Periodic refresh"}
              </summary>
              <div>
                {channels.filter((c) => c.available).length}/{channels.length}{" "}
                connected
                {channels.some(
                  (c) => !c.available || c.previewFailures || c.syncFailedAt,
                )
                  ? " · Check channels"
                  : ""}
                {" · "}
                {last
                  ? "Last successful sync " + when(last)
                  : "No confirmed sync"}
                {channels.map((c) => (
                  <small key={c.id}>
                    {label(c.platform)} · {c.name} ·{" "}
                    {!c.available
                      ? "Check comment permissions in Channels"
                      : c.previewFailures || c.syncFailedAt
                        ? "Sync failed"
                        : "Connected"}
                    {c.synced
                      ? " · Last success " + when(c.synced)
                      : " · Awaiting sync"}
                  </small>
                ))}
                <small>
                  {data.readOnly
                    ? "Local preview · Background updates require the workspace server."
                    : "Updates include comments from connected channels."}
                </small>
              </div>
            </details>
            <button
              type="button"
              onClick={() => setView("Automation")}
              data-attention={automated === "Requires Attention"}
            >
              Automation · {automated}
            </button>
            <span className={s.sr} role="status">
              {unread} unread, {stats.open} unanswered, {attention} need review
            </span>
          </div>
        )}
        {data && (
          <CommentSetup
            key={calendarId + data.actor}
            calendarId={calendarId}
            data={data}
            feed={feed}
          />
        )}
        <label className={s.range}>
          <CalendarDays size={16} />
          <select
            aria-label="Comment period"
            value={days}
            onChange={(e) => {
              period(Number(e.target.value));
              update({ ...f, from: "", to: "" });
              page("posts");
            }}
          >
            <option value={0}>
              {f.from || f.to ? "Custom dates" : "All dates"}
            </option>
            {[7, 30, 90].map((n) => (
              <option key={n} value={n}>
                Last {n} days
              </option>
            ))}
          </select>
        </label>
        <button
          data-filter
          aria-expanded={filters}
          onClick={() => expand(!filters)}
        >
          <SlidersHorizontal size={15} />
          Filters
        </button>
        {data?.canSync && (
          <button
            disabled={busy || !channels.some((c) => c.available)}
            onClick={() => void sync()}
          >
            <RefreshCw size={15} className={busy ? s.spin : ""} />
            Sync comments
          </button>
        )}
        {filters && (
          <div data-filter className={s.tools}>
            {filter("status", "All statuses", [
              "Unanswered",
              "Replied",
              "Resolved",
              "Unconfirmed",
            ])}
            {filter("platform", "All platforms", [
              ...new Set(data?.channels.map((c) => c.platform)),
            ])}
            {filter(
              "account",
              "All accounts",
              data?.channels.filter(
                (c) => !f.platform || f.platform === c.platform,
              ) ?? [],
            )}
            {filter("sentiment", "All sentiments", sentiments)}
            {filter("category", "All categories", categories)}
            {filter("member", "Assigned to", [
              { id: "none", name: "Unassigned" },
              ...(data?.team ?? []),
            ])}
            {(["from", "to"] as const).map((k) => (
              <label key={k}>
                {label(k)}{" "}
                <input
                  type="date"
                  value={f[k]}
                  onChange={(e) => {
                    period(0);
                    change(k, e.target.value);
                  }}
                />
              </label>
            ))}
            <button
              onClick={() => {
                update(empty);
                period(0);
                setView("All comments");
                page("posts");
              }}
            >
              Clear filters
            </button>
            <button className={s.primary} onClick={() => expand(false)}>
              Done
            </button>
          </div>
        )}
      </header>
      {navigation}{" "}
      <div className={s.summary}>
        {tiles.map(({ title, icon: Icon, value, prior }, i) => {
          const delta =
            days && !data?.truncated && value != null && prior && recent.length
              ? Math.round(((value - prior) / prior) * 100)
              : 0;
          return (
            <button
              key={title}
              data-tip={
                [
                  "View all comments",
                  "View response insights",
                  "View timing insights",
                  "View purchase enquiries",
                ][i]
              }
              onClick={() =>
                setView(
                  i === 0
                    ? "All comments"
                    : i === 3
                      ? "Purchase intent"
                      : "Insights",
                )
              }
            >
              <Icon size={19} />
              <span>
                {title}
                <strong>
                  {!data ||
                  !data.channels.length ||
                  value == null ||
                  (i === 3 && recent.length && !recent.some((r) => r.intent))
                    ? "—"
                    : i === 1
                      ? Math.round(value) + "%"
                      : i === 2
                        ? duration(value)
                        : value.toLocaleString()}
                  {!!delta && (
                    <small
                      title="Change from previous period in synced comments"
                      data-good={i === 2 ? delta < 0 : delta > 0}
                    >
                      {delta > 0 ? "+" : ""}
                      {delta}%
                    </small>
                  )}
                </strong>
              </span>
            </button>
          );
        })}
      </div>
      {all && (
        <nav className={s.views} aria-label="Comment views">
          {tabs.map(([name, count]) => (
            <button
              key={name}
              aria-pressed={name === view}
              onClick={() => {
                setView(name);
                select("");
                page("posts");
                collapse(true);
              }}
            >
              {name === "All comments" ? "All" : name}
              {count !== null && data && <span>{count}</span>}
            </button>
          ))}
        </nav>
      )}
      <Notice feed={feed} />
      {data && !!data.channels.length && (
        <div
          className={s.layout}
          data-hidden={hidden}
          style={
            {
              "--left": left + "%",
            } as React.CSSProperties
          }
          data-mobile={mobile}
          data-collapse={collapsed || !post}
          data-all={all}
        >
          <aside className={s.posts}>
            <div className={s.bar}>
              <strong>
                {all ? "Comments" : "Published posts"} ·{" "}
                {all ? rows.length : visible.length}
              </strong>{" "}
              <label className={s.search}>
                <Search size={17} />
                <input
                  aria-label="Search comments"
                  value={f.q}
                  placeholder={all ? "Search comments…" : "Search posts…"}
                  onChange={(e) => change("q", e.target.value)}
                />
              </label>
              <button
                aria-label="Prioritise unanswered enquiries and complaints"
                title={
                  priority
                    ? "Needs attention first · Switch to newest"
                    : "Newest first · Prioritise enquiries"
                }
                aria-pressed={priority}
                onClick={() => sort(!priority)}
              >
                <ArrowDownWideNarrow size={18} />
              </button>
            </div>
            {all ? (
              <>
                {!rows.length && (
                  <p className={s.empty}>
                    No comments match your search or filters.
                  </p>
                )}
                {rows.map(({ p, r }) => (
                  <button
                    className={s.preview}
                    key={r.id}
                    aria-current={entry?.id === r.id}
                    onClick={() => {
                      select(r.id);
                      collapse(true);
                      page("feed");
                    }}
                  >
                    <span className={s.conversationAvatar}>
                      <Photo src={r.avatar} name={r.author || "?"} />
                    </span>
                    <span className={s.conversationPreview}>
                      <span className={s.conversationName}>
                        <strong>{r.author || "Customer"}</strong>
                        <span title={label(p.channel.platform)}>
                          <PlatformBrandIcon
                            platform={p.channel.platform}
                            size={15}
                          />
                        </span>
                      </span>
                      <span className={s.conversationExcerpt}>{r.text}</span>
                      <span className={s.conversationStatus}
                        data-status={r.status}>
                        {r.status}
                      </span>
                    </span>
                    <small>
                      {new Date(r.at).toLocaleDateString(undefined, {
                        day: "numeric",
                        month: "short",
                      })}
                      {!seen.includes(r.id) && (
                        <i role="img" aria-label="Unread" title="Unread" />
                      )}
                    </small>
                  </button>
                ))}
              </>
            ) : (
              <>
                {!visible.length && (
                  <p className={s.empty}>
                    No posts match this selection.
                  </p>
                )}
                {visible.map(({ p, comments }) => {
                  const open = p.comments.filter(
                    (c) => c.status === "Unanswered",
                  ).length;
                  return (
                    <div className={s.postRow} key={p.id}>
                      {" "}
                      <button
                        className={s.post}
                        aria-label={
                          label(p.channel.platform) +
                          " · " +
                          p.channel.name +
                          " · " +
                          (p.caption || "Media post") +
                          " · " +
                          open +
                          " unanswered"
                        }
                        aria-current={p.id === post?.id}
                        onClick={() => {
                          selectPost(p.id);
                          select(comments[0]?.id ?? "");
                          page("feed");
                        }}
                      >
                        <span className={s.face}>
                          <Photo src={p.thumbnail} />
                        </span>
                        <span>
                          <span className={s.postCaptionLine}>
                            <PlatformBrandIcon
                              platform={p.channel.platform}
                              size={15}
                            />
                            <strong>{p.caption || "Media post"}</strong>
                          </span>
                          <small>
                            {when(p.date)}{" "}
                            {open > 0 && <b> · {open} unanswered</b>}
                          </small>
                        </span>
                      </button>
                      {p.comments.some((c) => !seen.includes(c.id)) && (
                        <i className={s.dot} title="Unread" />
                      )}
                      <details
                        data-popup
                        onToggle={placeMenu}
                        className={s.menu}
                      >
                        <summary aria-label="Post actions">
                          <Ellipsis size={16} />
                        </summary>
                        <div
                          onClick={(e) =>
                            e.currentTarget
                              .closest("details")
                              ?.removeAttribute("open")
                          }
                        >
                          {safe(p.url) && (
                            <a
                              href={safe(p.url)}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Original post <ArrowUpRight size={14} />
                            </a>
                          )}
                          {data.canSync && p.channel.available && (
                            <button
                              disabled={busy}
                              onClick={() => void sync(p)}
                            >
                              Sync this post
                            </button>
                          )}
                          <button
                            onClick={() => {
                              configure("p/" + p.id);
                              setView("Automation");
                            }}
                          >
                            Post automation
                          </button>
                          <small>
                            {p.channel.name} · {p.comments.length} synced ·{" "}
                            <b>{open} unanswered</b>
                          </small>
                          <small>
                            {responseStats(p.comments).rate == null
                              ? "—"
                              : Math.round(responseStats(p.comments).rate!) +
                                "%"}{" "}
                            response · {p.comments.filter(purchase).length}{" "}
                            buying signals ·{" "}
                            {data.config?.paused
                              ? "Paused"
                              : (data.config?.posts[p.id]?.mode ??
                                data.config?.accounts[p.channel.id]?.mode ??
                                (data.revision
                                  ? data.config.workspace.mode
                                  : p.autoReply
                                    ? "Auto"
                                    : "Manual"))}
                          </small>
                        </div>
                      </details>
                    </div>
                  );
                })}
              </>
            )}{" "}
          </aside>
          {!hidden && <Divider side="left" value={left} resize={setLeft} />}
{" "}
          <main className={s.feed} key={all ? entry?.id : post?.id}>
            <div className={s.bar}>
              <button
                className={s.toggle}
                aria-label="Toggle list"
                aria-expanded={!hidden}
                onClick={() => hide(!hidden)}
              >
                <PanelLeft size={17} />
              </button>{" "}
              <button
                className={s.back}

                onClick={() => page("posts")}
                aria-label={all ? "Back to comments" : "Back to posts"}
              >
                <ChevronLeft size={16} />
              </button>
              {all && entry && post ? (
                <div className={s.conversationHeader}>
                  <Photo src={entry.avatar} name={entry.author || "?"} />
                  <div className={s.conversationHeaderIdentity}>
                    <strong>{entry.author || "Customer"}</strong>
                    <span>
                      <PlatformBrandIcon
                        platform={post.channel.platform}
                        size={14}
                      />
                      {label(post.channel.platform)} · Public comment
                    </span>
                  </div>
                  <span className={s.headerStatus}
                    data-status={entry.status}>
                    {entry.status}
                  </span>
                </div>
              ) : (
                "Comments · " + rows.length
              )}

            </div>

            {post && (
              <div className={s.postContextHeader}>
                <div className={s.compactPost}>
                  <Photo src={post.thumbnail} />
                  <div className={s.compactPostCopy}>
                    <div className={s.postIdentity}>
                      <PlatformBrandIcon
                        platform={post.channel.platform}
                        size={15}
                      />
                      <strong>{post.channel.name}</strong>
                      <small>{when(post.date)}</small>
                    </div>
                    <p>{post.caption || "Media post"}</p>
                    <small>{post.comments.length} synced comments</small>
                  </div>
                  <button
                    className={s.contextTrigger}
                    aria-label="More post and comment details"
                    aria-expanded={!collapsed}
                    title="More details"
                    onClick={() => collapse(!collapsed)}
                  >
                    <Ellipsis size={21} />
                  </button>
                </div>
                {!collapsed && (
                  <div className={s.contextDetails}>
              <details className={s.fold}>
                <summary>Published post</summary>{" "}
                <section>
                  <Photo src={post.thumbnail} />
                  <strong>{post.channel.name}</strong>
                  <small>
                    {label(post.channel.platform)} · {when(post.date)}
                  </small>
                  <Caption text={post.caption || ""} key={post.id} />
                  {safe(post.url) && (
                    <a href={safe(post.url)} target="_blank" rel="noreferrer">
                      Original post <ArrowUpRight size={14} />
                    </a>
                  )}
                  <div className={s.metrics}>
                    {Object.entries(post.metrics).map(([k, v]) => (
                      <small key={k}>
                        {label(k)}
                        <strong>{v?.toLocaleString() ?? "—"}</strong>
                      </small>
                    ))}
                  </div>
                  <small>
                    {post.channel.available
                      ? "Last account sync · " + when(post.channel.synced)
                      : "Reconnect this account with comment permissions."}
                  </small>
                  {data.canSync && post.channel.available && (
                    <button disabled={busy} onClick={() => void sync(post)}>
                      Sync this post
                    </button>
                  )}
                  <button
                    onClick={() => {
                      configure("p/" + post.id);
                      setView("Automation");
                    }}
                  >
                    Post automation
                  </button>
                  {data.canManage &&
                    !data.revision &&
                    (post.autoReply ||
                      (data.auto &&
                        post.channel.ai &&
                        post.channel.available)) && (
                      <CommentAutoReplyToggle
                        key={post.id}
                        calendarId={calendarId}
                        enabled={post.autoReply}
                        postId={post.settingId}
                        imported={post.imported}
                        onChange={() => void feed.reload()}
                      />
                    )}
                </section>
              </details>{" "}
              {entry && (
                <details data-details open className={s.fold} key={entry.id}>
                  <summary>Customer and comment details</summary>
                  <section>
                    {" "}
                    <div className={s.detail}>
                      Sentiment{" "}
                      <strong data-tone={entry.sentiment}>
                        {entry.sentiment
                          ? label(entry.sentiment)
                          : "Unavailable"}
                      </strong>
                    </div>
                    <div className={s.detail}>
                      Classification{" "}
                      <strong>
                        {entry.intent ? label(entry.intent) : "Unclassified"}
                      </strong>
                    </div>
                    <div className={s.detail}>
                      Purchase intent{" "}
                      <strong>
                        {entry.intent === "PURCHASE_INTENT"
                          ? "Detected"
                          : entry.intent
                            ? "Not flagged"
                            : "Unavailable"}
                      </strong>
                    </div>
                    <div className={s.detail}>
                      Status <strong>{entry.status}</strong>
                    </div>
                    {data.canReply &&
                      entry.state === "NONE" &&
                      entry.status !== "Resolved" && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            void act(
                              entry.requiresReview &&
                                entry.assignedTo === data.actor
                                ? "resume"
                                : "takeover",
                              { commentId: entry.id },
                            )
                          }
                        >
                          {entry.requiresReview &&
                          entry.assignedTo === data.actor
                            ? "Resume automation"
                            : "Take over"}
                        </button>
                      )}
                    {entry.requiresReview && (
                      <small>Paused for human review</small>
                    )}
                    {data.activity
                      ?.filter((a) => a.commentId === entry.id)
                      .map((a) => (
                        <small key={a.id}>
                          {when(a.createdAt)} · {a.action} · {a.reason}
                        </small>
                      ))}
                    {entry.estimatedFields && (
                      <small>
                        Estimated from wording · {entry.estimatedFields}
                      </small>
                    )}
                    {data.readOnly && (
                      <small>
                        Live preview · Assignment and notes are disabled.
                      </small>
                    )}
                    {data.canReply && (
                      <details>
                        <summary>Edit classification</summary>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const form = new FormData(e.currentTarget);
                            void act("classify", {
                              commentId: entry.id,
                              category: form.get("category"),
                              sentiment: form.get("sentiment"),
                            });
                          }}
                        >
                          {(
                            [
                              ["category", categories, entry.intent],
                              ["sentiment", sentiments, entry.sentiment],
                            ] as const
                          ).map(([name, opts, val]) => (
                            <select
                              key={name}
                              required
                              aria-label={name}
                              name={name}
                              defaultValue={val ?? ""}
                            >
                              <option value="">Choose {name}</option>
                              {opts.map((o) => (
                                <option value={o} key={o}>
                                  {label(o)}
                                </option>
                              ))}
                            </select>
                          ))}
                          <button disabled={busy}>Save classification</button>
                        </form>
                      </details>
                    )}
                    {!data.readOnly && (
                      <label>
                        Assigned to
                        <select
                          data-assign
                          disabled={busy || !data.canReply}
                          value={entry.assignedTo ?? ""}
                          onChange={(e) =>
                            void act("assign", {
                              commentId: entry.id,
                              member: e.target.value || null,
                            })
                          }
                        >
                          <option value="">Unassigned</option>
                          {data.team.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {entry.lead ? (
                      <p>
                        Lead · {entry.lead.name} · {label(entry.lead.status)}
                      </p>
                    ) : (
                      data.canLead && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            void act("lead", { commentId: entry.id })
                          }
                        >
                          Convert to lead
                        </button>
                      )
                    )}
                    {!data.readOnly && <h3>Internal notes</h3>}
                    {entry.notes.map((n) => (
                      <div key={n.id}>
                        <small>
                          {team(n.actorId)} · {when(n.createdAt)}
                        </small>
                        <p>{n.body}</p>
                      </div>
                    ))}
                    {data.canReply && (
                      <>
                        <textarea
                          aria-label="Private team note"
                          maxLength={2000}
                          placeholder="Add a private note…"
                          value={drafts["note" + entry.id] ?? ""}
                          onChange={(e) =>
                            draft("note" + entry.id, e.target.value)
                          }
                        />
                        <button
                          disabled={busy || !drafts["note" + entry.id]?.trim()}
                          onClick={async () => {
                            if (
                              (
                                await act("note", {
                                  commentId: entry.id,
                                  text: drafts["note" + entry.id],
                                })
                              )?.ok
                            )
                              draft("note" + entry.id, "");
                          }}
                        >
                          Add note
                        </button>
                      </>
                    )}
                  </section>
                </details>
              )}

                  </div>
                )}
              </div>
            )}
            {!rows.length && (
              <p className={s.empty}>
                <MessageCircle />
                {data.posts.some((p) => p.comments.length)
                  ? "No comments match this view."
                  : "No comments found on the posts checked."}
                {all && (
                  <button
                    onClick={() => {
                      setView("By post");
                      page("posts");
                    }}
                  >
                    Browse posts
                  </button>
                )}
              </p>
            )}
            {(all ? (active ? [active] : []) : rows).map(({ r, p }) => {
              const action = (
                name: string,
                opts: Record<string, unknown> = {},
              ) => act(name, { commentId: r.id, ...opts });
              const delivery = deliveryStatus(r, feed.pending === r.id);
              const copy = drafts[r.id] ?? "";
              const sendable =
                (data.canReply || !!r.previewTarget) &&
                p.channel.available &&
                !r.hidden &&
                (r.state === "NONE" ||
                  r.state === "SENT" ||
                  r.state === "FAILED") &&
                r.status !== "Resolved";
              return (
                <article
                  key={r.id}
                  className={s.thread}
                  data-active={r.id === entry?.id}
                  onClick={() => select(r.id)}
                >
                  <div className={s.line}>
                    <Photo src={r.avatar} name={r.author || "?"} />
                    <button
                      className={s.person}
                      onClick={() => pick(r.id)}
                      title="View customer details"
                    >
                      {r.author || "Customer"}
                    </button>
                    <small>{when(r.at)}</small>
                    <details data-popup onToggle={placeMenu} className={s.menu}>
                      <summary
                        aria-label="Comment actions"
                        title="Comment actions"
                      >
                        <Ellipsis size={18} />
                      </summary>
                      <div
                        onClick={(e) =>
                          e.currentTarget
                            .closest("details")
                            ?.removeAttribute("open")
                        }
                      >
                        <button onClick={() => pick(r.id)}>View details</button>
                        {!data.readOnly && data.canReply && (
                          <button
                            onClick={() => {
                              pick(r.id);
                              requestAnimationFrame(() =>
                                desk.current
                                  ?.querySelector<HTMLSelectElement>(
                                    "[data-assign]",
                                  )
                                  ?.focus(),
                              );
                            }}
                          >
                            Assign
                          </button>
                        )}
                        {data.canLead && !r.lead && (
                          <button
                            disabled={busy}
                            onClick={() => void action("lead")}
                          >
                            Convert to lead
                          </button>
                        )}{" "}
                        {safe(r.url || p.url) && (
                          <a
                            href={safe(r.url || p.url)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Open {r.url ? "comment" : "post"}
                          </a>
                        )}
                        {data.canReply && (
                          <button
                            disabled={busy}
                            onClick={() =>
                              void action(
                                r.status === "Resolved" ? "reopen" : "resolve",
                              )
                            }
                          >
                            {r.status === "Resolved" ? "Reopen" : "Resolve"}
                          </button>
                        )}
                        {data.canReply &&
                          data.canManage &&
                          p.channel.available &&
                          p.channel.platform !== "TIKTOK" &&
                          r.state !== "SENDING" && (
                            <>
                              {p.channel.platform === "FACEBOOK" && (
                                <button
                                  disabled={busy}
                                  onClick={() =>
                                    void action(r.liked ? "unlike" : "like")
                                  }
                                >
                                  {r.liked ? "Unlike" : "Like"}
                                </button>
                              )}
                              <button
                                disabled={busy}
                                onClick={() =>
                                  void action(r.hidden ? "unhide" : "hide")
                                }
                              >
                                {r.hidden ? "Unhide" : "Hide"}
                              </button>
                              <button
                                disabled={busy}
                                onClick={() => {
                                  if (
                                    confirm(
                                      "Permanently delete this public comment and its team notes?",
                                    )
                                  )
                                    void action("delete");
                                }}
                              >
                                Delete
                              </button>
                            </>
                          )}
                      </div>
                    </details>
                  </div>
                  <p className={s.bubble}>{r.text}</p>
                  <div className={s.line}>
                    <small data-status={r.status}>
                      {r.status === "Unconfirmed" ? "Delivery" : r.status}
                      {r.hidden ? " · Hidden" : ""}
                    </small>
                    {delivery && (
                      <small
                        role="status"
                        className={s.delivery}
                        data-state={delivery}
                      >
                        {delivery}
                      </small>
                    )}
                    <small>
                      {r.intent && label(r.intent)}
                      {r.assignedTo && " · " + team(r.assignedTo)}
                    </small>
                  </div>
                  {r.replies.map((a) => (
                    <div
                      key={a.id}
                      className={s.reply}
                      data-owner={a.owner ? "team" : "customer"}
                    >
                      <small>
                        {a.owner ? "Your team" : a.author || "Customer"} ·{" "}
                        {when(a.at)}
                      </small>
                      <p>{a.text}</p>
                    </div>
                  ))}
                  {r.state === "UNKNOWN" && (
                    <small>Check the original post before sending again.</small>
                  )}
                  {sendable && (
                    <>
                      {entry?.id !== r.id && (
                        <button
                          className={s.link}
                          onClick={(event) => {
                            const article =
                              event.currentTarget.closest("article");
                            select(r.id);
                            requestAnimationFrame(() =>
                              article?.querySelector("textarea")?.focus(),
                            );
                          }}
                        >
                          Reply
                        </button>
                      )}
                      {entry?.id === r.id && (
                        <>
                          {!data.readOnly &&
                            p.channel.ai &&
                            (suggestions[r.id] || r.suggestion) && (
                              <div className={s.ai}>
                                <strong>
                                  <Sparkles size={14} /> AI suggestion
                                </strong>
                                <p>{suggestions[r.id] || r.suggestion}</p>
                                {["Use reply", "Edit"].map((t) => (
                                  <button
                                    key={t}
                                    onClick={(e) => {
                                      if (
                                        copy &&
                                        !confirm("Replace your draft?")
                                      )
                                        return;
                                      draft(
                                        r.id,
                                        suggestions[r.id] || r.suggestion || "",
                                      );
                                      const field = e.currentTarget
                                        .closest("article")
                                        ?.querySelector("textarea");
                                      field?.focus();
                                      if (t === "Edit") field?.select();
                                    }}
                                  >
                                    {t}
                                  </button>
                                ))}
                              </div>
                            )}
                          <div className={s.compose}>
                            <div className={s.composerHeading}>
                              <span>
                                <PlatformBrandIcon
                                  platform={p.channel.platform}
                                  size={15}
                                />
                                Reply publicly
                              </span>
                              <small>{p.channel.name}</small>
                            </div>
                            {data.readOnly && (
                              <small>
                                Sending posts a real public reply from{" "}
                                {p.channel.name}.
                              </small>
                            )}
                            <textarea
                              aria-label="Public reply"
                              disabled={busy}
                              maxLength={1000}
                              placeholder={
                                r.status === "Replied"
                                  ? "Write a follow-up reply…"
                                  : "Write a public reply…"
                              }
                              value={copy}
                              onChange={(e) => draft(r.id, e.target.value)}
                            />
                            <div className={s.line}>
                              {!data.readOnly && p.channel.ai && (
                                <button
                                  title="Prepare an editable reply from Business Knowledge"
                                  disabled={busy}
                                  onClick={async () => {
                                    if (
                                      copy &&
                                      !confirm(
                                        "Replace your draft with a suggestion?",
                                      )
                                    )
                                      return;
                                    const suggestion = (await action("suggest"))
                                      ?.draft;
                                    if (suggestion)
                                      suggest((old) => ({
                                        ...old,
                                        [r.id]: suggestion,
                                      }));
                                  }}
                                >
                                  <Sparkles size={14} />
                                  {suggestions[r.id] || r.suggestion
                                    ? "Regenerate suggestion"
                                    : "Suggest reply"}
                                </button>
                              )}
                              <small className={s.characterCount}>
                                {copy.length}/1000
                              </small>
                              <button
                                className={s.primary}
                                disabled={busy || !copy.trim()}
                                onClick={async () => {
                                  if (
                                    (await action("reply", { text: copy }))?.ok
                                  )
                                    draft(r.id, "");
                                }}
                              >
                                <Send size={14} />
                                {feed.pending === r.id
                                  ? "Sending…"
                                  : "Send reply"}
                              </button>
                            </div>
                          </div>
                        </>
                      )}
                    </>
                  )}
                </article>
              );
            })}
          </main>

        </div>
      )}
    </div>
  );
}
