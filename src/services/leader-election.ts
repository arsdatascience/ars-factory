import { randomBytes } from "node:crypto";
import { hostname } from "node:os";
import { pool } from "../db/index.js";

export const INSTANCE_HOLDER_ID = `${hostname().slice(0, 48)}:${process.pid}:${randomBytes(4).toString("hex")}`;

export interface LeaseStateEntry {
  holderId: string;
  leaseUntilMs: number;
  fencingToken: number;
}

/**
 * Pure deterministic lease Transition evaluator (used for fast unit verification of multi-replica contention
 * and mirrored identically by the atomic PostgreSQL UPSERT in `tryAcquireLeaderLease`).
 */
export function evaluateLeaseTransition(
  store: Map<string, LeaseStateEntry>,
  jobKey: string,
  holderId: string,
  nowMs: number,
  ttlMs: number
): { acquired: boolean; fencingToken: number } {
  const safeTtl = Math.max(1000, Math.floor(ttlMs));
  const current = store.get(jobKey);
  if (!current) {
    store.set(jobKey, { holderId, leaseUntilMs: nowMs + safeTtl, fencingToken: 1 });
    return { acquired: true, fencingToken: 1 };
  }
  if (current.holderId === holderId) {
    current.leaseUntilMs = nowMs + safeTtl;
    return { acquired: true, fencingToken: current.fencingToken };
  }
  if (current.leaseUntilMs <= nowMs) {
    const nextToken = current.fencingToken + 1;
    store.set(jobKey, { holderId, leaseUntilMs: nowMs + safeTtl, fencingToken: nextToken });
    return { acquired: true, fencingToken: nextToken };
  }
  return { acquired: false, fencingToken: current.fencingToken };
}

/**
 * Acquires or renews a distributed leader lease in PostgreSQL using a single atomic transaction-safe UPSERT.
 * 100% compatible with PgBouncer in transaction pooling mode (zero session-level state or locks).
 */
export async function tryAcquireLeaderLease(
  jobKey: string,
  ttlMs: number,
  holderId: string = INSTANCE_HOLDER_ID
): Promise<{ acquired: boolean; fencingToken: number }> {
  if (!pool) return { acquired: true, fencingToken: 1 };
  const safeTtl = Math.max(1000, Math.floor(ttlMs));
  try {
    const res = await pool.query<{ fencing_token: string }>(
      `INSERT INTO scheduler_leader_leases (job_key, holder_id, lease_until, fencing_token, updated_at)
       VALUES ($1, $2, NOW() + ($3::bigint * INTERVAL '1 millisecond'), 1, NOW())
       ON CONFLICT (job_key) DO UPDATE SET
         holder_id = EXCLUDED.holder_id,
         lease_until = EXCLUDED.lease_until,
         fencing_token = CASE
           WHEN scheduler_leader_leases.holder_id = EXCLUDED.holder_id THEN scheduler_leader_leases.fencing_token
           ELSE scheduler_leader_leases.fencing_token + 1
         END,
         updated_at = NOW()
       WHERE scheduler_leader_leases.lease_until <= NOW()
          OR scheduler_leader_leases.holder_id = EXCLUDED.holder_id
       RETURNING fencing_token`,
      [jobKey, holderId, safeTtl]
    );
    if (!res.rowCount) {
      return { acquired: false, fencingToken: 0 };
    }
    return { acquired: true, fencingToken: Number(res.rows[0].fencing_token) };
  } catch {
    // Before migration 023 is applied or during momentary DB hiccup, fail-safe without crashing worker loop
    return { acquired: false, fencingToken: 0 };
  }
}

export async function releaseLeaderLeases(holderId: string = INSTANCE_HOLDER_ID): Promise<void> {
  if (!pool) return;
  try {
    await pool.query(
      `UPDATE scheduler_leader_leases SET lease_until = NOW() - INTERVAL '1 second', updated_at = NOW() WHERE holder_id = $1`,
      [holderId]
    );
  } catch {
    // Ignore shutdown cleanup errors when pool is closing
  }
}
