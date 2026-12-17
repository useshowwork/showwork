"use client";
import { useState } from "react";
export default function Unlock() {
  const [error, set] = useState(false),
    [busy, wait] = useState(false);
  return (
    <form
      className="mx-auto my-16 grid max-w-md gap-5 rounded-2xl border bg-white p-8"
      onSubmit={async (e) => {
        e.preventDefault();
        const code = new FormData(e.currentTarget).get("code");
        wait(true);
        set(false);
        try {
          const r = await fetch("/api/admin/intelligence", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "unlock", code }),
          });
          if (!r.ok) throw Error();
          window.location.reload();
        } catch {
          set(true);
          wait(false);
        }
      }}
    >
      <h1 className="text-xl font-bold">Showwork Intelligence</h1>
      <label>
        Enter your six-digit authenticator code
        <input
          className="mt-2 w-full rounded-lg border p-3 text-lg tracking-widest"
          name="code"
          autoComplete="one-time-code"
          required
          pattern="[0-9]{6}"
          inputMode="numeric"
        />
      </label>
      {error && (
        <p role="alert">
          Verification failed. Check your authenticator or contact your
          administrator. After five attempts wait five minutes.
        </p>
      )}
      <button
        className="rounded-lg bg-[#2262DC] p-3 text-white"
        disabled={busy}
      >
        Verify access
      </button>
    </form>
  );
}
