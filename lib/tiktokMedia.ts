import {validateTikTokMediaProbe,convertTikTokImage,prepareTikTokImage,validateTikTokSourceVideo,tikTokConversionArgs,type MediaProbe} from './tiktokMediaPolicy';
export {validateTikTokMediaProbe,convertTikTokImage,prepareTikTokImage,validateTikTokSourceVideo,tikTokConversionArgs,type MediaProbe} from './tiktokMediaPolicy';
import { publishingFetch as fetch } from "@/lib/publishing/executionContext";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, writeFile, stat, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { resolveTikTokProbe, resolveTikTokConverter, tikTokProbeError } from "@/lib/tiktokProbe";
import { getPresignedMediaReadUrl, publicUrlFor, putTikTokPreparedFile } from "@/lib/r2";
import type { TikTokCreator } from "@/lib/tiktokSettings";

const run = promisify(execFile);
export type PreparedTikTokMedia = { url: string; converted: boolean };
const VIDEO_FORMATS = "mov,matroska,webm,avi,asf,flv,mpeg,mpegvideo,mpegts,ogg,rm,mxf,dv,nut";
const IMAGE_FORMATS = "image2,image2pipe,jpeg_pipe,png_pipe,webp_pipe,bmp_pipe,tiff_pipe,jpeg2000_pipe,exr_pipe,psd_pipe,ico,gif,apng,mov,avif";



// Decode actual pixels, apply EXIF orientation and retain the entire image.
// Animated PHOTO uploads use the first frame; transparency becomes white.


async function downloadVideo(url: string, output: string, maxSize: number) {
  const response = await fetch(url, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8 * 60_000) });
  if (!response.ok || !response.body) throw new Error("The server could not read the uploaded video for inspection. Try uploading it again.");
  let bytes = 0;
  const limit = new Transform({ transform(chunk: Buffer, _encoding, callback) {
    bytes += chunk.length;
    if (bytes > maxSize) return callback(new Error("The uploaded video changed size while being inspected. Try uploading it again."));
    callback(null, chunk);
  }});
  await pipeline(Readable.fromWeb(response.body as import("node:stream/web").ReadableStream), limit, createWriteStream(output, { mode: 0o600 }));
  if (!bytes) throw new Error("The uploaded video is empty. Try uploading it again.");
}

async function probeVideo(file: string, formats = VIDEO_FORMATS): Promise<MediaProbe> {
  const binary = await resolveTikTokProbe();
  const args = ["-v", "error", "-protocol_whitelist", "file,pipe", "-format_whitelist", formats, "-show_streams", "-show_format", "-of", "json", file];
  try {
    let stdout: string;
    try {
      ({ stdout } = await run(binary, args, { timeout: 30_000, maxBuffer: 1024 * 1024 }));
    } catch (bundledError) {
      // The packaged macOS x64 ffprobe can crash on some valid videos (and
      // under Rosetta). Prefer a host ffprobe when one is installed locally.
      try {
        ({ stdout } = await run("ffprobe", args, { timeout: 30_000, maxBuffer: 1024 * 1024 }));
        const failure = bundledError as { code?: string | number | null; signal?: string | null };
        console.warn("Bundled TikTok ffprobe failed; host ffprobe succeeded", { code: failure.code ?? null, signal: failure.signal ?? null });
      } catch {
        throw bundledError;
      }
    }
    return JSON.parse(stdout);
  } catch (error) {
    const failure = error as { code?: string | number | null; killed?: boolean; signal?: string | null; message?: string; stderr?: string };
    console.error("TikTok media inspection failed", { code: failure.code, killed: !!failure.killed, signal: failure.signal || null, detail: (failure.stderr || failure.message || "").replace(/https?:\/\/\S+/g, "[media URL]").slice(-600) });
    throw tikTokProbeError(error);
  }
}

async function readImage(url: string, size: number) {
  if (size > 100 * 1024 ** 2) throw new Error("This image is too large to prepare. Export a copy smaller than 100 MB.");
  const response = await fetch(url, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(30_000) });
  if (!response.ok || !response.body) throw new Error("Could not read the uploaded image. Try uploading it again.");
  const chunks: Buffer[] = []; let bytes = 0;
  const reader = response.body.getReader();
  try {
    while (true) {
      const chunk = await reader.read(); if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > 100 * 1024 ** 2) throw new Error("This image is too large to prepare. Export a copy smaller than 100 MB.");
      chunks.push(Buffer.from(chunk.value));
    }
  } finally { await reader.cancel().catch(() => {}); }
  return Buffer.concat(chunks);
}







