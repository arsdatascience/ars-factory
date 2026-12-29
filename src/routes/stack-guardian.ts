import { Hono } from "hono";
import { requirePermission } from "../auth.js";
import {
  getSystemStackInventory,
  rollbackReleaseGuard,
  runCrossWatchCheck,
  runReleasePreflight,
  type ReleaseChangeType
} from "../services/stack-guardian.js";

export const stackGuardianRoutes = new Hono();

stackGuardianRoutes.get("/api/v1/systems/:slug/stack-guardian", async (c) => {
  const slug = String(c.req.param("slug") || "").trim();
  if (!/^[a-z0-9-]{2,64}$/.test(slug)) return c.json({ error: "Invalid system slug" }, 400);
  return c.json(await getSystemStackInventory(slug));
});

stackGuardianRoutes.post("/api/v1/systems/:slug/release-preflight", requirePermission("releases:manage"), async (c) => {
  const slug = String(c.req.param("slug") || "").trim();
  if (!/^[a-z0-9-]{2,64}$/.test(slug)) return c.json({ error: "Invalid system slug" }, 400);
  const body = (await c.req.json()) as Record<string, unknown>;
  const targetComponent = String(body.targetComponent || "").trim();
  const fromVersion = String(body.fromVersion || "").trim();
  const toVersion = String(body.toVersion || "").trim();
  const changeType = String(body.changeType || "deploy") as ReleaseChangeType;

  if (!targetComponent || !toVersion || !["major", "minor", "patch", "deploy", "config"].includes(changeType)) {
    return c.json({ error: "Invalid preflight payload" }, 400);
  }
  const release = await runReleasePreflight({ systemSlug: slug, targetComponent, fromVersion, toVersion, changeType });
  return c.json({ ok: true, release }, 201);
});

stackGuardianRoutes.post("/api/v1/releases/:id/cross-watch", requirePermission("releases:manage"), async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "Invalid release id" }, 400);
  try {
    const release = await runCrossWatchCheck(id);
    return c.json({ ok: true, release });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Cross-watch failed" }, 404);
  }
});

stackGuardianRoutes.post("/api/v1/releases/:id/rollback", requirePermission("releases:manage"), async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "Invalid release id" }, 400);
  try {
    const res = await rollbackReleaseGuard(id);
    return c.json({ ok: true, ...res });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Rollback failed" }, 404);
  }
});
