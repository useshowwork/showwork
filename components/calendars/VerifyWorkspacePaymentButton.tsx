"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { calendarMutationFetch } from "@/lib/publishing/clientRequests";

export default function VerifyWorkspacePaymentButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function verify() {
    setBusy(true);
    setMessage("");
    try {
      const response = await calendarMutationFetch("/api/calendars/verify-subscription", {
        method: "POST",
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(result.error || "Payment is not confirmed yet. Contact support if Paystack shows it succeeded.");
        return;
      }
      setMessage("Payment confirmed. Restoring your workspace access…");
      router.refresh();
    } catch {
      setMessage("We could not check the payment right now. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={verify}
        disabled={busy}
        className="min-h-11 font-semibold underline underline-offset-4 disabled:opacity-60"
      >
        {busy ? "Checking payment…" : "Already paid? Verify payment"}
      </button>
      {message && <p role="status" className="max-w-xl text-xs">{message}</p>}
    </div>
  );
}
