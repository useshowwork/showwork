"use client";
import { notifyReportingChannelChange } from "@/lib/reporting/channelChanges";
import channelStyles from "./ChannelsStudio.module.css";
import ChannelCapabilities from "./ChannelCapabilities";
import PlatformBrandIcon from "./PlatformBrandIcon";
import { readCalendarJson } from "@/lib/calendarReadRequests";
import { calendarMutationFetch } from "@/lib/publishing/clientRequests";

import { useRouter } from "next/navigation";
import Script from "next/script";
import { getWhatsAppSignupSdk, launchWhatsAppSignup, verifiedWhatsAppConnection, type WhatsAppSignupConfig } from "@/lib/socialMessaging/whatsappEmbeddedSignupClient";
import UiSymbol from "@/components/ui/UiSymbol";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

type WhatsAppSync = { historyStatus: string; contactsStatus: string; historyProgress: number; importedMessages: number;
  startedAt: string; updatedAt: string; _count: { contacts: number; batches: number } };
type Connection = { id: string; accountName: string | null; username: string | null; status: string; connectedAt: string;
  platformAccountId: string; whatsappBusinessAccountId: string | null; messagingWebhookError: string | null; accessTokenExpiresAt: string | null; whatsappSync?: WhatsAppSync | null };

const setupMessages = {
  APP_CONFIGURATION: "The server needs the WhatsApp app credentials and webhook verification token before you can connect.",
  TOKEN_ENCRYPTION: "The server needs a valid WhatsApp credential encryption key before you can connect.",
  EMBEDDED_SIGNUP_CONFIGURATION: "Connect with Meta is unavailable. Ask your administrator to check the WhatsApp Embedded Signup configuration.",
};

