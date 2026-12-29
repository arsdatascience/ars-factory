import { Hono } from "hono";
import {
  getFaseBOverview,
  getPublicStatusPageData,
  recordRumBeacon,
  runSelfHealingCycle
} from "../services/fase-b-platform.js";

export const faseBRoutes = new Hono();

faseBRoutes.get("/api/v1/fase-b/overview", async (c) => {
  return c.json(await getFaseBOverview());
});

faseBRoutes.post("/api/v1/fase-b/self-healing/run", async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const dryRun = body.dryRun !== false;
  const res = await runSelfHealingCycle(dryRun);
  return c.json({ ok: true, ...res });
});

faseBRoutes.post("/api/v1/rum/beacon", async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const systemSlug = String(body.systemSlug || "ars-factory").trim();
  const routePath = String(body.routePath || "/").trim();
  if (!/^[a-z0-9-]{2,64}$/.test(systemSlug)) {
    return c.json({ error: "Invalid systemSlug" }, 400);
  }
  await recordRumBeacon({
    systemSlug,
    routePath,
    lcpMs: body.lcpMs !== undefined ? Number(body.lcpMs) : null,
    inpMs: body.inpMs !== undefined ? Number(body.inpMs) : null,
    clsScore: body.clsScore !== undefined ? Number(body.clsScore) : null,
    jsErrors: Number(body.jsErrors || 0),
    userAgent: c.req.header("user-agent") || ""
  });
  return c.json({ ok: true }, 201);
});

faseBRoutes.get("/api/v1/status/summary", async (c) => {
  return c.json(await getPublicStatusPageData());
});
