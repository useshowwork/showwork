"use client";

import { IMAGE_FILE_ACCEPT, getFileContentType } from "@/lib/mediaFileTypes";

import { useState } from "react";
import { putFileWithProgress } from "@/lib/uploadClient";

const COLOR = { gold: "#2563EB", black: "#F6F8FB", charcoal: "#FFFFFF" };

// Converts Nigerian phone numbers into the international format WhatsApp requires.
// Supports:
// +234 801 234 5678
// 234 801 234 5678
// 0801 234 5678
// 801 234 5678
function normalizeNigerianWhatsappNumber(phone: string): string {
  const digits = phone.replace(/\D/g, "");

  // Already in Nigerian international format.
  if (digits.startsWith("234")) {
    return digits;
  }

  // Nigerian local format: 08012345678 -> 2348012345678
  if (digits.startsWith("0")) {
    return `234${digits.slice(1)}`;
  }

  // Nigerian number entered without the leading 0 or +234:
  // 8012345678 / 7012345678 / 9012345678 -> 234...
  if (digits.length === 10 && /^[789]/.test(digits)) {
    return `234${digits}`;
  }

  // Fallback: return whatever digits were supplied.
  return digits;
}

function rsvpWhatsappHref(
  whatsappNumber: string,
  name: string,
  webinarTopic: string,
): string {
  const digits = normalizeNigerianWhatsappNumber(whatsappNumber);

  const message = `Hey ${name}

Just a little reminder

You registered for “Talent Is Overrated” and we really hope you’ll be there.

Because sometimes, the thing standing between where we are and where we want to be isn’t talent. Sometimes, there’s more to the story.

Tomorrow, we’re unpacking that conversation together.

*13th September*
*7:00 PM WAT*

So, *save the date, set your alarm, and make sure you’re there.*

*Tomorrow, we learn. Tomorrow, we rethink. Tomorrow, we grow.*

See you in the room.`;

  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
const MAX_BIO_LENGTH = 185;

interface Speaker {
  name: string;
  title: string;
  bio: string;
  profileImageUrl: string;
  instagramUrl: string;
  youtubeUrl: string;
  xUrl: string;
  linkedinUrl: string;
}

interface Webinar {
  id: string;
  slug: string;
  flyerImageUrl: string | null;
  topic: string;
  description: string | null;
  whatToExpect: string | null;
  guests: string | null;
  startsAt: string;
  venue: string | null;
  applyUrl: string | null;
  replayUrl: string | null;
  speakers: {
    id: string;
    name: string;
    title: string;
    bio: string | null;
    profileImageUrl: string | null;
    instagramUrl: string | null;
    youtubeUrl: string | null;
    xUrl: string | null;
    linkedinUrl: string | null;
  }[];
}

interface Rsvp {
  id: string;
  name: string;
  email: string;
  whatsappNumber: string;
  field: string;
  joinedCommunity: boolean;
  createdAt: string;
}

function datetimeInputValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const emptySpeaker: Speaker = {
  name: "",
  title: "",
  bio: "",
  profileImageUrl: "",
  instagramUrl: "",
  youtubeUrl: "",
  xUrl: "",
  linkedinUrl: "",
};

const emptyForm = {
  flyerImageUrl: "",
  topic: "",
  description: "",
  whatToExpect: "",
  guests: "",
  startsAt: "",
  venue: "",
  applyUrl: "",
  replayUrl: "",
};

export default function CreativoWebinarManager({ initialWebinars }: { initialWebinars: Webinar[] }) {
  const [webinars, setWebinars] = useState(initialWebinars);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [speakers, setSpeakers] = useState<Speaker[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadingSpeakerIndex, setUploadingSpeakerIndex] = useState<number | null>(null);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [expandedWebinarId, setExpandedWebinarId] = useState<string | null>(null);
  const [rsvpsByWebinar, setRsvpsByWebinar] = useState<Record<string, Rsvp[]>>({});
  const [loadingRsvps, setLoadingRsvps] = useState(false);

  const startAdd = () => {
    setForm(emptyForm);
    setSpeakers([]);
    setEditingId(null);
    setAdding(true);
  };

  const startEdit = (w: Webinar) => {
    setForm({
      flyerImageUrl: w.flyerImageUrl ?? "",
      topic: w.topic,
      description: w.description ?? "",
      whatToExpect: w.whatToExpect ?? "",
      guests: w.guests ?? "",
      startsAt: datetimeInputValue(w.startsAt),
      venue: w.venue ?? "",
      applyUrl: w.applyUrl ?? "",
      replayUrl: w.replayUrl ?? "",
    });
    setSpeakers(
      w.speakers.map((s) => ({
        name: s.name,
        title: s.title,
        bio: s.bio ?? "",
        profileImageUrl: s.profileImageUrl ?? "",
        instagramUrl: s.instagramUrl ?? "",
        youtubeUrl: s.youtubeUrl ?? "",
        xUrl: s.xUrl ?? "",
        linkedinUrl: s.linkedinUrl ?? "",
      }))
    );
    setEditingId(w.id);
    setAdding(true);
  };

  const cancel = () => {
    setAdding(false);
    setEditingId(null);
    setForm(emptyForm);
    setSpeakers([]);
    setSaveError(null);
  };

  const addSpeaker = () => setSpeakers((prev) => [...prev, { ...emptySpeaker }]);
  const removeSpeaker = (index: number) => setSpeakers((prev) => prev.filter((_, i) => i !== index));
  const updateSpeaker = (index: number, field: keyof Speaker, value: string) => {
    setSpeakers((prev) => prev.map((s, i) => (i === index ? { ...s, [field]: value } : s)));
  };

  const uploadFlyer = async (file: File) => {
    setUploading(true);
    setUploadPercent(0);
    setUploadError(null);
    try {
      const presignRes = await fetch("/api/admin/creativo/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: file.name, contentType: getFileContentType(file) }),
      });
      const presignData = await presignRes.json();
      if (!presignRes.ok) throw new Error(presignData.error);
      await putFileWithProgress(presignData.uploadUrl, file, { contentType: getFileContentType(file), onProgress: ({ percent }) => setUploadPercent(percent) });
      setForm((f) => ({ ...f, flyerImageUrl: presignData.publicUrl }));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Flyer upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  };

  const uploadSpeakerPhoto = async (index: number, file: File) => {
    setUploadingSpeakerIndex(index);
    setUploadPercent(0);
    setUploadError(null);
    try {
      const presignRes = await fetch("/api/admin/creativo/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: file.name, contentType: getFileContentType(file) }),
      });
      const presignData = await presignRes.json();
      if (!presignRes.ok) throw new Error(presignData.error);
      await putFileWithProgress(presignData.uploadUrl, file, { contentType: getFileContentType(file), onProgress: ({ percent }) => setUploadPercent(percent) });
      updateSpeaker(index, "profileImageUrl", presignData.publicUrl);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Speaker photo upload failed. Please try again.");
    } finally {
      setUploadingSpeakerIndex(null);
    }
  };

  const submit = async () => {
    setSaving(true);
    setSaveError(null);
    const body = { ...form, speakers };

    try {
      if (editingId) {
        const res = await fetch(`/api/admin/creativo/webinars/${editingId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (res.ok) {
          setWebinars((prev) => prev.map((w) => (w.id === editingId ? data.webinar : w)));
          cancel();
        } else {
          setSaveError(data.error ?? `Save failed (${res.status})`);
        }
      } else {
        const res = await fetch("/api/admin/creativo/webinars", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (res.ok) {
          setWebinars((prev) => [data.webinar, ...prev]);
          cancel();
        } else {
          setSaveError(data.error ?? `Save failed (${res.status})`);
        }
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Something went wrong — check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    if (!confirm("Remove this webinar?")) return;
    await fetch(`/api/admin/creativo/webinars/${id}`, { method: "DELETE" });
    setWebinars((prev) => prev.filter((w) => w.id !== id));
  };

  const toggleRsvps = async (id: string) => {
    if (expandedWebinarId === id) {
      setExpandedWebinarId(null);
      return;
    }
    setExpandedWebinarId(id);
    if (!rsvpsByWebinar[id]) {
      setLoadingRsvps(true);
      const res = await fetch(`/api/admin/creativo/webinars/${id}/rsvps`);
      const data = await res.json();
      if (res.ok) setRsvpsByWebinar((prev) => ({ ...prev, [id]: data.rsvps }));
      setLoadingRsvps(false);
    }
  };

  const inputClass = "w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-slate-200";
  const labelClass = "mb-1.5 block text-xs font-semibold uppercase text-slate-500";
  const smallInputClass = "w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-slate-200";

  return (
    <div className="rounded-2xl p-6" style={{ background: COLOR.charcoal, border: "1px solid #E2E8F0" }}>
      <div className="mb-5 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold uppercase text-slate-500" style={{ letterSpacing: "0.08em" }}>
            Webinars
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Upcoming / past is never set by hand — the public page computes it from the date and time below, automatically, the moment it passes.
          </p>
        </div>
        {!adding && (
          <button onClick={startAdd} className="rounded-lg px-4 py-2 text-xs font-semibold" style={{ background: COLOR.gold, color: "#FFFFFF" }}>
            + Add webinar
          </button>
        )}
      </div>

      {adding && (
        <div className="mb-6 flex flex-col gap-4 rounded-xl p-5" style={{ background: "#F8FAFC" }}>
          <div>
            <label className={labelClass}>Flyer <span className="normal-case text-slate-500">(recommended 1080×1350px, portrait)</span></label>
            <div className="flex items-center gap-3">
              {form.flyerImageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={form.flyerImageUrl} alt="" className="h-16 w-12 flex-shrink-0 rounded-md object-cover" />
              )}
              <label className="flex-1 cursor-pointer rounded-lg border border-dashed border-slate-200 px-3 py-2.5 text-center text-xs text-slate-500 hover:border-slate-200">
                {uploading ? `Uploading ${uploadPercent}%` : form.flyerImageUrl ? "Change flyer" : "Upload flyer"}
                <input
                  type="file"
                  accept={IMAGE_FILE_ACCEPT}
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.currentTarget.value = "";
                    if (file) uploadFlyer(file);
                  }}
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={labelClass}>Topic</label>
              <input type="text" value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} style={{ fontSize: "16px" }} className={inputClass} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Description <span className="normal-case text-slate-500">(shown on the webinar's own landing page)</span></label>
              <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} style={{ fontSize: "16px" }} className={`${inputClass} resize-none`} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>What to expect <span className="normal-case text-slate-500">(one point per line — shown as a bullet list)</span></label>
              <textarea rows={4} value={form.whatToExpect} onChange={(e) => setForm({ ...form, whatToExpect: e.target.value })} style={{ fontSize: "16px" }} className={`${inputClass} resize-none`} placeholder={"e.g.\nHow to price your first client project\nLive Q&A with the panel"} />
            </div>
            <div>
              <label className={labelClass}>Date & time</label>
              <input type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} style={{ fontSize: "16px" }} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Venue</label>
              <input type="text" placeholder="Physical location, or Online" value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} style={{ fontSize: "16px" }} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Meeting link <span className="normal-case text-slate-500">(emailed to everyone who RSVPs)</span></label>
              <input type="url" placeholder="https://" value={form.applyUrl} onChange={(e) => setForm({ ...form, applyUrl: e.target.value })} style={{ fontSize: "16px" }} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Replay link <span className="normal-case text-slate-500">(add once available, after it's happened)</span></label>
              <input type="url" placeholder="https://" value={form.replayUrl} onChange={(e) => setForm({ ...form, replayUrl: e.target.value })} style={{ fontSize: "16px" }} className={inputClass} />
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-xs font-semibold uppercase text-slate-500" style={{ letterSpacing: "0.08em" }}>Hosts & speakers</h3>
                <p className="mt-1 text-xs text-slate-500">Everything but name and title is optional.</p>
              </div>
              <button type="button" onClick={addSpeaker} className="rounded-lg px-3 py-1.5 text-xs font-semibold" style={{ background: "#EFF6FF", color: COLOR.gold }}>
                + Add person
              </button>
            </div>

            {speakers.length === 0 && <p className="text-xs text-slate-500">No speakers added yet.</p>}

            <div className="flex flex-col gap-4">
              {speakers.map((speaker, index) => (
                <div key={index} className="rounded-xl p-4" style={{ background: "#F8FAFC" }}>
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      {speaker.profileImageUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={speaker.profileImageUrl} alt="" className="h-9 w-9 flex-shrink-0 rounded-full object-cover" />
                      )}
                      <label className="cursor-pointer text-[10px] font-semibold uppercase text-slate-500 underline hover:text-slate-500">
                        {uploadingSpeakerIndex === index ? `Uploading ${uploadPercent}%` : speaker.profileImageUrl ? "Change photo" : "Upload photo"}
                        <input
                          type="file"
                          accept={IMAGE_FILE_ACCEPT}
                          className="hidden"
                          disabled={uploadingSpeakerIndex === index}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.currentTarget.value = "";
                            if (file) uploadSpeakerPhoto(index, file);
                          }}
                        />
                      </label>
                    </div>
                    <button type="button" onClick={() => removeSpeaker(index)} className="text-xs text-red-400/70 hover:text-red-400">
                      Remove
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <input
                      type="text"
                      placeholder="Name"
                      value={speaker.name}
                      onChange={(e) => updateSpeaker(index, "name", e.target.value)}
                      style={{ fontSize: "16px" }}
                      className={smallInputClass}
                    />
                    <input
                      type="text"
                      placeholder="Title — e.g. Host, Guest Speaker"
                      value={speaker.title}
                      onChange={(e) => updateSpeaker(index, "title", e.target.value)}
                      style={{ fontSize: "16px" }}
                      className={smallInputClass}
                    />
                    <div className="sm:col-span-2">
                      <textarea
                        rows={2}
                        placeholder="Short bio"
                        maxLength={MAX_BIO_LENGTH}
                        value={speaker.bio}
                        onChange={(e) => updateSpeaker(index, "bio", e.target.value)}
                        style={{ fontSize: "16px" }}
                        className={`${smallInputClass} resize-none`}
                      />
                      <p className="mt-1 text-right text-[10px] text-slate-500">{speaker.bio.length}/{MAX_BIO_LENGTH}</p>
                    </div>
                    <input
                      type="url"
                      placeholder="Instagram URL"
                      value={speaker.instagramUrl}
                      onChange={(e) => updateSpeaker(index, "instagramUrl", e.target.value)}
                      style={{ fontSize: "16px" }}
                      className={smallInputClass}
                    />
                    <input
                      type="url"
                      placeholder="YouTube URL"
                      value={speaker.youtubeUrl}
                      onChange={(e) => updateSpeaker(index, "youtubeUrl", e.target.value)}
                      style={{ fontSize: "16px" }}
                      className={smallInputClass}
                    />
                    <input
                      type="url"
                      placeholder="X (Twitter) URL"
                      value={speaker.xUrl}
                      onChange={(e) => updateSpeaker(index, "xUrl", e.target.value)}
                      style={{ fontSize: "16px" }}
                      className={smallInputClass}
                    />
                    <input
                      type="url"
                      placeholder="LinkedIn URL"
                      value={speaker.linkedinUrl}
                      onChange={(e) => updateSpeaker(index, "linkedinUrl", e.target.value)}
                      style={{ fontSize: "16px" }}
                      className={smallInputClass}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {(uploadError || saveError) && <p role="alert" className="text-xs text-red-400">{uploadError || saveError}</p>}
          <div className="flex items-center gap-3">
            <button onClick={submit} disabled={saving} className="rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50" style={{ background: COLOR.gold, color: "#FFFFFF" }}>
              {saving ? "Saving..." : editingId ? "Save changes" : "Add webinar"}
            </button>
            <button onClick={cancel} className="text-xs text-slate-500 hover:text-slate-900">Cancel</button>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        {webinars.length === 0 && <p className="text-sm text-slate-500">No webinars yet.</p>}
        {webinars.map((w) => {
          const isPast = new Date(w.startsAt) < new Date();
          const isExpanded = expandedWebinarId === w.id;
          const rsvps = rsvpsByWebinar[w.id];

          return (
            <div key={w.id} className="rounded-lg" style={{ background: "#F8FAFC" }}>
              <div className="flex items-center justify-between gap-3 p-3">
                <div className="flex min-w-0 items-center gap-3">
                  {w.flyerImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={w.flyerImageUrl} alt="" className="h-11 w-9 flex-shrink-0 rounded object-cover" />
                  ) : (
                    <div className="h-11 w-9 flex-shrink-0 rounded" style={{ background: "#F8FAFC" }} />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{w.topic}</p>
                    <p className="truncate text-xs text-slate-500">
                      {new Date(w.startsAt).toLocaleString()} · {isPast ? "Past" : "Upcoming"} · {w.speakers.length} speaker{w.speakers.length === 1 ? "" : "s"}
                    </p>
                    <a href={`/webinars/${w.slug}`} target="_blank" rel="noopener noreferrer" className="truncate text-xs underline" style={{ color: "#2563EB" }}>
                      /webinars/{w.slug}
                    </a>
                  </div>
                </div>
                <div className="flex flex-shrink-0 items-center gap-3">
                  <button onClick={() => toggleRsvps(w.id)} className="text-xs font-semibold" style={{ color: "#2563EB" }}>
                    {isExpanded ? "Hide RSVPs" : "View RSVPs"}
                  </button>
                  <button onClick={() => startEdit(w)} className="text-xs font-semibold" style={{ color: COLOR.gold }}>Edit</button>
                  <button onClick={() => remove(w.id)} className="text-xs text-slate-500 hover:text-red-400">Remove</button>
                </div>
              </div>

              {isExpanded && (
                <div className="border-t border-slate-200 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-xs font-semibold text-slate-500">
                      {rsvps ? `${rsvps.length} RSVP${rsvps.length === 1 ? "" : "s"}` : "Loading..."}
                    </p>
                    {rsvps && rsvps.length > 0 && (
                      <a
                        href={`/api/admin/creativo/webinars/${w.id}/rsvps/export`}
                        className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                        style={{ background: "#EFF6FF", color: COLOR.gold }}
                      >
                        Export CSV
                      </a>
                    )}
                  </div>

                  {loadingRsvps && !rsvps ? (
                    <p className="text-xs text-slate-500">Loading RSVPs...</p>
                  ) : rsvps && rsvps.length === 0 ? (
                    <p className="text-xs text-slate-500">No RSVPs yet for this webinar.</p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {rsvps?.map((r) => (
                        <div key={r.id} className="flex items-center justify-between gap-3 rounded-lg p-3 text-xs" style={{ background: "#F8FAFC" }}>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-slate-900">{r.name}</span>
                              <span className="text-slate-500">·</span>
                              <span className="text-slate-500">{r.field}</span>
                              {r.joinedCommunity && (
                                <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ background: "rgba(74,222,128,0.15)", color: "#15803D" }}>
                                  In community
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-slate-500">{r.email} · {r.whatsappNumber}</p>
                          </div>
                          <a
                            href={rsvpWhatsappHref(r.whatsappNumber, r.name, w.topic)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold"
                            style={{ background: "rgba(37,211,102,0.15)", color: "#25D366" }}
                          >
                            Message on WhatsApp
                          </a>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