async function prepareVideo(source: string, probe: MediaProbe, creator: TikTokCreator, sourceKey: string) {
  const binary = await resolveTikTokConverter();
  const directory = await mkdtemp(join(tmpdir(), "showwork-video-"));
  try {
    const output = join(directory, "video.mp4");
    const args = tikTokConversionArgs(source, output, probe);
    await run(binary, args, { timeout: 8 * 60_000, maxBuffer: 1024 * 1024 });
    const size = (await stat(output)).size;
    const result = await probeVideo(output, "mov");
    validateTikTokMediaProbe(result, size, "VIDEO", creator.max_video_post_duration_sec);
    const inputDuration = Number(probe.format?.duration || probe.streams?.find(s => s.codec_type === "video")?.duration);
    const outputDuration = Number(result.format?.duration);
    if (Math.abs(inputDuration - outputDuration) > Math.max(0.5, inputDuration * 0.002)) throw new Error("The converted video is incomplete. Export a smaller MP4 copy and try again.");
    const key = `${sourceKey.slice(0, sourceKey.lastIndexOf("/") + 1)}tiktok-prepared-${randomUUID()}.mp4`;
    try { await putTikTokPreparedFile(key, createReadStream(output), "video/mp4", size); }
    catch { throw new Error("The prepared video could not be stored. Try again or contact support."); }
    return { url: publicUrlFor(key), converted: true };
  } catch (error) {
    if (error instanceof Error && /incomplete|TikTok videos|duration|dimensions|frame rate|could not be stored|Media inspection/.test(error.message)) throw error;
    throw new Error("This video could not be converted for TikTok. Export a smaller playable MP4 copy and try again. The original has been preserved.");
  } finally { await rm(directory, { recursive: true, force: true }); }
}

// Preflight decodes images and checks video duration without making a TikTok
// request. The background worker creates temporary JPEG/MP4 copies as needed.
export async function validateTikTokMedia(assets: { fileKey: string; mediaType: string }[], creator: TikTokCreator, options: { publish?: boolean } = {}): Promise<PreparedTikTokMedia[]> {
  async function inspect(asset: { fileKey: string; mediaType: string }): Promise<PreparedTikTokMedia> {
    const url = publicUrlFor(asset.fileKey);
    if (new URL(url).protocol !== "https:") throw new Error("TikTok media must use a public HTTPS URL.");
    const head = await fetch(url, { method: "HEAD", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10_000) });
    const size = Number(head.headers.get("content-length"));
    if (!head.ok || !Number.isFinite(size) || size <= 0) throw new Error("This media file is not publicly accessible. Upload it again before publishing.");
    if (asset.mediaType === "PHOTO") {
      const jpeg = await prepareTikTokImage(await readImage(url, size), asset.fileKey);
      if (jpeg.length > 20 * 1024 ** 2) throw new Error("The prepared photo exceeds TikTok's 20 MB limit.");
      if (!options.publish) return { url, converted: true };
      const key = `${asset.fileKey.slice(0, asset.fileKey.lastIndexOf("/") + 1)}tiktok-prepared-${randomUUID()}.jpg`;
      await putTikTokPreparedFile(key, jpeg, "image/jpeg", jpeg.length);
      return { url: publicUrlFor(key), converted: true };
    }
    if (asset.mediaType !== "VIDEO") throw new Error("Only images and videos can be published to TikTok.");
    // Read through R2's authenticated S3 endpoint so server-side probing and
    // conversion do not depend on the public CDN route. TikTok still receives
    // the public URL after preflight succeeds.
    const inspectionUrl = await getPresignedMediaReadUrl(asset.fileKey);
    const directory = await mkdtemp(join(tmpdir(), "showwork-inspect-"));
    const source = join(directory, "source-media");
    try {
      await downloadVideo(inspectionUrl, source, size);
      const probe = await probeVideo(source);
      validateTikTokSourceVideo(probe, size, creator.max_video_post_duration_sec);
      const contentType = (head.headers.get("content-type") || "").split(";")[0].toLowerCase();
      let compatible = ["video/mp4", "video/quicktime", "video/webm"].includes(contentType) &&
        (!(probe.format?.format_name || "").includes("matroska") || contentType === "video/webm");
      try { validateTikTokMediaProbe(probe, size, "VIDEO", creator.max_video_post_duration_sec); }
      catch { compatible = false; }
      if (compatible || !options.publish) return { url, converted: !compatible };
      return await prepareVideo(source, probe, creator, asset.fileKey);
    } finally { await rm(directory, { recursive: true, force: true }); }
  }
  const results: PreparedTikTokMedia[] = [];
  // Serial video transcoding avoids exceeding serverless disk/CPU limits.
  const concurrency = assets.some(a => a.mediaType === "VIDEO") ? 1 : 4;
  for (let index = 0; index < assets.length; index += concurrency) results.push(...await Promise.all(assets.slice(index, index + concurrency).map(inspect)));
  return results;
}
