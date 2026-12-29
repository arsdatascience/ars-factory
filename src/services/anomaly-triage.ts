import { createHash } from "node:crypto";
import { pool } from "../db/index.js";
import { callOpsAgent } from "./ops.js";

export type AnomalyTriageStatus = "open" | "confirmed" | "auto_corrected" | "false_positive" | "suppressed";

export interface RawAlertItem {
  severity: "critical" | "warn" | "info";
  source: string;
  title: string;
  detail: string;
}

export interface TriagedAlertItem extends RawAlertItem {
  fingerprint: string;
  triageStatus: AnomalyTriageStatus;
  verificationNote: string;
  verifiedAt: string;
}

export interface AnomalyTriageRecord {
  id: number;
  fingerprint: string;
  source: string;
  severity: string;
  title: string;
  detail: string;
  status: AnomalyTriageStatus;
  verificationNote: string;
  firstSeenAt: string;
  lastSeenAt: string;
  verifiedAt: string;
  resolvedAt: string | null;
}

interface HostVerifyCache {
  at: number;
  listening: Array<{ proto: string; port: number; addr: string; loopbackOnly: boolean }>;
  ufwAllowedAnywhere: string[];
}

let hostVerifyCache: HostVerifyCache | null = null;

async function getHostVerifySnapshot(): Promise<HostVerifyCache | null> {
  if (hostVerifyCache && Date.now() - hostVerifyCache.at < 20_000) {
    return hostVerifyCache;
  }
  const res = await callOpsAgent<{
    available?: boolean;
    listening?: Array<{ proto: string; port: number; addr: string; loopbackOnly: boolean }>;
    ufwAllowedAnywhere?: string[];
  }>("/v1/ops/anomaly-verify", { timeoutMs: 4000 });
  if (!res.available || !res.data) return null;
  hostVerifyCache = {
    at: Date.now(),
    listening: res.data.listening || [],
    ufwAllowedAnywhere: res.data.ufwAllowedAnywhere || []
  };
  return hostVerifyCache;
}

export function alertFingerprint(a: RawAlertItem): string {
  return createHash("sha256").update(`${a.source}|${a.title}|${a.detail}`).digest("hex").slice(0, 32);
}

export function evaluatePortAnomaly(
  detail: string,
  snapshot: HostVerifyCache | null
): { status: AnomalyTriageStatus; note: string } | null {
  const m = detail.match(/\b(tcp|udp)\/(\d{1,5})\b/i);
  if (!m || !snapshot) return null;
  const proto = m[1].toLowerCase();
  const port = Number(m[2]);
  const matches = snapshot.listening.filter((x) => x.port === port && x.proto.startsWith(proto));
  if (!matches.length) {
    return {
      status: "auto_corrected",
      note: `Verificação automática (ss): porta ${proto}/${port} já está fechada no host.`
    };
  }
  if (matches.every((x) => x.loopbackOnly)) {
    return {
      status: "false_positive",
      note: `Verificação automática (ss): porta ${proto}/${port} escuta apenas em loopback (127.0.0.1).`
    };
  }
  if (!snapshot.ufwAllowedAnywhere.includes(`${proto}/${port}`)) {
    return {
      status: "false_positive",
      note: `Verificação automática (UFW): porta ${proto}/${port} está bloqueada para acesso externo.`
    };
  }
  return {
    status: "confirmed",
    note: `Verificação automática: porta ${proto}/${port} está aberta e liberada no UFW.`
  };
}

