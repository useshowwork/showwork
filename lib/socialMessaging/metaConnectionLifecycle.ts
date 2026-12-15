import type { Prisma } from "@prisma/client";

const revoked = {
  status: "DISCONNECTED",
  accessToken: null,
  refreshToken: null,
  accessTokenExpiresAt: null,
  refreshTokenExpiresAt: null,
  tokenScopes: null,
  messagingWebhookSubscribedAt: null,
  messagingWebhookError: null,
  messagingSyncError: null,
} satisfies Prisma.SocialConnectionUpdateManyMutationInput;

const reason = "Meta authorization was disconnected.";

export async function revokeMetaConnections(tx: Prisma.TransactionClient, where: Prisma.SocialConnectionWhereInput, at: Date) {
  const connections = await tx.socialConnection.findMany({
    where, orderBy: { id: "asc" },
    select: { id: true, platform: true, calendarId: true, platformAccountId: true, accessToken: true },
  });
  for (const connection of connections) {
    // Recheck the event's cutoff and the exact credential before changing the row.
    const changed = await tx.socialConnection.updateMany({
      where: { AND: [where, { id: connection.id, accessToken: connection.accessToken }] },
      data: { ...revoked, disconnectedAt: at },
    });
    if (!changed.count) continue;
    if (connection.platform === "WHATSAPP") {
      await tx.whatsAppCoexistenceSync.deleteMany({ where: { connectionId: connection.id } });
    } else if (connection.platform === "FACEBOOK") {
      await tx.socialCalendar.updateMany({
        where: { id: connection.calendarId, facebookPageId: connection.platformAccountId, facebookAccessToken: connection.accessToken },
        data: { facebookAccessToken: null, facebookTokenExpiresAt: null, facebookConnectedAt: null },
      });
    }
    const conversation = { calendarId: connection.calendarId, socialConnectionId: connection.id };
    await tx.socialLeadMessage.updateMany({
      where: { conversation, autoReplyEligible: true, autoReplyHandledAt: null },
      data: { autoReplyEligible: false, autoReplyHandledAt: at, autoReplyClaimedAt: null, autoReplyHandoffReason: reason },
    });
    await tx.inboxFollowUp.updateMany({
      where: { conversation, state: "PENDING" },
      data: { state: "CANCELLED", processedAt: at, reason },
    });
  }
}
