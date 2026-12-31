import test from "node:test";
import assert from "node:assert/strict";
import { decryptSecret, encryptSecret, isEncryptedSecret } from "../dist/services/crypto-vault.js";
import { evaluateLeaseTransition, type LeaseStateEntry } from "../dist/services/leader-election.js";
import { normalizeCanonicalSystemSlug } from "../dist/services/observability.js";
import { SharedMemoryRateLimitStore } from "../dist/auth.js";

test("Etapa 0: AES-256-GCM crypto vault encrypts, decrypts, is idempotent, and detects tampering", () => {
  const key = "unit-test-master-vault-key-2026-gold-standard";
  const secret = "123456789:AAH_super_secret_telegram_bot_token";

  const encrypted = encryptSecret(secret, key);
  assert.ok(isEncryptedSecret(encrypted));
  assert.notEqual(encrypted, secret);
  assert.ok(!encrypted.includes("super_secret"));

  // Idempotent on already-encrypted payloads
  assert.equal(encryptSecret(encrypted, key), encrypted);

  // Round-trip decryption
  assert.equal(decryptSecret(encrypted, key), secret);

  // Legacy plaintext compatibility during zero-downtime migration
  assert.equal(decryptSecret("legacy-plain-token", key), "legacy-plain-token");
  assert.equal(encryptSecret("", key), "");
  assert.equal(decryptSecret("", key), "");

  // Tampering with ciphertext or wrong key must fail authentication tag check
  assert.throws(() => decryptSecret(encrypted, "wrong-key"));
  const parts = encrypted.split(":");
  const flipped = parts[3].slice(0, -1) + (parts[3].endsWith("A") ? "B" : "A");
  assert.throws(() => decryptSecret(`${parts[0]}:${parts[1]}:${parts[2]}:${flipped}`, key));
});

test("Etapa 0: Canonical system slug normalizer maps aliases and unknown host slugs safely", () => {
  assert.equal(normalizeCanonicalSystemSlug("contdigital"), "contdigital");
  assert.equal(normalizeCanonicalSystemSlug("sistema-insight"), "sistema-insight");
  assert.equal(normalizeCanonicalSystemSlug("host"), "coolify-core");
  assert.equal(normalizeCanonicalSystemSlug("legalpro"), "legalpro-360");
  assert.equal(normalizeCanonicalSystemSlug("insight-clinico"), "sistema-insight");
  assert.equal(normalizeCanonicalSystemSlug("observability"), "ars-factory");
  assert.equal(normalizeCanonicalSystemSlug("unknown-random-slug"), "coolify-core");
  assert.equal(normalizeCanonicalSystemSlug(""), "coolify-core");
});

test("Etapa 0: Distributed leader lease guarantees single active scheduler and increments fencing token", () => {
  const store = new Map<string, LeaseStateEntry>();
  const t0 = 1_000_000;

  // Replica A acquires initial lease
  const r1 = evaluateLeaseTransition(store, "unified-scheduler", "replica-A", t0, 300_000);
  assert.deepEqual(r1, { acquired: true, fencingToken: 1 });

  // Replica B cannot acquire while lease is active
  const r2 = evaluateLeaseTransition(store, "unified-scheduler", "replica-B", t0 + 50_000, 300_000);
  assert.equal(r2.acquired, false);

  // Replica A renews lease seamlessly keeping fencingToken = 1
  const r3 = evaluateLeaseTransition(store, "unified-scheduler", "replica-A", t0 + 250_000, 300_000);
  assert.deepEqual(r3, { acquired: true, fencingToken: 1 });

  // After Replica A's renewed lease expires, Replica B takes over with fencingToken = 2
  const r4 = evaluateLeaseTransition(store, "unified-scheduler", "replica-B", t0 + 560_000, 300_000);
  assert.deepEqual(r4, { acquired: true, fencingToken: 2 });
});

test("Etapa 0: Distributed auth rate-limit store aggregates failures across horizontal replicas", () => {
  const shared = new SharedMemoryRateLimitStore(5, 60_000);
  const t0 = 2_000_000;
  const ip = "203.0.113.42";

  // 3 failures routed to Replica 1 + 2 failures routed to Replica 2 reach limit = 5
  for (let i = 0; i < 3; i++) shared.recordFailure(ip, t0 + i * 100);
  assert.equal(shared.isLimited(ip, t0 + 500), false);
  for (let i = 0; i < 2; i++) shared.recordFailure(ip, t0 + 600 + i * 100);
  assert.equal(shared.isLimited(ip, t0 + 1000), true);

  // Window expiry clears lockout
  assert.equal(shared.isLimited(ip, t0 + 61_000), false);

  // Explicit clear resets counter immediately
  for (let i = 0; i < 5; i++) shared.recordFailure(ip, t0 + 70_000);
  assert.equal(shared.isLimited(ip, t0 + 70_100), true);
  shared.clear(ip);
  assert.equal(shared.isLimited(ip, t0 + 70_200), false);
});
