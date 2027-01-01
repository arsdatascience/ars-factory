import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { config } from "../config.js";
import { getRuntimePqcKeys, PQC_ENVELOPE_PREFIX, pqcHybridDecrypt, pqcHybridEncrypt } from "./pqc-crypto.js";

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
  if (value.startsWith(PQC_ENVELOPE_PREFIX) && value.slice(PQC_ENVELOPE_PREFIX.length).split(":").length === 4) {
    return true;
  }
  return value.startsWith(VAULT_PREFIX) && value.split(":").length === 4;
}

/**
 * Encrypts a secret at rest:
 * - Upgrades automatically to post-quantum hybrid `v2pqc:` (`ML-KEM-768` + `HKDF-SHA256` + `AES-256-GCM`)
 *   when `FACTORY_PQC_KEM_PUBLIC_KEY_PEM` is configured (unless `overrideKeyMaterial` is explicitly passed for symmetric tests).
 * - Falls back seamlessly to authenticated `v1:` (`AES-256-GCM`) when PQC keys are absent.
 */
export function encryptSecret(plaintext: string, overrideKeyMaterial?: string): string {
  if (!plaintext) return "";
  if (isEncryptedSecret(plaintext)) return plaintext;

  if (!overrideKeyMaterial) {
    const pqcKeys = getRuntimePqcKeys();
    if (pqcKeys.kemPublicKeyPem) {
      return pqcHybridEncrypt(plaintext, pqcKeys.kemPublicKeyPem, "ars-factory-vault-v2");
    }
  }

  const key = resolveVaultKey(overrideKeyMaterial);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${VAULT_PREFIX}${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

/**
 * Decrypts a `v2pqc:` (`ML-KEM-768 + AES-256-GCM`) OR `v1:` (`AES-256-GCM`) secret.
 * Legacy plaintext values are returned as-is for zero-downtime migration; tampered payloads throw explicitly.
 */
export function decryptSecret(stored: string, overrideKeyMaterial?: string): string {
  if (!stored) return "";
  if (stored.startsWith(PQC_ENVELOPE_PREFIX)) {
    const pqcKeys = getRuntimePqcKeys();
    if (!pqcKeys.kemPrivateKeyPem) {
      throw new Error("Cannot decrypt v2pqc secret: FACTORY_PQC_KEM_PRIVATE_KEY_PEM is missing");
    }
    return pqcHybridDecrypt(stored, pqcKeys.kemPrivateKeyPem, "ars-factory-vault-v2").toString("utf8");
  }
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
