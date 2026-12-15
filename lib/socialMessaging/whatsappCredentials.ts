import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const prefix = "wa:v1:";
type TokenOwner = { calendarId: string; platformAccountId: string };

export function whatsappTokenEncryptionConfigured() {
  return /^[\da-f]{64}$/i.test(process.env.WHATSAPP_TOKEN_ENCRYPTION_KEY ?? "");
}

function key() {
  if (!whatsappTokenEncryptionConfigured()) throw new Error("WhatsApp credential encryption is not configured.");
  return Buffer.from(process.env.WHATSAPP_TOKEN_ENCRYPTION_KEY!, "hex");
}

function additionalData(owner: TokenOwner) {
  return Buffer.from(JSON.stringify([owner.calendarId, owner.platformAccountId]));
}

export function encryptWhatsAppToken(token: string, owner: TokenOwner) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(additionalData(owner));
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return prefix + Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

export function readWhatsAppToken(stored: string, owner: TokenOwner) {
  // Keep pre-encryption connections usable until the workspace reauthorizes.
  if (!stored.startsWith(prefix)) return stored;
  try {
    const data = Buffer.from(stored.slice(prefix.length), "base64url");
    if (data.length <= 28) throw new Error();
    const decipher = createDecipheriv("aes-256-gcm", key(), data.subarray(0, 12));
    decipher.setAAD(additionalData(owner));
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("Showwork could not unlock the WhatsApp credential. Check the server encryption key.");
  }
}
