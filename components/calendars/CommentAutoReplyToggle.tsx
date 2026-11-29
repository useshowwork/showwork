"use client";

import { useState } from "react";

export default function CommentAutoReplyToggle({ calendarId, postId, imported = false, enabled, onChange }: {
  calendarId: string; postId: string; imported?: boolean; enabled: boolean; onChange: (value: boolean, since: string | null) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function update(value: boolean) {
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/calendars/${calendarId}/reporting/comments`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "auto-reply", postId, imported, enabled: value }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not save automatic replies.");
      onChange(result.enabled, result.since);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save automatic replies.");
    } finally {
      setSaving(false);
    }
  }
  return <div className="text-sm">
    <label className="inline-flex min-h-11 items-center gap-2 font-medium text-slate-800">
      <input type="checkbox" checked={enabled} disabled={saving} onChange={event => void update(event.target.checked)} />
      Auto-reply to comments
    </label>
    <p className="text-xs text-slate-600">Uses Business Knowledge to answer new enquiries. Unclear or sensitive comments go to review.</p>
    {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
  </div>;
}
