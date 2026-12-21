"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Bot, Check, Clock, Landmark, Repeat2, Settings2, UsersRound, Plug, X } from "lucide-react";
import { defaultFollowUpPolicy, enabledFollowUpKinds, followUpDelayLabel, followUpDelays, followUpKinds } from "@/lib/socialMessaging/followUpPolicy";
import { defaultResponsePolicy, parseResponsePolicy } from "@/lib/socialMessaging/responsePolicy";
import { normalizeReplyProfile, validateReplyProfile } from "@/lib/socialMessaging/replyProfile";
import PlatformBrandIcon from "./PlatformBrandIcon";
import BusinessKnowledgeCard from "./BusinessKnowledgeCard";
import type { InboxBusinessKnowledge } from "./CustomerCareSettings";
import type { InboxWorkflowSettings } from "./InboxSetupPanel";
import styles from "./EngageInboxSetup.module.css";

const steps = [
  { id: "knowledge", title: "Business Knowledge", description: "Upload your product lists, prices, service guides or FAQs so Showwork can answer using your business information.", icon: BookOpen },
  { id: "payment", title: "Business payment details", description: "This setting is the only source Showwork uses for bank details and payment links it shares with customers.", icon: Landmark },
  { id: "replies", title: "Automatic replies", description: "Choose whether Showwork can answer new messages or your team handles every reply.", icon: Bot },
  { id: "followUps", title: "Customer follow-ups", description: "Send a follow-up when an interested customer stops replying and the channel still allows it.", icon: Repeat2 },
  { id: "response", title: "Team response targets", description: "Choose when the timer counts toward team reminders for unanswered messages.", icon: Clock },
  { id: "handoff", title: "Human handoff", description: "Decide when Showwork should bring in a teammate and how resolved conversations reopen.", icon: UsersRound },
  { id: "channels", title: "Connect channels", description: "Bring messages from Instagram, Facebook and WhatsApp into this inbox.", icon: Plug },
] as const;

const channels = [
  { platform: "INSTAGRAM", name: "Instagram", connectPath: (id: string) => `/api/calendars/${id}/instagram/connect`, description: "Receive direct messages from your Instagram account." },
  { platform: "FACEBOOK", name: "Facebook", connectPath: (id: string) => `/api/calendars/${id}/channels/facebook/connect`, description: "Receive Messenger conversations from your Facebook Page." },
  { platform: "WHATSAPP", name: "WhatsApp", connectPath: (id: string) => `/dashboard/calendars/${id}?view=channels#whatsapp-connection`, description: "Receive messages sent to your WhatsApp Business number." },
] as const;

type CompletedSettings = Pick<InboxWorkflowSettings, "aiAutoReplyEnabled" | "aiReplyProfile" | "followUpPolicy" | "responsePolicy"> & {
  paymentChoice: "approved" | "team";
};

