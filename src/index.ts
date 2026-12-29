import { setTimeout as delay } from "node:timers/promises";
import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { config, operatorConfigured } from "./config.js";
import { databaseReady, pool } from "./db/index.js";
import { logger } from "./logger.js";
import { runSelfHealingCycle } from "./services/fase-b-platform.js";
import { syncGitRepositoriesFromCoolifyAndGithub } from "./services/git-team-sync.js";
import { simulateNextJob } from "./services/jobs.js";
import { callOpsAgent } from "./services/ops.js";
import { SYSTEM_DEFINITIONS } from "./services/observability.js";
import { checkAndAlertFinOpsBudgets, runDueScheduledReports } from "./services/omnichannel-finops.js";
import { evaluateAndPersistSlos } from "./services/p0-governance.js";
import { runCausalRca } from "./services/p1-intelligence.js";
import { runSyntheticMonitors } from "./services/p2-observability.js";
import { persistCveScanFindings, startPersistenceCollector } from "./services/persistence.js";
import { getSystemStackInventory } from "./services/stack-guardian.js";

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

async function syncCachedCveFindingsToDb() {
  const cveRes = await callOpsAgent<{ findings?: Parameters<typeof persistCveScanFindings>[0] }>("/v1/ops/cve-tracker", { timeoutMs: 8000 });
  if (cveRes.available && cveRes.data?.findings?.length) {
    await persistCveScanFindings(cveRes.data.findings);
  }
}

async function warmupAllStackInventories() {
  for (const s of SYSTEM_DEFINITIONS) {
    await getSystemStackInventory(s.slug).catch(() => undefined);
  }
}

async function runUnifiedScheduler() {
  await delay(15000, undefined, { signal: stop.signal }).catch(() => {});
  let tick = 0;
  while (!stop.signal.aborted) {
    try {
      if (await databaseReady()) {
        // Every 5 min: SLOs, Synthetics, Causal RCA, Self-Healing cycle, Scheduled Reports
        await evaluateAndPersistSlos().catch((err) => logger.warn({ err }, "SLO scheduler failed"));
        await runSyntheticMonitors().catch((err) => logger.warn({ err }, "Synthetics scheduler failed"));
        await runCausalRca().catch((err) => logger.warn({ err }, "RCA scheduler failed"));
        await runSelfHealingCycle(false).catch((err) => logger.warn({ err }, "Self-Healing scheduler failed"));
        await runDueScheduledReports().catch((err) => logger.warn({ err }, "Scheduled reports failed"));

        // Every 15 min: GitHub Team Sync (rate-limit safe)
        if (tick % 3 === 0) {
          await syncGitRepositoriesFromCoolifyAndGithub().catch((err) => logger.warn({ err }, "Git sync scheduler failed"));
        }
        // Every 60 min: persist CVE cache to Postgres, check FinOps budgets, warmup all 12 stack inventories
        if (tick % 12 === 0) {
          await syncCachedCveFindingsToDb().catch((err) => logger.warn({ err }, "CVE DB sync failed"));
          await checkAndAlertFinOpsBudgets().catch((err) => logger.warn({ err }, "FinOps budget check failed"));
          await warmupAllStackInventories().catch((err) => logger.warn({ err }, "Stack inventory warmup failed"));
        }
        tick++;
      }
    } catch (err) {
      logger.warn({ err }, "Unified scheduler tick failed");
    }
    await delay(300000, undefined, { signal: stop.signal }).catch(() => {});
  }
}
const unifiedWorker = pool && !config.demoMode ? runUnifiedScheduler() : Promise.resolve();

async function shutdown() {
  if (stop.signal.aborted) return;
  stop.abort();
  await Promise.all([worker, persistenceWorker, unifiedWorker, new Promise<void>((resolve) => server.close(() => resolve()))]);
  await pool?.end();
}

process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
