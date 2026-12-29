import { Hono } from "hono";
import { requirePermission } from "../auth.js";
import {
  getLatestCnappPosture,
  listRecentRca,
  runCausalRca,
  runCnappPostureScan,
  syncAndGetDoraScorecard
} from "../services/p1-intelligence.js";

export const p1Routes = new Hono();

p1Routes.get("/api/v1/p1/overview", async (c) => {
  const [dora, rca, cnapp] = await Promise.all([
    syncAndGetDoraScorecard(),
    listRecentRca(20),
    getLatestCnappPosture()
  ]);
  return c.json({ dora, rca, cnapp });
});

p1Routes.post("/api/v1/p1/rca/run", requirePermission("aiops:read"), async (c) => {
  const items = await runCausalRca();
  return c.json({ ok: true, items });
});

p1Routes.post("/api/v1/p1/cnapp/scan", requirePermission("cnapp:manage"), async (c) => {
  const scan = await runCnappPostureScan();
  return c.json({ ok: true, scan });
});
