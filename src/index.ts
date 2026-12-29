import { setTimeout as delay } from "node:timers/promises";
import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { config, operatorConfigured } from "./config.js";
import { databaseReady, pool } from "./db/index.js";
import { logger } from "./logger.js";
import { simulateNextJob } from "./services/jobs.js";
import { syncGitRepositoriesFromCoolifyAndGithub } from "./services/git-team-sync.js";
import { evaluateAndPersistSlos } from "./services/p0-governance.js";
import { runSyntheticMonitors } from "./services/p2-observability.js";
import { startPersistenceCollector } from "./services/persistence.js";

const stop = new AbortController();
const server = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, ({ port, address }) => {
  logger.info({ port, address, demoMode: config.demoMode }, "Ars Factory listening");
});

async function runDemoWorker() {
  while (!stop.signal.aborted) {
    try {
      if (await databaseReady() && !stop.signal.aborted) await simulateNextJob();
    } catch (err) {
      logger.warn({ err }, "Demo job polling failed");
    }
    await delay(1000, undefined, { signal: stop.signal }).catch(() => {});
  }
}

const worker = config.demoMode && operatorConfigured ? runDemoWorker() : Promise.resolve();
const persistenceWorker = pool && !config.demoMode ? startPersistenceCollector(stop.signal) : Promise.resolve();

async function runP0P2Scheduler() {
  await delay(15000, undefined, { signal: stop.signal }).catch(() => {});
  let tick = 0;
  while (!stop.signal.aborted) {
    try {
      if (await databaseReady()) {
        await evaluateAndPersistSlos().catch((err) => logger.warn({ err }, "SLO scheduler failed"));
        await runSyntheticMonitors().catch((err) => logger.warn({ err }, "Synthetics scheduler failed"));
        // GitHub API budget: ~220 calls per sync, so run every 15 min (every 3rd 5-min tick)
        if (tick % 3 === 0) {
          await syncGitRepositoriesFromCoolifyAndGithub().catch((err) => logger.warn({ err }, "Git sync scheduler failed"));
        }
        tick++;
      }
    } catch (err) {
      logger.warn({ err }, "P0/P2 scheduler tick failed");
    }
    await delay(300000, undefined, { signal: stop.signal }).catch(() => {});
  }
}
const p0P2Worker = pool && !config.demoMode ? runP0P2Scheduler() : Promise.resolve();

async function shutdown() {
  if (stop.signal.aborted) return;
  stop.abort();
  await Promise.all([worker, persistenceWorker, p0P2Worker, new Promise<void>((resolve) => server.close(() => resolve()))]);
  await pool?.end();
}

process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
