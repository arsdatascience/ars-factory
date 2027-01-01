import { Hono } from "hono";
import { config, operatorConfigured } from "../config.js";
import { databaseReady } from "../db/index.js";
import { redisPing } from "../services/redis-client.js";

export const healthRoutes = new Hono();

healthRoutes.get("/health", (c) => {
  return c.json({
    status: "ok",
    service: config.serviceName,
    version: config.serviceVersion,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime())
  });
});

healthRoutes.get("/ready", async (c) => {
  const [dbOk, redis] = await Promise.all([databaseReady(), redisPing()]);
  const ready = operatorConfigured && dbOk;
  return c.json({
    ready,
    service: config.serviceName,
    environment: config.nodeEnv,
    mode: config.demoMode ? "demo" : "read-only",
    rlsEnforced: config.enforceRls,
    redis: redis.error === "not_configured" ? "unconfigured" : (redis.ok ? "up" : "degraded"),
    redisLatencyMs: redis.latencyMs,
    timestamp: new Date().toISOString()
  }, ready ? 200 : 503);
});

