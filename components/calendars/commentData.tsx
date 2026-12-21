"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import { ImageIcon, LoaderCircle } from "lucide-react";
import type { commentWorkspace } from "@/lib/socialComments/workspace";
import s from "./Comments.module.css";
type Wire<T> = T extends Date
  ? string
  : T extends object
    ? { [K in keyof T]: Wire<T[K]> }
    : T;
export type Feed = Wire<Awaited<ReturnType<typeof commentWorkspace>>>;
export type Post = Feed["posts"][number];
export type Entry = Post["comments"][number];
export const label = (value: string) =>
  value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/^./, (c) => c.toUpperCase());
export const when = (value: string | null) =>
  value
    ? new Date(value).toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Unavailable";
export function safe(value?: string | null) {
  try {
    const url = new URL(value ?? "");
    return url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}
export function Photo({ src, name }: { src?: string | null; name?: string }) {
  const [failed, set] = useState("");
  return (
    <span className={name ? s.avatar : s.photo}>
      {safe(src) && src !== failed ? (
        <img
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          src={safe(src)}
          onError={() => set(src!)}
        />
      ) : name ? (
        name.slice(0, 1).toUpperCase()
      ) : (
        <ImageIcon size={18} />
      )}
    </span>
  );
}
export function useFeed(calendarId: string, query: string) {
  const endpoint =
    "/api/calendars/" + calendarId + "/reporting/comments?" + query;
  const [data, set] = useState<Feed>(),
    [error, fail] = useState(""),
    [busy, working] = useState(false);
  const [live, connected] = useState(false);
  const [pending, setPending] = useState("");
  const [refreshing, refresh] = useState(false);
  const version = useRef("");
  const loading = useRef(false);
  const request = useRef(0),
    lock = useRef(false);
  const reload = useCallback(
    async (extra = "") => {
      const seq = ++request.current;
      loading.current = true;
      try {
        const res = await fetch(endpoint + extra, { cache: "no-store" });
        const json = await res.json();
        if (seq !== request.current) return;
        if (!res.ok) {
          set(undefined);
          throw Error(json.error || "Unable to load comments.");
        }
        version.current = json.version ?? "";
        set(json);
        fail("");
      } catch (e) {
        if (seq === request.current)
          fail(e instanceof Error ? e.message : "Could not load comments.");
      } finally {
        if (seq === request.current) loading.current = false;
      }
    },
    [endpoint],
  );
  useEffect(() => {
    version.current = "";
    set(undefined);
    void reload();
    return () => {
      request.current++;
    };
  }, [reload]);
  const streamEnabled = !!data?.version && query === "view=inbox";
  useEffect(() => {
    let source: EventSource | undefined;
    let dirty = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    function check() {
      if (document.hidden) return;
      if (lock.current || loading.current) {
        clearTimeout(retry);
        retry = setTimeout(check, 500);
        return;
      }
      dirty = false;
      void reload();
    }
    function watch() {
      if (
        document.hidden ||
        !streamEnabled ||
        typeof EventSource === "undefined" ||
        source
      )
        return;
      const stream = new EventSource(endpoint + "&stream=1");
      source = stream;
      stream.onmessage = (event) => {
        if (source !== stream) return;
        connected(true);
        if (event.data !== version.current) {
          dirty = true;
          check();
        }
      };
      stream.onerror = () => {
        if (source === stream) connected(false);
      };
    }
    function disconnect() {
      source?.close();
      source = undefined;
      connected(false);
    }
    function visibility() {
      if (document.hidden) disconnect();
      else {
        watch();
        check();
      }
    }
    watch();
    const timer = setInterval(
      () => {
        if (dirty || !source || source.readyState !== 1) check();
      },
      streamEnabled ? 10000 : 45000,
    );
    const reconcile = setInterval(() => {
      if (source?.readyState === 1) check();
    }, 60000);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("online", visibility);
    return () => {
      disconnect();
      clearInterval(timer);
      clearInterval(reconcile);
      clearTimeout(retry);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("online", visibility);
    };
  }, [endpoint, streamEnabled, reload]);
  async function act(action: string, params: Record<string, unknown> = {}) {
    if (lock.current) return;
    lock.current = true;
    working(true);
    if (action === "reply") setPending(String(params.commentId));
    if (action === "sync") refresh(true);
    fail("");
    try {
      if (data?.readOnly && action === "sync") {
        const query = new URLSearchParams({ refresh: "1" });
        if (params.connectionId)
          query.set("refreshConnection", String(params.connectionId));
        if (params.platformPostId)
          query.set("refreshPost", String(params.platformPostId));
        await reload("&" + query);
        return;
      }
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(data?.readOnly && action === "reply"
            ? { "x-showwork-action": "manual-reply" }
            : {}),
        },
        body: JSON.stringify({ ...params, action }),
      });
      const result = await res.json();
      if (!res.ok) {
        if (action === "reply" || res.status === 403) await reload();
        throw Error(result.error || "Action failed.");
      }
      if (action !== "suggest" && action !== "recommend") await reload();
      if (result.failed)
        fail("Some posts could not sync. Check channel permissions and retry.");
      else if (action === "sync" && !result.synced)
        fail(
          "No eligible posts were synced. Check the connection and comment permissions.",
        );
      return result as {
        ok?: boolean;
        draft?: string;
        recommendation?: string;
        sample?: number;
      };
    } catch (e) {
      fail(
        e instanceof Error
          ? e.message
          : "Request failed. Check before retrying.",
      );
    } finally {
      lock.current = false;
      working(false);
      setPending("");
      refresh(false);
    }
  }
  return { data, error, busy, act, reload, live, pending, refreshing };
}
export function Notice({ feed }: { feed: ReturnType<typeof useFeed> }) {
  if (feed.error)
    return (
      <div role="alert" className={s.notice}>
        {feed.error} <button onClick={() => void feed.reload()}>Refresh</button>
      </div>
    );
  if (!feed.data)
    return (
      <p role="status" className={s.empty}>
        <LoaderCircle className={s.spin} /> Loading conversations…
      </p>
    );
  if (!feed.data.channels.length)
    return (
      <p className={s.empty}>
        No supported accounts connected for this selection. Check Channels or
        change the platform filter.
      </p>
    );
  if (feed.data.truncated)
    return (
      <p className={s.notice}>
        Recent sample · Up to 60 posts per source and 1,000 comments per
        account. Counts reflect the loaded comments.
      </p>
    );
  return null;
}
