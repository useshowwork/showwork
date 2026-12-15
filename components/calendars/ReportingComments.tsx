"use client";

import UiSymbol from "@/components/ui/UiSymbol";
import { useCallback, useEffect, useState } from "react";
import CommentAutoReplyToggle from "./CommentAutoReplyToggle";

type Reply = { id: string; author: string | null; text: string; at: string };
type Comment = {
  id: string;
  author: string | null;
  text: string;
  commentedAt: string;
  replies: Reply[];
  sentReply: Reply | null;
  sentiment: string | null;
  intent: string | null;
  topic: string | null;
  suggestedReply: string | null;
  requiresReview: boolean;
  sendState: string;
};
type Post = {
  id: string;
  calendarPostId: string | null;
  platformPostId: string;
  platform: string;
  caption: string | null;
  publishedAt: string | null;
  permalink: string | null;
  autoReply: boolean;
  comments: Comment[];
};
type Report = {
  tikTokEnabled: boolean;
  configured: boolean;
  canManage: boolean;
  canReply: boolean;
  canSync: boolean;
  channels: { platform: string; available: boolean }[];
  posts: Post[];
};

const platformPresentation = (platform: string) =>
  platform === "TIKTOK"
    ? { label: "TikTok", badge: "bg-slate-900 text-white" }
    : platform === "INSTAGRAM"
      ? {
          label: "Instagram",
          badge: "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200",
        }
      : {
          label: "Facebook",
          badge: "bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200",
        };

function postTitle(post: Post) {
  const caption = post.caption?.replace(/\s+/g, " ").trim();
  return caption || "Published post";
}