export default function EngageInboxSetup({ calendarId, knowledge, canManageChannels, accounts, settings, autoRepliesAccess, saving, error, open, onDismiss, onComplete }: {
  open: boolean;
  onDismiss: () => void;
  calendarId: string;
  knowledge?: InboxBusinessKnowledge;
  canManageChannels?: boolean;
  accounts?: ReadonlyArray<{ platform: string; status: string; messagingAvailable: boolean }>;
  settings: InboxWorkflowSettings;
  autoRepliesAccess: boolean;
  saving: boolean;
  error: string;
  onComplete: (settings: CompletedSettings) => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [uploadingKnowledge, setUploadingKnowledge] = useState(false);
  const current = steps[step];
  const StepIcon = current.icon;
  const [aiEnabled, setAiEnabled] = useState(autoRepliesAccess && settings.aiAutoReplyEnabled);
  const [profile, setProfile] = useState(() => normalizeReplyProfile(settings.aiReplyProfile));
  const [paymentChoice, setPaymentChoice] = useState<CompletedSettings["paymentChoice"] | "">(
    settings.aiReplyProfile.paymentInstructions ? "approved" : "",
  );
  const [followUps, setFollowUps] = useState(() => {
    const current = settings.followUpPolicy ?? defaultFollowUpPolicy;
    return { ...current, enabled: autoRepliesAccess && current.enabled };
  });
  const [response, setResponse] = useState(() => settings.responsePolicy ?? defaultResponsePolicy);
  const [stepError, setStepError] = useState("");

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    dialog?.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { dialog?.close(); document.body.style.overflow = previous; };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    bodyRef.current?.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [step, open]);

  async function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || uploadingKnowledge) return;
    if (current.id === "payment" && (!paymentChoice || (paymentChoice === "approved" && !profile.paymentInstructions?.trim()))) {
      setStepError("Enter the payment instructions AI can share, or choose to let the team handle payment details.");
      return;
    }
    if (current.id === "payment" && paymentChoice === "approved") {
      const validation = validateReplyProfile(profile);
      if (validation) { setStepError(validation); return; }
    }
    if (current.id === "followUps" && followUps.enabled && !followUps.enquiries.length) {
      setStepError("Select at least one enquiry type or turn off automatic follow-ups.");
      return;
    }
    if (current.id === "response" && !parseResponsePolicy(response)) {
      setStepError("Choose working days, valid operating hours and increasing response targets.");
      return;
    }
    setStepError("");
    if (step < steps.length - 1) {
      setStep(step + 1);
      return;
    }
    if (!paymentChoice) return;
    await onComplete({
      aiAutoReplyEnabled: aiEnabled,
      aiReplyProfile: { ...profile, paymentInstructions: paymentChoice === "approved" ? profile.paymentInstructions?.trim() : "" },
      followUpPolicy: followUps,
      responsePolicy: response,
      paymentChoice,
    });
  }

  return <dialog ref={dialogRef} className={styles.wizard} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); if (!saving) onDismiss(); }}>
    <form onSubmit={advance} className={styles.wizardForm}>
      <header className={styles.wizardHeader}>
        <Settings2 size={20} aria-hidden="true" />
        <span>Set up your Engage inbox</span>
        <span>Step {step + 1} of {steps.length}</span>
        <button type="button" className={styles.closeSetup} aria-label="Close inbox setup" title="Close inbox setup" disabled={saving} onClick={onDismiss}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <progress className={styles.progress} value={step + 1} max={steps.length} aria-label="Inbox setup progress" />
      <div className={styles.wizardLayout}>
      <nav className={styles.stepRail} aria-label="Setup steps"><ol>
        {steps.map((item, index) => <li key={item.id} aria-current={index === step ? "step" : undefined} data-complete={index < step}>
          <span className={styles.stepBadge}>{index < step ? <Check size={14} aria-hidden="true" /> : index + 1}</span>{item.title}
        </li>)}
      </ol></nav>
      <div ref={bodyRef} className={styles.wizardBody}>
        <div className={styles.stepHeading}>
          <span className={styles.headingIcon}><StepIcon size={20} aria-hidden="true" /></span>
          <div><h2 id={titleId} ref={headingRef} tabIndex={-1}>{current.title}</h2><p>{current.description}</p></div>
        </div>
        <div className={styles.stepCard}>
        {current.id === "knowledge" && (knowledge
          ? <BusinessKnowledgeCard compact inInboxSetup calendarId={calendarId} aiActive={knowledge.aiActive}
              businessSummary={knowledge.businessSummary} summaryUpdatedAt={knowledge.summaryUpdatedAt}
              lastResearchedAt={null} documents={knowledge.documents} onUploadStateChange={setUploadingKnowledge} />
          : <p>A teammate with Business Knowledge access can upload documents from the workspace.</p>)}
        {current.id === "payment" && <fieldset className={styles.fields}>
          <legend>How should customers get your payment details?</legend>
          <p className={styles.helper}>Business Knowledge documents are used for product and service answers. Enter the official details here and update them anytime in Inbox Settings.</p>
          <label><input type="radio" name="inbox-payment" checked={paymentChoice === "approved"} onChange={() => setPaymentChoice("approved")} /> Share our approved payment instructions</label>
          <label><input type="radio" name="inbox-payment" checked={paymentChoice === "team"} onChange={() => setPaymentChoice("team")} /> Let my team provide payment details</label>
          {paymentChoice === "approved" && <label className={styles.stack}>Approved payment instructions
            <span className={styles.helper}>Include the bank name, business account name and account number, or an official checkout link.</span>
            <textarea rows={5} maxLength={1500} placeholder="Official checkout link, or bank name, account name and business account number" value={profile.paymentInstructions || ""} onChange={event => setProfile({ ...profile, paymentInstructions: event.target.value })} />
          </label>}
        </fieldset>}
        {current.id === "replies" && <fieldset className={styles.fields} disabled={!autoRepliesAccess}>
          <legend>Who should answer new enquiries?</legend>
          <label><input type="radio" name="inbox-auto-reply" checked={aiEnabled} onChange={() => setAiEnabled(true)} /> Showwork can reply automatically</label>
          <label><input type="radio" name="inbox-auto-reply" checked={!aiEnabled} onChange={() => setAiEnabled(false)} /> My team will reply</label>
        </fieldset>}
        {current.id === "replies" && !autoRepliesAccess && <p>Automatic replies are unavailable on your current plan.</p>}
        {current.id === "followUps" && <fieldset className={styles.fields} disabled={!autoRepliesAccess}>
          <legend>Follow up when a customer stops replying.</legend>
          <label><input type="checkbox" checked={followUps.enabled} onChange={event => setFollowUps({ ...followUps, enabled: event.target.checked })} /> Enable automatic follow-ups</label>
          {followUps.enabled && <>
            {enabledFollowUpKinds.map(kind => <label key={kind}><input type="checkbox" checked={followUps.enquiries.includes(kind)} onChange={event => setFollowUps({
              ...followUps, enquiries: event.target.checked ? [...followUps.enquiries, kind] : followUps.enquiries.filter(value => value !== kind),
            })} /> {followUpKinds[kind]}</label>)}
            <div className={styles.twoColumns}>
              <label className={styles.stack}>Delay<select value={followUps.delayHours} onChange={event => setFollowUps({ ...followUps, delayHours: Number(event.target.value) })}>{followUpDelays.map(hours => <option key={hours} value={hours}>{followUpDelayLabel(hours)}</option>)}</select></label>
              <label className={styles.stack}>Maximum per enquiry<select value={followUps.maxPerEnquiry} onChange={event => setFollowUps({ ...followUps, maxPerEnquiry: Number(event.target.value) })}>{[1, 2, 3].map(max => <option key={max}>{max}</option>)}</select></label>
            </div>
            <label><input type="checkbox" checked={followUps.businessHoursOnly} onChange={event => setFollowUps({ ...followUps, businessHoursOnly: event.target.checked })} /> Only send during business hours</label>
            {followUps.delayHours === 24 && <p>Follow-ups are skipped when the channel’s messaging window has closed.</p>}
          </>}
        </fieldset>}
        {current.id === "followUps" && !autoRepliesAccess && <p>Automatic follow-ups are unavailable on your current plan.</p>}
        {current.id === "response" && <div className={styles.fields}>
          <p>These hours count toward team reminders and follow-ups restricted to business hours. Automatic replies can still run outside these hours.</p>
          <label className={styles.stack}>Remind the team after (minutes)<input type="number" min={1} max={response.thresholds[1] - 1} value={response.thresholds[0] || ""} onChange={event => setResponse({ ...response, thresholds: [Number(event.target.value), ...response.thresholds.slice(1)] })} /></label>
          <label className={styles.stack}>Time zone<input value={response.timezone} onChange={event => setResponse({ ...response, timezone: event.target.value })} /></label>
          <div className={styles.twoColumns}>
            <label className={styles.stack}>Team hours start<input type="time" value={response.opens} onChange={event => setResponse({ ...response, opens: event.target.value })} /></label>
            <label className={styles.stack}>Team hours end<input type="time" value={response.closes} onChange={event => setResponse({ ...response, closes: event.target.value })} /></label>
          </div>
          <fieldset className={styles.days}><legend>Team working days</legend>
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day, index) => <label key={day}><input type="checkbox" checked={response.days.includes(index + 1)} onChange={event => setResponse({
              ...response, days: event.target.checked ? [...response.days, index + 1] : response.days.filter(value => value !== index + 1),
            })} /> {day}</label>)}
          </fieldset>
        </div>}
        {current.id === "handoff" && <div className={styles.fields}>
          <p>Automatic replies pause when your team takes over.</p>
          <label className={styles.stack}>When should AI involve your team? <span className={styles.optional}>Optional</span>
            <textarea rows={3} maxLength={1200} placeholder="For example, custom quotes, payment verification or complaints" value={profile.handoffRules} onChange={event => setProfile({ ...profile, handoffRules: event.target.value })} />
          </label>
          <label><input type="checkbox" checked={response.reopenWithAi} onChange={event => setResponse({ ...response, reopenWithAi: event.target.checked })} /> Let AI handle new messages after a conversation is resolved</label>
        </div>}
        {current.id === "channels" && <div className={styles.fields}>
          <p>{canManageChannels
            ? "Connect the channels you use, or finish setup and connect them later. Connections open in a new tab so you can come back here."
            : "A teammate with channel permissions can connect these accounts later from Channels."}</p>
          {channels.map(channel => {
            const connected = accounts?.some(account => account.platform === channel.platform && account.status === "CONNECTED" && account.messagingAvailable);
            return <div key={channel.platform} className={styles.channelCard}>
              <PlatformBrandIcon platform={channel.platform} />
              <div><strong>{channel.name}</strong><p>{channel.description}</p></div>
              {connected ? <span className={styles.channelConnected}><Check size={15} aria-hidden="true" /> Connected</span>
                : canManageChannels && <a href={channel.connectPath(encodeURIComponent(calendarId))} target="_blank" rel="noopener noreferrer" aria-label={`Connect ${channel.name} in a new tab`}>Connect <ArrowUpRight size={15} aria-hidden="true" /></a>}
            </div>;
          })}
        </div>}
        </div>
        {(stepError || error) && <p role="alert" className={styles.error}>{stepError || error}</p>}
      </div>
      </div>
      <footer className={styles.wizardFooter}>
        {step > 0 && <button type="button" disabled={saving} onClick={() => { setStepError(""); setStep(step - 1); }}><ArrowLeft size={16} /> Back</button>}
        <button type="submit" disabled={saving || uploadingKnowledge}>{uploadingKnowledge ? "Uploading documents…" : saving ? "Saving…" : step === steps.length - 1 ? "Finish setup" : "Next"}<ArrowRight size={16} /></button>
      </footer>
    </form>
  </dialog>;
}
