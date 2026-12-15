"use client";
import { deliveryPartUrl, pauseDeliveryUploads, resumeDeliveryUploads, deliveryRetryable, reconcileDeliveryParts, deliveryMediaType, uploadDeliverySingle, putDeliveryFile, putDeliveryPart, uploadQueue, saveDeliveryPreview, completeDeliveryUpload } from "@/lib/deliveryUploadClient";

import { IMAGE_FILE_ACCEPT, VIDEO_FILE_ACCEPT, getFileContentType } from "@/lib/mediaFileTypes";

import DeliveryHelpLink from "@/components/help/DeliveryHelpLink";
import UiSymbol from "@/components/ui/UiSymbol";
import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import UploadPatienceBanner from "@/components/UploadPatienceBanner";

const COLOR = {
  black: "#0A0A0A",
  blue: "#2478FF",
  blueSoft: "#5B9BFF",
  blueDeep: "#0F5FE8",
  charcoal: "#1A1A1A",
  midGray: "#888786",
  green: "#22C55E",
};

interface QueuedFile {
  file: File;
  localId: string;
}

// A named sub-grouping within a section, built up in the browser
// alongside the section itself — not created for real in the database
// until submit, same as the section it belongs to. Inherits its
// parent section's media type, so there's no separate type-picker
// step for one of these.
interface PendingSubSection {
  subSectionLocalId: string;
  name: string;
  files: QueuedFile[];
}

interface PendingSection {
  sectionLocalId: string;
  name: string;
  mediaType: "PHOTO" | "VIDEO" | "DOCUMENT" | "PDF";
  files: QueuedFile[];
  subSections: PendingSubSection[];
}


type FileStatus = "pending" | "uploading" | "done" | "error";
type BuilderStep = "closed" | "type" | "details";

function uploadWithProgress(url: string, file: File | Blob, onProgress: (loaded: number, total: number) => void): Promise<void> {
  return putDeliveryFile(url, file, onProgress).then(() => undefined);
}
// Same as uploadWithProgress, but reads an optional ETag for debugging.
// Finalization reads the authoritative ETags from R2 on the server.
function uploadPartWithProgress(url: string, chunk: Blob, onProgress: (loaded: number, total: number) => void): Promise<string> {
  return putDeliveryPart(url, chunk, onProgress).then(result => result.etag || "");
}

// Resumable progress — keyed by localId (already stable per file in
// this component's own state) rather than a fingerprint, since a
// stable id already exists here.
function multipartStorageKey(localId: string): string {
  return `showwork-newproject-multipart:${localId}`;
}
interface MultipartProgress {
  fileKey: string;
  uploadId: string;
  chunkSizeMb?: number;
  completedParts: { partNumber: number; etag: string }[];
}
function getMultipartProgress(localId: string): MultipartProgress | null {
  try {
    const raw = localStorage.getItem(multipartStorageKey(localId));
    return raw ? (JSON.parse(raw) as MultipartProgress) : null;
  } catch {
    return null;
  }
}
function saveMultipartProgress(localId: string, progress: MultipartProgress) {
  try {
    localStorage.setItem(multipartStorageKey(localId), JSON.stringify(progress));
  } catch {
    // ignore — resuming just won't work this time
  }
}
function clearMultipartProgress(localId: string) {
  try {
    localStorage.removeItem(multipartStorageKey(localId));
  } catch {
    // ignore
  }
}

const MULTIPART_THRESHOLD_MB = 100;
const CHUNK_SIZE_MB = 16;
const CHUNK_CONCURRENCY = 2;
const MAX_RETRIES_PER_CHUNK = 3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Uploads one large file via multipart, chunked with 2 concurrent
// workers, reporting progress back through the exact same
// setLoadedMap callback pattern the existing small-file path already
// uses — so the UI's progress bar keeps working identically whether
// a file went through the simple or chunked path. Accepts an optional
// folderId — set when this file belongs to a sub-section, left
// undefined for a file sitting directly in the section.
async function uploadLargeFileMultipart(
  file: File,
  localId: string,
  projectId: string,
  sectionId: string,
  mediaType: string,
  onLoaded: (loaded: number) => void,
  onChunkStatus: (msg: string) => void,
  folderId?: string
): Promise<{ fileKey: string }> {


  let progress = getMultipartProgress(localId);
  const chunkSizeBytes = (progress ? progress.chunkSizeMb ?? 200 : CHUNK_SIZE_MB) * 1024 * 1024;
  const totalChunks = Math.ceil(file.size / chunkSizeBytes);
  if (!progress) {
    const startRes = await fetch("/api/upload/multipart/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId,
        filename: file.name,
        contentType: getFileContentType(file),
        fileSizeMb: file.size / (1024 * 1024),
      }),
    });
    if (!startRes.ok) {
      const data = await startRes.json();
      throw new Error(data.error ?? "Failed to start large-file upload");
    }
    const { uploadId, fileKey } = await startRes.json();
    progress = { fileKey, uploadId, completedParts: [], chunkSizeMb: CHUNK_SIZE_MB };
    saveMultipartProgress(localId, progress);
  }

  try { await reconcileDeliveryParts(projectId, progress, totalChunks); }
  catch (error) { if ((error as {code?:string}).code === "UPLOAD_SESSION_EXPIRED") clearMultipartProgress(localId); throw error; }
  const completedPartNumbers = new Set(progress.completedParts.map((p) => p.partNumber));
  const remainingPartNumbers: number[] = [];
  for (let partNumber = 1; partNumber <= totalChunks; partNumber++) {
    if (!completedPartNumbers.has(partNumber)) remainingPartNumbers.push(partNumber);
  }

  // Total bytes already accounted for by previously-completed chunks
  // (on a resumed upload) — the progress bar should start from here,
  // not from zero, if some chunks already succeeded in a prior attempt.
  let loadedBytes = completedPartNumbers.size * chunkSizeBytes;
  onLoaded(loadedBytes);

  let completedChunkCount = completedPartNumbers.size;
  const inFlight = new Map<number,number>();
  let firstError: string | null = null;

