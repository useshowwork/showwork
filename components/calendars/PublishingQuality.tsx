"use client";
import { useState } from "react";
import type { CalendarPostData } from "./CalendarGrid";
import {
  instagramOptions,
  instagramPlan,
  buildCaption,
  validatePublishContent,
  type InstagramOptions,
} from "@/lib/publishing/state";

export function ReelSettings({
  value,
  assets,
  onChange,
}: {
  value: InstagramOptions;
  assets: CalendarPostData["assets"];
  onChange: (value: InstagramOptions) => void;
}) {
  const clip = assets.find((a) => a.mediaType === "VIDEO");
  const photos = assets.filter(
    (a) => a.mediaType === "PHOTO" && /\.jpe?g$/i.test(a.fileKey),
  );
  const video = assets.filter((a) => a.mediaType === "VIDEO").length === 1;
  const input = "mt-1 block w-full rounded-lg border bg-transparent px-3 py-2";
  return (
    <fieldset className="my-3 space-y-3 rounded-xl border p-4 text-xs">
      <legend className="px-2 font-semibold">Instagram publishing</legend>
      {video && assets.length === 2 && photos.length === 1 && (
        <label className="block">
          Use the attached JPEG as
          <select
            className={input}
            value={value.cover}
            onChange={(e) =>
              onChange({
                ...value,
                cover: e.target.value,
                feed: true,
                frame: "",
              })
            }
          >
            <option value="">A carousel slide</option>
            <option value={photos[0].id}>The Reel cover only</option>
          </select>
        </label>
      )}
      {video && (assets.length === 1 || value.cover) && (
        <>
          <label className="block">
            <input
              type="checkbox"
              checked={value.feed}
              onChange={(e) => onChange({ ...value, feed: e.target.checked })}
            />{" "}
            Share Reel to Feed
          </label>
          {value.cover ? (
            <img
              className="mx-auto max-h-48 rounded-lg"
              src={photos.find((a) => a.id === value.cover)?.contentUrl}
              alt="Selected Reel cover"
            />
          ) : (
            <div className="space-y-2">
              <video
                className="mx-auto max-h-56 rounded-lg"
                src={clip?.contentUrl}
                controls
                muted
                playsInline
                preload="metadata"
                onLoadedMetadata={(e) => {
                  if (
                    value.frame &&
                    Number(value.frame) < e.currentTarget.duration
                  )
                    e.currentTarget.currentTime = Number(value.frame);
                }}
              />
              <button
                type="button"
                className="font-semibold text-blue-600"
                onClick={(e) => {
                  const video =
                    e.currentTarget.parentElement?.querySelector("video");
                  if (!video || !Number.isFinite(video.duration)) return;
                  video.pause();
                  onChange({
                    ...value,
                    frame: String(
                      Math.floor(
                        Math.min(video.currentTime, video.duration - 0.001) *
                          1000,
                      ) / 1000,
                    ),
                  });
                }}
              >
                Use current frame as cover
              </button>
            </div>
          )}
          {!value.cover && (
            <label className="block">
              Cover frame in seconds
              <input
                className={input}
                type="number"
                min={0}
                max={899.999}
                step="0.001"
                placeholder="Automatic"
                value={value.frame}
                onChange={(e) => onChange({ ...value, frame: e.target.value })}
              />
              Attach one JPEG alongside the video to choose a custom cover.
            </label>
          )}
        </>
      )}
      {(value.cover || value.frame || !value.feed) && (
        <button
          type="button"
          onClick={() =>
            onChange({ ...value, feed: true, cover: "", frame: "" })
          }
        >
          Reset Reel settings
        </button>
      )}
      <label className="block">
        Invite collaborators
        <input
          className={input}
          value={value.collaborators}
          placeholder="@username, @username"
          onChange={(e) =>
            onChange({ ...value, collaborators: e.target.value })
          }
        />
        Up to three. Invitations require acceptance.
      </label>
      <label className="block">
        Location · Facebook place ID
        <input
          className={input}
          inputMode="numeric"
          value={value.location}
          onChange={(e) => onChange({ ...value, location: e.target.value })}
        />
      </label>
      <p>
        Only use tags supported by your account. Instagram can reject invalid
        tags.
      </p>
    </fieldset>
  );
}

export function checkOptions(
  value: InstagramOptions,
  assets: CalendarPostData["assets"],
) {
  const raw = JSON.stringify(value);
  instagramPlan(
    raw,
    assets,
    assets.map((a) => a.contentUrl),
  );
  return raw === JSON.stringify(instagramOptions()) ? null : raw;
}

