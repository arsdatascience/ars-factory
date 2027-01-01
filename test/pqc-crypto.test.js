import assert from "node:assert/strict";
import test from "node:test";

process.env.API_SECRET_TOKEN ||= "synthetic-operator-token-for-pqc-tests-123456";
process.env.FACTORY_DEMO_MODE ||= "true";
process.env.LOG_LEVEL ||= "silent";

test("PQC (NIST FIPS 203/204): ML-KEM-768 hybrid encryption, tamper rejection, ML-DSA-65 signing & TLS curve", async () => {
  const {
    configurePqcTlsDefaults,
    generateMlDsa65KeyPairPem,
    generateMlKem768KeyPairPem,
    getPqcCapabilities,
    pqcHybridDecrypt,
    pqcHybridEncrypt,
    pqcSignMlDsa65,
    pqcVerifyMlDsa65
  } = await import("../dist/services/pqc-crypto.js");
  const { app } = await import("../dist/app.js");

  const tlsRes = configurePqcTlsDefaults();
  const caps = getPqcCapabilities();
  assert.equal(caps.mlKem768Supported, true, `Expected ML-KEM-768 support on ${caps.nodeVersion} / OpenSSL ${caps.opensslVersion}`);
  assert.equal(caps.mlDsa65Supported, true, `Expected ML-DSA-65 support on ${caps.nodeVersion} / OpenSSL ${caps.opensslVersion}`);
  assert.equal(tlsRes.applied, true);
  assert.ok(caps.tlsDefaultCurve.includes("X25519MLKEM768"));

  // 1. ML-KEM-768 + HKDF-SHA256 + AES-256-GCM round-trip & tamper detection
  const kem = generateMlKem768KeyPairPem();
  const secretPayload = JSON.stringify({ tenantDek: "synthetic-dek-xyz", coldBucket: "ars-factory-cold-archive" });
  const env = pqcHybridEncrypt(secretPayload, kem.publicKeyPem, "tenant-dek-v2");
  assert.ok(env.startsWith("v2pqc:"));
  assert.equal(pqcHybridDecrypt(env, kem.privateKeyPem, "tenant-dek-v2").toString("utf8"), secretPayload);

  // Wrong AAD context fails authentication
  assert.throws(() => pqcHybridDecrypt(env, kem.privateKeyPem, "wrong-context"));

  // Tampered ciphertext fails authentication
  const tampered = env.slice(0, -2) + (env.endsWith("AA") ? "BB" : "AA");
  assert.throws(() => pqcHybridDecrypt(tampered, kem.privateKeyPem, "tenant-dek-v2"));

  // 2. ML-DSA-65 post-quantum digital signature & tamper detection
  const dsa = generateMlDsa65KeyPairPem();
  const manifest = "tenants/00000000-0000-4000-a000-000000000001/cold-archive/ars-factory/sha256:abc123";
  const sig = pqcSignMlDsa65(manifest, dsa.privateKeyPem);
  assert.equal(pqcVerifyMlDsa65(manifest, sig, dsa.publicKeyPem), true);
  assert.equal(pqcVerifyMlDsa65(manifest + ":tampered", sig, dsa.publicKeyPem), false);

  // 3. Authenticated capabilities endpoint returns PQC details without leaking key material
  const resp = await app.request("/api/v1/p1/pqc/capabilities", {
    headers: { Authorization: `Bearer ${process.env.API_SECRET_TOKEN}` }
  });
  assert.equal(resp.status, 200);
  const json = await resp.json();
  assert.equal(json.mlKem768Supported, true);
  assert.equal(json.mlDsa65Supported, true);
  assert.ok(json.algorithms.tlsKeyExchange.includes("X25519MLKEM768"));
});
