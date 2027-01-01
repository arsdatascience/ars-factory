import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { AuthUser } from "../auth.js";
import { FOUNDER_TENANT_ID } from "../db/index.js";
import {
  getOtlpGatewaySummary,
  ingestOtlpSignalBatch,
  type OtlpSignalType
} from "../services/otlp-gateway.js";
import { listTenantDlqEvents } from "../services/redis-streams.js";
import { ingestSentryEnvelope } from "../services/sentry-ingest.js";

export const otlpRoutes = new Hono();

const otlpBodyLimit = bodyLimit({
  maxSize: 1024 * 1024,
  onError: (c) => c.json({ error: "OTLP batch exceeds 1 MiB limit" }, 413)
});

otlpRoutes.use("/api/v1/observability/ingest/*", otlpBodyLimit);

function tenantFromContext(c: { get: (k: never) => unknown }): string {
  const user = c.get("authUser" as never) as AuthUser | undefined;
  return user?.activeTenantId || FOUNDER_TENANT_ID;
}

async function handleOtlpPush(c: { req: { json: () => Promise<unknown> }; get: (k: never) => unknown; header: (k: string, v: string) => void; json: (b: unknown, s?: 202 | 400 | 429) => Response }, signalType: OtlpSignalType) {
  const tenantId = tenantFromContext(c);
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return c.json({ error: "Expected JSON OTLP payload" }, 400);
  }
  try {
    const result = await ingestOtlpSignalBatch({
      tenantId,
      signalType,
      rawPayload: body
    });
    c.header("X-Scope-OrgID", result.scopeOrgIdHeader);
    c.header("X-RateLimit-Remaining", String(result.rateLimitRemaining));
    return c.json(result, 202);
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === 429) {
      c.header("Retry-After", "60");
      return c.json({ error: err instanceof Error ? err.message : "Rate limit exceeded" }, 429);
    }
    return c.json({ error: err instanceof Error ? err.message : "OTLP ingestion failed" }, 400);
  }
}

otlpRoutes.post("/api/v1/observability/ingest/v1/traces", (c) => handleOtlpPush(c, "traces"));
otlpRoutes.post("/api/v1/observability/ingest/v1/logs", (c) => handleOtlpPush(c, "logs"));
otlpRoutes.post("/api/v1/observability/ingest/v1/metrics", (c) => handleOtlpPush(c, "metrics"));

otlpRoutes.get("/api/v1/observability/ingest/summary", async (c) => {
  const tenantId = tenantFromContext(c);
  return c.json(await getOtlpGatewaySummary(tenantId));
});

otlpRoutes.post("/api/v1/observability/ingest/sentry/:projectId/envelope/", async (c) => {
  const tenantId = tenantFromContext(c);
  const projectId = c.req.param("projectId");
  const rawText = await c.req.text();
  try {
    const result = await ingestSentryEnvelope({ tenantId, projectId, rawText });
    c.header("X-Scope-OrgID", tenantId);
    return c.json(result, 202);
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === 429) {
      c.header("Retry-After", "60");
      return c.json({ error: err instanceof Error ? err.message : "Rate limit exceeded" }, 429);
    }
    return c.json({ error: err instanceof Error ? err.message : "Invalid Sentry envelope" }, 400);
  }
});

otlpRoutes.post("/api/v1/observability/ingest/sentry/:projectId/envelope", async (c) => {
  const tenantId = tenantFromContext(c);
  const projectId = c.req.param("projectId");
  const rawText = await c.req.text();
  try {
    const result = await ingestSentryEnvelope({ tenantId, projectId, rawText });
    c.header("X-Scope-OrgID", tenantId);
    return c.json(result, 202);
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === 429) {
      c.header("Retry-After", "60");
      return c.json({ error: err instanceof Error ? err.message : "Rate limit exceeded" }, 429);
    }
    return c.json({ error: err instanceof Error ? err.message : "Invalid Sentry envelope" }, 400);
  }
});

otlpRoutes.get("/api/v1/observability/ingest/dlq", async (c) => {
  const tenantId = tenantFromContext(c);
  const items = await listTenantDlqEvents(tenantId, 50);
  return c.json({ tenantId, count: items.length, items });
});
