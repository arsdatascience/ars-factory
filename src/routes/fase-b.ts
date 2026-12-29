import { Hono } from "hono";
import { requirePermission } from "../auth.js";
import {
  getFaseBOverview,
  runSelfHealingCycle,
  setSelfHealingPolicyEnabled
} from "../services/fase-b-platform.js";

export const faseBRoutes = new Hono();

faseBRoutes.get("/api/v1/fase-b/overview", async (c) => {
  return c.json(await getFaseBOverview());
});

faseBRoutes.post("/api/v1/fase-b/self-healing/run", requirePermission("infra:govern"), async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const dryRun = body.dryRun !== false;
  const res = await runSelfHealingCycle(dryRun);
  return c.json({ ok: true, ...res });
});

faseBRoutes.patch("/api/v1/fase-b/self-healing/policies/:id", requirePermission("infra:govern"), async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "Invalid policy id" }, 400);
  const body = (await c.req.json()) as Record<string, unknown>;
  const ok = await setSelfHealingPolicyEnabled(id, Boolean(body.autonomousEnabled));
  return c.json({ ok });
});
