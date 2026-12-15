import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { readWhatsAppToken } from "./whatsappCredentials";
import { canAccessCalendarById } from "@/lib/calendarPermissions";

export const whatsappSyncPublicFields = {
  historyStatus: true, contactsStatus: true, historyProgress: true, importedMessages: true,
  startedAt: true, updatedAt: true, _count: { select: { contacts: { where: { removed: false } }, batches: { where: { payload: { not: Prisma.DbNull } } } } },
} as const;

type SyncKind = "history" | "smb_app_state_sync";
type Contact = { participantId: string; name: string | null; removed: boolean; timestamp: number };
type HistoryMessage = { participantId: string; messageId: string; timestamp: number; outbound: boolean; text: string };
type Batch =
  | { kind: "history"; messages: HistoryMessage[]; progress?: number; outcome?: "DECLINED" | "FAILED" }
  | { kind: "smb_app_state_sync"; contacts: Contact[] };

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const phone = (value: unknown) => typeof value === "string" && /^\d{5,15}$/.test(value) ? value : null;
const displayPhone = (value: unknown) => typeof value === "string" ? phone(value.replace(/[+\s().-]/g, "")) : null;
const statusField = (kind: SyncKind) => kind === "history" ? "historyStatus" : "contactsStatus";

function groups<T>(values: T[], size: number) {
  const batches: T[][] = [];
  for (let index = 0; index < values.length; index += size) batches.push(values.slice(index, index + size));
  return batches;
}

function historyMessage(raw: unknown, participantId: string, businessPhone: string | null, cutoff: Date): HistoryMessage | null {
  const message = record(raw);
  const from = phone(message.from);
  const outbound = !!businessPhone && from === businessPhone;
  if (!from || (!outbound && from !== participantId) || typeof message.id !== "string" || !message.id || message.id.length > 512
    || typeof message.timestamp !== "string" || !/^\d{1,12}$/.test(message.timestamp)) return null;
  const timestamp = Number(message.timestamp) * 1000;
  if (timestamp <= 0 || timestamp >= cutoff.getTime()) return null;
  let text: unknown;
  switch (message.type) {
    case "text": text = record(message.text).body; break;
    case "button": text = record(message.button).text; break;
    case "interactive": {
      const interactive = record(message.interactive);
      text = record(interactive.button_reply).title ?? record(interactive.list_reply).title;
      break;
    }
    case "image": case "video": case "audio": case "document": case "sticker": case "media_placeholder":
      text = "[Attachment in WhatsApp]";
      break;
    default: return null;
  }
  if (typeof text !== "string" || !text.trim() || text.length > 20_000) return null;
  return { participantId, messageId: message.id, timestamp, outbound, text };
}

export function normalizeWhatsAppSyncBatches(kind: SyncKind, raw: unknown, businessNumber: string | null, cutoff: Date): Batch[] {
  const value = record(raw);
  if (kind === "smb_app_state_sync") {
    const contacts = new Map<string, Contact>();
    for (const rawState of list(value.state_sync)) {
      const state = record(rawState);
      const contact = record(state.contact);
      const participantId = phone(contact.phone_number);
      if (state.type !== "contact" || !participantId || (state.action !== "add" && state.action !== "remove")) continue;
      const rawTimestamp = record(state.metadata).timestamp;
      const seconds = typeof rawTimestamp === "string" && /^\d{1,12}$/.test(rawTimestamp) ? Number(rawTimestamp)
        : typeof rawTimestamp === "number" && Number.isSafeInteger(rawTimestamp) ? rawTimestamp : 0;
      const timestamp = seconds > 0 && seconds * 1000 <= Date.now() + 300_000 ? seconds * 1000 : 0;
      if ((contacts.get(participantId)?.timestamp ?? 0) > timestamp) continue;
      const name = contact.full_name ?? contact.first_name;
      contacts.set(participantId, { participantId, timestamp, removed: state.action === "remove",
        name: state.action === "add" && typeof name === "string" ? name.trim().slice(0, 500) || null : null });
    }
    return groups([...contacts.values()], 100).map(rows => ({ kind, contacts: rows }));
  }

  const batches: Batch[] = [];
  for (const rawChunk of list(value.history)) {
    const chunk = record(rawChunk);
    const errors = list(chunk.errors);
    if (errors.length) {
      const declined = errors.some(error => String(record(error).code) === "2593109");
      batches.push({ kind, messages: [], outcome: declined ? "DECLINED" : "FAILED" });
      continue;
    }
    const messages: HistoryMessage[] = [];
    const businessPhone = displayPhone(businessNumber);
    for (const rawThread of list(chunk.threads)) {
      const thread = record(rawThread);
      const participantId = phone(thread.id) ?? phone(record(thread.context).wa_id);
      if (!participantId || participantId === businessPhone) continue;
      for (const rawMessage of list(thread.messages)) {
        const message = historyMessage(rawMessage, participantId, businessPhone, cutoff);
        if (message) messages.push(message);
      }
    }
    const progress = record(chunk.metadata).progress;
    const parts = groups(messages, 100);
    if (!parts.length) parts.push([]);
    for (const [index, part] of parts.entries()) {
      batches.push({ kind, messages: part, ...(index === parts.length - 1 && typeof progress === "number" && Number.isInteger(progress) && progress >= 0 && progress <= 100 ? { progress } : {}) });
    }
  }
  return batches;
}

