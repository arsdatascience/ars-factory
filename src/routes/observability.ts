import { Hono } from "hono";
import { z } from "zod";
import {
  getObservabilityLogs,
  getObservabilityOverview,
  getObservabilitySeries,
  getSystemDefinition,
  getSystemDetail,
  SYSTEM_DEFINITIONS,
  VIEW_DEFINITIONS,
  type SeriesMetricKey,
  type SeriesRangeKey
} from "../services/observability.js";

export const observabilityRoutes = new Hono();

const seriesQuerySchema = z.object({
  metric: z.enum(["cpu", "ram", "disk", "load", "net_rx", "net_tx", "swap", "traefik_rps", "disk_io"]).default("cpu"),
  range: z.enum(["1h", "6h", "24h"]).default("1h")
});

const logsQuerySchema = z.object({
  job: z.enum(["all", "docker", "backup", "security", "system"]).default("all"),
  level: z.enum(["all", "error", "warn", "info"]).default("all"),
  since: z.enum(["15m", "1h", "6h", "24h"]).default("1h"),
  q: z.string().max(120).default(""),
  limit: z.coerce.number().int().min(10).max(200).default(80)
});

observabilityRoutes.get("/api/v1/observability/overview", async (c) => {
  try {
    const data = await getObservabilityOverview();
    return c.json(data);
  } catch {
    return c.json({ error: "Observability backends unavailable" }, 503);
  }
});

observabilityRoutes.get("/api/v1/observability/series", async (c) => {
  const parsed = seriesQuerySchema.safeParse(c.req.query());
  if (!parsed.success) return c.json({ error: "Invalid series parameters" }, 400);
  try {
    const data = await getObservabilitySeries(parsed.data.metric as SeriesMetricKey, parsed.data.range as SeriesRangeKey);
    return c.json(data);
  } catch {
    return c.json({ error: "Prometheus range query unavailable" }, 503);
  }
});

observabilityRoutes.get("/api/v1/observability/systems", async (c) => {
  try {
    const overview = (await getObservabilityOverview()) as { systems?: unknown };
    return c.json({
      views: VIEW_DEFINITIONS,
      systems: overview.systems ?? SYSTEM_DEFINITIONS.map((s) => ({ slug: s.slug, name: s.name, description: s.description, category: s.category }))
    });
  } catch {
    return c.json({ error: "Observability backends unavailable" }, 503);
  }
});

observabilityRoutes.get("/api/v1/observability/systems/:slug", async (c) => {
  const slug = c.req.param("slug");
  if (!getSystemDefinition(slug)) return c.json({ error: "System not found" }, 404);
  try {
    const detail = await getSystemDetail(slug);
    if (!detail) return c.json({ error: "System not found" }, 404);
    return c.json(detail);
  } catch {
    return c.json({ error: "Observability backends unavailable" }, 503);
  }
});

observabilityRoutes.get("/api/v1/observability/logs", async (c) => {
  const parsed = logsQuerySchema.safeParse(c.req.query());
  if (!parsed.success) return c.json({ error: "Invalid log filter parameters" }, 400);
  try {
    const data = await getObservabilityLogs({
      job: parsed.data.job,
      level: parsed.data.level,
      since: parsed.data.since,
      query: parsed.data.q,
      limit: parsed.data.limit
    });
    return c.json(data);
  } catch {
    return c.json({ error: "Loki log query unavailable" }, 503);
  }
});
