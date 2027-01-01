import { Hono } from "hono";
import { requirePermission, type AuthUser } from "../auth.js";
import { FOUNDER_TENANT_ID } from "../db/index.js";
import {
  createOmnichannelChannel,
  createOmnichannelRule,
  createScheduledReport,
  deleteOmnichannelChannel,
  deleteScheduledReport,
  dispatchOmnichannelAlert,
  getFinOpsOverview,
  getOmnichannelOverview,
  recordLlmUsage,
  runDueScheduledReports,
  upsertFinOpsBudget,
  type ChannelType,
  type EventCategory
} from "../services/omnichannel-finops.js";

export const omnichannelFinopsRoutes = new Hono();

omnichannelFinopsRoutes.get("/api/v1/omnichannel-finops/overview", async (c) => {
  const authUser = c.get("authUser" as never) as AuthUser | undefined;
  const tenantId = authUser?.activeTenantId || FOUNDER_TENANT_ID;
  const [omnichannel, finops] = await Promise.all([
    getOmnichannelOverview(),
    getFinOpsOverview(tenantId)
  ]);
  return c.json({ omnichannel, finops });
});

omnichannelFinopsRoutes.post("/api/v1/omnichannel/channels", requirePermission("omnichannel:manage"), async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const name = String(body.name || "").trim();
  const channelType = String(body.channelType || "webhook") as ChannelType;
  const endpointTarget = String(body.endpointTarget || "").trim();
  const secretToken = String(body.secretToken || "").trim();
  if (name.length < 2 || !["telegram", "whatsapp", "slack", "discord", "webhook", "email"].includes(channelType)) {
    return c.json({ error: "Invalid channel payload" }, 400);
  }
  try {
    const id = await createOmnichannelChannel({ name, channelType, endpointTarget, secretToken });
    return c.json({ ok: true, id }, 201);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Failed to create channel" }, 400);
  }
});

omnichannelFinopsRoutes.delete("/api/v1/omnichannel/channels/:id", requirePermission("omnichannel:manage"), async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "Invalid id" }, 400);
  return c.json({ ok: await deleteOmnichannelChannel(id) });
});

omnichannelFinopsRoutes.post("/api/v1/omnichannel/rules", requirePermission("omnichannel:manage"), async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const name = String(body.name || "").trim();
  const eventCategory = String(body.eventCategory || "all") as EventCategory;
  const minSeverity = String(body.minSeverity || "warn");
  const channelId = Number(body.channelId);
  const allowBidirectionalAck = body.allowBidirectionalAck !== false;
  if (name.length < 2 || !Number.isInteger(channelId) || channelId <= 0) {
    return c.json({ error: "Invalid rule payload" }, 400);
  }
  const id = await createOmnichannelRule({ name, eventCategory, minSeverity, channelId, allowBidirectionalAck });
  return c.json({ ok: true, id }, 201);
});

omnichannelFinopsRoutes.post("/api/v1/omnichannel/test-dispatch", requirePermission("omnichannel:manage"), async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const res = await dispatchOmnichannelAlert({
    eventCategory: (String(body.eventCategory || "all") as EventCategory),
    title: String(body.title || "Teste Roteador Omnichannel 360°"),
    message: String(body.message || "Validação de entrega omnichannel a partir do Painel 360."),
    dryRun: body.dryRun === true
  });
  return c.json({ ok: true, ...res });
});

omnichannelFinopsRoutes.post("/api/v1/omnichannel/scheduled-reports", requirePermission("omnichannel:manage"), async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const name = String(body.name || "").trim();
  const format = String(body.format || "pdf") as "pdf" | "xlsx" | "csv";
  const cadence = String(body.cadence || "daily") as "daily" | "weekly";
  const datasets = Array.isArray(body.datasets) ? body.datasets.map(String) : ["overview_host", "systems", "slos", "dora"];
  const channelId = body.channelId ? Number(body.channelId) : null;
  if (name.length < 2 || !["pdf", "xlsx", "csv"].includes(format) || !["daily", "weekly"].includes(cadence)) {
    return c.json({ error: "Invalid scheduled report payload" }, 400);
  }
  const id = await createScheduledReport({ name, format, cadence, datasets, channelId });
  return c.json({ ok: true, id }, 201);
});

omnichannelFinopsRoutes.delete("/api/v1/omnichannel/scheduled-reports/:id", requirePermission("omnichannel:manage"), async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "Invalid id" }, 400);
  return c.json({ ok: await deleteScheduledReport(id) });
});

omnichannelFinopsRoutes.post("/api/v1/omnichannel/scheduled-reports/:id/send", requirePermission("omnichannel:manage"), async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "Invalid id" }, 400);
  return c.json({ ok: true, ...(await runDueScheduledReports(id)) });
});

omnichannelFinopsRoutes.post("/api/v1/finops/budgets", requirePermission("finops:manage"), async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const systemSlug = String(body.systemSlug || "").trim();
  const monthlyBudgetAmount = Number(body.monthlyBudgetAmount);
  if (!/^[a-z0-9-]{2,64}$/.test(systemSlug) || !Number.isFinite(monthlyBudgetAmount) || monthlyBudgetAmount < 0) {
    return c.json({ error: "Invalid budget payload" }, 400);
  }
  await upsertFinOpsBudget(systemSlug, monthlyBudgetAmount);
  return c.json({ ok: true });
});

omnichannelFinopsRoutes.post("/api/v1/finops/llm-usage", requirePermission("finops:manage"), async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const systemSlug = String(body.systemSlug || "").trim();
  const provider = String(body.provider || "").trim();
  const model = String(body.model || "").trim();
  const promptTokens = Number(body.promptTokens || 0);
  const completionTokens = Number(body.completionTokens || 0);
  const costBrl = Number(body.costBrl || 0);
  if (!/^[a-z0-9-]{2,64}$/.test(systemSlug) || !provider || !model || costBrl < 0) {
    return c.json({ error: "Invalid LLM usage payload" }, 400);
  }
  await recordLlmUsage({ systemSlug, provider, model, promptTokens, completionTokens, costBrl });
  return c.json({ ok: true }, 201);
});
