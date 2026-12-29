import { ChannelProductProvider } from "./ChannelProductContext";
import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import styles from "./ChannelsStudio.module.css";

export default function ChannelsWorkspace({
  children,
  engage = false,
  connectedAccounts = 0,
}: {
  children: ReactNode;
  engage?: boolean;
  connectedAccounts?: number;
}) {
  return (
    <ChannelProductProvider engage={engage}>
      <div className={styles.workspace}>
        <header className={styles.cleanHeader}>
          <div>
            <h1>Channels</h1>
            <p>Manage your connected social and messaging accounts.</p>
          </div>
          <span className={styles.secureLabel}>
            <ShieldCheck size={16} />
            Secure connections
          </span>
        </header>

        <div className={styles.sectionHeading}>
          <h2>Available integrations</h2>
          {engage && (
            <span className="flex items-center gap-2">
              {["facebook", "instagram", "whatsapp"].map(platform => (
                <img key={platform} src={`/images/integrations/${platform}.svg`} width={16} height={16} alt="" />
              ))}
              {connectedAccounts} connected
            </span>
          )}
        </div>

        <div className={styles.channelGrid}>
          {children}
        </div>

        <div className={styles.connectionNote}>
          <ShieldCheck size={18} />
          <div>
            <strong>You are always in control.</strong>
            <p>
              Manage or disconnect your accounts anytime.
              Available features depend on your account
              permissions.
            </p>
          </div>
        </div>
      </div>
    </ChannelProductProvider>
  );
}
