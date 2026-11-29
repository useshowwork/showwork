"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { notifyReportingChannelChange } from "@/lib/reporting/channelChanges";

const confirmationErrors: Record<string, string> = {
  denied: "Instagram sign-in was cancelled.",
  authorization: "Instagram couldn’t authorize this account. Sign in with the professional account set up for this preview.",
  token: "Instagram couldn’t complete the connection. Start a new Instagram Login attempt.",
  profile: "Showwork couldn’t verify the Instagram account. Sign in with the intended professional account and try again.",
};

type LoginStatus = { username: string | null; expired: boolean; active: boolean; publishing: boolean; messaging: boolean; insights: boolean };

export default function InstagramLoginPreview({ calendarId, confirmation }: {
  calendarId: string;
  confirmation?: { attempt?: string; error?: string };
}) {
  const router = useRouter();
  const attempt = confirmation?.attempt;
  const confirming = !!confirmation;
  const callbackError = confirmation?.error;
  const channels = `/dashboard/calendars/${calendarId}?view=channels`;
  const endpoint = `/api/calendars/${calendarId}/instagram/login-account`;
  const [active, setActive] = useState<LoginStatus | null>(null);
  const [pending, setPending] = useState<{ attempt: string; username: string } | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const selected = pending?.attempt === attempt ? pending : null;

  useEffect(() => {
    const controller = new AbortController();
    async function load(url: string) {
      const response = await fetch(url, { cache: "no-store", signal: controller.signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not check Instagram Login.");
      return data;
    }

    if (!confirming) void load(endpoint).then(setActive).catch(reportError);
    if (attempt) {
      void load(`${endpoint}?attempt=${encodeURIComponent(attempt)}`)
        .then(data => setPending({ attempt, username: data.username }))
        .catch(reportError);
    }
    function reportError(cause: unknown) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not check Instagram Login.");
    }
    return () => controller.abort();
  }, [endpoint, attempt, confirming]);

  async function update(action: "confirm" | "cancel" | "disconnect") {
    setSaving(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, attempt }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not update Instagram Login.");
      if (action === "disconnect") {
        setActive(null);
        notifyReportingChannelChange(calendarId);
        router.refresh();
      } else {
        if (action === "confirm") notifyReportingChannelChange(calendarId);
        window.location.replace(action === "confirm" ? `${channels}&instagramConnected=true` : channels);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update Instagram Login.");
    } finally {
      setSaving(false);
    }
  }

  const connectClass = "inline-flex min-h-11 items-center justify-center rounded-xl border border-[#DCE5F2] bg-white px-4 text-sm font-semibold text-[#155fc7] disabled:opacity-50";
  return (
    <div className="mt-3 grid gap-2">
      {confirming ? selected ? (
        <div className="rounded-xl border border-[#DCE5F2] bg-white p-3">
          <p className="text-sm font-semibold text-[#173455]">Connect @{selected.username} through Instagram Login?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={saving} className={connectClass} onClick={() => void update("confirm")}>Connect account</button>
            <button type="button" disabled={saving} className="min-h-11 px-3 text-sm text-[#526780]" onClick={() => void update("cancel")}>Cancel</button>
          </div>
        </div>
      ) : (
        <>
          <p role={error || callbackError ? "alert" : "status"} className="text-sm text-[#526780]">
            {error || (callbackError ? confirmationErrors[callbackError] ?? "Instagram sign-in could not be completed."
              : !attempt ? "Start a new Instagram Login attempt." : "Checking your Instagram account…")}
          </p>
          {(error || callbackError || !attempt) && <>
            <a className={connectClass} href={`/api/calendars/${calendarId}/instagram/login-connect`}>Try Instagram Login again</a>
            <a className="text-sm text-[#155fc7]" href={channels}>Back to Channels</a>
          </>}
        </>
      ) : (
        <>
          {active?.username && (
            <p role="status" className="text-sm text-[#173455]">
              {active.expired ? "Instagram Login expired for" : "Instagram Login preview connected as"} @{active.username}.
            </p>
          )}
          <a className={connectClass} href={`/api/calendars/${calendarId}/instagram/login-connect`}>
            {active?.username ? "Reconnect with Instagram Login" : "Connect with Instagram Login"}
          </a>
          {active?.username && (
            <button type="button" disabled={saving} onClick={() => void update("disconnect")} className="min-h-11 text-left text-xs text-[#AE6760]">
              Disconnect Instagram Login preview
            </button>
          )}
        </>
      )}
      {!confirming && (active?.active && !active.expired ? (
        <p className="text-xs leading-5 text-[#526780]">
          Publishing {active.publishing ? "enabled" : "permission needed"} · Inbox {active.messaging ? "enabled" : "setup needed"} · Insights {active.insights ? "enabled" : "permission needed"}
        </p>
      ) : (
        <p className="text-xs leading-5 text-[#526780]">Sign in to the professional Instagram account you want to connect. You’ll confirm its username in Showwork before connecting.</p>
      ))}
      {error && (selected || !confirming) && <p role="alert" className="text-xs text-[#AE6760]">{error}</p>}
      {error && selected && <>
        <a className={connectClass} href={`/api/calendars/${calendarId}/instagram/login-connect`}>Start a new attempt</a>
        <a className="text-sm text-[#155fc7]" href={channels}>Back to Channels</a>
      </>}
    </div>
  );
}
