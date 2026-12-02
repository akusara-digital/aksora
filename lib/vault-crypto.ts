import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "crypto";

// WARNING: single deployment-wide key derived from VAULT_ENCRYPTION_KEY. If
// this env var is ever lost or rotated without first decrypting and
// re-encrypting every existing VaultEntry row, all previously stored
// passwords become PERMANENTLY UNDECRYPTABLE. There is no key-rotation or
// recovery mechanism here - treat VAULT_ENCRYPTION_KEY like a master password.
const VAULT_KEY_SALT = "aksora-vault-v1"; // fixed: one key from one secret, not per-record salting - per-record uniqueness comes from the random IV below, not the salt.
const KEY_LENGTH = 32; // AES-256
const IV_LENGTH = 12; // GCM-recommended IV length

let cachedKey: Buffer | null = null;

function getVaultKey(): Buffer {
  if (cachedKey) return cachedKey;
  const secret = (
    process.env.VAULT_ENCRYPTION_KEY ||
    process.env.AUTH_SECRET ||
    process.env.RESET_SECRET ||
    ""
  ).trim();
  if (!secret) {
    throw new Error("VAULT_ENCRYPTION_KEY or AUTH_SECRET must be configured.");
  }
  cachedKey = scryptSync(secret, VAULT_KEY_SALT, KEY_LENGTH);
  return cachedKey;
}

export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", getVaultKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv.toString("base64"), authTag.toString("base64"), ciphertext.toString("base64")].join(":");
}

export function decryptSecret(stored: string): string {
  const parts = String(stored ?? "").split(":");
  if (parts.length !== 3 || !parts[0] || !parts[1]) {
    throw new Error("Malformed encrypted value.");
  }
  const [ivB64, authTagB64, ciphertextB64] = parts;
  const decipher = createDecipheriv("aes-256-gcm", getVaultKey(), Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(authTagB64, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(ciphertextB64, "base64")),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}

/**
 * Decrypts a vault field, falling back to the raw value for legacy plaintext rows
 * created before full-field encryption was enabled.
 */
export function decryptFieldSafe(stored: string): string {
  if (!stored) return "";
  try {
    return decryptSecret(stored);
  } catch {
    return stored;
  }
}

export function isEncryptedValue(stored: string): boolean {
  if (!stored) return false;
  try {
    decryptSecret(stored);
    return true;
  } catch {
    return false;
  }
}

export function encryptFieldIfPlaintext(value: string): { changed: boolean; value: string } {
  const normalized = value ?? "";
  if (isEncryptedValue(normalized)) {
    return { changed: false, value: normalized };
  }
  return { changed: true, value: encryptSecret(normalized) };
}