export default function WhatsAppConnectionCard({ calendarId, isManager }: { calendarId: string; isManager: boolean }) {
  const router = useRouter();
  const revision = useRef(0);
  const [waiting, setWaiting] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const endpoint = `/api/calendars/${encodeURIComponent(calendarId)}/channels/whatsapp`;
  const [connection, setConnection] = useState<Connection | null>(null);
  const [configured, setConfigured] = useState(false);
  const [setupIssue, setSetupIssue] = useState<keyof typeof setupMessages | null>(null);
  const [signup, setSignup] = useState<WhatsAppSignupConfig | null>(null);
  const [sdkReady, setSdkReady] = useState(false);
  const [syncContacts, setSyncContacts] = useState(false);
  const [importHistory, setImportHistory] = useState(false);
  const signupAttempt = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [businessAccountId, setBusinessAccountId] = useState("");
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const load = useCallback(async (fresh = false) => {
    const request = ++revision.current;
    setLoading(true);
    setNotice("");
    try {
      const response = await readCalendarJson(endpoint, fresh);
      if (request !== revision.current) return;
      const data = response.data;
      if (!response.ok) throw new Error(data.error || "Could not load WhatsApp connection.");
      setUnknown(false);
      setConfigured(data.configured);
      setSetupIssue(data.setupIssue ?? null);
      setSignup(data.signup ?? null);
      setConnection(data.connection);
      setBusinessAccountId(data.connection?.whatsappBusinessAccountId || "");
      setPhoneNumberId(data.connection?.platformAccountId || "");
      setError("");
    } catch (reason) { if (request !== revision.current) return; setUnknown(true); setSetupIssue(null); setError(reason instanceof Error ? reason.message : "Could not load WhatsApp."); }
    finally { if (request === revision.current) setLoading(false); }
  }, [endpoint]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => () => { revision.current++; signupAttempt.current?.abort(); }, [endpoint]);
  useEffect(() => {
    // A server component refresh alone leaves this card’s local state intact.
    function refresh() {
      if (!document.hidden && !busy && !editing && !confirming) void load(true);
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) refresh();
    }
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", restore);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", restore);
    };
  }, [busy, editing, confirming, load]);
  const sync = connection?.whatsappSync;
  const syncPending = !!sync && (sync._count.batches > 0 || [sync.contactsStatus, sync.historyStatus].some(status =>
    ["QUEUED", "REQUESTING", "WAITING", "IMPORTING"].includes(status) && Date.now() - Date.parse(sync.startedAt) < 24 * 60 * 60_000));
  useEffect(() => {
    if (!syncPending || busy || loading) return;
    let active = true;
    const interval = window.setInterval(async () => {
      if (document.hidden) return;
      try {
        const response = await readCalendarJson(endpoint, true);
        if (active && response.ok) setConnection(current => current?.id === response.data.connection?.id ? response.data.connection : current);
      } catch { /* Keep the last status visible and retry on the next poll. */ }
    }, 5000);
    return () => { active = false; window.clearInterval(interval); };
  }, [endpoint, syncPending, busy, loading]);

  async function saveConnection(details: { businessAccountId: string; phoneNumberId: string } & ({ accessToken: string } | { signupCode: string; syncContacts: boolean; importHistory: boolean })) {
    const request = ++revision.current;
    const interrupted = "Could not verify the saved WhatsApp number. Refresh connection status before trying again.";
    const response = await calendarMutationFetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(details) }).catch(() => null);
    const data = await response?.json().catch(() => null);
    if (response && !response.ok && data?.error) throw new Error(data.error);
    // Never replay a one-time signup code after a lost response.
    const latest = await readCalendarJson(endpoint, true).catch(() => null);
    if (request !== revision.current) return;
    if (!latest?.ok) {
      setUnknown(true);
      throw new Error(interrupted);
    }
    const saved = latest.data.connection;
    setUnknown(false);
    setConnection(saved);
    router.refresh();
    if (!response?.ok || !verifiedWhatsAppConnection(saved, details, data?.connection?.id)) {
      throw new Error(interrupted);
    }
    setBusinessAccountId(saved.whatsappBusinessAccountId);
    setPhoneNumberId(saved.platformAccountId);
    setEditing(false);
    notifyReportingChannelChange(calendarId);
    setNotice(data.syncUnavailable ? "WhatsApp is connected. Meta did not confirm Coexistence data sharing for this number." : "WhatsApp connected. New messages will appear in Inbox.");
  }
  async function connectWithMeta() {
    const sdk = getWhatsAppSignupSdk();
    if (signupAttempt.current) return;
    if (!sdk || !signup) {
      setError("Meta could not open. Try Safari or Chrome with pop-ups enabled.");
      return;
    }
    setWaiting(true);
    const controller = new AbortController();
    signupAttempt.current = controller;
    setBusy(true); setError(""); setNotice("");
    try {
      const details = await launchWhatsAppSignup(sdk, signup, controller.signal);
      setWaiting(false);
      if (!controller.signal.aborted) await saveConnection({ ...details, syncContacts, importHistory });
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not connect WhatsApp.");
    } finally {
      signupAttempt.current = null;
      setWaiting(false);
      setBusy(false);
    }
  }
  async function connect(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      await saveConnection({ businessAccountId, phoneNumberId, accessToken });
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not connect WhatsApp."); }
    finally { setBusy(false); setAccessToken(""); }
  }
  async function disconnect() {
    revision.current++;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await calendarMutationFetch(endpoint, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not disconnect WhatsApp.");
      setConnection(null); setConfirming(false); setEditing(false); setAccessToken("");
      setBusinessAccountId(""); setPhoneNumberId("");
      notifyReportingChannelChange(calendarId);
      router.refresh();
      setNotice("WhatsApp disconnected. Existing conversations and leads are preserved.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not disconnect WhatsApp."); }
    finally { setBusy(false); }
  }
  const inputClass = "mt-1 w-full rounded-lg border border-[#DCE5F2] bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-emerald-400";
  const expired = !!connection?.accessTokenExpiresAt && Date.parse(connection.accessTokenExpiresAt) <= Date.now();
  const connected = connection?.status === "CONNECTED" && !expired;
  return <section className={channelStyles.connectionCard} id="whatsapp-connection">
    {signup && isManager && <Script id="whatsapp-meta-sdk" src="https://connect.facebook.net/en_US/sdk.js" strategy="afterInteractive"
      onReady={() => setSdkReady(!!getWhatsAppSignupSdk())} onError={() => setError("Could not load Meta authorization. Refresh the page to try again.")} />}
    <div className="p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3"><span className={channelStyles.platformLogo}><PlatformBrandIcon platform="WHATSAPP" size={26}/></span><div><p className="text-sm font-semibold text-white">WhatsApp Business</p><p className="mt-0.5 text-[10px] uppercase tracking-wider text-[#8295AF]">Messaging · Leads · AI replies</p></div></div>
        {unknown ? <span className={channelStyles.disconnected}>Status unavailable</span> : connection && <span className={`rounded-full px-2.5 py-1 text-[9px] font-bold ${connected ? "bg-emerald-400/10 text-[#398D78]" : "bg-amber-400/10 text-[#AA8244]"}`}>{connected ? "Connected" : "Reconnect"}</span>}{!unknown && !connection && <span className={channelStyles.disconnected}>{loading ? "Checking…" : "Not connected"}</span>}
      </div>
      <ChannelCapabilities platform="whatsapp"/>
      <p className="mt-4 text-[11px] leading-5 text-[#71849E]">Manage customer conversations, leads and AI replies.</p>
      {connection && <div className="mt-4"><p className="text-sm font-medium text-white">{connection.accountName}</p><p className="mt-1 text-xs text-[#71849E]">{connection.username}</p></div>}
      {connection?.messagingWebhookError && <p className="mt-3 text-xs text-[#AA8244]">{connection.messagingWebhookError}</p>}
      {sync && <div className="mt-4 space-y-2 rounded-lg border border-slate-200 px-3 py-2 text-xs leading-5 text-slate-600" role="status">
        <p className="font-semibold text-slate-800">WhatsApp Business app sync</p>
        {sync.contactsStatus !== "OFF" && <p>{sync.contactsStatus === "RECEIVED"
          ? `${sync._count.contacts} contacts synced`
          : ["FAILED", "PARTIAL"].includes(sync.contactsStatus) ? `Contact sync could not finish. ${sync._count.contacts} contacts synced.`
          : syncPending ? "Waiting for contacts from Meta…" : "Meta hasn’t sent any contacts."}</p>}
        {sync.historyStatus !== "OFF" && <p>{sync.historyStatus === "DECLINED" ? "Chat history sharing was declined in WhatsApp."
          : ["FAILED", "PARTIAL"].includes(sync.historyStatus) ? `History sync could not finish. ${sync.importedMessages} messages imported.`
          : sync.historyStatus === "COMPLETE" && !sync._count.batches ? `History imported · ${sync.importedMessages} messages`
          : syncPending ? `Importing history · ${Math.min(sync.historyProgress, 99)}% · ${sync.importedMessages} messages`
          : `Meta hasn’t finished sending history. ${sync.importedMessages} messages imported.`}</p>}
      </div>}
      {expired && <p className="mt-3 text-xs text-[#AA8244]">The access token has expired. Update the connection to resume replies.</p>}
      {error && <p role="alert" className="mt-3 text-xs leading-5 text-[#AE6760]">{error}</p>}
      {notice && <p role="status" className="mt-3 text-xs leading-5 text-[#398D78]">{notice}</p>}
      {!loading && isManager && setupIssue && <p className="mt-3 text-xs leading-5 text-[#AA8244]">{setupMessages[setupIssue]}</p>}
    </div>
    <div className="border-t border-[#E4EBF6] bg-[#F7FAFF] p-4 sm:p-5">
      {loading ? <p className="text-xs text-[#71849E]">Loading WhatsApp…</p> : !isManager ? <p className="text-xs text-[#8295AF]">An active workspace and channel-management permission are required to manage this connection.</p> : editing ?
        <form onSubmit={connect} className="space-y-3">
          <p className="text-[11px] leading-5 text-[#71849E]"><>{"Use a registered Cloud API number and a system-user access token from your Meta app. Find the IDs in WhatsApp "}<UiSymbol name="right" />{" API Setup in Meta."}</></p>
          <label className="block text-xs text-[#71849E]">WhatsApp Business Account ID<input required inputMode="numeric" pattern="[0-9]{5,30}" value={businessAccountId} onChange={e => setBusinessAccountId(e.target.value)} disabled={busy} className={inputClass} /></label>
          <label className="block text-xs text-[#71849E]">Phone Number ID<input required inputMode="numeric" pattern="[0-9]{5,30}" value={phoneNumberId} onChange={e => setPhoneNumberId(e.target.value)} disabled={busy} className={inputClass} /></label>
          <label className="block text-xs text-[#71849E]">Access token<input required type="password" autoComplete="new-password" maxLength={4096} value={accessToken} onChange={e => setAccessToken(e.target.value)} disabled={busy} className={inputClass} /></label>
          <div className="flex gap-2"><button disabled={busy || !configured} className="rounded-lg bg-[#128C7E] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{busy ? "Connecting…" : "Save connection"}</button><button type="button" disabled={busy} onClick={() => { setEditing(false); setAccessToken(""); }} className="rounded-lg border border-[#DCE5F2] px-3 py-2 text-xs text-[#71849E]">Cancel</button></div>
        </form> : confirming ? <div><p className="mb-3 text-xs text-[#71849E]">Disconnect WhatsApp? Incoming messages and AI replies will stop. Existing leads and history stay available.</p><div className="flex gap-2"><button disabled={busy} onClick={() => void disconnect()} className="rounded-lg bg-red-500 px-3 py-2 text-xs text-white">{busy ? "Disconnecting…" : "Disconnect"}</button><button disabled={busy} onClick={() => setConfirming(false)} className="rounded-lg border border-[#DCE5F2] px-3 py-2 text-xs text-[#71849E]">Keep connected</button></div></div>
        : <div className="grid gap-2">
          {signup && <p className="text-xs leading-5 text-slate-600">Allow pop-ups and keep this tab open. After approving in WhatsApp, return here to finish connecting. Eligible businesses can keep using the same number in the WhatsApp Business app.</p>}
          {signup && !sync && <details className={channelStyles.managePanel}>
          <summary>Optional contact and history import</summary>
          <fieldset disabled={busy} className="grid gap-2 text-xs leading-5 text-slate-600">
            <legend className="font-semibold text-slate-800">Optional WhatsApp Business app data</legend>
            <label><input type="checkbox" checked={syncContacts} onChange={event => setSyncContacts(event.target.checked)} /> Sync contacts and future contact changes</label>
            <label><input type="checkbox" checked={importHistory} onChange={event => setImportHistory(event.target.checked)} /> Import supported chat history if you approve sharing in WhatsApp</label>
            <p>Imported chats are visible to your workspace team and may provide context when AI replies are enabled.</p>
          </fieldset>
          </details>}
          <div className="flex flex-wrap gap-2">
            {signup && <button type="button" disabled={!sdkReady || busy} onClick={() => void connectWithMeta()}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#128C7E] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#0F756B] disabled:opacity-50">
              {busy ? "Connecting…" : !sdkReady ? "Loading Meta…" : "Connect with Meta"}<UiSymbol name="right" />
            </button>}
            {waiting && <button type="button" className="text-xs underline" onClick={() => {
              signupAttempt.current?.abort();
              setError("Setup stopped. Close the previous Meta window and retry in Safari or Chrome with pop-ups enabled.");
            }}>Meta window missing? Stop setup</button>}
            {configured && <button type="button" disabled={busy} onClick={() => setEditing(true)} className="rounded-lg border border-[#DCE5F2] px-3 py-2 text-xs text-slate-600">
              {signup ? "Enter API credentials manually" : connection ? "Update connection" : "Connect with API credentials"}
            </button>}
            {connection && <>
              <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("showwork-workspace-navigate", { detail: { id: "inbox" } }))} className="rounded-lg border border-[#DCE5F2] px-3 py-2 text-xs text-[#71849E]">Open inbox</button>
              <button type="button" disabled={busy} onClick={() => setConfirming(true)} className="rounded-lg border border-[#DCE5F2] px-3 py-2 text-xs text-[#71849E]">Disconnect</button>
            </>}
          </div>
        </div>}
      {!loading && !busy && !editing && <button onClick={() => void load(true)} className="mt-3 text-xs text-[#397CC8] underline">Refresh WhatsApp status</button>}
    </div>
  </section>;
}
