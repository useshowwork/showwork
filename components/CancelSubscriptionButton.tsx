"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function CancelSubscriptionButton({ label = "Cancel subscription" }: { label?: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCancel = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/subscription/cancel", { method: "POST" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "Failed to cancel");
      }
      router.replace("/dashboard/billing?product=delivery");
      router.refresh();
      setConfirming(false);
      setLoading(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setLoading(false);
    }
  };

  if (confirming) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-xs text-[#667085]">
          Automatic payments stop now. Project Delivery switches to Free at the end of your paid period. Projects you&apos;ve already published stay live. Marketing Workspace access stays unchanged.
        </p>
        <div className="flex gap-2">
          <button
            onClick={handleCancel}
            disabled={loading}
            className="rounded-lg bg-red-500 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            {loading ? "Cancelling..." : "Confirm cancellation"}
          </button>
          <button
            onClick={() => setConfirming(false)}
            className="rounded-lg px-4 py-2 text-xs text-[#667085]"
          >
            Never mind
          </button>
        </div>
        {error && <p className="text-xs text-red-400">{error}</p>}
      </div>
    );
  }

  return (
    <button
      onClick={() => setConfirming(true)}
      className="text-xs text-[#667085] underline transition-colors hover:text-[#101828]"
    >
      {label}
    </button>
  );
}
