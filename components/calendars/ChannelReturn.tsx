"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function ChannelReturn({ calendarId, instagramAttempt, facebookPending }: {
  calendarId: string;
  instagramAttempt?: string;
  facebookPending: boolean;
}) {
  const router = useRouter();
  const [embedded, setEmbedded] = useState(false);
  useEffect(() => {
    setEmbedded(/Instagram|FBAN|FBAV|FB_IAB|WhatsApp/i.test(navigator.userAgent));
    // Mobile browsers can restore the original tab without requesting fresh data.
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };
    window.addEventListener("pageshow", restore);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("pageshow", restore);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);

  const base = `/dashboard/calendars/${calendarId}`;
  return (
    <div className="space-y-2 rounded-xl bg-blue-50 p-4 text-sm text-blue-950">
      {embedded && <p role="alert">Open this page in Safari or Chrome before connecting. Use the app menu and choose Open in browser.</p>}
      <p>After Meta approval, return to Showwork in the same browser and confirm your Instagram account, select your Facebook Page or finish WhatsApp Business setup.</p>
      {instagramAttempt && <a className="block font-semibold underline" href={`${base}/instagram/confirm?attempt=${encodeURIComponent(instagramAttempt)}`}>Finish Instagram connection</a>}
      {facebookPending && <a className="block font-semibold underline" href={`${base}/facebook/select-page`}>Finish Facebook Page selection</a>}
      <button type="button" className="underline" onClick={() => window.location.reload()}>Refresh connection status</button>
    </div>
  );
}
