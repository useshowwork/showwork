import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHash,
} from "node:crypto";
import { db } from "@/lib/db";
import { rights } from "./auth";
import { research } from "./query";
import { render, type Report } from "./render";
export type Job = {
  id: string;
  config: Report & { format: string };
  digest: string;
  status: string;
  artifact: Uint8Array | null;
};
export const hash = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
function key() {
  const bytes = Buffer.from(
    process.env.INTELLIGENCE_EXPORT_KEY || "",
    "base64",
  );
  if (bytes.length !== 32) throw Error("Invalid export key");
  return bytes;
}
export function seal(file: Buffer, id: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(id));
  const body = Buffer.concat([cipher.update(file), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}
export function openFile(bytes: Uint8Array, id: string) {
  const cipher = createDecipheriv("aes-256-gcm", key(), bytes.slice(0, 12));
  cipher.setAAD(Buffer.from(id));
  cipher.setAuthTag(bytes.slice(12, 28));
  return Buffer.concat([cipher.update(bytes.slice(28)), cipher.final()]);
}
// One bounded render per tick. No raw events or provider payloads are serialised.
export async function processExport() {
  if (!process.env.INTELLIGENCE_EXPORT_KEY) return;
  const [job] = await db.$queryRaw<(Job & { actor: string; token: string })[]>`
 UPDATE intelligence.document SET status='processing',lease=now()+interval '3 minutes'
 WHERE id=(SELECT id FROM intelligence.document WHERE kind='internal' AND expires>now()
 AND (status='pending' OR (status='processing' AND lease<now())) ORDER BY created FOR UPDATE SKIP LOCKED LIMIT 1)
 RETURNING id,config,digest,actor,lease::text token`;
  if (!job) return;
  try {
    const actor = await db.creator.findUnique({
      where: { id: job.actor },
      select: { email: true, isDeactivated: true },
    });
    if (
      !actor ||
      actor.isDeactivated ||
      !rights(actor.email).includes("export")
    )
      throw Error();
    const rows = await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe("SET LOCAL statement_timeout='4s'");
      return research(tx, job.config.filters);
    });
    if (!rows.length || hash(rows) !== job.digest) throw Error();
    const file = seal(
      await render(job.config.format, job.config, rows),
      job.id,
    );
    await db.$executeRaw`UPDATE intelligence.document SET status='completed',artifact=${file} WHERE id=${job.id} AND lease=${job.token}::timestamptz AND status='processing' AND expires>now()`;
  } catch {
    await db.$executeRaw`UPDATE intelligence.document SET status='failed' WHERE id=${job.id} AND lease=${job.token}::timestamptz AND status='processing'`;
  }
}
