import { pool } from "../db/index.js";
import { verifyStripeWebhookSignature } from "./metering-billing.js";

export interface StripeWebhookProcessResult {
  received: boolean;
  duplicate: boolean;
  eventId: string;
  eventType: string;
  updatedSubscription: boolean;
}

const STRIPE_API_BASE = "https://api.stripe.com/v1";

function stripeSecretKey(): string {
  return (process.env.STRIPE_SECRET_KEY || "").trim();
}

function stripeWebhookSecret(): string {
  return (process.env.STRIPE_WEBHOOK_SECRET || "").trim();
}

export function isStripeConfigured(): boolean {
  return Boolean(stripeSecretKey() && stripeWebhookSecret());
}

function mapStripeStatusToSubscription(rawStatus: string): "trialing" | "active" | "past_due" | "suspended" | "cancelled" {
  switch (rawStatus) {
    case "trialing":
      return "trialing";
    case "active":
      return "active";
    case "past_due":
    case "incomplete":
      return "past_due";
    case "unpaid":
    case "paused":
      return "suspended";
    case "canceled":
    case "incomplete_expired":
      return "cancelled";
    default:
      return "active";
  }
}

/**
 * Processes Stripe webhook events with fail-closed HMAC-SHA256 `Stripe-Signature` verification
 * and idempotent recording in `billing_webhook_events(event_id PRIMARY KEY)`.
 */
export async function processStripeWebhookEvent(input: {
  rawBody: string;
  signatureHeader: string;
  overrideWebhookSecret?: string;
  nowUnixSeconds?: number;
}): Promise<StripeWebhookProcessResult> {
  const secret = input.overrideWebhookSecret ?? stripeWebhookSecret();
  if (!secret) {
    throw Object.assign(new Error("Stripe webhook secret not configured"), { status: 503 });
  }
  if (!verifyStripeWebhookSignature(input.rawBody, input.signatureHeader, secret, input.nowUnixSeconds)) {
    throw Object.assign(new Error("Invalid Stripe-Signature HMAC or expired timestamp"), { status: 401 });
  }

  const event = JSON.parse(input.rawBody || "{}") as {
    id?: string;
    type?: string;
    data?: {
      object?: {
        id?: string;
        customer?: string;
        status?: string;
        current_period_end?: number;
        metadata?: { tenant_id?: string; plan_tier?: string };
      };
    };
  };
  const eventId = String(event.id || "").trim().slice(0, 140);
  const eventType = String(event.type || "").trim().slice(0, 80);
  if (!eventId || !eventType) {
    throw Object.assign(new Error("Invalid Stripe webhook event payload"), { status: 400 });
  }

  const obj = event.data?.object || {};
  const tenantId = typeof obj.metadata?.tenant_id === "string" && /^[0-9a-f-]{36}$/i.test(obj.metadata.tenant_id)
    ? obj.metadata.tenant_id
    : null;

  if (!pool) {
    return { received: true, duplicate: false, eventId, eventType, updatedSubscription: false };
  }

  const ins = await pool.query(
    `INSERT INTO billing_webhook_events (event_id, provider, event_type, tenant_id)
     VALUES ($1, 'stripe', $2, $3::uuid)
     ON CONFLICT (event_id) DO NOTHING`,
    [eventId, eventType, tenantId]
  );
  if ((ins.rowCount ?? 0) === 0) {
    return { received: true, duplicate: true, eventId, eventType, updatedSubscription: false };
  }

  let updatedSubscription = false;
  if (
    tenantId &&
    (eventType === "customer.subscription.created" ||
      eventType === "customer.subscription.updated" ||
      eventType === "customer.subscription.deleted" ||
      eventType === "invoice.payment_failed")
  ) {
    const subStatus =
      eventType === "customer.subscription.deleted"
        ? "cancelled"
        : eventType === "invoice.payment_failed"
          ? "past_due"
          : mapStripeStatusToSubscription(String(obj.status || "active"));
    const planTier = ["starter", "pro", "enterprise", "enterprise_internal"].includes(String(obj.metadata?.plan_tier || ""))
      ? String(obj.metadata?.plan_tier)
      : null;
    const periodEndIso = typeof obj.current_period_end === "number"
      ? new Date(obj.current_period_end * 1000).toISOString()
      : null;

    await pool.query(
      `INSERT INTO tenant_subscriptions
         (tenant_id, plan_tier, status, stripe_customer_id, stripe_subscription_id, current_period_end, updated_at)
       VALUES (
         $1::uuid,
         COALESCE($2, 'starter'),
         $3,
         $4,
         $5,
         $6::timestamptz,
         NOW()
       )
       ON CONFLICT (tenant_id) DO UPDATE SET
         plan_tier = COALESCE($2, tenant_subscriptions.plan_tier),
         status = EXCLUDED.status,
         stripe_customer_id = CASE WHEN EXCLUDED.stripe_customer_id <> '' THEN EXCLUDED.stripe_customer_id ELSE tenant_subscriptions.stripe_customer_id END,
         stripe_subscription_id = CASE WHEN EXCLUDED.stripe_subscription_id <> '' THEN EXCLUDED.stripe_subscription_id ELSE tenant_subscriptions.stripe_subscription_id END,
         current_period_end = COALESCE(EXCLUDED.current_period_end, tenant_subscriptions.current_period_end),
         updated_at = NOW()`,
      [tenantId, planTier, subStatus, String(obj.customer || ""), String(obj.id || ""), periodEndIso]
    );
    updatedSubscription = true;
  }

  return { received: true, duplicate: false, eventId, eventType, updatedSubscription };
}

