import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { pool } from "../db/index.js";
import { decryptSecret, encryptSecret } from "./crypto-vault.js";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

export function base32Decode(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/=+$/g, "").replace(/[\s-]/g, "");
  if (!cleaned || !/^[A-Z2-7]+$/.test(cleaned)) {
    throw new Error("Invalid Base32 TOTP secret");
  }
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error("Invalid Base32 character");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(byteLength = 20): string {
  return base32Encode(randomBytes(Math.max(16, Math.min(32, byteLength))));
}

/**
 * RFC 6238 / RFC 4226 6-digit HMAC-SHA1 TOTP computation.
 */
export function computeTotpCode(secretBase32: string, timestampMs = Date.now(), stepSeconds = 30): string {
  const key = base32Decode(secretBase32);
  const counter = Math.floor(timestampMs / 1000 / stepSeconds);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac("sha1", key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, "0");
}

export function verifyTotpCode(
  secretBase32: string,
  candidateCode: string,
  timestampMs = Date.now(),
  windowSteps = 1,
  stepSeconds = 30
): boolean {
  const normalized = String(candidateCode || "").trim().replace(/\s+/g, "");
  if (!/^\d{6}$/.test(normalized)) return false;
  let secretValid = true;
  try {
    base32Decode(secretBase32);
  } catch {
    secretValid = false;
  }
  if (!secretValid) return false;

  const candidateBuf = Buffer.from(normalized, "utf8");
  let matched = false;
  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const expected = computeTotpCode(secretBase32, timestampMs + delta * stepSeconds * 1000, stepSeconds);
    const expectedBuf = Buffer.from(expected, "utf8");
    if (expectedBuf.length === candidateBuf.length && timingSafeEqual(expectedBuf, candidateBuf)) {
      matched = true;
    }
  }
  return matched;
}

export function buildOtpAuthUri(opts: { secretBase32: string; email: string; issuer?: string }): string {
  const issuer = (opts.issuer || "Ars Observabilidade 360").trim();
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(opts.email.trim().toLowerCase())}`;
  const params = new URLSearchParams({
    secret: opts.secretBase32.replace(/\s+/g, "").toUpperCase(),
    issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30"
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

export function hashRecoveryCode(rawCode: string): string {
  const normalized = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return createHash("sha256").update(`ars-mfa-recovery-v1:${normalized}`, "utf8").digest("hex");
}

export function generateRecoveryCodes(count = 8): { rawCodes: string[]; sha256Hashes: string[] } {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const rawCodes: string[] = [];
  const sha256Hashes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = randomBytes(8);
    let chars = "";
    for (let j = 0; j < 8; j++) {
      chars += alphabet[bytes[j] % alphabet.length];
    }
    const formatted = `${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
    rawCodes.push(formatted);
    sha256Hashes.push(hashRecoveryCode(formatted));
  }
  return { rawCodes, sha256Hashes };
}

export function consumeRecoveryCode(
  storedHashes: string[],
  candidateCode: string
): { matched: boolean; remainingHashes: string[] } {
  const cleaned = String(candidateCode || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (cleaned.length < 8) return { matched: false, remainingHashes: storedHashes };
  const candidateHash = Buffer.from(hashRecoveryCode(cleaned), "utf8");
  let matched = false;
  const remainingHashes: string[] = [];
  for (const h of storedHashes) {
    const hBuf = Buffer.from(String(h), "utf8");
    if (!matched && hBuf.length === candidateHash.length && timingSafeEqual(hBuf, candidateHash)) {
      matched = true;
    } else {
      remainingHashes.push(h);
    }
  }
  return { matched, remainingHashes };
}

export function prepareMfaEnrollmentBundle(email: string): {
  secretBase32: string;
  otpauthUri: string;
} {
  const secretBase32 = generateTotpSecret(20);
  return {
    secretBase32,
    otpauthUri: buildOtpAuthUri({ secretBase32, email })
  };
}

export async function confirmAndEnableUserMfa(
  userId: number,
  secretBase32: string,
  totpCode: string
): Promise<{ enabled: boolean; recoveryCodes: string[] }> {
  if (!pool) throw new Error("Database unavailable");
  if (!verifyTotpCode(secretBase32, totpCode)) {
    throw new Error("Código TOTP inválido. Verifique o horário do autenticador.");
  }
  const encryptedSecret = encryptSecret(secretBase32.trim().toUpperCase());
  const { rawCodes, sha256Hashes } = generateRecoveryCodes(8);
  await pool.query(
    `UPDATE team_users
     SET mfa_enabled = TRUE,
         mfa_totp_secret_enc = $2,
         mfa_recovery_hashes = $3::jsonb,
         updated_at = NOW()
     WHERE id = $1`,
    [userId, encryptedSecret, JSON.stringify(sha256Hashes)]
  );
  return { enabled: true, recoveryCodes: rawCodes };
}

export async function disableUserMfa(userId: number): Promise<void> {
  if (!pool) throw new Error("Database unavailable");
  await pool.query(
    `UPDATE team_users
     SET mfa_enabled = FALSE,
         mfa_totp_secret_enc = '',
         mfa_recovery_hashes = '[]'::jsonb,
         updated_at = NOW()
     WHERE id = $1`,
    [userId]
  );
}

export async function verifyUserMfaChallenge(userId: number, codeOrRecovery: string): Promise<boolean> {
  if (!pool) return false;
  const res = await pool.query<{
    mfa_enabled: boolean;
    mfa_totp_secret_enc: string;
    mfa_recovery_hashes: string[];
  }>(
    `SELECT mfa_enabled, mfa_totp_secret_enc, mfa_recovery_hashes
     FROM team_users WHERE id = $1 AND status = 'active' LIMIT 1`,
    [userId]
  );
  const row = res.rows[0];
  if (!row || !row.mfa_enabled || !row.mfa_totp_secret_enc) return true;

  const secretBase32 = decryptSecret(row.mfa_totp_secret_enc);
  if (verifyTotpCode(secretBase32, codeOrRecovery)) {
    return true;
  }

  const hashes = Array.isArray(row.mfa_recovery_hashes) ? row.mfa_recovery_hashes.map(String) : [];
  const consumed = consumeRecoveryCode(hashes, codeOrRecovery);
  if (consumed.matched) {
    await pool.query(
      `UPDATE team_users SET mfa_recovery_hashes = $2::jsonb, updated_at = NOW() WHERE id = $1`,
      [userId, JSON.stringify(consumed.remainingHashes)]
    );
    return true;
  }
  return false;
}