const uploadOneChunk = async (partNumber: number): Promise<void> => {
    if (firstError) return;
    onChunkStatus(`Uploading chunk ${completedChunkCount + 1} of ${totalChunks}`);
    const start = (partNumber - 1) * chunkSizeBytes;
    const end = Math.min(start + chunkSizeBytes, file.size);
    const chunk = file.slice(start, end);

    let chunkSucceeded = false;
    let lastError = "Upload failed";

    for (let attempt = 0; attempt <= MAX_RETRIES_PER_CHUNK; attempt++) {
      try {
        const uploadUrl = await deliveryPartUrl(projectId, progress!.fileKey, progress!.uploadId, partNumber, totalChunks);

        const etag = await uploadPartWithProgress(uploadUrl, chunk, loaded => { inFlight.set(partNumber,loaded); onLoaded(Math.min(file.size, loadedBytes + [...inFlight.values()].reduce((a,b)=>a+b,0))); });
        inFlight.delete(partNumber);

      progress!.completedParts.push({ partNumber, etag });
        saveMultipartProgress(localId, progress!);
        loadedBytes += chunk.size;
        completedChunkCount++;
        onLoaded(loadedBytes);
        onChunkStatus(`${completedChunkCount} of ${totalChunks} chunks done`);

        chunkSucceeded = true;
        break;
      } catch (err) {
        lastError = err instanceof Error ? err.message : "Upload failed";
        if (!deliveryRetryable(err)) break;
        if (attempt < MAX_RETRIES_PER_CHUNK) await sleep(2000 * (attempt + 1));
      }
    }
    if (!chunkSucceeded && !firstError) {
      firstError = `${lastError} (chunk ${partNumber} of ${totalChunks})`;
    }
  };

  const queue = [...remainingPartNumbers];
  const workers = Array.from({ length: CHUNK_CONCURRENCY }, async () => {
    while (queue.length > 0 && !firstError) {
      const partNumber = queue.shift();
      if (partNumber !== undefined) await uploadOneChunk(partNumber);
    }
  });
  await Promise.all(workers);

  if (firstError) throw new Error(firstError);

  const completeRes = await completeDeliveryUpload("/api/upload/multipart/complete", {
      projectId,
      fileKey: progress.fileKey,
      uploadId: progress.uploadId,
      parts: progress.completedParts,
      type: mediaType,
      sectionId,
      ...(folderId ? { folderId } : {}),
  });
  if (!completeRes.ok) {
    const data = await completeRes.json();
    throw new Error(data.error ?? "Failed to finalize large file");
  }
  const { media } = await completeRes.json();

  await saveDeliveryPreview(file, media.id, progress.fileKey);
  clearMultipartProgress(localId);
  return { fileKey: media.id };
}

const CODE_WORDS = [
  "sunrise", "harbor", "velvet", "cobalt", "willow", "ember",
  "quartz", "meadow", "cipher", "lantern", "orbit", "maple",
];

function suggestCode() {
  const word = CODE_WORDS[Math.floor(Math.random() * CODE_WORDS.length)];
  const number = Math.floor(10 + Math.random() * 90);
  return `${word}${number}`;
}

