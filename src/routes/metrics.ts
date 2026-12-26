import { Hono } from "hono";
import { jobStats } from "../services/jobs.js";
import { getMonitoringCatalog } from "../services/observability.js";
import { config } from "../config.js";

export const metricsRoutes = new Hono();

// JSON Metrics for API consumers & Dashboard
metricsRoutes.get("/api/v1/metrics", async (c) => {
  const { tasks, builds } = await jobStats();
  const memory = process.memoryUsage();
  const uptime = Math.floor(process.uptime());

  return c.json({
    service: config.serviceName,
    version: config.serviceVersion,
    timestamp: new Date().toISOString(),
    uptimeSeconds: uptime,
    mode: config.demoMode ? "demo" : "read-only",
    tasks,
    builds,
    system: {
      memory: {
        rssMb: Math.round(memory.rss / 1024 / 1024),
        heapUsedMb: Math.round(memory.heapUsed / 1024 / 1024),
        heapTotalMb: Math.round(memory.heapTotal / 1024 / 1024)
      },
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch
    }
  });
});

// Prometheus scraping endpoint (/metrics) - compatible with Prometheus & cAdvisor
metricsRoutes.get("/metrics", async (c) => {
  const { tasks, builds } = await jobStats();
  const memory = process.memoryUsage();
  const uptime = Math.floor(process.uptime());

  const prometheusText = [
    `# HELP ars_factory_uptime_seconds Total service uptime in seconds`,
    `# TYPE ars_factory_uptime_seconds counter`,
    `ars_factory_uptime_seconds ${uptime}`,
    ``,
    `# HELP ars_factory_tasks_total Number of factory tasks by status`,
    `# TYPE ars_factory_tasks_total gauge`,
    `ars_factory_tasks_total{status="completed"} ${tasks.completed}`,
    `ars_factory_tasks_total{status="failed"} ${tasks.failed}`,
    `ars_factory_tasks_total{status="running"} ${tasks.activeTasks}`,
    `ars_factory_tasks_total{status="queued"} ${tasks.queued}`,
    `ars_factory_tasks_total{status="cancelled"} ${tasks.cancelled}`,
    `ars_factory_tasks_total{status="simulated"} ${tasks.simulated}`,
    `# HELP ars_factory_builds Number of factory builds by status`,
    `# TYPE ars_factory_builds gauge`,
    `ars_factory_builds{status="queued"} ${builds.queued}`,
    `ars_factory_builds{status="simulated"} ${builds.simulated}`,
    ``,
    `# HELP ars_factory_memory_bytes Node.js memory consumption`,
    `# TYPE ars_factory_memory_bytes gauge`,
    `ars_factory_memory_bytes{type="rss"} ${memory.rss}`,
    `ars_factory_memory_bytes{type="heap_used"} ${memory.heapUsed}`,
    `ars_factory_memory_bytes{type="heap_total"} ${memory.heapTotal}`,
    ``
  ].join("\n");

  c.header("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
  return c.text(prometheusText);
});

// Catalog of server monitoring URLs and infrastructure services
metricsRoutes.get("/api/v1/monitoring/services", (c) => {
  return c.json(getMonitoringCatalog());
});

