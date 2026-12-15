"use client";

import { Bot, BookOpen, Check, CheckCheck, Eye, Landmark, LockKeyhole, ShieldCheck, Sparkles, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import WorkspaceFeatureNotice from "@/components/calendars/WorkspaceFeatureNotice";
import BusinessKnowledgeCard from "./BusinessKnowledgeCard";
import type { InboxBusinessKnowledge } from "./CustomerCareSettings";
import { normalizeReplyProfile, REPLY_TONES, type ReplyProfile } from "@/lib/socialMessaging/replyProfile";
import { defaultResponsePolicy } from "@/lib/socialMessaging/responsePolicy";
import { defaultFollowUpPolicy, enabledFollowUpKinds, followUpDelayLabel, followUpDelays, followUpKinds, type FollowUpKind, type FollowUpPolicy } from "@/lib/socialMessaging/followUpPolicy";
import styles from "./InboxSetupPanel.module.css";

export type InboxWorkflowSettings = { clientAccessEnabled: boolean; aiAutoReplyEnabled: boolean; commentAutoReplyEnabled: boolean; aiAutoReplyInstructions: string | null; aiReplyProfile: ReplyProfile; responsePolicy?: typeof defaultResponsePolicy | null; followUpPolicy?: FollowUpPolicy | null };
export default function InboxSetupPanel({ calendarId, knowledge, settings, saving, inboxAccess, autoRepliesAccess, engage = false, onChange, onClose }: {
  calendarId?: string; knowledge?: InboxBusinessKnowledge; settings: InboxWorkflowSettings; saving: boolean;
  inboxAccess: boolean; autoRepliesAccess: boolean; engage?: boolean;
  onChange: (patch: Partial<InboxWorkflowSettings>) => void; onClose?: () => void;
}) {
  const toneId = useId();
  const [followUp, setFollowUp] = useState(settings.followUpPolicy ?? defaultFollowUpPolicy);
  const savedFollowUp = settings.followUpPolicy;
  useEffect(() => setFollowUp(savedFollowUp ?? defaultFollowUpPolicy), [JSON.stringify(savedFollowUp)]);
  const policy = settings.responsePolicy ?? defaultResponsePolicy;
  const profile = normalizeReplyProfile(settings.aiReplyProfile);
  const [paymentInstructions, setPaymentInstructions] = useState(profile.paymentInstructions || "");
  useEffect(() => { setPaymentInstructions(profile.paymentInstructions || ""); }, [profile.paymentInstructions]);
  const [replyGuidance, setReplyGuidance] = useState(settings.aiAutoReplyInstructions ?? "");
  useEffect(() => setReplyGuidance(settings.aiAutoReplyInstructions ?? ""), [settings.aiAutoReplyInstructions]);
  const [handoffRules, setHandoffRules] = useState(profile.handoffRules);
  useEffect(() => { setHandoffRules(profile.handoffRules); }, [profile.handoffRules]);
  return <div className={styles.panel}>
    <header className={styles.header}>
      <span className={styles.headerIcon}><Sparkles size={22} strokeWidth={1.5} aria-hidden="true" /></span>
      <div className={styles.headerCopy}><h3>Inbox preferences</h3><p>Manage what Showwork can share, when it replies, and how your team takes over.</p></div>
      {onClose && <button type="button" className={styles.close} aria-label="Close AI and inbox setup" onClick={onClose}><X size={18} aria-hidden="true" /></button>}
    </header>
    <div className={styles.layout}>
      <div className={styles.controls}>
        <h4 className={styles.sectionLabel}>Access & automation</h4>
        <div className={styles.controlCard}>
          <div className={styles.controlRow}><span className={styles.controlIcon}><Eye size={19} aria-hidden="true" /></span><div className={styles.controlCopy}><h4>Client visibility</h4><p>Let your client read conversations in their portal.</p></div><label className={styles.switch}><input type="checkbox" role="switch" aria-label="Allow client inbox access" checked={settings.clientAccessEnabled} disabled={saving || !inboxAccess} onChange={event => onChange({ clientAccessEnabled: event.target.checked })} /><span aria-hidden="true" /></label></div>
          {!inboxAccess && <WorkspaceFeatureNotice compact feature="socialInbox" />}
          <div className={styles.controlDivider} />
          <div className={styles.controlRow}><span className={`${styles.controlIcon} ${styles.aiIcon}`}><Bot size={20} aria-hidden="true" /></span><div className={styles.controlCopy}><h4>Automatic AI replies <span className={`${styles.pill} ${settings.aiAutoReplyEnabled ? styles.enabled : ""}`}>{settings.aiAutoReplyEnabled ? "On" : "Off"}</span></h4><p>Answer new messages using your business knowledge.</p></div><label className={styles.switch}><input type="checkbox" role="switch" aria-label="Enable AI automatic replies" checked={settings.aiAutoReplyEnabled} disabled={saving || !inboxAccess || !autoRepliesAccess} onChange={event => onChange({ aiAutoReplyEnabled: event.target.checked })} /><span aria-hidden="true" /></label></div>
          <div className={styles.controlDivider} />
          <div className={styles.controlRow}>
            <span className={styles.controlIcon}><Bot size={19} aria-hidden="true" /></span>
            <div className={styles.controlCopy}><h4>Automatic public comment replies</h4><p>Reply automatically to eligible comments on connected channels.</p></div>
            <label className={styles.switch}><input type="checkbox" role="switch" aria-label="Enable automatic public comment replies"
              checked={settings.commentAutoReplyEnabled} disabled={saving || !inboxAccess || !autoRepliesAccess}
              onChange={event => onChange({ commentAutoReplyEnabled: event.target.checked })} /><span aria-hidden="true" /></label>
          </div>
          {!autoRepliesAccess && <WorkspaceFeatureNotice compact feature="aiAutoReplies" />}
        </div>
        <section className={`${styles.controlCard} ${styles.paymentCard}`} aria-labelledby={`${toneId}-payment-heading`}>
          <div className={styles.controlRow}>
            <span className={styles.controlIcon}><Landmark size={19} aria-hidden="true" /></span>
            <div className={styles.controlCopy}>
              <h4 id={`${toneId}-payment-heading`}>Business payment details</h4>
              <p>Showwork only takes customer-facing bank details and checkout links from this setting. You can update them here at any time.</p>
            </div>
          </div>
          <label htmlFor={`${toneId}-payment`} className={styles.fieldLabel}>Approved payment instructions</label>
          <textarea id={`${toneId}-payment`} className={styles.select} rows={3} maxLength={1500} value={paymentInstructions} disabled={saving || !inboxAccess} placeholder="Official payment link, accepted methods or business bank details AI may share." onChange={event => setPaymentInstructions(event.target.value)} onBlur={() => { if (paymentInstructions !== (profile.paymentInstructions || "")) onChange({aiReplyProfile:{...profile,paymentInstructions}}); }} />
          <p className={styles.fieldHelp}>Leave blank to have your team provide payment details. Changes save when you leave the field.</p>
        </section>
        {engage && <form className={styles.controlCard} onSubmit={event => {
          event.preventDefault();
          onChange({ followUpPolicy: followUp });
        }}>
          <fieldset disabled={saving || !inboxAccess || !autoRepliesAccess} className="grid gap-4 p-4 text-sm">
            <legend className="font-semibold">Automatic follow-ups</legend>
            <p className={styles.fieldHelp}>Send a reminder to interested customers who stop replying, when their channel allows it.</p>
            <label className="flex gap-2">
              <input type="checkbox" checked={followUp.enabled} onChange={event => setFollowUp({ ...followUp, enabled: event.target.checked })} />
              Enable automatic follow-ups
            </label>
            <fieldset className="grid gap-2 border-t pt-3">
              <legend className="font-medium">Follow up when customers</legend>
              {(Object.entries(followUpKinds) as [FollowUpKind, string][]).map(([kind, label]) => {
                const available = enabledFollowUpKinds.some(value => value === kind);
                return <label key={kind} className="flex items-start gap-2">
                  <input type="checkbox" disabled={!available} checked={followUp.enquiries.includes(kind)} onChange={event => setFollowUp({
                    ...followUp, enquiries: event.target.checked ? [...followUp.enquiries, kind] : followUp.enquiries.filter(value => value !== kind),
                  })} />
                  <span>{label}{!available && <span className="block text-xs text-slate-500">Requires a verified {kind} status source</span>}</span>
                </label>;
              })}
            </fieldset>
            <fieldset className="flex flex-wrap gap-3">
              <legend className="mb-2 font-medium">Default follow-up delay</legend>
              <p className={`w-full ${styles.fieldHelp}`}>How long Showwork waits after your last reply before following up.</p>
              {followUpDelays.map(hours => <label key={hours} className="flex gap-1.5">
                <input type="radio" name="follow-up-delay" checked={followUp.delayHours === hours} onChange={() => setFollowUp({ ...followUp, delayHours: hours })} />
                {followUpDelayLabel(hours)}
              </label>)}
            </fieldset>
            {followUp.delayHours === 24 && <p className="text-xs text-slate-600">A 24-hour delay normally falls outside the supported messaging window and will be skipped.</p>}
            <fieldset className="flex gap-4">
              <legend className="mb-2 font-medium">Maximum follow-ups per enquiry</legend>
              <p className={`w-full ${styles.fieldHelp}`}>The most reminders a customer can get before they reply.</p>
              {[1, 2, 3].map(max => <label key={max} className="flex gap-1.5">
                <input type="radio" name="follow-up-max" checked={followUp.maxPerEnquiry === max} onChange={() => setFollowUp({ ...followUp, maxPerEnquiry: max })} /> {max}
              </label>)}
            </fieldset>
            <label className="flex gap-2"><input type="checkbox" checked={followUp.businessHoursOnly} onChange={event => setFollowUp({ ...followUp, businessHoursOnly: event.target.checked })} /> Only send during business hours</label>
            <p className="text-xs text-slate-600">{followUp.enabled
              ? `Follow up on ${followUp.enquiries.length} selected enquiry types after ${followUpDelayLabel(followUp.delayHours)}, up to ${followUp.maxPerEnquiry} per enquiry${followUp.businessHoursOnly ? " during business hours" : ""}, when the channel allows it.`
              : "Automatic follow-ups are off."}</p>
            <button type="submit" disabled={followUp.enabled && !followUp.enquiries.length} className="justify-self-start rounded-lg bg-blue-700 px-3 py-2 text-white disabled:opacity-50">Save follow-up settings</button>
          </fieldset>
        </form>}
        <form className={styles.controlCard} key={JSON.stringify(policy)} onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          onChange({ responsePolicy: {
            timezone: String(form.get("timezone")), opens: String(form.get("opens")), closes: String(form.get("closes")),
            days: form.getAll("days").map(Number), thresholds: ["reminder", "escalation", "urgent"].map(name => Number(form.get(name))),
            reopenWithAi: form.has("reopenWithAi"),
          } });
        }}>
          <fieldset disabled={saving || !inboxAccess} className="grid gap-3 p-4 text-sm">
            <legend className="font-semibold">Team response targets</legend>
            <p className={styles.fieldHelp}>These hours count toward team reminders and follow-ups restricted to business hours. Automatic replies can still run outside these hours.</p>
            <label>Time zone <input className={styles.select} name="timezone" defaultValue={policy.timezone} required /></label>
            <div className="grid grid-cols-2 gap-2">
              <label>Team hours start <input className={styles.select} type="time" name="opens" defaultValue={policy.opens} required /></label>
              <label>Team hours end <input className={styles.select} type="time" name="closes" defaultValue={policy.closes} required /></label>
            </div>
            <div aria-label="Team working days" className="flex flex-wrap gap-2">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day, index) => <label key={day}><input type="checkbox" name="days" value={index + 1} defaultChecked={policy.days.includes(index + 1)} /> {day}</label>)}
            </div>
            <p className={styles.fieldHelp}>Each target counts from the oldest unanswered customer message during team hours.</p>
            <div className="grid grid-cols-3 gap-2">
              {(["reminder", "escalation", "urgent"] as const).map((name, index) => <label key={name} className="capitalize">{name} (min) <input className={styles.select} type="number" name={name} min={1} max={1440} defaultValue={policy.thresholds[index]} required /></label>)}
            </div>
            <div className="grid gap-2 border-t border-slate-200 pt-3">
              <p className="font-semibold">When a resolved conversation reopens</p>
              <label><input type="checkbox" name="reopenWithAi" defaultChecked={policy.reopenWithAi} /> Let AI reply to new messages when automatic replies are enabled</label>
            </div>
            <button type="submit" className="justify-self-start rounded-lg bg-blue-700 px-3 py-2 text-white">Save response targets</button>
          </fieldset>
        </form>
      </div>
      <div className={styles.knowledgeColumn}>
        <h4 className={styles.sectionLabel}>Business Knowledge</h4>
        <div className={styles.knowledgeCard}>
          <div className={styles.knowledgeHeader}><span className={styles.bookIcon}><BookOpen size={21} aria-hidden="true" /></span><div><h4>Documents and sources</h4><p>Add product and service information so Showwork can answer accurately.</p></div></div>
          {calendarId && knowledge ? <BusinessKnowledgeCard compact calendarId={calendarId} aiActive={knowledge.aiActive} businessSummary={knowledge.businessSummary} summaryUpdatedAt={knowledge.summaryUpdatedAt} lastResearchedAt={null} documents={knowledge.documents} /> : <div className={styles.knowledgeEmpty}><BookOpen size={24} aria-hidden="true" /><p>Manage business documents from Knowledge in your workspace.</p></div>}
          <div className={styles.knowledgeFoot}><LockKeyhole size={13} aria-hidden="true" /> Business documents are not shared in the client inbox.</div>
        </div>
        <div className={styles.voiceCard}>
          <div className={styles.voiceHeader}><div><p className={styles.eyebrow}>The way you sound</p><h4>A voice that fits your business.</h4></div><Sparkles size={18} aria-hidden="true" /></div>
          <label htmlFor={toneId} className={styles.fieldLabel}>Reply tone</label>
          <select id={toneId} className={styles.select} value={profile.tone} disabled={saving || !inboxAccess} onChange={event => onChange({ aiReplyProfile: { ...profile, tone: event.target.value as ReplyProfile["tone"] } })}>{REPLY_TONES.map(tone => <option key={tone.value} value={tone.value}>{tone.label}</option>)}</select>
          <p className={styles.toneDescription}>{REPLY_TONES.find(tone => tone.value === profile.tone)?.description}</p>
          <label className="my-3 flex items-start gap-3 text-xs leading-5"><input type="checkbox" checked={profile.allowWebSearch === true} disabled={saving || !inboxAccess} onChange={event => onChange({aiReplyProfile:{...profile,allowWebSearch:event.target.checked}})} /><span><strong>Allow public web search</strong><br/>Only for current public-information questions. Business prices and policies still come from your saved knowledge.</span></label>
          <label htmlFor={`${toneId}-guidance`} className={styles.fieldLabel}>Additional reply guidance</label>
          <p className={styles.fieldHelp}>Tell Showwork what to include or avoid when answering customers.</p>
          <textarea id={`${toneId}-guidance`} className={styles.select} rows={3} maxLength={1200} value={replyGuidance} disabled={saving || !inboxAccess}
            onChange={event => setReplyGuidance(event.target.value)}
            onBlur={() => { if (replyGuidance !== (settings.aiAutoReplyInstructions ?? "")) onChange({ aiAutoReplyInstructions: replyGuidance }); }} />
          <label htmlFor={`${toneId}-handoff`} className={styles.fieldLabel}>When AI should offer your team</label>
          <textarea id={`${toneId}-handoff`} className={styles.select} rows={4} maxLength={1200} value={handoffRules} disabled={saving || !inboxAccess} placeholder="For example: offer a teammate for custom quotes or questions that need private records. Customers choose whether to connect." onChange={event => setHandoffRules(event.target.value)} onBlur={() => { if (handoffRules !== profile.handoffRules) onChange({ aiReplyProfile: { ...profile, handoffRules } }); }} />
          <p className={styles.toneDescription}>Showwork uses these rules to decide when to bring in a teammate. They save when you leave the field.</p>
          <div className={styles.voiceFoot}><CheckCheck size={14} aria-hidden="true" /> Applies to AI drafts and automatic replies.</div>
        </div>
        <div className={styles.safeguard}><ShieldCheck size={19} aria-hidden="true" /><p><strong>You stay in control.</strong> Uncertain requests are handed to your team. Encrypted X chats are excluded from AI.</p></div>
      </div>
    </div>
    <footer className={styles.footer}><span role="status">{saving ? <><span className={styles.savingDot} /> Saving changes…</> : <><Check size={14} aria-hidden="true" /> Use the Save buttons to apply response and follow-up settings</>}</span></footer>
  </div>;
}
