import { Hono } from "hono";
import {
  createOmnichannelChannel,
  createOmnichannelRule,
  dispatchOmnichannelAlert,
  getFinOpsOverview,
  getOmnichannelOverview,
  handleBidirectionalAction,
  upsertFinOpsBudget,
  type ChannelType,
  type EventCategory
} from "../services/omnichannel-finops.js";

export const omnichannelFinopsRoutes = new Hono();

omnichannelFinopsRoutes.get("/api/v1/omnichannel-finops/overview", async (c) => {
  const [omnichannel, finops] = await Promise.all([
    getOmnichannelOverview(),
    getFinOpsOverview()
  ]);
  return c.json({ omnichannel, finops });
});

omnichannelFinopsRoutes.post("/api/v1/omnichannel/channels", async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const name = String(body.name || "").trim();
  const channelType = String(body.channelType || "webhook") as ChannelType;
  const endpointTarget = String(body.endpointTarget || "").trim();
  const secretToken = String(body.secretToken || "").trim();
  if (name.length < 2 || !["telegram", "whatsapp", "slack", "discord", "webhook", "email"].includes(channelType)) {
    return c.json({ error: "Invalid channel payload" }, 400);
  }
  const id = await createOmnichannelChannel({ name, channelType, endpointTarget, secretToken });
  return c.json({ ok: true, id }, 201);
});

omnichannelFinopsRoutes.post("/api/v1/omnichannel/rules", async (c) => {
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

omnichannelFinopsRoutes.post("/api/v1/omnichannel/test-dispatch", async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const res = await dispatchOmnichannelAlert({
    eventCategory: (String(body.eventCategory || "all") as EventCategory),
    title: String(body.title || "Teste Roteador Omnichannel 360°"),
    message: String(body.message || "Validação de entrega omnichannel a partir do Painel 360."),
    dryRun: body.dryRun === true
  });
  return c.json({ ok: true, ...res });
});

omnichannelFinopsRoutes.post("/api/v1/omnichannel/webhook-action", async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const incidentId = Number(body.incidentId);
  const command = String(body.command || "").toLowerCase() as "ack" | "mitigate" | "resolve";
  const actorName = String(body.actorName || "operator").trim();
  if (!Number.isInteger(incidentId) || incidentId <= 0 || !["ack", "mitigate", "resolve"].includes(command)) {
    return c.json({ error: "Invalid bidirectional action" }, 400);
  }
  try {
    await handleBidirectionalAction({ incidentId, command, actorName, note: typeof body.note === "string" ? body.note : undefined });
    return c.json({ ok: true });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Action failed" }, 400);
  }
});

omnichannelFinopsRoutes.post("/api/v1/finops/budgets", async (c) => {
  const body = (await c.req.json()) as Record<string, unknown>;
  const systemSlug = String(body.systemSlug || "").trim();
  const monthlyBudgetAmount = Number(body.monthlyBudgetAmount);
  if (!/^[a-z0-9-]{2,64}$/.test(systemSlug) || !Number.isFinite(monthlyBudgetAmount) || monthlyBudgetAmount < 0) {
    return c.json({ error: "Invalid budget payload" }, 400);
  }
  await upsertFinOpsBudget(systemSlug, monthlyBudgetAmount);
  return c.json({ ok: true });
});
