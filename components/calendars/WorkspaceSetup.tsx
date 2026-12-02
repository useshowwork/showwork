"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, LoaderCircle, Flag, X } from "lucide-react";
import { calendarMutationFetch } from "@/lib/publishing/clientRequests";
import { WORKSPACE_SETUP_STEPS, workspaceSetupStep, type WorkspaceSetupState } from "@/lib/workspaceSetup";
import styles from "./WorkspaceSetup.module.css";
const guidance = [
  { title: "Choose your publishing preference", detail: "Decide whether approved posts publish automatically or stay under your control. You can change this any time.", action: "", section: "overview" },
  { title: "Give your content the right foundation", detail: "Upload your business documents or add your website so Randy understands your business, audience and voice.", action: "Add business knowledge", section: "knowledge" },
  { title: "Create your first content batch", detail: "Choose dates and platforms to create your calendar. You do not need to connect channels to generate or review content.", action: "Generate content", section: "generate" },
  { title: "Take a look at your first content", detail: "Open your posts, check the copy and creative, and make any changes. Internal and client approvals still come before publishing.", action: "Review my content", section: "content" },
] as const;
export default function WorkspaceSetup({ calendarId, initialState, onNavigate, activeSection }: { calendarId: string; initialState: WorkspaceSetupState; onNavigate: (section: "overview" | "knowledge" | "channels" | "generate" | "content" | "settings") => void; activeSection: string }) {
  const [state, setState] = useState(initialState);
  const panel = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reviewOpened, setReviewOpened] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const autoOpened = useRef(false);
  const latestState = useRef(initialState);
  latestState.current = state;
  const router = useRouter();
  const step = workspaceSetupStep(state);
  const current = guidance[Math.min(step, 3)];
  useEffect(() => { setState(initialState); }, [initialState]);
  useEffect(() => {
    const isFreshWorkspace = !state.publishingChosen && !state.hasKnowledge && !state.hasContent;
    const seenKey = `showwork-workspace-setup-${calendarId}`;
    if (autoOpened.current || !state.enabled || state.complete || !isFreshWorkspace || sessionStorage.getItem(seenKey)) return;
    autoOpened.current = true;
    const frame = window.requestAnimationFrame(() => {
      panel.current?.showModal();
      sessionStorage.setItem(seenKey, "shown");
      heading.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [calendarId, state.complete, state.enabled, state.hasContent, state.hasKnowledge, state.publishingChosen]);
  useEffect(() => {
    if (state.complete || !state.enabled) return;
    let disposed = false;
    let refreshing = false;
    async function refresh() {
      if (refreshing || document.visibilityState === "hidden") return;
      refreshing = true;
      try {
        const response = await fetch(`/api/calendars/${calendarId}/setup`, { cache: "no-store" });
        if (!response.ok) return;
        const next = await response.json() as WorkspaceSetupState;
        if (!disposed && JSON.stringify(latestState.current) !== JSON.stringify(next)) { setState(next); router.refresh(); }
      } catch { /* Preserve progress during a temporary connection interruption. */ }
      finally { refreshing = false; }
    }
    const timer = window.setInterval(refresh, 8000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { disposed = true; window.clearInterval(timer); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [calendarId, state.complete, state.enabled, router]);
  async function save(body: object) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await calendarMutationFetch(`/api/calendars/${calendarId}/setup`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Couldn’t save your progress. Please try again.");
      setState(data); router.refresh(); heading.current?.focus();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Please try again."); }
    finally { setBusy(false); }
  }
  if (!state.enabled || state.complete) return null;
  return <>
    <section className={styles.prompt} aria-label="Workspace setup guide">
      <Flag size={20} aria-hidden="true"/>
      <div className={styles.promptText}><strong>Finish setting up your workspace</strong><span>Next: {WORKSPACE_SETUP_STEPS[Math.min(step, 3)].label}</span></div>
      <button type="button" aria-haspopup="dialog" onClick={() => panel.current?.showModal()}>{step === 3 && reviewOpened ? "Finish setup" : "Continue"} <ArrowRight size={16}/></button>
    </section>
    <dialog ref={panel} className={styles.panel} aria-labelledby="workspace-setup-heading" onClick={event => { if (event.target === event.currentTarget && !busy) panel.current?.close(); }} onCancel={event => { if (busy) event.preventDefault(); }}>
    <button type="button" className={styles.close} disabled={busy} aria-label="Close setup guide" onClick={() => panel.current?.close()}><X size={20}/></button>
    <section className={styles.setup} aria-labelledby="workspace-setup-heading" aria-busy={busy}>
      <div className={styles.top}><span className={styles.brand}>SHOWWORK</span><span>Step {step + 1} of {WORKSPACE_SETUP_STEPS.length}</span></div>
      <progress className={styles.progress} value={step} max={4} aria-label={`${step} of 4 setup steps completed`}/>
      <div className={styles.body}><div><span className={styles.eyebrow}>NEXT REQUIRED STEP</span><h2 id="workspace-setup-heading" ref={heading} tabIndex={-1}>{current.title}</h2><p>{current.detail}</p></div>
        {step > 0 && <button type="button" className={styles.primary} onClick={() => { if (step === 3) setReviewOpened(true); panel.current?.close(); onNavigate(current.section); }}>{current.action}<ArrowRight size={15}/></button>}
      </div>
      {step === 0 && <div className={styles.choices}>
        <button type="button" disabled={busy} onClick={() => void save({ action: "publishing", autoPublishEnabled: true })}><strong>Automate publishing <ArrowRight size={15}/></strong><span>Publish approved posts at their scheduled time.</span></button>
        <button type="button" disabled={busy} onClick={() => void save({ action: "publishing", autoPublishEnabled: false })}><strong>Manage publishing myself <ArrowRight size={15}/></strong><span>Keep automatic publishing off for now.</span></button>
      </div>}
      {!state.hasChannels && <button type="button" className={styles.channelNote} onClick={() => { panel.current?.close(); onNavigate("channels"); }}><span>Optional</span> Connect channels when you are ready <ArrowRight size={15}/></button>}
      {state.hasKnowledge && <div className={styles.commentChoice}><div><span>OPTIONAL AUTOMATION</span><strong>Do you want AI to reply to comments?</strong><p>Replies use your Business Knowledge. You can review or change this for any post later.</p></div><button type="button" onClick={() => { panel.current?.close(); onNavigate("settings"); }}>Choose in Settings <ArrowRight size={15}/></button></div>}
      {step === 3 && reviewOpened && activeSection === "content" && <div className={styles.finish}><span>Once you’ve checked your posts, you’re ready to finish setup.</span><button type="button" disabled={busy} onClick={() => void save({ action: "complete" })}>I’ve reviewed my content <Check size={15}/></button></div>}
      {busy && <p role="status" className={styles.saving}><LoaderCircle size={14} className="animate-spin"/>Saving your progress…</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <footer className={styles.steps}><span>{WORKSPACE_SETUP_STEPS.map(item => item.label).join(" · ")}</span><span>Channels are optional</span></footer>
    </section></dialog></>;
}
