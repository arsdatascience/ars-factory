import crypto from "node:crypto";
import tls from "node:tls";

export const PQC_ENVELOPE_PREFIX = "v2pqc:";
export const PQC_TLS_GROUPS = "X25519MLKEM768:X25519:P-256:P-384";

export interface PqcCapabilities {
  nodeVersion: string;
  opensslVersion: string;
  mlKem768Supported: boolean;
  mlDsa65Supported: boolean;
  kemKeysConfigured: boolean;
  dsaKeysConfigured: boolean;
  pqcKeyId: string | null;
  tlsDefaultCurve: string;
  pqcTlsPreferred: boolean;
  algorithms: {
    keyEncapsulation: "ML-KEM-768 (NIST FIPS 203)" | "unavailable";
    symmetricCipher: "AES-256-GCM";
    kdf: "HKDF-SHA256";
    digitalSignature: "ML-DSA-65 (NIST FIPS 204)" | "unavailable";
    tlsKeyExchange: "X25519MLKEM768 (TLS 1.3)" | "classic";
  };
}

export interface RuntimePqcKeys {
  kemPublicKeyPem: string;
  kemPrivateKeyPem: string;
  dsaPublicKeyPem: string;
  dsaPrivateKeyPem: string;
  keyId: string | null;
}

function decodePemEnv(raw: string | undefined): string {
  const clean = (raw || "").trim();
  if (!clean) return "";
  if (clean.includes("-----BEGIN ")) return clean.replace(/\\n/g, "\n");
  try {
    const decoded = Buffer.from(clean, "base64").toString("utf8");
    return decoded.includes("-----BEGIN ") ? decoded : "";
  } catch {
    return "";
  }
}

export function getRuntimePqcKeys(): RuntimePqcKeys {
  const kemPublicKeyPem = decodePemEnv(process.env.FACTORY_PQC_KEM_PUBLIC_KEY_PEM);
  const kemPrivateKeyPem = decodePemEnv(process.env.FACTORY_PQC_KEM_PRIVATE_KEY_PEM);
  const dsaPublicKeyPem = decodePemEnv(process.env.FACTORY_PQC_DSA_PUBLIC_KEY_PEM);
  const dsaPrivateKeyPem = decodePemEnv(process.env.FACTORY_PQC_DSA_PRIVATE_KEY_PEM);
  const fpSource = dsaPublicKeyPem || kemPublicKeyPem;
  const keyId = fpSource
    ? `pqc-${crypto.createHash("sha256").update(fpSource, "utf8").digest("hex").slice(0, 12)}`
    : null;
  return { kemPublicKeyPem, kemPrivateKeyPem, dsaPublicKeyPem, dsaPrivateKeyPem, keyId };
}

let cachedSupport: { mlKem768: boolean; mlDsa65: boolean } | null = null;

function probeSupport(): { mlKem768: boolean; mlDsa65: boolean } {
  if (cachedSupport) return cachedSupport;
  let mlKem768 = false;
  let mlDsa65 = false;
  try {
    const fn = (crypto as unknown as { encapsulate?: unknown; decapsulate?: unknown });
    if (typeof fn.encapsulate === "function" && typeof fn.decapsulate === "function") {
      crypto.generateKeyPairSync("ml-kem-768" as never);
      mlKem768 = true;
    }
  } catch {
    mlKem768 = false;
  }
  try {
    crypto.generateKeyPairSync("ml-dsa-65" as never);
    mlDsa65 = true;
  } catch {
    mlDsa65 = false;
  }
  cachedSupport = { mlKem768, mlDsa65 };
  return cachedSupport;
}

/**
 * Configures Node.js TLS 1.3 default key exchange to prefer hybrid post-quantum `X25519MLKEM768`
 * for all outbound connections (Cloudflare R2, webhooks, LLMs, APIs) when supported by OpenSSL >= 3.5.
 */
export function configurePqcTlsDefaults(): { applied: boolean; curve: string } {
  const sup = probeSupport();
  if (sup.mlKem768) {
    try {
      (tls as unknown as { DEFAULT_ECDH_CURVE: string }).DEFAULT_ECDH_CURVE = PQC_TLS_GROUPS;
      return { applied: true, curve: PQC_TLS_GROUPS };
    } catch {
      return { applied: false, curve: String((tls as unknown as { DEFAULT_ECDH_CURVE?: string }).DEFAULT_ECDH_CURVE || "auto") };
    }
  }
  return { applied: false, curve: String((tls as unknown as { DEFAULT_ECDH_CURVE?: string }).DEFAULT_ECDH_CURVE || "auto") };
}

export function getPqcCapabilities(): PqcCapabilities {
  const sup = probeSupport();
  const keys = getRuntimePqcKeys();
  const tlsDefaultCurve = String((tls as unknown as { DEFAULT_ECDH_CURVE?: string }).DEFAULT_ECDH_CURVE || "auto");
  return {
    nodeVersion: process.version,
    opensslVersion: process.versions.openssl || "unknown",
    mlKem768Supported: sup.mlKem768,
    mlDsa65Supported: sup.mlDsa65,
    kemKeysConfigured: Boolean(keys.kemPublicKeyPem && keys.kemPrivateKeyPem),
    dsaKeysConfigured: Boolean(keys.dsaPublicKeyPem && keys.dsaPrivateKeyPem),
    pqcKeyId: keys.keyId,
    tlsDefaultCurve,
    pqcTlsPreferred: tlsDefaultCurve.includes("X25519MLKEM768") || sup.mlKem768,
    algorithms: {
      keyEncapsulation: sup.mlKem768 ? "ML-KEM-768 (NIST FIPS 203)" : "unavailable",
      symmetricCipher: "AES-256-GCM",
      kdf: "HKDF-SHA256",
      digitalSignature: sup.mlDsa65 ? "ML-DSA-65 (NIST FIPS 204)" : "unavailable",
      tlsKeyExchange: sup.mlKem768 ? "X25519MLKEM768 (TLS 1.3)" : "classic"
    }
  };
}

