import { Hono } from "hono";
import { clientIpFromHeaders, requirePermission, type AuthUser } from "../auth.js";
import { FOUNDER_TENANT_ID } from "../db/index.js";
import {
  buildEdgeAgentInstallCommand,
  completeEdgeCommand,
  dispatchPendingEdgeCommands,
  enqueueEdgeCommand,
  listTenantEdgeAgents,
  listTenantEdgeCommands,
  renderOutboundEdgeAgentScript,
  upsertEdgeAgentHeartbeat,
  VALID_EDGE_COMMANDS,
  type EdgeCommandType
} from "../services/edge-agents.js";

export const edgeAgentRoutes = new Hono();

function getUser(c: { get: (k: never) => unknown }): AuthUser {
  return (c.get("authUser" as never) as AuthUser) || {
    id: null,
    name: "operator",
    email: "",
    isRootToken: false,
    activeTenantId: FOUNDER_TENANT_ID,
    permissions: new Set<string>()
  };
}

// Public read-only agent script download (contains zero secrets; requires ARS_EDGE_API_KEY at runtime)
edgeAgentRoutes.get("/api/v1/edge/agent.mjs", (c) => {
  c.header("Content-Type", "application/javascript; charset=utf-8");
  c.header("Cache-Control", "public, max-age=300");
  return c.body(renderOutboundEdgeAgentScript());
});

// Outbound Heartbeat + Inventory Snapshot + Pull Pending Signed Commands (authenticated via `ingest:edge_agent`)
edgeAgentRoutes.post("/api/v1/edge/heartbeat", async (c) => {
  const user = getUser(c);
  const body = (await c.req.json()) as Record<string, unknown>;
  try {
    const out = await upsertEdgeAgentHeartbeat({
      tenantId: user.activeTenantId,
      agentKeyId: user.apiKeyId ?? null,
      hostname: String(body.hostname || ""),
      osInfo: typeof body.osInfo === "string" ? body.osInfo : undefined,
      agentVersion: typeof body.agentVersion === "string" ? body.agentVersion : undefined,
      ipAddress: clientIpFromHeaders((name) => c.req.header(name)),
      capabilities: Array.isArray(body.capabilities) ? body.capabilities.map(String) : undefined,
      hostMetrics: body.hostMetrics && typeof body.hostMetrics === "object" ? (body.hostMetrics as Record<string, unknown>) : undefined,
      containers: body.containers
    });
    return c.json({ ok: true, ...out });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Falha no heartbeat do edge agent" }, 400);
  }
});

edgeAgentRoutes.get("/api/v1/edge/commands/poll", async (c) => {
  const user = getUser(c);
  const agentId = (c.req.query("agentId") || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(agentId)) {
    return c.json({ error: "agentId inválido" }, 400);
  }
  const commands = await dispatchPendingEdgeCommands(user.activeTenantId, agentId);
  return c.json({ ok: true, commands });
});

edgeAgentRoutes.post("/api/v1/edge/commands/:id/result", async (c) => {
  const user = getUser(c);
  const commandId = c.req.param("id");
  if (!/^[0-9a-f-]{36}$/i.test(commandId)) {
    return c.json({ error: "commandId inválido" }, 400);
  }
  const body = (await c.req.json()) as Record<string, unknown>;
  const updated = await completeEdgeCommand({
    tenantId: user.activeTenantId,
    commandId,
    ok: body.ok !== false,
    result: body.result && typeof body.result === "object" ? (body.result as Record<string, unknown>) : {},
    errorMessage: typeof body.errorMessage === "string" ? body.errorMessage : undefined
  });
  return c.json({ ok: updated }, updated ? 200 : 404);
});

// Control Plane UI Endpoints for SaaS-4 Edge Agents
edgeAgentRoutes.get("/api/v1/edge/agents", async (c) => {
  const user = getUser(c);
  const [agents, commands] = await Promise.all([
    listTenantEdgeAgents(user.activeTenantId),
    listTenantEdgeCommands(user.activeTenantId, 30)
  ]);
  return c.json({
    tenantId: user.activeTenantId,
    installCommand: buildEdgeAgentInstallCommand(),
    validCommands: VALID_EDGE_COMMANDS,
    agents,
    commands
  });
});

edgeAgentRoutes.post("/api/v1/edge/commands", requirePermission("tenant:catalog"), async (c) => {
  const user = getUser(c);
  const body = (await c.req.json()) as Record<string, unknown>;
  try {
    const cmd = await enqueueEdgeCommand({
      tenantId: user.activeTenantId,
      agentId: String(body.agentId || ""),
      commandType: String(body.commandType || "ping") as EdgeCommandType,
      targetContainer: typeof body.targetContainer === "string" ? body.targetContainer : undefined,
      ttlSeconds: body.ttlSeconds !== undefined ? Number(body.ttlSeconds) : 60,
      requestedByUserId: user.id
    });
    return c.json({ ok: true, command: cmd }, 201);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Falha ao enfileirar comando remoto" }, 400);
  }
});
