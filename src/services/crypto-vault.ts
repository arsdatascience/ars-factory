import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { config } from "../config.js";

const VAULT_PREFIX = "v1:";

function deriveKey(material: string): Buffer {
  return createHash("sha256").update(`ars-factory-vault-v1:${material}`, "utf8").digest();
}

function resolveVaultKey(overrideMaterial?: string): Buffer {
  const material = (
    overrideMaterial ||
    config.encryptionKey ||
    config.apiSecretToken ||
    "ars-factory-local-dev-vault-key"
  ).trim();
  return deriveKey(material);
}

function decryptWithKey(iv: Buffer, tag: Buffer, ciphertext: Buffer, key: Buffer): string {
  const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

export function isEncryptedSecret(value: string): boolean {
  return value.startsWith(VAULT_PREFIX) && value.split(":").length === 4;
}

/**
 * Encrypts a secret at rest using authenticated AES-256-GCM (`v1:<iv>:<tag>:<ciphertext>`).
 * Empty strings stay empty; already-encrypted values are returned unchanged (idempotent).
 */
export function encryptSecret(plaintext: string, overrideKeyMaterial?: string): string {
  if (!plaintext) return "";
  if (isEncryptedSecret(plaintext)) return plaintext;

  const key = resolveVaultKey(overrideKeyMaterial);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${VAULT_PREFIX}${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

/**
 * Decrypts an AES-256-GCM secret (`v1:...`).
 * Legacy plaintext values (without `v1:`) are returned as-is for zero-downtime migration;
 * tampered `v1:` payloads throw an explicit authentication error.
 */
export function decryptSecret(stored: string, overrideKeyMaterial?: string): string {
  if (!stored) return "";
  if (!stored.startsWith(VAULT_PREFIX)) return stored;

  const parts = stored.split(":");
  if (parts.length !== 4) {
    throw new Error("Invalid encrypted secret format");
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, "base64url");
  const tag = Buffer.from(tagB64, "base64url");
  const ciphertext = Buffer.from(dataB64, "base64url");
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error("Invalid AES-256-GCM IV or authentication tag length");
  }

  const primaryKey = resolveVaultKey(overrideKeyMaterial);
  try {
    return decryptWithKey(iv, tag, ciphertext, primaryKey);
  } catch (err) {
    // Zero-downtime rotation fallback: allow decrypting legacy secrets written under API_SECRET_TOKEN
    // before dedicated FACTORY_ENCRYPTION_KEY was provisioned.
    if (!overrideKeyMaterial && config.encryptionKey && config.apiSecretToken && config.encryptionKey !== config.apiSecretToken) {
      return decryptWithKey(iv, tag, ciphertext, deriveKey(config.apiSecretToken.trim()));
    }
    throw err;
  }
}
