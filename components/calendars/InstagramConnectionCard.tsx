"use client";
import { notifyReportingChannelChange } from "@/lib/reporting/channelChanges";
import channelStyles from "./ChannelsStudio.module.css";
import InstagramLoginPreview from "./InstagramLoginPreview";
import ChannelCapabilities from "./ChannelCapabilities";
import PlatformBrandIcon from "./PlatformBrandIcon";
import { calendarMutationFetch } from "@/lib/publishing/clientRequests";

import { useState, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";

const ERROR_MESSAGES: Record<string, string> = {
  denied: "Instagram connection was cancelled.",
  no_linked_account: "No Instagram Business account is linked to your Facebook Page yet. Link one in your Facebook Page settings, then try again.",
  direct_authorization_failed: "Instagram couldn’t authorize this account. Try again with your Instagram professional account.",
  direct_token_failed: "Instagram couldn’t complete the connection. Start a new Instagram Login attempt.",
  direct_profile_failed: "Showwork couldn’t verify the Instagram account. Check that you’re signed in to the intended professional account and try again.",
  connection_failed: "Something went wrong connecting to Instagram. Please try again.",
  not_configured: "Instagram publishing isn't set up yet — contact support.",
  not_found: "Connecting this channel requires an active workspace and channel-management permission.",
  missing_state: "Something went wrong — please try connecting again.",
};

export default function InstagramConnectionCard({
  calendarId,
  username,
  directUsername,
  connectedAt,
  isManager,
  instagramLoginPreview = false,
}: {
  calendarId: string;
  username: string | null;
  directUsername?: string | null;
  connectedAt: string | null;
  isManager: boolean;
  instagramLoginPreview?: boolean;
}) {  
  const router = useRouter();
  const searchParams = useSearchParams();
  const [disconnecting, setDisconnecting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justConnected, setJustConnected] = useState(false);

  useEffect(() => {
    const errorCode = searchParams.get("instagramError");
    const connected = searchParams.get("instagramConnected");
    if (errorCode) setError(ERROR_MESSAGES[errorCode] ?? "Something went wrong connecting to Instagram.");
    if (connected === "true" && !errorCode) {
      if (directUsername || username) setJustConnected(true);
      else setError("Showwork could not verify the saved Instagram account. Refresh Channels before trying again.");
    }
    if (errorCode || connected) {
      // Clean the URL so refreshing the page doesn't keep re-showing
      // the same success/error message.
      const url = new URL(window.location.href);
      url.searchParams.delete("instagramError");
      url.searchParams.delete("instagramConnected");
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const disconnect = async () => {
    setDisconnecting(true);
    setError(null);
    try {
      const res = await calendarMutationFetch(`/api/calendars/${calendarId}/instagram/disconnect`, { method: "POST" });
      if (res.ok) {
        notifyReportingChannelChange(calendarId);
        router.refresh();
        setConfirming(false);
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Failed to disconnect — try again");
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setDisconnecting(false);
    }
  };

  const connectedUsername = directUsername || username;

  return (
    <section className={channelStyles.connectionCard}>
      <div className={channelStyles.cardBody}>
        <div className={channelStyles.cardHeader}>
          <div className={channelStyles.platformIdentity}>
            <div className={channelStyles.platformLogo}>
              <PlatformBrandIcon platform="INSTAGRAM" size={26} />
            </div>
            <div className="min-w-0">
              <h3 className={channelStyles.platformTitle}>Instagram</h3>
              <p className={channelStyles.platformSubtitle}>
                Business &amp; creator accounts
              </p>
            </div>
          </div>

          {connectedUsername ? (
            <span className={channelStyles.connectedStatus}>
              <i /> Connected
            </span>
          ) : (
            <span className={channelStyles.disconnected}>
              Not connected
            </span>
          )}
        </div>

        {connectedUsername ? (
          <div className={channelStyles.accountIdentity}>
            <strong>@{connectedUsername}</strong>
            <span>
              {directUsername
                ? "Instagram Login"
                : "Facebook Login"}
              {connectedAt &&
                ` · Connected ${new Date(connectedAt).toLocaleDateString(
                  "en-US",
                  { month: "short", day: "numeric", year: "numeric" }
                )}`}
            </span>
          </div>
        ) : (
          <p className={channelStyles.cardDescription}>
            Connect your professional Instagram account.
          </p>
        )}

        <ChannelCapabilities platform="instagram" />

        {justConnected && connectedUsername && (
          <p role="status" className={channelStyles.successNotice}>
            Instagram connected successfully.
          </p>
        )}

        {error && (
          <p role="alert" className={channelStyles.errorNotice}>
            {error}
          </p>
        )}
      </div>

      <div className={channelStyles.cardActions}>
        {isManager ? (
          <>
            {instagramLoginPreview && (
              <InstagramLoginPreview
                calendarId={calendarId}
              />
            )}

            {!instagramLoginPreview && !directUsername && !username && (
              <a
                href={`/api/calendars/${calendarId}/instagram/connect`}
                className={channelStyles.instagramConnect}
              >
                Connect through Facebook
              </a>
            )}

            {!confirming && (
              <details className={channelStyles.alternativeOptions}>
                <summary>Other connection options</summary>
                <div className={channelStyles.alternativeBody}>
                  <p>
                    Having trouble with Instagram Login?
                    Connect using a linked Facebook Page instead.
                  </p>

                  <a
                    href={`/api/calendars/${calendarId}/instagram/connect`}
                    className={channelStyles.secondaryAction}
                  >
                    <PlatformBrandIcon platform="FACEBOOK" size={18} />
                    {username
                      ? "Refresh Facebook permissions"
                      : "Connect through Facebook"}
                  </a>

                  {username && (
                    <button
                      type="button"
                      onClick={() => setConfirming(true)}
                      className={channelStyles.dangerAction}
                    >
                      Disconnect Facebook-linked Instagram
                    </button>
                  )}
                </div>
              </details>
            )}

            {confirming && username && (
              <div className={channelStyles.disconnectConfirm}>
                <p>
                  Disconnect @{username}?
                  Already-published posts stay published.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={disconnecting}
                    onClick={disconnect}
                    className="rounded-lg bg-red-500 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {disconnecting ? "Disconnecting..." : "Yes, disconnect"}
                  </button>
                  <button
                    type="button"
                    disabled={disconnecting}
                    onClick={() => setConfirming(false)}
                    className={channelStyles.secondaryAction}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <p className={channelStyles.readOnlyNotice}>
            Ask a workspace manager to manage this connection.
          </p>
        )}
      </div>
    </section>
  );
}
