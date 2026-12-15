import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { Temporal } from "@js-temporal/polyfill";
import { classifyFollowUp, parseFollowUpPolicy, type FollowUpKind } from "./followUpPolicy";
import { defaultResponsePolicy, parseResponsePolicy, workflowPlatforms } from "./responsePolicy";

export function nextFollowUpTime(date: Date, businessOnly: boolean, responsePolicy: unknown) {
  if (!businessOnly) return date;
  const policy = parseResponsePolicy(responsePolicy) ?? defaultResponsePolicy;
  let day = Temporal.Instant.fromEpochMilliseconds(date.getTime()).toZonedDateTimeISO(policy.timezone).toPlainDate();
  for (;;) {
    if (policy.days.includes(day.dayOfWeek)) {
      const open = day.toZonedDateTime({ timeZone: policy.timezone, plainTime: policy.opens }).epochMilliseconds;
      const close = day.toZonedDateTime({ timeZone: policy.timezone, plainTime: policy.closes }).epochMilliseconds;
      if (date.getTime() < close) return new Date(Math.max(open, date.getTime()));
    }
    day = day.add({ days: 1 });
  }
}

export async function scheduleFollowUp(tx: Prisma.TransactionClient, input: {
  conversationId: string; replyMessageId: string; sentAt: Date; replyStartedAt: Date; text: string; anchorMessageId?: string; human: boolean; intent?: FollowUpKind | null;
}) {
  const thread = await tx.socialLeadConversation.findUnique({
    where: { id: input.conversationId },
    select: { platform: true, resolvedAt: true, aiPausedAt: true, aiControlVersion: true, leadStatus: true, allowAutomaticFollowUp: true, followUpOptedOutAt: true,
      calendar: { select: { inboxSettings: { select: { followUpPolicy: true, responsePolicy: true } } } } },
  });
  if (!thread || !workflowPlatforms.some(platform => platform === thread.platform) ||
      thread.resolvedAt || thread.followUpOptedOutAt || ["CUSTOMER", "NOT_A_LEAD"].includes(thread.leadStatus) ||
      (input.human ? !thread.allowAutomaticFollowUp : !!thread.aiPausedAt)) return;
  const settings = thread.calendar.inboxSettings;
  const policy = parseFollowUpPolicy(settings?.followUpPolicy);
  if (!policy?.enabled) return;
  const anchor = await tx.socialLeadMessage.findFirst({
    where: { conversationId: input.conversationId, direction: "INBOUND", isImportedHistory: false },
    orderBy: [{ platformCreatedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    select: { id: true, text: true, platformCreatedAt: true },
  });
  if (!anchor || anchor.platformCreatedAt > input.replyStartedAt || (input.anchorMessageId && anchor.id !== input.anchorMessageId)) return;
  const kind = classifyFollowUp(anchor.text, input.text, input.intent);
  if (!kind || !policy.enquiries.includes(kind)) return;
  const dueAt = nextFollowUpTime(new Date(input.sentAt.getTime() + policy.delayHours * 3_600_000), policy.businessHoursOnly, settings?.responsePolicy);
  // Without an approved channel-specific template, only the standard reply window is supported.
  if (dueAt.getTime() >= anchor.platformCreatedAt.getTime() + 86_400_000) return;
  const id = createHash("sha256").update(JSON.stringify([input.conversationId, anchor.id])).digest("hex");
  const data = { replyMessageId: input.replyMessageId, controlVersion: thread.aiControlVersion, kind, dueAt };
  if (input.human) {
    const replaced = await tx.inboxFollowUp.updateMany({
      where: { id, state: "CANCELLED", reason: "A teammate took over.", step: 1, claimedAt: null },
      data: { ...data, state: "PENDING", reason: null, processedAt: null },
    });
    if (replaced.count) return;
  }
  await tx.inboxFollowUp.createMany({
    data: [{ id, conversationId: input.conversationId, anchorMessageId: anchor.id, ...data }],
    skipDuplicates: true,
  });
}