export default function NewProjectPage() {
  const router = useRouter();
  const submission = useRef<{signature:string; project:{id:string}; sections:Record<string,string>; folders:Record<string,string>; files:Record<string,string>} | null>(null);
  const [phase, setPhase] = useState<"form" | "uploading" | "done">("form");

  const [clientName, setClientName] = useState("");
  const [password, setPassword] = useState("");
  const [tagline, setTagline] = useState("");
  const [heroLocalId, setHeroLocalId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // True specifically when project creation itself was rejected
  // because the creator is at their tier's cap (a 403 from
  // /api/projects) — distinct from any other error, since only this
  // case should show an actual "Upgrade" link rather than just the
  // plain error text. The proactive usage banner above the form
  // already catches most people before they ever get here; this is
  // the fallback for whenever that banner was stale or missed it.
  const [isCapError, setIsCapError] = useState(false);

  // The list of sections the creator has built up so far — each with
  // its own name, type, and files. Replaces the old single flat dropzone.
  const [sections, setSections] = useState<PendingSection[]>([]);

  // The in-progress "add a section" builder — its own small step flow.
  const [builderStep, setBuilderStep] = useState<BuilderStep>("closed");
  const [builderType, setBuilderType] = useState<"PHOTO" | "VIDEO" | "DOCUMENT" | "PDF" | null>(null);
  const [builderName, setBuilderName] = useState("");
  const [builderFiles, setBuilderFiles] = useState<QueuedFile[]>([]);
  const builderFileInputRef = useRef<HTMLInputElement>(null);

  const [statusMap, setStatusMap] = useState<Record<string, FileStatus>>({});
  const [loadedMap, setLoadedMap] = useState<Record<string, number>>({});
  const [chunkStatusMap, setChunkStatusMap] = useState<Record<string, string>>({});

  interface UsageInfo {
    planName: string;
    used: number;
    limit: number | null;
    remaining: number | null;
    nearCap: boolean;
    atCap: boolean;
    nextTier: { name: string; priceNgnMonthly: number; limit: number | null } | null;
  }
  const [usage, setUsage] = useState<UsageInfo | null>(null);

  useEffect(() => {
    fetch("/api/subscription/usage")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setUsage(data))
      .catch(() => {});
  }, []);

  // ── section builder logic ──
  const startBuilder = () => {
    setBuilderStep("type");
    setBuilderType(null);
    setBuilderName("");
    setBuilderFiles([]);
  };

  const chooseBuilderType = (type: "PHOTO" | "VIDEO" | "DOCUMENT" | "PDF") => {
    setBuilderType(type);
    setBuilderStep("details");
  };

  const handleBuilderFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []).map((file) => ({
      file,
      localId: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`,
    }));
    setBuilderFiles(selected);
  };

  const confirmSection = () => {
    if (!builderType) return;
    if (!builderName.trim()) {
      setError("Give this section a name");
      return;
    }
    if (builderFiles.length === 0) {
      setError("Choose at least one file");
      return;
    }
    setError(null);

    const newSection: PendingSection = {
      sectionLocalId: `section-${Math.random().toString(36).slice(2)}`,
      name: builderName.trim(),
      mediaType: builderType,
      files: builderFiles,
      subSections: [],
    };

    setSections((prev) => {
      const next = [...prev, newSection];
      if (!heroLocalId) {
        setHeroLocalId(newSection.files[0].localId);
      }
      return next;
    });

    setBuilderStep("closed");
    setBuilderType(null);
    setBuilderName("");
    setBuilderFiles([]);
    if (builderFileInputRef.current) builderFileInputRef.current.value = "";
  };

  const cancelBuilder = () => {
    setBuilderStep("closed");
    setBuilderType(null);
    setBuilderName("");
    setBuilderFiles([]);
    setError(null);
  };

  const removeSection = (sectionLocalId: string) => {
    setSections((prev) => {
      const removed = prev.find((s) => s.sectionLocalId === sectionLocalId);
      const next = prev.filter((s) => s.sectionLocalId !== sectionLocalId);
      const removedFiles = removed ? [...removed.files, ...removed.subSections.flatMap((sub) => sub.files)] : [];
      if (removed && removedFiles.some((f) => f.localId === heroLocalId)) {
        const firstRemaining = next.flatMap((s) => s.files)[0];
        setHeroLocalId(firstRemaining ? firstRemaining.localId : null);
      }
      return next;
    });
  };

  // ── add more files to a section you've already saved, or remove a
  // single file from one — the two gaps that previously meant "forgot
  // one file" required starting the whole project over. One shared
  // hidden input is reused for every section; `addingToSectionId`
  // tracks which one a click is currently targeting.
  const [addingToSectionId, setAddingToSectionId] = useState<string | null>(null);
  const addMoreFilesInputRef = useRef<HTMLInputElement>(null);

  const triggerAddMoreFiles = (sectionLocalId: string) => {
    setAddingToSectionId(sectionLocalId);
    // The ref's onChange fires after the state above is committed, so
    // by the time a file is actually chosen, addingToSectionId is set.
    setTimeout(() => addMoreFilesInputRef.current?.click(), 0);
  };

  const handleAddMoreFilesToSection = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!addingToSectionId) return;
    const newFiles: QueuedFile[] = Array.from(e.target.files ?? []).map((file) => ({
      file,
      localId: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`,
    }));
    setSections((prev) =>
      prev.map((s) =>
        s.sectionLocalId === addingToSectionId ? { ...s, files: [...s.files, ...newFiles] } : s
      )
    );
    setAddingToSectionId(null);
    if (addMoreFilesInputRef.current) addMoreFilesInputRef.current.value = "";
  };

  const removeFileFromSection = (sectionLocalId: string, fileLocalId: string) => {
    setSections((prev) => {
      const next = prev
        .map((s) =>
          s.sectionLocalId === sectionLocalId
            ? { ...s, files: s.files.filter((f) => f.localId !== fileLocalId) }
            : s
        )
        // A section with nothing left in it — no direct files and no
        // sub-sections either — doesn't make sense to keep around.
        .filter((s) => s.files.length > 0 || s.subSections.length > 0);

      if (heroLocalId === fileLocalId) {
        const firstRemaining = next.flatMap((s) => s.files)[0];
        setHeroLocalId(firstRemaining ? firstRemaining.localId : null);
      }
      return next;
    });
  };

  // ── sub-sections — a named grouping within a section, built up the
  // same way sections themselves are, and only actually created (as a
  // real Folder, tied to the real section) once the whole form is
  // submitted. Inherits the parent section's media type, so there's
  // no type-picker step here — just a name and files. ──
  const [addingSubSectionTo, setAddingSubSectionTo] = useState<string | null>(null);
  const [subSectionDraftName, setSubSectionDraftName] = useState("");
  const [subSectionDraftFiles, setSubSectionDraftFiles] = useState<QueuedFile[]>([]);
  const subSectionFileInputRef = useRef<HTMLInputElement>(null);

  const startAddingSubSection = (sectionLocalId: string) => {
    setAddingSubSectionTo(sectionLocalId);
    setSubSectionDraftName("");
    setSubSectionDraftFiles([]);
    setError(null);
  };

  const cancelAddingSubSection = () => {
    setAddingSubSectionTo(null);
    setSubSectionDraftName("");
    setSubSectionDraftFiles([]);
    if (subSectionFileInputRef.current) subSectionFileInputRef.current.value = "";
  };

  const handleSubSectionFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []).map((file) => ({
      file,
      localId: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`,
    }));
    setSubSectionDraftFiles(selected);
  };

  const confirmSubSection = () => {
    if (!addingSubSectionTo) return;
    if (!subSectionDraftName.trim()) {
      setError("Give this sub-section a name");
      return;
    }
    if (subSectionDraftFiles.length === 0) {
      setError("Choose at least one file");
      return;
    }
    setError(null);

    const newSubSection: PendingSubSection = {
      subSectionLocalId: `sub-${Math.random().toString(36).slice(2)}`,
      name: subSectionDraftName.trim(),
      files: subSectionDraftFiles,
    };

    setSections((prev) =>
      prev.map((s) =>
        s.sectionLocalId === addingSubSectionTo
          ? { ...s, subSections: [...s.subSections, newSubSection] }
          : s
      )
    );

    cancelAddingSubSection();
  };

  const removeSubSection = (sectionLocalId: string, subSectionLocalId: string) => {
    setSections((prev) =>
      prev.map((s) =>
        s.sectionLocalId === sectionLocalId
          ? { ...s, subSections: s.subSections.filter((sub) => sub.subSectionLocalId !== subSectionLocalId) }
          : s
      )
    );
  };

  const addingToSection = sections.find((s) => s.sectionLocalId === addingToSectionId);

  const anyVideoSection = sections.some((s) => s.mediaType === "VIDEO" && s.files.length > 0);
  // Every file across every section AND every sub-section — this has
  // to include sub-section files too, or the overall progress bar and
  // done-count would silently ignore whatever's inside a sub-section.
  const allFilesForPreview = sections.flatMap((s) => [...s.files, ...s.subSections.flatMap((sub) => sub.files)]);
  const previewFileKey = allFilesForPreview.map((f) => f.localId).join(",");

  // Real local thumbnails for the banner picker — generated from the
  // files themselves (no upload needed yet). Regenerated whenever the
  // actual set of files changes, and properly revoked both then and on
  // unmount so they don't leak memory.
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    const newUrls: Record<string, string> = {};
    allFilesForPreview.forEach((f) => {
      newUrls[f.localId] = URL.createObjectURL(f.file);
    });
    setPreviewUrls(newUrls);
    return () => {
      Object.values(newUrls).forEach((url) => URL.revokeObjectURL(url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewFileKey]);
  const allFiles = sections.flatMap((s) => [...s.files, ...s.subSections.flatMap((sub) => sub.files)]);
  // Documents and PDFs aren't sensible banner candidates — a banner is
  // meant to be the visual first impression, so only photo/video
  // sections are offered here, even though docs/PDFs upload normally.
  const bannerEligibleSections = sections.filter((s) => s.mediaType === "PHOTO" || s.mediaType === "VIDEO");
  const totalBytes = allFiles.reduce((sum, f) => sum + f.file.size, 0);
  const loadedBytes = allFiles.reduce((sum, f) => sum + (loadedMap[f.localId] ?? 0), 0);
  const overallPercent = totalBytes > 0 ? Math.round((loadedBytes / totalBytes) * 100) : 0;
  const doneCount = allFiles.filter((f) => statusMap[f.localId] === "done").length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsCapError(false);

    if (!clientName || !password) {
      setError("Client name and an access code are required");
      return;
    }

    resumeDeliveryUploads();
    setPhase("uploading");
    setStatusMap(Object.fromEntries(allFiles.map((f) => [f.localId, "pending" as FileStatus])));
    setLoadedMap({});

    try {
      const signature = JSON.stringify({clientName,password,sections:sections.map(section=>({id:section.sectionLocalId,name:section.name}))});
      let project = submission.current?.signature === signature ? submission.current.project : null;
      if (!project) {
      const createRes = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientName, password }),
      });
      if (!createRes.ok) {
        const data = await createRes.json();
        setIsCapError(createRes.status === 403);
        throw new Error(data.error ?? "Failed to create project");
      }
      project = (await createRes.json()).project;
      submission.current = {signature,project:project!,sections:{},folders:{},files:{}};

      }
      const attempt = submission.current!;
      if (!project) throw Error("Could not recover the current project");
      let heroMediaId: string | null = null;

      // Uploads one file, either through the simple single-PUT path or
      // the chunked multipart path depending on size — shared by both
      // a section's own direct files and every sub-section's files
      // below, since the mechanics are identical either way, just
      // with folderId set or not.
      const uploadOneFile = async (
        file: File,
        localId: string,
        sectionId: string,
        mediaType: string,
        folderId?: string
      ) => {
        if (attempt.files[localId]) {
          if (localId === heroLocalId) heroMediaId = attempt.files[localId];
          setStatusMap(previous=>({...previous,[localId]:"done"}));
          setLoadedMap(previous=>({...previous,[localId]:file.size}));
          return;
        }
        setStatusMap((prev) => ({ ...prev, [localId]: "uploading" }));
        try {
          const isLarge = file.size >= MULTIPART_THRESHOLD_MB * 1024 * 1024;

          if (isLarge) {
            const { fileKey: mediaId } = await uploadLargeFileMultipart(
              file,
              localId,
              project.id,
              sectionId,
              mediaType,
              (loaded) => setLoadedMap((prev) => ({ ...prev, [localId]: loaded })),
              (msg) => setChunkStatusMap((prev) => ({ ...prev, [localId]: msg })),
              folderId
            );
            attempt.files[localId] = mediaId;
            if (localId === heroLocalId) heroMediaId = mediaId;
          } else {
            const media = await uploadDeliverySingle({file, projectId: project.id, sectionId, folderId, type: mediaType, onProgress: loaded => setLoadedMap(previous => ({...previous,[localId]:loaded}))});
            attempt.files[localId] = media.id;
            if (localId === heroLocalId) heroMediaId = media.id;
          }
          setStatusMap((prev) => ({ ...prev, [localId]: "done" }));
          setLoadedMap((prev) => ({ ...prev, [localId]: file.size }));
        } catch (err) {
          setStatusMap((prev) => ({ ...prev, [localId]: "error" }));
          throw err;
        }
      };

      for (const section of sections) {
        let createdSection = {id:attempt.sections[section.sectionLocalId]};
        if (!createdSection.id) {
        const sectionRes = await fetch(`/api/projects/${project.id}/sections`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: section.name, mediaType: section.mediaType }),
        });
        if (!sectionRes.ok) {
          const data = await sectionRes.json();
          throw new Error(data.error ?? "Couldn't create section");
        }
        createdSection = (await sectionRes.json()).section;
        attempt.sections[section.sectionLocalId] = createdSection.id;

        }
        await uploadQueue(section.files, async ({file,localId}) => { await uploadOneFile(file,localId,createdSection.id,section.mediaType); });

        // Every sub-section within this section — created as a real
        // Folder right after the section itself, then its own files
        // uploaded into it. Skipped entirely if a sub-section somehow
        // has no files (shouldn't happen given confirmSubSection
        // requires at least one, but a pointless empty folder is worth
        // guarding against regardless).
        for (const subSection of section.subSections) {
          if (subSection.files.length === 0) continue;

          let folder = {id:attempt.folders[subSection.subSectionLocalId]};
          if (!folder.id) {
          const folderRes = await fetch(`/api/sections/${createdSection.id}/folders`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: subSection.name }),
          });
          if (!folderRes.ok) {
            const data = await folderRes.json();
            throw new Error(data.error ?? "Couldn't create sub-section");
          }
          folder = (await folderRes.json()).folder;
          attempt.folders[subSection.subSectionLocalId] = folder.id;

          }
          await uploadQueue(subSection.files, async ({file,localId}) => { await uploadOneFile(file,localId,createdSection.id,section.mediaType,folder.id); });
        }
      }

      if (heroMediaId || tagline) {
        await fetch(`/api/projects/${project.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(heroMediaId ? { heroMediaId } : {}),
            ...(tagline ? { heroTagline: tagline } : {}),
          }),
        });
      }

      setPhase("done");
      setTimeout(() => router.push(`/dashboard/${project.id}`), 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setPhase("form");
    }
  };

  // ─────────────────────────────────────────────
  // UPLOAD PROGRESS SCREEN
  // ─────────────────────────────────────────────
  if (phase === "uploading" || phase === "done") {
    
    return (
      <main
        className="flex min-h-screen items-center justify-center px-6"
        style={{ background: COLOR.black, fontFamily: "var(--font-sans)" }}
     >
        <div className="w-full max-w-lg">
          <UploadPatienceBanner onPause={pauseDeliveryUploads} active={phase === "uploading"} />
          <div className="mb-8 mt-4 text-center">
            <p className="mb-3 text-xs font-semibold uppercase" style={{ color: COLOR.blue, letterSpacing: "0.1em" }}>
              {phase === "done" ? "All set" : "Uploading your project"}
            </p>
            <h1 className="text-2xl font-bold text-white md:text-3xl">
              {phase === "done" ? "Everything's in place." : `${doneCount} of ${allFiles.length} files sent`}
            </h1>
          </div>

          <div className="mb-8">
            <div className="mb-2 flex items-center justify-between text-xs font-medium text-white/50">
              <span>{phase === "done" ? "Complete" : "Overall progress"}</span>
              <span>{phase === "done" ? "100%" : `${overallPercent}%`}</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full transition-all duration-300 ease-out"
                style={{
                  width: `${phase === "done" ? 100 : overallPercent}%`,
                  background: phase === "done" ? COLOR.green : COLOR.blue,
                }}
              />
            </div>
          </div>

          <div className="flex flex-col gap-4">
            {sections.map((section) => {
              const renderFileRow = (f: QueuedFile) => {
                const status = statusMap[f.localId] ?? "pending";
                const loaded = loadedMap[f.localId] ?? 0;
                const percent = f.file.size > 0 ? Math.round((loaded / f.file.size) * 100) : 0;
                const isDone = status === "done" || phase === "done";
                const isError = status === "error";

                return (
                  <div key={f.localId} className="rounded-2xl p-4" style={{ background: COLOR.charcoal }}>
                    <div className="mb-2 flex items-center justify-between text-xs">
                      <span className="max-w-[220px] truncate text-white/70">{f.file.name}</span>
                      <span className="flex items-center gap-1.5 font-medium">
                        {isDone ? (
                          <span style={{ color: COLOR.green }}><><UiSymbol name="check" />{" Done"}</></span>
                        ) : isError ? (
                          <span className="text-red-400">Failed</span>
                        ) : (
                          <span className="text-white/50">{percent}%</span>
                        )}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full transition-all duration-200 ease-out"
                        style={{
                          width: `${isDone ? 100 : isError ? 100 : percent}%`,
                          background: isDone ? COLOR.green : isError ? "#f87171" : COLOR.blue,
                        }}
                      />
                    </div>
                    {chunkStatusMap[f.localId] && !isDone && (
                      <p className="mt-1.5 text-[11px] text-white/40">{chunkStatusMap[f.localId]}</p>
                    )}
                  </div>
                );
              };

              return (
                <div key={section.sectionLocalId}>
                  <p className="mb-1.5 text-xs font-semibold uppercase text-white/40">
                    {section.mediaType === "VIDEO" ? <><UiSymbol name="video" /></> : <><UiSymbol name="image" /></>} {section.name}
                  </p>
                  <div className="flex flex-col gap-2">{section.files.map(renderFileRow)}</div>

                  {section.subSections.map((sub) => (
                    <div key={sub.subSectionLocalId} className="mt-3 border-l-2 pl-3" style={{ borderColor: "rgba(36,120,255,0.25)" }}>
                      <p className="mb-1.5 text-[11px] font-semibold uppercase text-white/30">{sub.name}</p>
                      <div className="flex flex-col gap-2">{sub.files.map(renderFileRow)}</div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>

          {error && <p className="mt-6 text-center text-xs text-red-400">{error}</p>}
        </div>
      </main>
    );
  }

  // ─────────────────────────────────────────────
  // FORM
  // ─────────────────────────────────────────────
  return (
    <main
      className="relative min-h-screen"
      style={{ background: COLOR.black, fontFamily: "var(--font-sans)" }}
    >
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -left-48 -top-48 h-[620px] w-[620px] rounded-full blur-[150px]"
          style={{ background: "rgba(36,120,255,0.07)" }} />
        <div className="absolute -right-56 top-[28%] h-[520px] w-[520px] rounded-full blur-[150px]"
          style={{ background: "rgba(36,120,255,0.055)" }} />
        <div className="absolute inset-0 opacity-[0.045]"
          style={{
            backgroundImage: "linear-gradient(rgba(255,255,255,0.2) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.2) 1px, transparent 1px)",
            backgroundSize: "80px 80px",
            maskImage: "linear-gradient(to bottom, black, transparent 78%)",
            WebkitMaskImage: "linear-gradient(to bottom, black, transparent 78%)",
          }}
        />
      </div>

      <div className="relative z-10 mx-auto max-w-6xl px-5 py-7 sm:px-8 sm:py-10 lg:px-12 lg:py-14">
        <Link href="/dashboard/projects" className="group mb-8 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.035] px-4 py-2.5 text-sm text-white/50 backdrop-blur-xl transition-all hover:border-white/20 hover:bg-white/[0.06] hover:text-white"><>{" "}<UiSymbol name="left" />{" Back to projects "}</></Link>

        <div className="mb-6"><DeliveryHelpLink guide="create-delivery"/></div>
        <div className="mb-10 grid gap-8 lg:grid-cols-[1fr_280px] lg:items-end lg:gap-14">
          <div>
            <div className="mb-5 flex items-center gap-3">
              <span className="h-[2px] w-8" style={{ background: COLOR.blue }} />
              <p className="text-[10px] font-bold uppercase tracking-[0.2em]" style={{ color: COLOR.blue }}>
                New delivery
              </p>
            </div>
            <h1 className="max-w-3xl font-semibold tracking-[-0.055em] text-white"
              style={{ fontSize: "clamp(1.8rem, 3vw, 3.5rem)", lineHeight: 0.92 }}>
              Build the delivery
              <br />
              <span className="text-white/30">your client remembers.</span>
            </h1>
            <p className="mt-6 max-w-2xl text-sm leading-7 text-white/40 sm:text-base">
              Give the project a name, protect it with an access code, then shape the delivery into sections your client can actually navigate.
            </p>
          </div>

          <Link href="/dashboard/billing?product=delivery#project-delivery-plans"
            className="group hidden rounded-2xl border border-white/[0.08] bg-white/[0.035] p-5 backdrop-blur-xl transition hover:border-white/15 hover:bg-white/[0.055] lg:block">
            <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-white/25">Account</p>
            <p className="mt-2 text-sm font-semibold text-white/65">View your plan</p>
            <span className="mt-5 inline-flex items-center gap-2 text-xs font-semibold" style={{ color: COLOR.blue }}>
              Billing & usage
              <span className="transition-transform group-hover:translate-x-1"><><UiSymbol name="right" /></></span>
            </span>
          </Link>
        </div>

        <div className="mb-8 overflow-hidden rounded-[22px] border border-white/[0.07] bg-white/[0.025] shadow-[0_20px_60px_rgba(0,0,0,0.18)] backdrop-blur-xl">
          <div className="grid grid-cols-2 divide-x divide-y divide-white/[0.06] sm:grid-cols-4 sm:divide-y-0">
            {[
              ["01", "Project", "Name the delivery"],
              ["02", "Access", "Set the client code"],
              ["03", "Content", "Organise the work"],
              ["04", "Present", "Choose the banner"],
            ].map(([number, label, note], index) => (
              <div key={number} className="group relative flex items-center gap-3 px-4 py-4 sm:px-5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#2478FF]/20 bg-[#2478FF]/[0.08] text-[9px] font-bold text-[#78AEFF] transition group-hover:border-[#2478FF]/40 group-hover:bg-[#2478FF]/[0.13]">
                  {number}
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/60">{label}</p>
                  <p className="mt-0.5 truncate text-[10px] text-white/25">{note}</p>
                </div>
                {index < 3 && (
                  <span className="absolute -right-1.5 top-1/2 z-10 hidden -translate-y-1/2 text-[10px] text-white/20 sm:block"><><UiSymbol name="right" /></></span>
                )}
              </div>
            ))}
          </div>
        </div>

        {usage && usage.nextTier && (usage.nearCap || usage.atCap) && (
          <div
            className="mb-8 flex flex-col gap-4 rounded-xl p-5 sm:flex-row sm:items-center sm:justify-between"
            style={{
              background: usage.atCap ? "rgba(249,115,22,0.10)" : "rgba(36,120,255,0.08)",
              border: usage.atCap ? "1px solid rgba(249,115,22,0.30)" : "1px solid rgba(36,120,255,0.25)",
            }}
          >
            <div>
              <p
                className="text-xs font-semibold uppercase"
                style={{ color: usage.atCap ? "#fdba74" : COLOR.blue, letterSpacing: "0.08em" }}
              >
                {usage.atCap ? "You've reached your limit" : "Almost there"}
              </p>
              <h3 className="mt-1 text-lg font-bold text-white">
                {usage.atCap
                  ? `You've used all ${usage.limit} projects on ${usage.planName} this cycle.`
                  : `Only ${usage.remaining} project${usage.remaining === 1 ? "" : "s"} left on ${usage.planName}.`}
              </h3>
              <p className="mt-1 text-sm text-white/60">
                Move up to {usage.nextTier.name}
                {usage.nextTier.limit === null ? " for unlimited projects" : ` for up to ${usage.nextTier.limit} per billing cycle`} — ₦{usage.nextTier.priceNgnMonthly.toLocaleString()}/mo.
              </p>
            </div>
            <Link
              href="/dashboard/billing?product=delivery#project-delivery-plans"
              className="flex w-fit items-center gap-2 rounded-lg px-6 py-3 text-sm font-semibold transition-all hover:scale-[1.03]"
              style={{ background: "linear-gradient(135deg, #2478FF 0%, #0F5FE8 100%)", color: "#FFFFFF", boxShadow: "0 14px 35px rgba(36,120,255,0.24)" }}
            >
              Upgrade to {usage.nextTier.name}
              <span aria-hidden><><UiSymbol name="right" /></></span>
            </Link>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
          <div className="group relative overflow-hidden rounded-[24px] border border-white/[0.075] p-5 shadow-2xl sm:p-6" style={{ background: "linear-gradient(145deg, rgba(255,255,255,0.065), rgba(255,255,255,0.018))" }}>
            <div className="mb-5 h-[3px] w-8" style={{ background: COLOR.blueSoft }} aria-hidden />
            <label className="mb-1.5 block text-xs font-semibold uppercase text-white/40" style={{ letterSpacing: "0.08em" }}>
              Client name
            </label>
            <input
              type="text"
              required
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="e.g. Showwork"
              className="w-full rounded-lg border border-white/10 bg-white/5 px-4 py-3 text-sm text-white outline-none transition-colors focus:border-[#2478FF] focus:ring-2 focus:ring-[#2478FF]/15"
            />
          </div>

          <div
            className="rounded-xl p-6"
            style={{ background: "rgba(36,120,255,0.06)", border: "1px solid rgba(36,120,255,0.25)" }}
          >
            <div className="mb-3 flex items-center gap-2">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <rect x="3" y="7" width="10" height="7" rx="1.5" stroke={COLOR.blue} strokeWidth="1.4" />
                <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" stroke={COLOR.blue} strokeWidth="1.4" strokeLinecap="round" />
              </svg>
              <h2 className="text-sm font-semibold text-white">Client access code</h2>
            </div>
            <p className="mb-4 text-xs leading-relaxed text-white/50">
              This is the code your client will type in to unlock this delivery.
              Without it, no one can view the files — even if they have the link.
            </p>
            <label className="mb-1.5 block text-xs font-semibold uppercase text-white/40" style={{ letterSpacing: "0.08em" }}>
              Access code
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="e.g. sunrise42"
                style={{ fontSize: "16px" }}
                className="w-full rounded-lg border border-white/10 bg-white/5 px-4 py-3 text-sm text-white outline-none transition-colors focus:border-[#2478FF] focus:ring-2 focus:ring-[#2478FF]/15"
              />
              <button
                type="button"
                onClick={() => setPassword(suggestCode())}
                className="flex-shrink-0 whitespace-nowrap rounded-lg px-3.5 py-3 text-xs font-semibold transition-colors hover:opacity-80"
                style={{ background: "rgba(36,120,255,0.15)", color: COLOR.blue }}
              ><>{" "}<UiSymbol name="dice" />{" Suggest "}</></button>
            </div>
          </div>

          <div className="group relative overflow-hidden rounded-[24px] border border-white/[0.075] p-5 shadow-2xl sm:p-6" style={{ background: "linear-gradient(145deg, rgba(255,255,255,0.065), rgba(255,255,255,0.018))" }}>
            <div className="mb-5 h-[3px] w-8" style={{ background: COLOR.blueSoft }} aria-hidden />
            <label className="mb-1.5 block text-xs font-semibold uppercase text-white/40" style={{ letterSpacing: "0.08em" }}>
              Banner headline <span className="normal-case text-white/25">(optional)</span>
            </label>
            <input
              type="text"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="e.g. Three months of work. One night to remember."
              maxLength={80}
              className="w-full rounded-lg border border-white/10 bg-white/5 px-4 py-3 text-sm text-white outline-none transition-colors focus:border-[#2478FF] focus:ring-2 focus:ring-[#2478FF]/15"
            />
          </div>

          {/* SECTIONS — replaces the old single flat dropzone */}
          <div className="group relative overflow-hidden rounded-[24px] border border-white/[0.075] p-5 shadow-2xl sm:p-6" style={{ background: "linear-gradient(145deg, rgba(255,255,255,0.065), rgba(255,255,255,0.018))" }}>
            <div className="mb-5 flex items-center gap-2">
              <div className="h-[3px] w-8" style={{ background: COLOR.blueSoft }} aria-hidden />
              <label className="text-xs font-semibold uppercase text-white/40" style={{ letterSpacing: "0.08em" }}>
                Sections{sections.length > 0 ? ` (${sections.length})` : ""}
              </label>
            </div>

            {/* Shared hidden input for "add more files to this section" —
                one input, reused for whichever section triggered it. */}
            <input
              ref={addMoreFilesInputRef}
              type="file"
              multiple
              accept={
                addingToSection?.mediaType === "VIDEO"
                  ? VIDEO_FILE_ACCEPT
                  : IMAGE_FILE_ACCEPT
              }
              onChange={handleAddMoreFilesToSection}
              className="hidden"
            />
            {/* Shared hidden input for sub-section files, same reuse
                pattern as above — scoped by addingSubSectionTo instead. */}
            <input
              ref={subSectionFileInputRef}
              type="file"
              multiple
              onChange={handleSubSectionFileSelect}
              className="hidden"
            />

            {/* existing sections — each expanded to show every file with
                its own remove button, plus a way to add more to this
                exact section without needing to start a new one, and now
                a way to add a named sub-section underneath it too */}
            {sections.length > 0 && (
              <div className="mb-4 flex flex-col gap-3">
                {sections.map((section) => (
                  <div
                    key={section.sectionLocalId}
                    className="rounded-2xl p-4"
                    style={{ background: "rgba(255,255,255,0.04)" }}
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-sm text-white/80">
                        {section.mediaType === "VIDEO" ? <><UiSymbol name="video" /></> : <><UiSymbol name="image" /></>} {section.name}
                        <span className="ml-2 text-xs text-white/30">
                          {section.files.length} file{section.files.length === 1 ? "" : "s"}
                        </span>
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => triggerAddMoreFiles(section.sectionLocalId)}
                          className="text-xs font-semibold"
                          style={{ color: COLOR.blue }}
                        >
                          + Add files
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSection(section.sectionLocalId)}
                          className="text-xs text-white/40 hover:text-white"
                        >
                          Remove section
                        </button>
                      </div>
                    </div>

                    {/* Direct files in the section render first — a
                        sub-section is meant to read as extra,
                        deliberately separated work, not the main event. */}
                    <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                      {section.files.map((f) => {
                        const previewUrl = previewUrls[f.localId];
                        return (
                          <div
                            key={f.localId}
                            className="relative aspect-square overflow-hidden rounded-md bg-black/40"
                          >
                            {previewUrl &&
                              (section.mediaType === "VIDEO" ? (
                                <video src={previewUrl} muted playsInline className="h-full w-full object-cover" />
                              ) : (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={previewUrl} alt="" className="h-full w-full object-cover" />
                              ))}
                            <button
                              type="button"
                              onClick={() => removeFileFromSection(section.sectionLocalId, f.localId)}
                              aria-label="Remove file"
                              className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-xs text-white/80 transition-colors hover:bg-red-500/90 hover:text-white"
                            >
                              <UiSymbol name="close" />
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {/* Every sub-section already added to this section,
                        each indented underneath with its own thumbnail
                        grid — shown after the section's own direct files. */}
                    {section.subSections.map((sub) => (
                      <div
                        key={sub.subSectionLocalId}
                        className="mt-3 border-l-2 pl-3"
                        style={{ borderColor: "rgba(36,120,255,0.30)" }}
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-xs font-semibold uppercase text-white/50" style={{ letterSpacing: "0.05em" }}>
                            {sub.name}
                            <span className="ml-2 normal-case text-white/25">
                              {sub.files.length} file{sub.files.length === 1 ? "" : "s"}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => removeSubSection(section.sectionLocalId, sub.subSectionLocalId)}
                            className="text-[11px] text-white/40 hover:text-white"
                          >
                            Remove
                          </button>
                        </div>
                        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                          {sub.files.map((f) => {
                            const previewUrl = previewUrls[f.localId];
                            return (
                              <div key={f.localId} className="relative aspect-square overflow-hidden rounded-md bg-black/40">
                                {previewUrl &&
                                  (section.mediaType === "VIDEO" ? (
                                    <video src={previewUrl} muted playsInline className="h-full w-full object-cover" />
                                  ) : (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={previewUrl} alt="" className="h-full w-full object-cover" />
                                  ))}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}

                    {/* The actual "+ Add sub-section" action — a real,
                        deliberate action of its own, not a small picker
                        tucked away. Opens an inline name + file form
                        scoped to this exact section. */}
                    {addingSubSectionTo === section.sectionLocalId ? (
                      <div
                        className="mt-3 flex flex-col gap-2.5 rounded-lg p-3"
                        style={{ background: "rgba(36,120,255,0.05)", border: "1px solid rgba(36,120,255,0.20)" }}
                      >
                        <input
                          type="text"
                          value={subSectionDraftName}
                          onChange={(e) => setSubSectionDraftName(e.target.value)}
                          placeholder="e.g. Sonos Campaign"
                          autoFocus
                          style={{ fontSize: "16px" }}
                          className="w-full rounded-md border border-white/10 bg-white/5 px-2.5 py-2 text-xs text-white outline-none focus:border-[#2478FF] focus:ring-2 focus:ring-[#2478FF]/15"
                        />
                        <button
                          type="button"
                          onClick={() => subSectionFileInputRef.current?.click()}
                          className="rounded-md border border-dashed border-white/15 px-2.5 py-2 text-center text-[11px] text-white/50 hover:border-white/25"
                        >
                          {subSectionDraftFiles.length > 0
                            ? `${subSectionDraftFiles.length} file${subSectionDraftFiles.length === 1 ? "" : "s"} selected — click to change`
                            : "Choose files"}
                        </button>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={confirmSubSection}
                            className="rounded-md px-3 py-1.5 text-[11px] font-semibold"
                            style={{ background: "linear-gradient(135deg, #2478FF 0%, #0F5FE8 100%)", color: "#FFFFFF", boxShadow: "0 14px 35px rgba(36,120,255,0.24)" }}
                          >
                            Create sub-section
                          </button>
                          <button type="button" onClick={cancelAddingSubSection} className="text-[11px] text-white/40 underline">
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startAddingSubSection(section.sectionLocalId)}
                        className="mt-3 flex w-full items-center justify-center gap-2 rounded-md border border-dashed px-3 py-2 text-[11px] font-semibold transition-colors hover:bg-white/5"
                        style={{ borderColor: "rgba(36,120,255,0.30)", color: COLOR.blue }}
                      >
                        + Add sub-section
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Big, always-visible call to action — impossible to miss,
                and wording changes once at least one section exists so
                it's obvious you're adding another, not repeating one. */}
            {/* First section: a big, unmissable primary action — this is
                the thing you actually need to do to get started. */}
            {builderStep === "closed" && sections.length === 0 && (
              <button
                type="button"
                onClick={startBuilder}
                className="flex w-full flex-col items-center gap-1.5 rounded-lg border-2 border-dashed px-6 py-6 text-center transition-all hover:border-[#2478FF]/35 hover:bg-[#2478FF]/[0.035]"
                style={{ borderColor: "rgba(36,120,255,0.30)", background: "rgba(36,120,255,0.04)" }}
              >
                <span className="text-sm font-semibold" style={{ color: COLOR.blue }}>
                  + Add your first section
                </span>
                <span className="max-w-sm text-xs text-white/40">
                  A section is whatever you're delivering — "Room Renders," "Logo Concepts," "Ceremony Highlights." Add as many as this project needs.
                </span>
              </button>
            )}

            {/* Once at least one section exists, this is deliberately a
                small, secondary prompt — not a repeat of the primary
                action above. You already finished that one; this is an
                optional invitation to add a *different* kind of content,
                not "do the same thing again." */}
            {builderStep === "closed" && sections.length > 0 && (
              <button
                type="button"
                onClick={startBuilder}
                className="flex w-full items-center justify-center gap-2 rounded-lg px-6 py-4 text-sm font-semibold transition-transform hover:scale-[1.01]"
                style={{ background: "rgba(34,197,94,0.12)", color: "#22C55E", border: "1px solid rgba(34,197,94,0.3)" }}
              >
                + Have something else to include? Add a different section
              </button>
            )}

            {/* builder */}
            {builderStep === "type" && (
              <div className="flex flex-col gap-4">
                <p className="text-sm font-semibold text-white/70">What are you uploading?</p>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => chooseBuilderType("PHOTO")}
                    className="flex flex-col items-center gap-1.5 rounded-xl border-2 px-4 py-6 text-center transition-all hover:border-[#2478FF]/30 hover:bg-[#2478FF]/[0.045]"
                    style={{ borderColor: "rgba(255,255,255,0.1)", background: "rgba(255,255,255,0.03)" }}
                  >
                    <span className="text-2xl"><><UiSymbol name="image" /></></span>
                    <span className="text-sm font-semibold text-white">Images</span>
                    <span className="text-xs text-white/40">Photos, renders, mockups</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => chooseBuilderType("VIDEO")}
                    className="flex flex-col items-center gap-1.5 rounded-xl border-2 px-4 py-6 text-center transition-all hover:border-[#2478FF]/30 hover:bg-[#2478FF]/[0.045]"
                    style={{ borderColor: "rgba(255,255,255,0.1)", background: "rgba(255,255,255,0.03)" }}
                  >
                    <span className="text-2xl"><><UiSymbol name="video" /></></span>
                    <span className="text-sm font-semibold text-white">Videos</span>
                    <span className="text-xs text-white/40">Films, walkthroughs, reels</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => chooseBuilderType("DOCUMENT")}
                    className="flex flex-col items-center gap-1.5 rounded-xl border-2 px-4 py-6 text-center transition-all hover:border-[#2478FF]/30 hover:bg-[#2478FF]/[0.045]"
                    style={{ borderColor: "rgba(255,255,255,0.1)", background: "rgba(255,255,255,0.03)" }}
                  >
                    <span className="text-2xl"><><UiSymbol name="document" /></></span>
                    <span className="text-sm font-semibold text-white">Documents</span>
                    <span className="text-xs text-white/40">Word docs (.docx)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => chooseBuilderType("PDF")}
                    className="flex flex-col items-center gap-1.5 rounded-xl border-2 px-4 py-6 text-center transition-all hover:border-[#2478FF]/30 hover:bg-[#2478FF]/[0.045]"
                    style={{ borderColor: "rgba(255,255,255,0.1)", background: "rgba(255,255,255,0.03)" }}
                  >
                    <span className="text-2xl"><><UiSymbol name="book" /></></span>
                    <span className="text-sm font-semibold text-white">PDFs</span>
                    <span className="text-xs text-white/40">Proposals, contracts, decks</span>
                  </button>
                </div>
                <button type="button" onClick={cancelBuilder} className="text-left text-xs text-white/40 underline">
                  Cancel
                </button>
              </div>
            )}

            {builderStep === "details" && (
              <div className="flex flex-col gap-3 rounded-lg p-4" style={{ background: "rgba(255,255,255,0.04)" }}>
                <p className="text-xs font-semibold text-white/70">
                  {builderType === "VIDEO"
                    ? <><UiSymbol name="video" />{" Videos"}</>
                    : builderType === "PHOTO"
                      ? <><UiSymbol name="image" />{" Images"}</>
                      : builderType === "PDF"
                        ? <><UiSymbol name="book" />{" PDFs"}</>
                        : <><UiSymbol name="document" />{" Documents"}</>} — name this section
                </p>
                <input
                  type="text"
                  value={builderName}
                  onChange={(e) => setBuilderName(e.target.value)}
                  placeholder={
                    builderType === "VIDEO"
                      ? "e.g. Ceremony Highlights"
                      : builderType === "PHOTO"
                        ? "e.g. Room Renders"
                        : builderType === "PDF"
                          ? "e.g. Signed Contract"
                          : "e.g. Brand Guidelines"
                  }
                  style={{ fontSize: "16px" }}
                  className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white outline-none"
                />

                <input
                  ref={builderFileInputRef}
                  type="file"
                  multiple
                  accept={
                    builderType === "VIDEO"
                      ? VIDEO_FILE_ACCEPT
                      : builderType === "PHOTO"
                        ? IMAGE_FILE_ACCEPT
                        : builderType === "PDF"
                          ? "application/pdf"
                          : "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  }
                  onChange={handleBuilderFileSelect}
                  className="hidden"
                  id="builder-files"
                />
                <label
                  htmlFor="builder-files"
                  className="cursor-pointer rounded-lg border border-dashed border-white/15 px-3 py-3 text-center text-xs text-white/50 hover:border-white/25"
                >
                  {builderFiles.length > 0
                    ? `${builderFiles.length} file${builderFiles.length === 1 ? "" : "s"} selected — click to change`
                    : "Choose files"}
                </label>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={confirmSection}
                    className="rounded-lg px-4 py-2.5 text-sm font-semibold"
                    style={{ background: "linear-gradient(135deg, #2478FF 0%, #0F5FE8 100%)", color: "#FFFFFF", boxShadow: "0 14px 35px rgba(36,120,255,0.24)" }}
                  ><>{" "}<UiSymbol name="check" />{" Save section "}</></button>
                  <button type="button" onClick={cancelBuilder} className="text-xs text-white/40 underline">
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* CHOOSE YOUR BANNER — its own dedicated, unmissable card */}
          {bannerEligibleSections.flatMap((s) => s.files).length > 0 && (
            <div className="group relative overflow-hidden rounded-[24px] border border-white/[0.075] p-5 shadow-2xl sm:p-6" style={{ background: "linear-gradient(145deg, rgba(255,255,255,0.065), rgba(255,255,255,0.018))" }}>
              <div className="mb-2 flex items-center gap-2">
                <div className="h-[3px] w-8" style={{ background: COLOR.blueSoft }} aria-hidden />
                <label className="text-xs font-semibold uppercase text-white/40" style={{ letterSpacing: "0.08em" }}>
                  Choose your banner
                </label>
              </div>
              <p className="mb-5 text-xs text-white/50">
                {anyVideoSection
                  ? "This is the first thing your client sees when they open the link. A video is always used as the banner — tap one below to choose which."
                  : "This is the first thing your client sees when they open the link. Tap a photo below to lead with it."}
              </p>

              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                {bannerEligibleSections.map((section) =>
                  section.files.map((f) => {
                    const selectable = !anyVideoSection || section.mediaType === "VIDEO";
                    const isSelected = f.localId === heroLocalId;
                    const previewUrl = previewUrls[f.localId];
                    return (
                      <div key={f.localId} className="relative">
                        <button
                          type="button"
                          disabled={!selectable}
                          onClick={() => setHeroLocalId(f.localId)}
                          className="relative aspect-square w-full overflow-hidden rounded-lg bg-black/40 transition-all disabled:cursor-not-allowed disabled:opacity-30"
                          style={{
                            border: isSelected ? `2px solid ${COLOR.blue}` : "2px solid rgba(255,255,255,0.08)",
                            boxShadow: isSelected ? "0 0 0 3px rgba(36,120,255,0.20)" : undefined,
                          }}
                        >
                          {previewUrl && (
                            section.mediaType === "VIDEO" ? (
                              <video src={previewUrl} muted playsInline className="h-full w-full object-cover" />
                            ) : (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={previewUrl} alt="" className="h-full w-full object-cover" />
                            )
                          )}
                          {section.mediaType === "VIDEO" && (
                            <div className="absolute left-1.5 top-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[9px] text-white"><UiSymbol name="video" /></div>
                          )}
                          {isSelected && (
                            <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                              <span
                                className="rounded-full px-2 py-1 text-[10px] font-bold"
                                style={{ background: "linear-gradient(135deg, #2478FF 0%, #0F5FE8 100%)", color: "#FFFFFF", boxShadow: "0 14px 35px rgba(36,120,255,0.24)" }}
                              ><>{" "}<UiSymbol name="check" />{" Banner "}</></span>
                            </div>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeFileFromSection(section.sectionLocalId, f.localId)}
                          aria-label="Remove file"
                          className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-xs text-white/80 transition-colors hover:bg-red-500/90 hover:text-white"
                        >
                          <UiSymbol name="close" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {error && (
            <div className="flex flex-col gap-3 rounded-xl bg-red-500/[0.08] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-red-400">{error}</p>
              {isCapError && (
                <Link
                  href="/dashboard/billing?product=delivery#project-delivery-plans"
                  className="inline-flex w-fit flex-shrink-0 items-center gap-1.5 rounded-full bg-red-500/15 px-4 py-2 text-xs font-semibold text-red-200 transition-colors hover:bg-red-500/25"
                ><>{" Upgrade now "}<UiSymbol name="right" />{" "}</></Link>
              )}
            </div>
          )}

          <button
            type="submit"
            className="group relative overflow-hidden rounded-2xl py-4 text-sm font-bold transition-all hover:-translate-y-0.5 hover:shadow-2xl active:translate-y-0 sm:py-5"
            style={{ background: "linear-gradient(135deg, #2478FF 0%, #0F5FE8 100%)", color: "#FFFFFF", boxShadow: "0 14px 35px rgba(36,120,255,0.24)" }}
          >
            Create project
          </button>
        </form>
      </div>
    </main>
  );
}