function postDate(value: string | null) {
  return value
    ? new Intl.DateTimeFormat(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(new Date(value))
    : "Date unavailable";
}

function ReplyEditor({
  comment,
  onSend,
}: {
  comment: Comment;
  onSend: (text: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState(comment.suggestedReply ?? "");
  const [sending, setSending] = useState(false);
  return (
    <form
      className="mt-3 space-y-2"
      onSubmit={async (event) => {
        event.preventDefault();
        setSending(true);
        try {
          await onSend(draft.trim());
        } finally {
          setSending(false);
        }
      }}
    >
      <label className="block text-xs font-semibold text-slate-700">
        {comment.suggestedReply ? "Suggested reply" : "Public reply"}
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={1000}
          rows={2}
          className="mt-1 block w-full rounded-lg border border-slate-300 p-2 text-sm font-normal"
        />
      </label>
      <button
        type="submit"
        disabled={!draft.trim() || sending}
        className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
      >
        {sending ? "Sending…" : "Send reply"}
      </button>
    </form>
  );
}

export default function ReportingComments({
  calendarId,
  platform,
}: {
  calendarId: string;
  platform: string;
}) {
  const endpoint = `/api/calendars/${calendarId}/reporting/comments`;
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [reviewOnly, setReviewOnly] = useState(false);
  const [topicFilter, setTopicFilter] = useState<string | null>(null);
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const response = await fetch(
        `${endpoint}?platform=${encodeURIComponent(platform)}`,
        { cache: "no-store", signal },
      );
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error ?? "Could not load comments.");
      if (!signal?.aborted) setReport(data);
    },
    [endpoint, platform],
  );
  useEffect(() => {
    const abort = new AbortController();
    void load(abort.signal).catch((cause) => {
      if (!abort.signal.aborted) setError(cause.message);
    });
    return () => abort.abort();
  }, [load]);
  async function action(body: object) {
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      await load();
      if (!response.ok)
        throw new Error(data.error ?? "Could not update comments.");
      if (data.failed)
        setError(
          "Some posts could not be synced. Check the channel’s comment permissions and try again.",
        );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not update comments.",
      );
    }
  }
  async function sync(platformPostId?: string) {
    setSyncing(true);
    try {
      await action({ action: "sync", platformPostId });
    } finally {
      setSyncing(false);
    }
  }
  const comments = report?.posts.flatMap((post) => post.comments) ?? [];
  const topics = new Map<string, number>();
  for (const comment of comments)
    if (comment.topic && comment.intent === "ENQUIRY")
      topics.set(comment.topic, (topics.get(comment.topic) ?? 0) + 1);
  const topTopics = [...topics]
    .sort((a, b) => b[1] - a[1])
    .filter(([, count]) => count > 1)
    .slice(0, 3);

  const visible = (comment: Comment) =>
    (!reviewOnly || comment.requiresReview) &&
    (!topicFilter || comment.topic === topicFilter);

  return (
    <section className="grid min-w-0 gap-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Comments</h2>
          <p className="text-sm text-slate-600">
            {report?.tikTokEnabled
              ? "Instagram, Facebook and TikTok comments and replies grouped by post."
              : "Instagram and Facebook comments and replies grouped by post."}
          </p>
        </div>
        {report?.configured && report.canSync && (
          <button
            type="button"
            disabled={syncing}
            onClick={() => void sync()}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium disabled:opacity-50"
          >
            {syncing ? "Syncing…" : "Sync comments"}
          </button>
        )}
      </header>
      {error && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </p>
      )}
      {!report && !error && (
        <p role="status" className="text-sm text-slate-600">
          Loading comments…
        </p>
      )}
      {report && !report.configured && (
        <p className="rounded-lg bg-white p-3 text-sm text-slate-700">
          Comment access is still being set up.
        </p>
      )}
      {report?.configured &&
        !report.channels.some((channel) => channel.available) && (
          <p className="rounded-lg bg-white p-3 text-sm text-slate-700">
            Connect or reconnect a channel and grant comment access.
            {report.tikTokEnabled &&
              " TikTok requires TikTok Business authorization."}
          </p>
        )}
      {comments.length > 0 && (
        <>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Synced comments", comments.length],
              [
                "Enquiries",
                comments.filter((comment) => comment.intent === "ENQUIRY")
                  .length,
              ],
              [
                "Positive",
                comments.filter((comment) => comment.sentiment === "POSITIVE")
                  .length,
              ],
              [
                "Needs review",
                comments.filter((comment) => comment.requiresReview).length,
              ],
            ].map(([label, count]) => (
              <div
                key={label}
                className="rounded-xl border border-slate-200 bg-white p-3"
              >
                <dt className="text-xs text-slate-600">{label}</dt>
                <dd className="text-xl font-semibold">{count}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-slate-600">
            Insights reflect synced comments on the posts shown.{" "}
            {comments.filter((comment) => !comment.intent).length} awaiting
            analysis.
          </p>
          {topTopics.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-semibold">
                Recommendations from comments
              </h3>
              <ul className="mt-2 space-y-2 text-sm text-slate-700">
                {topTopics.map(([topic, count]) => (
                  <li key={topic}>
                    Address <strong>{topic}</strong> in a future caption or FAQ.
                    It came up in {count} synced enquiries.{" "}
                    <button
                      type="button"
                      className="font-medium text-blue-700 underline"
                      aria-pressed={topicFilter === topic}
                      onClick={() =>
                        setTopicFilter(topicFilter === topic ? null : topic)
                      }
                    >
                      {topicFilter === topic
                        ? "Show all comments"
                        : "View comments"}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={reviewOnly}
              onChange={(event) => setReviewOnly(event.target.checked)}
            />{" "}
            Needs review only
          </label>
        </>
      )}
      {report?.posts
        .filter(
          (post) =>
            (!reviewOnly && !topicFilter) || post.comments.some(visible),
        )
        .map((post) => {
          const platformInfo = platformPresentation(post.platform);
          const commentCount = post.comments.length;
          return (
            <details
              key={post.id}
              className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:border-slate-300"
              open={reviewOnly || topicFilter ? true : undefined}
            >
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-4 sm:px-5 [&::-webkit-details-marker]:hidden">
                <span
                  aria-hidden="true"
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-50 text-lg text-slate-500 transition group-open:rotate-90"
                >
                  <UiSymbol name="chevronRight" />
                </span>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${platformInfo.badge}`}
                >
                  {platformInfo.label}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-900 sm:text-base">
                    {postTitle(post)}
                  </span>
                  <span className="mt-1 block text-xs text-slate-500">
                    <time dateTime={post.publishedAt ?? undefined}>
                      {postDate(post.publishedAt)}
                    </time>
                  </span>
                </span>
                <span
                  className={`hidden shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold sm:inline-flex ${commentCount ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
                >
                  {commentCount
                    ? `${commentCount} comment${commentCount === 1 ? "" : "s"}`
                    : "No comments"}
                </span>
              </summary>
              <div className="border-t border-slate-100 bg-slate-50/60 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                  <p className="text-sm text-slate-600">
                    {commentCount
                      ? `${commentCount} synced comment${commentCount === 1 ? "" : "s"} on this post.`
                      : "No comments have been synced for this post yet."}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 text-sm">
                    {post.permalink?.startsWith("https://") && (
                      <a
                        className="font-semibold text-blue-700 hover:text-blue-800"
                        href={post.permalink}
                        target="_blank"
                        rel="noreferrer"
                      >
                        View post <UiSymbol name="upRight" />
                      </a>
                    )}
                    {report.configured && report.canSync && (
                      <button
                        type="button"
                        disabled={syncing}
                        onClick={() => void sync(post.platformPostId)}
                        className="font-semibold text-blue-700 hover:text-blue-800 disabled:opacity-50"
                      >
                        {syncing ? "Syncing…" : "Sync this post"}
                      </button>
                    )}
                  </div>
                </div>
                <div className="mt-4 grid gap-4">
                  {report.configured && report.canManage && (
                    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                      <CommentAutoReplyToggle
                        calendarId={calendarId}
                        postId={post.calendarPostId ?? post.id}
                        imported={!post.calendarPostId}
                        enabled={post.autoReply}
                        onChange={(enabled) =>
                          setReport(
                            (current) =>
                              current && {
                                ...current,
                                posts: current.posts.map((item) =>
                                  item.id === post.id
                                    ? { ...item, autoReply: enabled }
                                    : item,
                                ),
                              },
                          )
                        }
                      />
                    </div>
                  )}
                  {!commentCount && (
                    <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-5 text-center">
                      <p className="text-sm font-medium text-slate-700">
                        Nothing to review yet
                      </p>
                      <p className="mt-1 text-sm text-slate-500">
                        Sync this post when you are ready to check for new
                        comments.
                      </p>
                    </div>
                  )}
                  {post.comments.filter(visible).map((comment) => {
                    const replies = [...comment.replies];
                    if (
                      comment.sentReply &&
                      !replies.some(
                        (reply) => reply.id === comment.sentReply?.id,
                      )
                    )
                      replies.push(comment.sentReply);
                    return (
                      <article
                        key={comment.id}
                        className="rounded-lg border border-slate-200 p-3"
                      >
                        <p className="text-xs text-slate-600">
                          {comment.author || "Commenter"} ·{" "}
                          <time dateTime={comment.commentedAt}>
                            {new Date(comment.commentedAt).toLocaleString()}
                          </time>
                        </p>
                        <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-900">
                          {comment.text || "Comment without text"}
                        </p>
                        {(comment.intent ||
                          comment.sentiment ||
                          comment.requiresReview) && (
                          <p className="mt-2 text-xs text-slate-600">
                            {[
                              comment.intent?.toLowerCase(),
                              comment.sentiment?.toLowerCase(),
                              comment.requiresReview ? "Needs review" : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                        {replies.length > 0 && (
                          <ul className="mt-3 grid gap-2 border-l-2 border-slate-200 pl-3">
                            {replies.map((reply) => (
                              <li key={reply.id} className="text-sm">
                                <span className="font-medium">
                                  {reply.author || "Reply"}
                                </span>
                                <p className="whitespace-pre-wrap break-words">
                                  {reply.text}
                                </p>
                              </li>
                            ))}
                          </ul>
                        )}
                        {["SENDING", "UNKNOWN"].includes(comment.sendState) &&
                          !replies.length && (
                            <p className="mt-2 text-xs text-amber-800">
                              Reply delivery is awaiting confirmation. Check the
                              post before replying again.
                            </p>
                          )}
                        {report.configured &&
                          report.canReply &&
                          comment.sendState === "NONE" && (
                            <ReplyEditor
                              comment={comment}
                              onSend={(text) =>
                                action({
                                  action: "reply",
                                  commentId: comment.id,
                                  text,
                                })
                              }
                            />
                          )}
                      </article>
                    );
                  })}
                </div>
              </div>
            </details>
          );
        })}
      {report && !report.posts.length && (
        <p className="text-sm text-slate-600">
          Published posts from connected channels will appear here after
          reporting sync.
        </p>
      )}
    </section>
  );
}
