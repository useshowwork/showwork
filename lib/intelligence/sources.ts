import type { Prisma } from "@prisma/client";
export const connectors = [
  {
    platform: "INSTAGRAM",
    label: "Instagram",
    metrics: "Followers, reach, media interactions, saves, views",
    requires: [
      "instagram_manage_insights",
      "instagram_business_manage_insights",
    ],
    alternative: true,
  },
  {
    platform: "FACEBOOK",
    label: "Facebook Pages",
    metrics: "Page and post reach, engagement, comments",
    requires: [
      "pages_read_engagement",
      "read_insights",
      "pages_read_user_content",
    ],
  },
  {
    platform: "TIKTOK",
    label: "TikTok",
    metrics:
      "Profile statistics, public videos, views, likes, comments and shares",
    requires: ["user.info.basic", "user.info.stats", "video.list"],
  },
  {
    platform: "WHATSAPP",
    label: "WhatsApp",
    metrics: "Authorised messaging and delivery status only",
    requires: ["whatsapp_business_messaging", "whatsapp_business_management"],
  },
  {
    platform: "LINKEDIN",
    label: "LinkedIn",
    metrics: "Member post analytics where approved",
    requires: ["r_member_postAnalytics"],
  },
  {
    platform: "X",
    label: "X",
    metrics: "Post metrics where API access permits",
    requires: ["tweet.read", "users.read"],
  },
];
export type Health = {
  platform: string;
  scopes: string[];
  sync: string | null;
  state: string;
  missing: string[];
};
// Operational metadata only. Never return account identifiers, errors, tokens or messages.
// Intersect recorded grants so one connected account cannot imply fleet-wide access.
export async function health(tx: Prisma.TransactionClient): Promise<Health[]> {
  const rows = await tx.$queryRaw<
    {
      platform: string;
      sync: Date | null;
      issue: boolean;
      grants: string[];
      unknown: boolean;
      insights: boolean;
    }[]
  >`
 WITH active AS (
 SELECT platform::text platform,"tokenScopes" scopes,greatest("lastSyncAt","messagingLastSyncAt") synced,
 (status='NEEDS_REAUTH' OR "lastSyncError" IS NOT NULL OR "messagingWebhookError" IS NOT NULL OR "messagingSyncError" IS NOT NULL OR coalesce("accessTokenExpiresAt"<now(),false)) issue
 FROM "SocialConnection" WHERE status IN ('CONNECTED','NEEDS_REAUTH')
 ), rollup AS (SELECT platform,count(*) total,
 bool_and(coalesce(regexp_split_to_array(scopes,'[,[:space:]]+') && ARRAY['instagram_business_manage_insights','instagram_manage_insights'],false)) insights,max(synced) sync,bool_or(issue) issue,bool_or(coalesce(scopes,'')='') unknown FROM active GROUP BY platform),
 permissions AS (SELECT platform,scope,count(*) n FROM active CROSS JOIN LATERAL (SELECT DISTINCT unnest(regexp_split_to_array(scopes,'[,[:space:]]+')) scope) s GROUP BY platform,scope)
 SELECT r.platform,sync,issue,unknown,insights,ARRAY(SELECT scope FROM permissions p WHERE p.platform=r.platform AND n=total) AS grants FROM rollup r`;
  const known = new Set([
    ...connectors.flatMap((c) => c.requires),
    "pages_messaging",
    "instagram_manage_messages",
    "instagram_business_manage_messages",
    "whatsapp_business_management",
    "video.publish",
    "instagram_basic",
    "instagram_business_basic",
    "user.info.basic",
    "pages_manage_posts",
    "offline.access",
    "tweet.write",
  ]);
  return connectors.map((c) => {
    const r = rows.find((r) => r.platform === c.platform),
      scopes = (r?.grants || []).filter((s) => known.has(s)).sort();
    const missing =
      c.alternative && r?.insights
        ? []
        : c.requires.filter((s) => !scopes.includes(s));
    return {
      platform: c.platform,
      scopes,
      missing,
      sync: r?.sync?.toISOString() || null,
      state: !r
        ? "No active link"
        : r.issue
          ? "Review sync or authentication"
          : r.unknown
            ? "Grant evidence incomplete"
            : r.sync
              ? "Sync recorded"
              : "Awaiting successful sync",
    };
  });
}