/** The verified webhook acknowledges only after supported data has been queued. */
export async function enqueueWhatsAppSync(connection: { id: string; username: string | null; connectedAt: Date }, kind: SyncKind, raw: unknown) {
  const sync = await db.whatsAppCoexistenceSync.findUnique({ where: { connectionId: connection.id } });
  if (!sync || ["OFF", "DECLINED", "QUEUED"].includes(sync[statusField(kind)])) return;
  const batches = normalizeWhatsAppSyncBatches(kind, raw, connection.username, connection.connectedAt);
  if (!batches.length) return;
  const receipt = createHash("sha256").update(JSON.stringify(raw)).digest("hex");
  await db.whatsAppSyncBatch.createMany({
    data: batches.map((batch, index) => ({
      id: `${connection.id}:${kind}:${receipt}:${index.toString().padStart(6, "0")}`,
      connectionId: connection.id, kind, payload: batch,
    })),
    skipDuplicates: true,
  });
}

type RequestSync = (phoneNumberId: string, token: string, kind: SyncKind) => Promise<{ request_id?: string }>;

export async function requestPendingWhatsAppSync(request: RequestSync) {
  const pending = await db.whatsAppCoexistenceSync.findMany({
    where: { OR: [{ contactsStatus: "QUEUED" }, { historyStatus: "QUEUED" }],
      connection: { platform: "WHATSAPP", status: "CONNECTED" } },
    orderBy: { startedAt: "asc" }, take: 5,
    select: { connectionId: true, contactsStatus: true, historyStatus: true, startedAt: true,
      connection: { select: { calendarId: true, platformAccountId: true, accessToken: true } } },
  });
  const deadline = Date.now() + 40_000;
  for (const sync of pending) {
    if (Date.now() >= deadline) break;
    const connection = sync.connection;
    if (!connection.accessToken || !(await canAccessCalendarById(connection.calendarId))) continue;
    for (const [kind, requestField] of [["smb_app_state_sync", "contactsRequestId"], ["history", "historyRequestId"]] as const) {
      const field = statusField(kind);
      if (sync[field] !== "QUEUED" || Date.now() >= deadline) continue;
      const claimed = await db.whatsAppCoexistenceSync.updateMany({
        where: { connectionId: sync.connectionId, startedAt: sync.startedAt, [field]: "QUEUED",
          connection: { status: "CONNECTED", accessToken: connection.accessToken } },
        data: { [field]: "REQUESTING" },
      });
      if (!claimed.count) continue;
      let requestId: string | null = null;
      if (Date.now() - sync.startedAt.getTime() < 24 * 60 * 60_000) {
        try {
          const result = await request(connection.platformAccountId, readWhatsAppToken(connection.accessToken, connection), kind);
          requestId = typeof result.request_id === "string" ? result.request_id.slice(0, 200) : null;
        } catch { /* Meta permits one initial request per dataset. An ambiguous response is not retried. */ }
      }
      if (requestId) await db.whatsAppCoexistenceSync.updateMany({
        where: { connectionId: sync.connectionId, startedAt: sync.startedAt }, data: { [requestField]: requestId },
      });
      // Webhooks can arrive before the response.
      await db.whatsAppCoexistenceSync.updateMany({
        where: { connectionId: sync.connectionId, startedAt: sync.startedAt, [field]: "REQUESTING" },
        data: { [field]: requestId ? "WAITING" : "FAILED" },
      });
    }
  }
}

const pendingPayload = { not: Prisma.DbNull };

