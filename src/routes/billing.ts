import { Hono } from "hono";
import type { AuthUser } from "../auth.js";
import { FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { getTenantQuotaSnapshot } from "../services/metering-billing.js";
import {
  createStripeBillingPortalSession,
  createStripeCheckoutSession,
  isStripeConfigured,
  processStripeWebhookEvent
} from "../services/stripe-billing.js";

export const billingRoutes = new Hono();

billingRoutes.get("/api/v1/billing/quotas", async (c) => {
  const user = c.get("authUser" as never) as AuthUser | undefined;
  const tenantId = user?.activeTenantId || FOUNDER_TENANT_ID;
  return c.json(await getTenantQuotaSnapshot(tenantId));
});

billingRoutes.get("/api/v1/billing/plans", async (c) => {
  if (!pool) return c.json({ plans: [], stripeConfigured: isStripeConfigured() });
  const res = await pool.query(
    `SELECT plan_tier, display_name, max_hosts, max_containers, max_ingest_bytes_month,
            max_graph_nodes, max_vector_embeddings, max_llm_tokens_month,
            retention_hot_days, retention_r2_days, monthly_price_cents
     FROM saas_plan_definitions
     ORDER BY monthly_price_cents ASC, max_hosts ASC`
  );
  return c.json({ plans: res.rows, stripeConfigured: isStripeConfigured() });
});

billingRoutes.post("/api/v1/billing/checkout-session", async (c) => {
  const user = c.get("authUser" as never) as AuthUser | undefined;
  const tenantId = user?.activeTenantId || FOUNDER_TENANT_ID;
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.priceId !== "string" || typeof body.successUrl !== "string" || typeof body.cancelUrl !== "string") {
    return c.json({ error: "priceId, successUrl, and cancelUrl are required" }, 400);
  }
  const tier = ["starter", "pro", "enterprise"].includes(String(body.planTier)) ? (String(body.planTier) as "starter" | "pro" | "enterprise") : "pro";
  try {
    return c.json(await createStripeCheckoutSession({ tenantId, planTier: tier, priceId: body.priceId, successUrl: body.successUrl, cancelUrl: body.cancelUrl }));
  } catch (err) {
    const status = (err as { status?: number }).status === 503 ? 503 : 400;
    return c.json({ error: err instanceof Error ? err.message : "Checkout failed" }, status);
  }
});

billingRoutes.post("/api/v1/billing/portal-session", async (c) => {
  const user = c.get("authUser" as never) as AuthUser | undefined;
  const tenantId = user?.activeTenantId || FOUNDER_TENANT_ID;
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const returnUrl = typeof body?.returnUrl === "string" ? body.returnUrl : "https://ars-observabilidade360.arsdatascience.com/visoes/saas-multitenant";
  if (!pool) return c.json({ error: "Database unavailable" }, 503);
  const sub = await pool.query<{ stripe_customer_id: string }>(
    `SELECT stripe_customer_id FROM tenant_subscriptions WHERE tenant_id = $1::uuid LIMIT 1`,
    [tenantId]
  );
  const custId = sub.rows[0]?.stripe_customer_id || "";
  if (!custId) return c.json({ error: "No Stripe customer linked to this workspace" }, 400);
  try {
    return c.json(await createStripeBillingPortalSession({ stripeCustomerId: custId, returnUrl }));
  } catch (err) {
    const status = (err as { status?: number }).status === 503 ? 503 : 400;
    return c.json({ error: err instanceof Error ? err.message : "Portal session failed" }, status);
  }
});

/**
 * Unauthenticated Stripe webhook mounted BEFORE `requireOperator` in `app.ts`.
 * Strictly enforces HMAC-SHA256 `Stripe-Signature` verification + idempotent `billing_webhook_events`.
 */
export const stripeWebhookRoutes = new Hono();

stripeWebhookRoutes.post("/api/v1/billing/webhooks/stripe", async (c) => {
  const rawBody = await c.req.text();
  const sigHeader = c.req.header("Stripe-Signature") || "";
  try {
    const result = await processStripeWebhookEvent({ rawBody, signatureHeader: sigHeader });
    return c.json(result, 200);
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === 401 || status === 503 || status === 400) {
      return c.json({ error: err instanceof Error ? err.message : "Webhook rejected" }, status);
    }
    return c.json({ error: "Webhook processing failed" }, 500);
  }
});