/**
 * Creates a Stripe Checkout Session over Node 24 PQC TLS 1.3 (`X25519MLKEM768`).
 * Returns 503 cleanly until `STRIPE_SECRET_KEY` is provisioned.
 */
export async function createStripeCheckoutSession(input: {
  tenantId: string;
  planTier: "starter" | "pro" | "enterprise";
  priceId: string;
  successUrl: string;
  cancelUrl: string;
}): Promise<{ id: string; url: string }> {
  const key = stripeSecretKey();
  if (!key) {
    throw Object.assign(new Error("Stripe Checkout unavailable: STRIPE_SECRET_KEY not configured"), { status: 503 });
  }
  const params = new URLSearchParams({
    mode: "subscription",
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    "line_items[0][price]": input.priceId,
    "line_items[0][quantity]": "1",
    "metadata[tenant_id]": input.tenantId,
    "metadata[plan_tier]": input.planTier,
    "subscription_data[metadata][tenant_id]": input.tenantId,
    "subscription_data[metadata][plan_tier]": input.planTier
  });
  const resp = await fetch(`${STRIPE_API_BASE}/checkout/sessions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: params.toString(),
    redirect: "error",
    signal: AbortSignal.timeout(10_000)
  });
  if (!resp.ok) {
    throw new Error(`Stripe Checkout session returned HTTP ${resp.status}`);
  }
  const json = (await resp.json()) as { id?: string; url?: string };
  return { id: String(json.id || ""), url: String(json.url || "") };
}

export async function createStripeBillingPortalSession(input: {
  stripeCustomerId: string;
  returnUrl: string;
}): Promise<{ url: string }> {
  const key = stripeSecretKey();
  if (!key) {
    throw Object.assign(new Error("Stripe Customer Portal unavailable: STRIPE_SECRET_KEY not configured"), { status: 503 });
  }
  const params = new URLSearchParams({
    customer: input.stripeCustomerId,
    return_url: input.returnUrl
  });
  const resp = await fetch(`${STRIPE_API_BASE}/billing_portal/sessions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: params.toString(),
    redirect: "error",
    signal: AbortSignal.timeout(10_000)
  });
  if (!resp.ok) {
    throw new Error(`Stripe Billing Portal returned HTTP ${resp.status}`);
  }
  const json = (await resp.json()) as { url?: string };
  return { url: String(json.url || "") };
}
