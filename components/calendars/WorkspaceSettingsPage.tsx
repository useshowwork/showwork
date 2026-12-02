"use client";

import ResetCalendarButton from "./ResetCalendarButton";
import AutoPublishToggle from "./AutoPublishToggle";
import { calendarMutationFetch } from "@/lib/publishing/clientRequests";
import {
  normalizeReplyProfile,
  type ReplyProfile,
} from "@/lib/socialMessaging/replyProfile";
import {
  Bot,
  BookOpen,
  Cable,
  ChevronRight,
  MessageSquareReply,
  Send,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./WorkspaceSettingsPage.module.css";

type AutomationSettings = {
  clientAccessEnabled: boolean;
  aiAutoReplyEnabled: boolean;
  commentAutoReplyEnabled: boolean;
  aiAutoReplyInstructions: string | null;
  aiReplyProfile: ReplyProfile;
};

function Toggle({
  checked,
  label,
  disabled,
  onChange,
}: {
  checked: boolean;
  label: string;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className={styles.switch}>
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span aria-hidden="true" />
    </label>
  );
}

export default function WorkspaceSettingsPage({
  calendarId,
  clientName,
  initialSettings,
  canManage,
  commentAutomationAvailable,
}: {
  calendarId: string;
  clientName: string;
  initialSettings: AutomationSettings;
  canManage: boolean;
  commentAutomationAvailable: boolean;
}) {
  const router = useRouter();
  const [settings, setSettings] = useState<AutomationSettings>({
    ...initialSettings,
    aiReplyProfile: normalizeReplyProfile(initialSettings.aiReplyProfile),
  });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const navigate = (id: "knowledge" | "channels" | "inbox") =>
    window.dispatchEvent(
      new CustomEvent("showwork-workspace-navigate", { detail: { id } }),
    );
  const save = async (patch: Partial<AutomationSettings>) => {
    if (!canManage || saving) return;
    const previous = settings;
    const next = { ...settings, ...patch };
    setSettings(next);
    setSaving(true);
    setNotice("");
    setError("");
    try {
      const response = await calendarMutationFetch(
        `/api/calendars/${encodeURIComponent(calendarId)}/inbox/settings`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...next,
            aiReplyProfile: normalizeReplyProfile(next.aiReplyProfile),
            aiAutoReplyInstructions: next.aiAutoReplyInstructions || "",
          }),
        },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(data.error || "Could not save this setting.");
      setSettings({
        ...next,
        ...data,
        aiReplyProfile: normalizeReplyProfile(data.aiReplyProfile),
      });
      setNotice("Saved");
    } catch (failure) {
      setSettings(previous);
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not save this setting.",
      );
    } finally {
      setSaving(false);
    }
  };
  const removeWorkspace = async () => {
    if (confirmation !== clientName || deleting) return;
    setDeleting(true);
    setError("");
    try {
      const response = await calendarMutationFetch(
        `/api/calendars/${encodeURIComponent(calendarId)}`,
        { method: "DELETE" },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(data.error || "Could not delete the workspace.");
      router.push("/dashboard/calendars");
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not delete the workspace.",
      );
      setDeleting(false);
    }
  };
  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}>
            <span className={styles.mark}>S</span> SHOWWORK · WORKSPACE SETTINGS
          </span>
          <h2>Make the workspace work your way.</h2>
          <p>
            Set the rules for publishing, AI assistance and the knowledge behind
            every customer interaction.
          </p>
        </div>
        <span role="status" className={styles.saved}>
          {saving ? "Saving changes…" : notice || "Changes save securely"}
        </span>
      </header>
      <div className={styles.stack}>
        <section className={styles.section}>
          <header className={styles.sectionHead}>
            <div>
              <h3>Automation controls</h3>
              <p>
                Choose what happens after content is approved or a customer gets
                in touch.
              </p>
            </div>
          </header>
          <div className={styles.automationList}>
            <article className={styles.automation}>
              <span className={styles.icon}>
                <Send size={18} />
              </span>
              <div className={styles.automationCopy}>
                <h4>Publish approved posts automatically</h4>
                <p>
                  Publish posts at their scheduled time on connected, supported
                  channels. You always keep approval control.
                </p>
              </div>
              <AutoPublishToggle
                compact
                calendarId={calendarId}
                canManage={canManage}
              />
            </article>
            <article className={styles.automation}>
              <span className={`${styles.icon} ${styles.iconViolet}`}>
                <Bot size={18} />
              </span>
              <div className={styles.automationCopy}>
                <h4>Reply to new messages with AI</h4>
                <p>
                  Use your Business Knowledge for new inbox messages. Unclear or
                  sensitive conversations stay with your team.
                </p>
                <button
                  type="button"
                  className={styles.subAction}
                  onClick={() => navigate("inbox")}
                >
                  Manage inbox replies and safeguards <ChevronRight size={13} />
                </button>
              </div>
              <Toggle
                label="Enable automatic AI replies"
                checked={settings.aiAutoReplyEnabled}
                disabled={!canManage || saving}
                onChange={(aiAutoReplyEnabled) =>
                  void save({ aiAutoReplyEnabled })
                }
              />
            </article>
            <article className={styles.automation}>
              <span className={`${styles.icon} ${styles.iconGold}`}>
                <MessageSquareReply size={18} />
              </span>
              <div className={styles.automationCopy}>
                <h4>Reply to new comments with AI</h4>
                <p>
                  For eligible Instagram, Facebook and TikTok posts, answer
                  comments using your Business Knowledge. Individual posts can
                  always override this.
                </p>
                {!commentAutomationAvailable && (
                  <p className={styles.unavailable}>
                    Connect a supported channel and add Business Knowledge to
                    enable comment replies.
                  </p>
                )}
              </div>
              <Toggle
                label="Enable automatic comment replies"
                checked={settings.commentAutoReplyEnabled}
                disabled={!canManage || saving || !commentAutomationAvailable}
                onChange={(commentAutoReplyEnabled) =>
                  void save({ commentAutoReplyEnabled })
                }
              />
            </article>
          </div>
        </section>
        <div className={styles.shortcuts}>
          <button
            type="button"
            className={styles.shortcut}
            onClick={() => navigate("knowledge")}
          >
            <span className={styles.shortcutIcon}>
              <BookOpen size={19} />
            </span>
            <h3>
              Business knowledge & brand voice <ChevronRight size={16} />
            </h3>
            <p>
              Update the policies, sources and personality behind every
              generated post and AI response.
            </p>
          </button>
          <button
            type="button"
            className={styles.shortcut}
            onClick={() => navigate("channels")}
          >
            <span className={styles.shortcutIcon}>
              <Cable size={19} />
            </span>
            <h3>
              Channels & connections <ChevronRight size={16} />
            </h3>
            <p>
              Connect and manage the accounts used for publishing, inbox
              messages and comments.
            </p>
          </button>
        </div>
        {canManage && (
          <section className={`${styles.section} ${styles.danger}`}>
            <header className={styles.sectionHead}>
              <div>
                <h3>Workspace controls</h3>
                <p>
                  These actions affect only this workspace. Take care with
                  permanent actions.
                </p>
              </div>
            </header>
            <div className={styles.control}>
              <div>
                <h4>Reset content calendar</h4>
                <p>
                  Remove planned content while keeping your workspace settings,
                  knowledge and channels.
                </p>
              </div>
              <ResetCalendarButton
                calendarId={calendarId}
                onReset={() => router.refresh()}
              />
            </div>
            <div className={styles.control}>
              <div>
                <h4>Delete workspace</h4>
                <p>Permanently delete this calendar and its content.</p>
              </div>
              <button
                type="button"
                className={styles.delete}
                onClick={() => {
                  setConfirmingDelete(true);
                  setError("");
                }}
              >
                <Trash2 size={15} />
                Delete workspace
              </button>
            </div>
            {confirmingDelete && (
              <div className={styles.confirm}>
                <label>
                  Type <strong>{clientName}</strong> to permanently delete this
                  workspace.
                  <input
                    value={confirmation}
                    disabled={deleting}
                    onChange={(event) => setConfirmation(event.target.value)}
                  />
                </label>
                <div className={styles.confirmActions}>
                  <button
                    type="button"
                    className={styles.confirmDelete}
                    disabled={deleting || confirmation !== clientName}
                    onClick={() => void removeWorkspace()}
                  >
                    {deleting ? "Deleting…" : "Delete permanently"}
                  </button>
                  <button
                    type="button"
                    className={styles.cancel}
                    disabled={deleting}
                    onClick={() => {
                      setConfirmingDelete(false);
                      setConfirmation("");
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </section>
        )}
      </div>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
}