export function PublishingQuality({
  post,
  posts,
}: {
  post: CalendarPostData;
  posts: CalendarPostData[];
}) {
  const [info, setInfo] = useState<Record<string, string>>({});
  const ig = post.platform === "INSTAGRAM";
  const options = instagramOptions(post.instagramOptions);
  const caption = buildCaption({ ...post, linkUrl: ig ? null : post.linkUrl });
  const notes: string[] = [];
  const reel =
    ig &&
    post.assets.some((a) => a.mediaType === "VIDEO") &&
    (post.assets.length === 1 || !!options.cover);
  try {
    if (ig)
      instagramPlan(
        post.instagramOptions,
        post.assets,
        post.assets.map((a) => a.contentUrl),
      );
    validatePublishContent(post.platform, post.assets, caption, post.postType);
  } catch (err) {
    notes.push((err as Error).message);
  }
  if (
    posts.some(
      (p) =>
        p.id !== post.id &&
        p.platform === post.platform &&
        Math.abs(Date.parse(p.postDate) - Date.parse(post.postDate)) < 3600000,
    )
  )
    notes.push(
      "Another calendar item on this channel is within one hour. Check for overlap.",
    );
  if (ig && post.linkUrl)
    notes.push(
      "The separate link field is omitted on Instagram. Include any necessary text in the caption.",
    );
  if (
    ig &&
    post.assets.some(
      (a) => a.mediaType === "PHOTO" && !/\.jpe?g$/i.test(a.fileKey),
    )
  )
    notes.push("Check photo format. Use JPEG for Instagram.");
  return (
    <section className="my-4 rounded-xl border p-4 text-xs leading-6">
      <h4 className="font-semibold">Publishing readiness</h4>
      {notes.map((note) => (
        <p key={note} className="text-amber-700">
          {note}
        </p>
      ))}
      {reel && (
        <p>
          Reel · Feed sharing {options.feed ? "on" : "off"} ·{" "}
          {options.cover
            ? "Custom cover only (JPEG excluded from slides)"
            : options.frame
              ? "Cover at " + options.frame + "s"
              : "Automatic cover"}
        </p>
      )}
      {ig && options.collaborators && (
        <p>Invitations · {options.collaborators}</p>
      )}
      {ig && options.location && <p>Place ID · {options.location}</p>}
      {post.assets.map((a, i) => {
        function record(w: number, h: number, d?: number) {
          const vertical =
            a.mediaType === "VIDEO" && (reel || post.platform === "TIKTOK");
          const issues = [
            w < 720 ? "Check resolution" : "",
            vertical && Math.abs(w / h - 9 / 16) > 0.02
              ? "Consider a 9:16 export"
              : "",
            reel && d && (d < 3 || d > 900) ? "Check Reel duration" : "",
            reel && d && Number(options.frame) >= d
              ? "Cover frame is outside the video"
              : "",
            ig &&
            a.mediaType === "PHOTO" &&
            a.id !== options.cover &&
            (w / h < 0.8 || w / h > 1.91)
              ? "Check feed cropping"
              : "",
          ].filter(Boolean);
          setInfo((old) => ({
            ...old,
            [a.contentUrl]: [
              w + " × " + h,
              d ? d.toFixed(1) + "s" : "",
              ...issues,
            ]
              .filter(Boolean)
              .join(" · "),
          }));
        }
        const fail = () =>
          setInfo((old) => ({
            ...old,
            [a.contentUrl]: "Could not inspect media",
          }));
        return (
          <div key={a.id}>
            Attachment {i + 1} · {info[a.contentUrl] || "Checking dimensions…"}
            {a.mediaType === "VIDEO" ? (
              <video
                hidden
                muted
                preload="metadata"
                src={a.contentUrl}
                onError={fail}
                onLoadedMetadata={({ currentTarget: v }) =>
                  record(v.videoWidth, v.videoHeight, v.duration)
                }
              />
            ) : a.mediaType === "PHOTO" ? (
              <img
                hidden
                alt=""
                src={a.contentUrl}
                onError={fail}
                onLoad={({ currentTarget: v }) =>
                  record(v.naturalWidth, v.naturalHeight)
                }
              />
            ) : null}
          </div>
        );
      })}
      <p>
        Review audio, framing and image clarity in the preview. Platform
        processing can change quality.
      </p>
      {post.platform !== "TIKTOK" && caption && (
        <details>
          <summary>Publishing copy · {caption.length} characters</summary>
          <p className="whitespace-pre-wrap break-words">{caption}</p>
        </details>
      )}
    </section>
  );
}
