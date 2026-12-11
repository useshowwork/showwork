"use client";
import { calendarMutationFetch } from "@/lib/publishing/clientRequests";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

export default function CalendarPaymentCallbackHandler() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [status, setStatus] = useState<
    "checking" | "done" | "failed" | null
  >(null);

  useEffect(() => {
    const isSubscriptionCallback =
      searchParams.get("subscriptionPayment") === "callback";

    if (!isSubscriptionCallback) {
      return;
    }

    setStatus("checking");

    let cancelled = false;
    const retryDelays = [0, 1000, 2000, 4000];

    async function confirmPayment() {
      for (const delay of retryDelays) {
        if (delay) await new Promise<void>((resolve) => setTimeout(resolve, delay));
        if (cancelled) return null;
        const response = await calendarMutationFetch("/api/calendars/verify-subscription", {
          method: "POST",
        });
        const data = await response.json();
        if (response.status !== 402) return { ok: response.ok, data };
      }
      return { ok: false, data: null };
    }

    confirmPayment()
      .then((result) => {
        if (cancelled || !result) return;
        const { ok, data } = result;
        setStatus(ok ? "done" : "failed");

        if (!ok) return;
        const current = window.location.pathname;
        if (data.plan === "ENGAGE" && current !== "/dashboard/engage") {
          router.replace("/dashboard/engage");
        } else if (["CREATOR", "GROWTH", "STUDIO", "UNLIMITED"].includes(data.plan) && current === "/dashboard/engage") {
          router.replace("/dashboard/calendars");
        } else {
          router.refresh();
        }
      })
      .catch(() => {
        if (!cancelled) setStatus("failed");
      });

    return () => { cancelled = true; };

    // The callback should only be processed once when the component mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!status) {
    return null;
  }

  return (
    <div
      className="mb-6 rounded-xl p-4 text-sm"
      style={{
        background:
          status === "failed"
            ? "rgba(239,68,68,0.1)"
            : "rgba(74,222,128,0.1)",
        color:
          status === "failed"
            ? "#F87171"
            : "#4ade80",
      }}
    >
      {status === "checking" &&
        "Confirming your payment..."}

      {status === "done" &&
        "Payment confirmed — your subscription is now active."}

      {status === "failed" &&
        "We couldn't confirm this payment yet. If it went through, refresh this page in a moment."}
    </div>
  );
}
