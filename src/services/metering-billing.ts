import { createHmac, timingSafeEqual } from "node:crypto";
import { FOUNDER_TENANT_ID, pool } from "../db/index.js";

export interface TenantQuotaSnapshot {
  tenantId: string;
  planTier: string;
  displayName: string;
  subscriptionStatus: string;
  stripeConfigured: boolean;
  limits: {
    maxHosts: number;
    maxContainers: number;
    maxIngestBytesMonth: number;
    maxGraphNodes: number;
    maxVectorEmbeddings: number;
    maxLlmTokensMonth: number;
    retentionHotDays: number;
    retentionR2Days: number;
  };
  usageMonth: {
    ingestedBytes: number;
    rumEventsCount: number;
    llmTokensConsumed: number;
    graphNodes: number;
    vectorEmbeddings: number;
  };
  utilizationPercent: {
    ingestBytes: number;
    graphNodes: number;
    vectorEmbeddings: number;
    llmTokens: number;
  };
}

/**
 * Verifies Stripe webhook HMAC-SHA256 signature (`t=<ts>,v1=<sig>`) with constant-time compare and 5-minute replay guard.
 */
export function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  webhookSecret: string,
  nowUnixSeconds = Math.floor(Date.now() / 1000)
): boolean {
  if (!webhookSecret || !signatureHeader) return false;
  const parts = signatureHeader.split(",").map((p) => p.trim());
  let timestamp = "";
  const signatures: string[] = [];
  for (const part of parts) {
    const [k, v] = part.split("=", 2);
    if (k === "t" && v) timestamp = v;
    if (k === "v1" && v) signatures.push(v);
  }
  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(nowUnixSeconds - tsNum) > 300 || signatures.length === 0) {
    return false;
  }
  const signedPayload = `${timestamp}.${rawBody}`;
  const expectedHex = createHmac("sha256", webhookSecret).update(signedPayload, "utf8").digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "utf8");
  return signatures.some((sig) => {
    const actualBuf = Buffer.from(sig, "utf8");
    return actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf);
  });
}

function pct(used: number, max: number): number {
  if (!max || max <= 0) return 0;
  return Math.min(100, Number(((used / max) * 100).toFixed(2)));
}

export async function getTenantQuotaSnapshot(tenantId = FOUNDER_TENANT_ID): Promise<TenantQuotaSnapshot> {
  const stripeConfigured = Boolean((process.env.STRIPE_SECRET_KEY || "").trim() && (process.env.STRIPE_WEBHOOK_SECRET || "").trim());
  if (!pool) {
    return {
      tenantId,
      planTier: "enterprise_internal",
      displayName: "Enterprise Internal (Founder)",
      subscriptionStatus: "active",
      stripeConfigured,
      limits: {
        maxHosts: 1000,
        maxContainers: 50000,
        maxIngestBytesMonth: 109951162777600,
        maxGraphNodes: 50000000,
        maxVectorEmbeddings: 100000000,
        maxLlmTokensMonth: 1000000000,
        retentionHotDays: 90,
        retentionR2Days: 730
      },
      usageMonth: { ingestedBytes: 0, rumEventsCount: 0, llmTokensConsumed: 0, graphNodes: 0, vectorEmbeddings: 0 },
      utilizationPercent: { ingestBytes: 0, graphNodes: 0, vectorEmbeddings: 0, llmTokens: 0 }
    };
  }

  const [subRes, usageRes, graphRes, vecRes] = await Promise.all([
    pool.query<{
      plan_tier: string;
      display_name: string;
      status: string;
      max_hosts: number;
      max_containers: number;
      max_ingest_bytes_month: string;
      max_graph_nodes: number;
      max_vector_embeddings: number;
      max_llm_tokens_month: string;
      retention_hot_days: number;
      retention_r2_days: number;
    }>(
      `SELECT p.plan_tier, p.display_name, COALESCE(s.status, 'active') AS status,
              p.max_hosts, p.max_containers, p.max_ingest_bytes_month::text,
              p.max_graph_nodes, p.max_vector_embeddings, p.max_llm_tokens_month::text,
              p.retention_hot_days, p.retention_r2_days
       FROM saas_plan_definitions p
       LEFT JOIN tenant_subscriptions s ON s.plan_tier = p.plan_tier AND s.tenant_id = $1::uuid
       WHERE p.plan_tier = COALESCE((SELECT plan_tier FROM tenant_subscriptions WHERE tenant_id = $1::uuid), 'starter')
       LIMIT 1`,
      [tenantId]
    ),
    pool.query<{ ingested: string; rum: string; tokens: string }>(
      `SELECT COALESCE(SUM(ingested_bytes), 0)::text AS ingested,
              COALESCE(SUM(rum_events_count), 0)::text AS rum,
              COALESCE(SUM(llm_tokens_consumed), 0)::text AS tokens
       FROM tenant_usage_hourly
       WHERE tenant_id = $1::uuid AND hour_bucket >= date_trunc('month', NOW())`,
      [tenantId]
    ),
    pool.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM graph_nodes WHERE tenant_id = $1::uuid`, [tenantId]),
    pool.query<{ c: number }>(
      `SELECT (
         (SELECT COUNT(*)::int FROM rag_vector_samples WHERE tenant_id = $1::uuid) +
         (SELECT COUNT(*)::int FROM rag_embeddings_768 WHERE tenant_id = $1::uuid) +
         (SELECT COUNT(*)::int FROM rag_embeddings_1536 WHERE tenant_id = $1::uuid) +
         (SELECT COUNT(*)::int FROM rag_embeddings_3072 WHERE tenant_id = $1::uuid)
       ) AS c`,
      [tenantId]
    )
  ]);

  const p = subRes.rows[0];
  const u = usageRes.rows[0] || { ingested: "0", rum: "0", tokens: "0" };
  const limits = {
    maxHosts: Number(p?.max_hosts ?? 2),
    maxContainers: Number(p?.max_containers ?? 30),
    maxIngestBytesMonth: Number(p?.max_ingest_bytes_month ?? 26843545600),
    maxGraphNodes: Number(p?.max_graph_nodes ?? 10000),
    maxVectorEmbeddings: Number(p?.max_vector_embeddings ?? 50000),
    maxLlmTokensMonth: Number(p?.max_llm_tokens_month ?? 500000),
    retentionHotDays: Number(p?.retention_hot_days ?? 7),
    retentionR2Days: Number(p?.retention_r2_days ?? 30)
  };
  const usageMonth = {
    ingestedBytes: Number(u.ingested),
    rumEventsCount: Number(u.rum),
    llmTokensConsumed: Number(u.tokens),
    graphNodes: Number(graphRes.rows[0]?.c ?? 0),
    vectorEmbeddings: Number(vecRes.rows[0]?.c ?? 0)
  };
  return {
    tenantId,
    planTier: p?.plan_tier || "starter",
    displayName: p?.display_name || "Starter",
    subscriptionStatus: p?.status || "active",
    stripeConfigured,
    limits,
    usageMonth,
    utilizationPercent: {
      ingestBytes: pct(usageMonth.ingestedBytes, limits.maxIngestBytesMonth),
      graphNodes: pct(usageMonth.graphNodes, limits.maxGraphNodes),
      vectorEmbeddings: pct(usageMonth.vectorEmbeddings, limits.maxVectorEmbeddings),
      llmTokens: pct(usageMonth.llmTokensConsumed, limits.maxLlmTokensMonth)
    }
  };
}
