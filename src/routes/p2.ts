import { Hono } from "hono";
import { requirePermission, type AuthUser } from "../auth.js";
import { FOUNDER_TENANT_ID } from "../db/index.js";
import {
  createSyntheticMonitor,
  getServiceMapTopology,
  listSyntheticMonitors,
  runSyntheticMonitors
} from "../services/p2-observability.js";

export const p2Routes = new Hono();

p2Routes.get("/api/v1/p2/overview", async (c) => {
  const authUser = c.get("authUser" as never) as AuthUser | undefined;
  const tenantId = authUser?.activeTenantId || FOUNDER_TENANT_ID;
  const [synthetics, serviceMap] = await Promise.all([
    listSyntheticMonitors(tenantId),
    getServiceMapTopology()
  ]);
  return c.json({ synthetics, serviceMap });
});

p2Routes.post("/api/v1/p2/synthetics", requirePermission("synthetics:manage"), async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const systemSlug = String(body.systemSlug || "").trim();
  const name = String(body.name || "").trim();
  const method = String(body.method || "GET").toUpperCase() as "GET" | "POST" | "HEAD";
  const url = String(body.url || "").trim();
  const expectedStatus = Number(body.expectedStatus || 200);
  const maxLatencyMs = Number(body.maxLatencyMs || 2000);
  const jsonKeyAssertion = String(body.jsonKeyAssertion || "").trim();

  if (!/^[a-z0-9-]{2,64}$/.test(systemSlug) || name.length < 3 || name.length > 120) {
    return c.json({ error: "Invalid systemSlug or name" }, 400);
  }
  if (!["GET", "POST", "HEAD"].includes(method)) {
    return c.json({ error: "Invalid method" }, 400);
  }
  try {
    const id = await createSyntheticMonitor({ systemSlug, name, method, url, expectedStatus, maxLatencyMs, jsonKeyAssertion });
    return c.json({ ok: true, id }, 201);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Failed to create monitor" }, 400);
  }
});

p2Routes.post("/api/v1/p2/synthetics/run", requirePermission("synthetics:manage"), async (c) => {
  const result = await runSyntheticMonitors();
  return c.json({ ok: true, ...result });
});