export async function processWhatsAppCoexistenceSync() {
  const ready = await db.whatsAppSyncBatch.findMany({
    where: { payload: pendingPayload, availableAt: { lte: new Date() } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 20,
    select: { id: true, connectionId: true, sync: { select: { connection: { select: { calendarId: true } } } } },
  });
  const deadline = Date.now() + 40_000;
  for (const item of ready) {
    if (Date.now() >= deadline) break;
    try {
      const active = await canAccessCalendarById(item.sync.connection.calendarId);
      await db.$transaction(async tx => {
        // Serializes batches and disconnect cleanup for the same connection.
        const locked = await tx.$queryRaw<Array<{ connectionId: string }>>`
          SELECT "connectionId" FROM "WhatsAppCoexistenceSync" WHERE "connectionId" = ${item.connectionId} FOR UPDATE`;
        if (!locked.length) return;
        const job = await tx.whatsAppSyncBatch.findUnique({ where: { id: item.id }, include: { sync: { include: { connection: true } } } });
        if (!job?.payload || job.availableAt > new Date()) return;
        const batch = job.payload as unknown as Batch;
        const sync = job.sync;
        const connection = sync.connection;
        const status = statusField(batch.kind);
        if (!active || connection.platform !== "WHATSAPP" || connection.status !== "CONNECTED" || ["OFF", "DECLINED"].includes(sync[status])) {
          await tx.whatsAppSyncBatch.update({ where: { id: job.id }, data: { payload: Prisma.DbNull } });
          return;
        }

        if (batch.kind === "smb_app_state_sync") {
          // Keep a failed older contact batch ahead of subsequent contact changes.
          const oldest = await tx.whatsAppSyncBatch.findFirst({
            where: { connectionId: item.connectionId, kind: batch.kind, payload: pendingPayload },
            orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true },
          });
          if (oldest?.id !== job.id) return;
          for (const contact of batch.contacts) {
            const { participantId, timestamp, ...fields } = contact;
            const identity = { connectionId: connection.id, participantId };
            const eventAt = new Date(timestamp);
            const data = { ...fields, eventAt };
            await tx.whatsAppSyncedContact.createMany({ data: [{ ...identity, ...data }], skipDuplicates: true });
            await tx.whatsAppSyncedContact.updateMany({
              where: { ...identity, OR: [{ eventAt: { lt: eventAt } }, { eventAt, removed: false }] }, data,
            });
          }
          await tx.whatsAppCoexistenceSync.update({ where: { connectionId: connection.id }, data: { contactsStatus: sync.contactsStatus === "PARTIAL" ? "PARTIAL" : "RECEIVED" } });
        } else {
          let inserted = 0;
          if (!batch.outcome) inserted = await importHistory(tx, connection, batch.messages);
          const progress = Math.max(sync.historyProgress, batch.progress ?? 0);
          await tx.whatsAppCoexistenceSync.update({ where: { connectionId: connection.id }, data: {
            historyProgress: progress, importedMessages: { increment: inserted },
            historyStatus: batch.outcome ?? (sync.historyStatus === "PARTIAL" ? "PARTIAL" : progress === 100 ? "COMPLETE" : "IMPORTING"),
          } });
          if (batch.outcome === "DECLINED") await tx.whatsAppSyncBatch.updateMany({
            where: { connectionId: connection.id, kind: batch.kind, payload: pendingPayload }, data: { payload: Prisma.DbNull },
          });
        }
        await tx.whatsAppSyncBatch.update({ where: { id: job.id }, data: { payload: Prisma.DbNull } });
      }, { timeout: 20_000 });
    } catch {
      // Retry only if another worker did not already commit this batch.
      const job = await db.whatsAppSyncBatch.findFirst({ where: { id: item.id, payload: pendingPayload }, select: { attempts: true, kind: true } });
      if (!job) continue;
      const attempts = job.attempts + 1;
      await db.$transaction(async tx => {
        const discarded = await tx.whatsAppSyncBatch.updateMany({
          where: { id: item.id, attempts: job.attempts, payload: pendingPayload },
          data: { attempts, availableAt: new Date(Date.now() + attempts * 60_000), ...(attempts >= 5 ? { payload: Prisma.DbNull } : {}) },
        });
        if (discarded.count && attempts >= 5) await tx.whatsAppCoexistenceSync.updateMany({
          where: { connectionId: item.connectionId }, data: { [statusField(job.kind as SyncKind)]: "PARTIAL" },
        });
      });
    }
  }
}

async function importHistory(tx: Prisma.TransactionClient, connection: { id: string; calendarId: string }, messages: HistoryMessage[]) {
  const threads = new Map<string, HistoryMessage[]>();
  for (const message of messages) {
    const thread = threads.get(message.participantId) ?? [];
    thread.push(message);
    threads.set(message.participantId, thread);
  }
  let imported = 0;
  for (const [participantId, thread] of threads) {
    const conversation = await tx.socialLeadConversation.upsert({
      where: { socialConnectionId_providerConversationId: { socialConnectionId: connection.id, providerConversationId: participantId } },
      create: { calendarId: connection.calendarId, socialConnectionId: connection.id, platform: "WHATSAPP",
        providerConversationId: participantId, participantPlatformId: participantId, participantUsername: `+${participantId}` },
      update: {}, select: { id: true },
    });
    const inserted = await tx.socialLeadMessage.createMany({
      data: thread.map(message => ({
        conversationId: conversation.id, providerMessageId: message.messageId, direction: message.outbound ? "OUTBOUND" : "INBOUND",
        status: message.outbound ? "SENT" : "RECEIVED", text: message.text, platformCreatedAt: new Date(message.timestamp),
        createdAt: new Date(message.timestamp), isImportedHistory: true,
      })),
      skipDuplicates: true,
    });
    imported += inserted.count;
    if (!inserted.count) continue;
    const newest = thread.reduce((a, b) => a.timestamp >= b.timestamp ? a : b);
    const timestamp = new Date(newest.timestamp);
    await tx.socialLeadConversation.updateMany({
      where: { id: conversation.id, OR: [{ lastMessageAt: null }, { lastMessageAt: { lt: timestamp } }] },
      data: { lastMessageAt: timestamp, lastMessagePreview: newest.text.slice(0, 500) },
    });
  }
  return imported;
}
