import { Hono } from "hono";
import {
  getGitTeamOverview,
  recordGitHeartbeat,
  syncGitRepositoriesFromCoolifyAndGithub
} from "../services/git-team-sync.js";

export const gitSyncRoutes = new Hono();

gitSyncRoutes.get("/api/v1/ops/git-team", async (c) => {
  return c.json(await getGitTeamOverview());
});

gitSyncRoutes.post("/api/v1/ops/git-team/sync", async (c) => {
  const res = await syncGitRepositoriesFromCoolifyAndGithub();
  return c.json({ ok: true, ...res, overview: await getGitTeamOverview() });
});

gitSyncRoutes.post("/api/v1/ops/git-heartbeat", async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const repoFullName = String(body.repoFullName || "").trim();
  const actorHandle = String(body.actorHandle || "").trim();
  const branchName = String(body.branchName || "main").trim();
  const commitSha = String(body.commitSha || "").trim();

  if (!repoFullName || !actorHandle || !commitSha) {
    return c.json({ error: "repoFullName, actorHandle, and commitSha are required" }, 400);
  }
  await recordGitHeartbeat({
    repoFullName,
    actorHandle,
    branchName,
    commitSha,
    aheadBy: Number(body.aheadBy || 0),
    behindBy: Number(body.behindBy || 0),
    dirtyFiles: Number(body.dirtyFiles || 0),
    touchedFiles: Array.isArray(body.touchedFiles) ? body.touchedFiles.map(String) : [],
    source: "ide_heartbeat"
  });
  return c.json({ ok: true });
});
