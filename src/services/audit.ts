import { pool } from "../db/index.js";
import { logger } from "../logger.js";

export interface OpsAuditEntry {
  id: number;
  createdAt: string;
  category: "security" | "ops";
  action: string;
  target: string;
  actorIp: string;
  confirmProvided: boolean;
  ok: boolean;
  statusCode: number;
  durationMs: number;
  params: Record<string, unknown>;
  outputExcerpt: string;
}

export async function recordOpsAudit(entry: {
  category: "security" | "ops";
  action: string;
  target: string;
  actorIp: string;
  confirmProvided: boolean;
  ok: boolean;
  statusCode: number;
  durationMs: number;
  params?: Record<string, unknown>;
  outputExcerpt?: string;
}): Promise<void> {
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO ops_audit_log
       (category, action, target, actor_ip, confirm_provided, ok, status_code, duration_ms, params, output_excerpt)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)`,
      [
        entry.category,
        entry.action,
        entry.target,
        entry.actorIp,
        entry.confirmProvided,
        entry.ok,
        entry.statusCode,
        Math.max(0, Math.round(entry.durationMs)),
        JSON.stringify(entry.params ?? {}),
        (entry.outputExcerpt ?? "").slice(0, 4000)
      ]
    );
  } catch (err) {
    logger.warn({ err, action: entry.action }, "Failed to persist ops audit row");
  }
}

export async function listOpsAudit(limit = 40): Promise<OpsAuditEntry[]> {
  if (!pool) return [];
  const safeLimit = Math.min(Math.max(1, limit), 100);
  try {
    const { rows } = await pool.query<OpsAuditEntry>(
      `SELECT id::int,
              created_at AS "createdAt",
              category,
              action,
              target,
              actor_ip AS "actorIp",
              confirm_provided AS "confirmProvided",
              ok,
              status_code AS "statusCode",
              duration_ms AS "durationMs",
              params,
              output_excerpt AS "outputExcerpt"
       FROM ops_audit_log
       ORDER BY created_at DESC, id DESC
       LIMIT $1`,
      [safeLimit]
    );
    return rows;
  } catch (err) {
    logger.warn({ err }, "Failed to query ops audit log");
    return [];
  }
}
