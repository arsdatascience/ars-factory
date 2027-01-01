import { Hono } from "hono";
import type { AuthUser } from "../auth.js";
import { FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { getTenantQuotaSnapshot } from "../services/metering-billing.js";

export const billingRoutes = new Hono();

billingRoutes.get("/api/v1/billing/quotas", async (c) => {
  const user = c.get("authUser" as never) as AuthUser | undefined;
  const tenantId = user?.activeTenantId || FOUNDER_TENANT_ID;
  return c.json(await getTenantQuotaSnapshot(tenantId));
});

billingRoutes.get("/api/v1/billing/plans", async (c) => {
  if (!pool) return c.json({ plans: [] });
  const res = await pool.query(
    `SELECT plan_tier, display_name, max_hosts, max_containers, max_ingest_bytes_month,
            max_graph_nodes, max_vector_embeddings, max_llm_tokens_month,
            retention_hot_days, retention_r2_days, monthly_price_cents
     FROM saas_plan_definitions
     ORDER BY monthly_price_cents ASC, max_hosts ASC`
  );
  return c.json({ plans: res.rows });
});