export function generateMlKem768KeyPairPem(): { publicKeyPem: string; privateKeyPem: string } {
  const pair = crypto.generateKeyPairSync("ml-kem-768" as never) as unknown as {
    publicKey: crypto.KeyObject;
    privateKey: crypto.KeyObject;
  };
  return {
    publicKeyPem: pair.publicKey.export({ type: "spki", format: "pem" }).toString(),
    privateKeyPem: pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString()
  };
}

export function generateMlDsa65KeyPairPem(): { publicKeyPem: string; privateKeyPem: string } {
  const pair = crypto.generateKeyPairSync("ml-dsa-65" as never) as unknown as {
    publicKey: crypto.KeyObject;
    privateKey: crypto.KeyObject;
  };
  return {
    publicKeyPem: pair.publicKey.export({ type: "spki", format: "pem" }).toString(),
    privateKeyPem: pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString()
  };
}

function deriveAesKeyFromKemSharedSecret(sharedKey: Buffer, infoLabel: string): Buffer {
  const derived = crypto.hkdfSync(
    "sha256",
    sharedKey,
    Buffer.from("ars-factory-pqc-salt-v2", "utf8"),
    Buffer.from(infoLabel, "utf8"),
    32
  );
  return Buffer.from(derived);
}

/**
 * Post-quantum hybrid encryption at rest (`v2pqc:<kemCiphertext>:<iv>:<tag>:<ciphertext>`):
 * Uses NIST FIPS 203 `ML-KEM-768` + `HKDF-SHA256` + `AES-256-GCM` (quantum-resistant key encapsulation + AEAD).
 */
export function pqcHybridEncrypt(plaintext: string | Buffer, recipientPublicKeyPem: string, aadContext = "ars-factory-v2"): string {
  const pubKey = crypto.createPublicKey(recipientPublicKeyPem);
  const encapFn = (crypto as unknown as {
    encapsulate: (key: crypto.KeyObject) => { sharedKey: Buffer; ciphertext: Buffer };
  }).encapsulate;
  const { sharedKey, ciphertext: kemCt } = encapFn(pubKey);
  const aesKey = deriveAesKeyFromKemSharedSecret(sharedKey, aadContext);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", aesKey, iv, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(aadContext, "utf8"));
  const ptBuf = Buffer.isBuffer(plaintext) ? plaintext : Buffer.from(plaintext, "utf8");
  const encrypted = Buffer.concat([cipher.update(ptBuf), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${PQC_ENVELOPE_PREFIX}${kemCt.toString("base64url")}:${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function pqcHybridDecrypt(envelope: string, recipientPrivateKeyPem: string, aadContext = "ars-factory-v2"): Buffer {
  if (!envelope.startsWith(PQC_ENVELOPE_PREFIX)) {
    throw new Error("Invalid PQC hybrid envelope prefix");
  }
  const parts = envelope.slice(PQC_ENVELOPE_PREFIX.length).split(":");
  if (parts.length !== 4) {
    throw new Error("Invalid PQC hybrid envelope structure");
  }
  const [kemCtB64, ivB64, tagB64, ctB64] = parts;
  const kemCt = Buffer.from(kemCtB64, "base64url");
  const iv = Buffer.from(ivB64, "base64url");
  const tag = Buffer.from(tagB64, "base64url");
  const ct = Buffer.from(ctB64, "base64url");
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error("Invalid AES-256-GCM IV or authentication tag length in PQC envelope");
  }

  const privKey = crypto.createPrivateKey(recipientPrivateKeyPem);
  const decapFn = (crypto as unknown as {
    decapsulate: (key: crypto.KeyObject, ct: Buffer) => Buffer;
  }).decapsulate;
  const sharedKey = decapFn(privKey, kemCt);
  const aesKey = deriveAesKeyFromKemSharedSecret(sharedKey, aadContext);

  const decipher = crypto.createDecipheriv("aes-256-gcm", aesKey, iv, { authTagLength: 16 });
  decipher.setAAD(Buffer.from(aadContext, "utf8"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]);
}

/**
 * Post-quantum digital signature using NIST FIPS 204 `ML-DSA-65` for immutable manifests, audit proofs & commands.
 */
export function pqcSignMlDsa65(data: string | Buffer, privateKeyPem: string): string {
  const privKey = crypto.createPrivateKey(privateKeyPem);
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data, "utf8");
  return crypto.sign(null, buf, privKey).toString("base64url");
}

export function pqcVerifyMlDsa65(data: string | Buffer, signatureB64Url: string, publicKeyPem: string): boolean {
  try {
    const pubKey = crypto.createPublicKey(publicKeyPem);
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data, "utf8");
    const sig = Buffer.from(signatureB64Url, "base64url");
    return crypto.verify(null, buf, pubKey, sig);
  } catch {
    return false;
  }
}
