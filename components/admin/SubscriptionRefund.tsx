"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

export default function SubscriptionRefund({ paymentId, amount, product, customer, status, commission, paid, blocked }: {
  paymentId: string; amount: string; product: string; customer: string;
  status: string; commission: string | null; paid: boolean; blocked: boolean;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);
  async function send(reason?: string) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/subscription-refunds", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId, reason, action: reason ? "REFUND_AND_CANCEL" : "REFRESH" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setSubmitted(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Check the payment before retrying.");
    } finally {
      dialog.current?.close();
      router.refresh();
      setBusy(false);
    }
  }
  const review = !!status || submitted;
  return <div className="mt-2 space-y-1 text-xs">
    {status && <p className="font-medium text-amber-300">{status}{status === "Refund failed" && " · Review in Paystack"}</p>}
    {commission && <p className="text-slate-300">{commission}</p>}
    {blocked ? <p>Open payment review</p> : status !== "Refunded" &&
      <button type="button" disabled={busy} className="rounded-lg border border-rose-300/40 px-3 py-2 text-rose-200 disabled:opacity-50"
        onClick={() => review ? void send() : dialog.current?.showModal()}>
        {busy ? "Checking…" : review ? "Check refund status" : "Refund & cancel"}
      </button>}
    {message && <p role="alert" className="max-w-sm text-rose-300">{message}</p>}
    <dialog ref={dialog} aria-label="Refund and cancel subscription" onCancel={e => { if (busy) e.preventDefault(); }}
      className="m-auto w-[min(92vw,440px)] rounded-2xl bg-slate-900 p-6 text-left text-sm text-white backdrop:bg-black/65">
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); void send(String(new FormData(e.currentTarget).get("reason"))); }}>
        <h3 className="text-lg font-semibold">Refund {amount} and cancel renewal?</h3>
        <p className="break-words">{customer} · {product}</p>
        <p>Renewal stops first, even if the refund fails. Paystack will receive a full refund request for this payment. Access to the refunded plan ends once processed unless a newer payment covers it.</p>
        {commission && <p>{commission}. {paid ? "Already paid commission will be recorded for recovery." : "Commission goes on hold and is reversed when processed."}</p>}
        <label className="block">Internal reason
          <textarea name="reason" required minLength={5} maxLength={500} className="mt-1 block w-full rounded-lg border border-slate-600 bg-slate-800 p-3" />
        </label>
        <div className="flex justify-end gap-3">
          <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>Go back</button>
          <button disabled={busy} className="rounded-lg bg-red-700 px-4 py-2 font-semibold">{busy ? "Submitting…" : "Confirm refund & cancel"}</button>
        </div>
      </form>
    </dialog>
  </div>;
}