export async function autoTriageAlerts(rawAlerts: RawAlertItem[]): Promise<{
  activeAlerts: TriagedAlertItem[];
  triageRecords: AnomalyTriageRecord[];
}> {
  const hasPortAlert = rawAlerts.some((a) => a.source === "soc" && /\b(tcp|udp)\/\d+\b/i.test(a.detail));
  const snapshot = hasPortAlert ? await getHostVerifySnapshot() : null;

  const triaged: TriagedAlertItem[] = [];
  const activeFingerprints = new Set<string>();

  for (const a of rawAlerts) {
    const fp = alertFingerprint(a);
    activeFingerprints.add(fp);
    let status: AnomalyTriageStatus = "open";
    let note = "";

    if (a.source === "soc" && (a.title.toLowerCase().includes("porta") || /\b(tcp|udp)\/\d+\b/i.test(a.detail))) {
      const check = evaluatePortAnomaly(a.detail, snapshot);
      if (check) {
        status = check.status;
        note = check.note;
      }
    }

    if (pool) {
      const existing = await pool.query(`SELECT status, verification_note FROM anomaly_triage_records WHERE fingerprint = $1`, [fp]);
      const prevStatus = existing.rowCount ? (existing.rows[0].status as AnomalyTriageStatus) : null;
      if (prevStatus === "suppressed" || (prevStatus === "false_positive" && status === "open")) {
        status = prevStatus;
        note = String(existing.rows[0].verification_note || note);
      } else {
        const resolvedSql = status === "auto_corrected" || status === "false_positive" || status === "suppressed" ? "NOW()" : "NULL";
        await pool.query(
          `INSERT INTO anomaly_triage_records (fingerprint, source, severity, title, detail, status, verification_note, verified_at, resolved_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), ${resolvedSql})
           ON CONFLICT (fingerprint) DO UPDATE SET
             last_seen_at = NOW(),
             status = EXCLUDED.status,
             verification_note = CASE WHEN EXCLUDED.verification_note <> '' THEN EXCLUDED.verification_note ELSE anomaly_triage_records.verification_note END,
             verified_at = NOW(),
             resolved_at = ${resolvedSql}`,
          [fp, a.source, a.severity, a.title.slice(0, 220), a.detail, status, note]
        );
      }
    }

    triaged.push({
      ...a,
      fingerprint: fp,
      triageStatus: status,
      verificationNote: note,
      verifiedAt: new Date().toISOString()
    });
  }

  // Mark previously open alerts that are no longer emitted as auto_corrected
  if (pool) {
    const openRows = await pool.query(`SELECT id, fingerprint FROM anomaly_triage_records WHERE status IN ('open', 'confirmed')`);
    for (const r of openRows.rows) {
      if (!activeFingerprints.has(String(r.fingerprint))) {
        await pool.query(
          `UPDATE anomaly_triage_records
           SET status = 'auto_corrected',
               verification_note = 'Condição normalizada automaticamente na coleta atual.',
               verified_at = NOW(),
               resolved_at = NOW()
           WHERE id = $1`,
          [r.id]
        );
      }
    }
  }

  const activeAlerts = triaged.filter((a) => a.triageStatus === "open" || a.triageStatus === "confirmed");
  const triageRecords = await listAnomalyTriageRecords(40);
  return { activeAlerts, triageRecords };
}

export async function listAnomalyTriageRecords(limit = 40): Promise<AnomalyTriageRecord[]> {
  if (!pool) return [];
  const res = await pool.query(
    `SELECT * FROM anomaly_triage_records ORDER BY verified_at DESC LIMIT $1`,
    [Math.min(100, Math.max(1, limit))]
  );
  return res.rows.map((r: Record<string, unknown>) => ({
    id: Number(r.id),
    fingerprint: String(r.fingerprint),
    source: String(r.source),
    severity: String(r.severity),
    title: String(r.title),
    detail: String(r.detail || ""),
    status: r.status as AnomalyTriageStatus,
    verificationNote: String(r.verification_note || ""),
    firstSeenAt: new Date(String(r.first_seen_at)).toISOString(),
    lastSeenAt: new Date(String(r.last_seen_at)).toISOString(),
    verifiedAt: new Date(String(r.verified_at)).toISOString(),
    resolvedAt: r.resolved_at ? new Date(String(r.resolved_at)).toISOString() : null
  }));
}

export async function updateAnomalyTriageStatus(id: number, status: AnomalyTriageStatus, note: string): Promise<boolean> {
  if (!pool) return false;
  const isResolved = status === "auto_corrected" || status === "false_positive" || status === "suppressed";
  const res = await pool.query(
    `UPDATE anomaly_triage_records
     SET status = $2,
         verification_note = COALESCE(NULLIF($3, ''), verification_note),
         verified_at = NOW(),
         resolved_at = ${isResolved ? "NOW()" : "NULL"}
     WHERE id = $1`,
    [id, status, note.slice(0, 300)]
  );
  return (res.rowCount || 0) > 0;
}
