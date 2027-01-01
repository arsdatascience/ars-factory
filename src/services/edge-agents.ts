import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { config } from "../config.js";
import { FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { getRuntimePqcKeys, pqcSignMlDsa65 } from "./pqc-crypto.js";

export const VALID_EDGE_COMMANDS = [
  "container_inspect",
  "container_logs",
  "container_restart",
  "host_df",
  "ping"
] as const;

export type EdgeCommandType = (typeof VALID_EDGE_COMMANDS)[number];

export interface EdgeContainerSnapshotItem {
  name: string;
  image: string;
  status: string;
  state: string;
  cpuPercent?: number;
  memoryBytes?: number;
}

export interface EdgeAgentView {
  id: string;
  tenantId: string;
  hostname: string;
  osInfo: string;
  agentVersion: string;
  ipAddress: string;
  status: "online" | "stale" | "offline";
  capabilities: string[];
  hostMetrics: Record<string, unknown>;
  containersSnapshot: EdgeContainerSnapshotItem[];
  containersCount: number;
  lastHeartbeatAt: string;
  createdAt: string;
}

export interface EdgeCommandView {
  id: string;
  tenantId: string;
  agentId: string;
  hostname?: string;
  commandType: EdgeCommandType;
  targetContainer: string;
  payload: Record<string, unknown>;
  signatureHmac: string;
  pqcSignature?: string;
  pqcKeyId?: string;
  status: "queued" | "dispatched" | "completed" | "failed" | "expired";
  resultPayload: Record<string, unknown>;
  errorMessage: string;
  expiresAt: string;
  dispatchedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

const CONTAINER_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{1,120}$/;

function edgeSigningKey(): string {
  return config.edgeSigningKey || config.apiSecretToken || "ars-factory-edge-dev-signing-key";
}

export function signEdgeCommand(input: {
  commandId: string;
  tenantId: string;
  agentId: string;
  commandType: string;
  targetContainer: string;
  expiresAtIso: string;
}): string {
  const canonical = [
    input.commandId,
    input.tenantId,
    input.agentId,
    input.commandType,
    input.targetContainer,
    input.expiresAtIso
  ].join("|");
  return createHmac("sha256", edgeSigningKey()).update(canonical, "utf8").digest("hex");
}

export function verifyEdgeCommandSignature(
  input: {
    commandId: string;
    tenantId: string;
    agentId: string;
    commandType: string;
    targetContainer: string;
    expiresAtIso: string;
  },
  candidateHmac: string
): boolean {
  const expected = Buffer.from(signEdgeCommand(input), "utf8");
  const actual = Buffer.from(String(candidateHmac || "").trim().toLowerCase(), "utf8");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function sanitizeContainersSnapshot(raw: unknown): EdgeContainerSnapshotItem[] {
  if (!Array.isArray(raw)) return [];
  const items: EdgeContainerSnapshotItem[] = [];
  for (const entry of raw.slice(0, 250)) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const name = String(obj.name || "").trim().slice(0, 120);
    if (!name) continue;
    items.push({
      name,
      image: String(obj.image || "").trim().slice(0, 160),
      status: String(obj.status || "").trim().slice(0, 64),
      state: String(obj.state || "running").trim().slice(0, 32),
      cpuPercent: obj.cpuPercent !== undefined ? Number(Number(obj.cpuPercent).toFixed(2)) : undefined,
      memoryBytes: obj.memoryBytes !== undefined ? Math.max(0, Math.floor(Number(obj.memoryBytes))) : undefined
    });
  }
  return items;
}

export async function upsertEdgeAgentHeartbeat(input: {
  tenantId: string;
  agentKeyId?: string | null;
  hostname: string;
  osInfo?: string;
  agentVersion?: string;
  ipAddress?: string;
  capabilities?: string[];
  hostMetrics?: Record<string, unknown>;
  containers?: unknown;
}): Promise<{
  agentId: string;
  status: "online";
  maxContainersQuota: number;
  commands: EdgeCommandView[];
}> {
  if (!pool) throw new Error("Database unavailable");
  const hostname = String(input.hostname || "").trim().slice(0, 140);
  if (!/^[A-Za-z0-9._-]{2,140}$/.test(hostname)) {
    throw new Error("Hostname do edge agent inválido.");
  }

  const containers = sanitizeContainersSnapshot(input.containers);
  const quotaRes = await pool.query<{ max_containers: number }>(
    `SELECT COALESCE(
       (SELECT max_containers FROM tenant_b2b_contracts WHERE tenant_id = $1::uuid AND status = 'active' ORDER BY id DESC LIMIT 1),
       100
     ) AS max_containers`,
    [input.tenantId]
  );
  const maxContainersQuota = Number(quotaRes.rows[0]?.max_containers ?? 100);
  const cappedContainers = containers.slice(0, maxContainersQuota);

  const capabilities = Array.isArray(input.capabilities) && input.capabilities.length > 0
    ? input.capabilities.map((c) => String(c).trim().slice(0, 48)).filter(Boolean).slice(0, 12)
    : ["inventory", "container_inspect", "container_logs", "host_df"];

  const hostMetrics = input.hostMetrics && typeof input.hostMetrics === "object"
    ? {
        cpuPercent: Number(Number((input.hostMetrics as Record<string, unknown>).cpuPercent || 0).toFixed(2)),
        memUsedPercent: Number(Number((input.hostMetrics as Record<string, unknown>).memUsedPercent || 0).toFixed(2)),
        diskUsedPercent: Number(Number((input.hostMetrics as Record<string, unknown>).diskUsedPercent || 0).toFixed(2)),
        load1m: Number(Number((input.hostMetrics as Record<string, unknown>).load1m || 0).toFixed(2)),
        uptimeSec: Math.max(0, Math.floor(Number((input.hostMetrics as Record<string, unknown>).uptimeSec || 0)))
      }
    : {};

  const newId = randomUUID();
  const upRes = await pool.query<{ id: string }>(
    `INSERT INTO edge_agents (
       id, tenant_id, agent_key_id, hostname, os_info, agent_version, ip_address,
       status, capabilities, host_metrics, containers_snapshot, containers_count, last_heartbeat_at
     ) VALUES (
       $1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7,
       'online', $8::jsonb, $9::jsonb, $10::jsonb, $11, NOW()
     )
     ON CONFLICT (tenant_id, hostname) DO UPDATE SET
       agent_key_id = COALESCE(EXCLUDED.agent_key_id, edge_agents.agent_key_id),
       os_info = EXCLUDED.os_info,
       agent_version = EXCLUDED.agent_version,
       ip_address = EXCLUDED.ip_address,
       status = 'online',
       capabilities = EXCLUDED.capabilities,
       host_metrics = EXCLUDED.host_metrics,
       containers_snapshot = EXCLUDED.containers_snapshot,
       containers_count = EXCLUDED.containers_count,
       last_heartbeat_at = NOW()
     RETURNING id::text`,
    [
      newId,
      input.tenantId,
      input.agentKeyId || null,
      hostname,
      String(input.osInfo || "").trim().slice(0, 140),
      String(input.agentVersion || "1.0.0").trim().slice(0, 32),
      String(input.ipAddress || "").trim().slice(0, 64),
      JSON.stringify(capabilities),
      JSON.stringify(hostMetrics),
      JSON.stringify(cappedContainers),
      cappedContainers.length
    ]
  );

  const agentId = upRes.rows[0].id;
  const commands = await dispatchPendingEdgeCommands(input.tenantId, agentId);
  return {
    agentId,
    status: "online",
    maxContainersQuota,
    commands
  };
}

export async function dispatchPendingEdgeCommands(tenantId: string, agentId: string): Promise<EdgeCommandView[]> {
  if (!pool) return [];
  // Expire stale queued commands first (fail-closed short TTL)
  await pool.query(
    `UPDATE edge_agent_commands
     SET status = 'expired'
     WHERE tenant_id = $1::uuid AND agent_id = $2::uuid AND status = 'queued' AND expires_at <= NOW()`,
    [tenantId, agentId]
  );

  const res = await pool.query<{
    id: string;
    tenant_id: string;
    agent_id: string;
    command_type: EdgeCommandType;
    target_container: string;
    payload: Record<string, unknown>;
    signature_hmac: string;
    pqc_signature: string;
    pqc_key_id: string;
    status: EdgeCommandView["status"];
    result_payload: Record<string, unknown>;
    error_message: string;
    expires_at: string;
    dispatched_at: string | null;
    completed_at: string | null;
    created_at: string;
  }>(
    `UPDATE edge_agent_commands
     SET status = 'dispatched', dispatched_at = NOW()
     WHERE id IN (
       SELECT id FROM edge_agent_commands
       WHERE tenant_id = $1::uuid AND agent_id = $2::uuid AND status = 'queued' AND expires_at > NOW()
       ORDER BY created_at ASC
       LIMIT 5
     )
     RETURNING id::text, tenant_id::text, agent_id::text, command_type, target_container,
               payload, signature_hmac, pqc_signature, pqc_key_id, status, result_payload, error_message,
               expires_at::text, dispatched_at::text, completed_at::text, created_at::text`,
    [tenantId, agentId]
  );

  return res.rows.map((r) => ({
    id: r.id,
    tenantId: r.tenant_id,
    agentId: r.agent_id,
    commandType: r.command_type,
    targetContainer: r.target_container,
    payload: r.payload || {},
    signatureHmac: r.signature_hmac,
    pqcSignature: r.pqc_signature || undefined,
    pqcKeyId: r.pqc_key_id || undefined,
    status: r.status,
    resultPayload: r.result_payload || {},
    errorMessage: r.error_message || "",
    expiresAt: r.expires_at,
    dispatchedAt: r.dispatched_at,
    completedAt: r.completed_at,
    createdAt: r.created_at
  }));
}

export async function enqueueEdgeCommand(input: {
  tenantId: string;
  agentId: string;
  commandType: EdgeCommandType;
  targetContainer?: string;
  payload?: Record<string, unknown>;
  ttlSeconds?: number;
  requestedByUserId?: number | null;
}): Promise<EdgeCommandView> {
  if (!pool) throw new Error("Database unavailable");
  if (!VALID_EDGE_COMMANDS.includes(input.commandType)) {
    throw new Error("Tipo de comando remoto não permitido.");
  }
  const target = String(input.targetContainer || "").trim();
  if (["container_inspect", "container_logs", "container_restart"].includes(input.commandType) && !CONTAINER_NAME_RE.test(target)) {
    throw new Error("Nome de container alvo inválido.");
  }

  const agentRes = await pool.query<{ id: string }>(
    `SELECT id::text FROM edge_agents WHERE id = $1::uuid AND tenant_id = $2::uuid LIMIT 1`,
    [input.agentId, input.tenantId]
  );
  if (!agentRes.rowCount) {
    throw new Error("Edge agent não encontrado neste workspace.");
  }

  const ttlSec = Math.max(15, Math.min(300, Math.floor(Number(input.ttlSeconds || 60))));
  const commandId = randomUUID();
  const expiresAtDate = new Date(Date.now() + ttlSec * 1000);
  const expiresAtIso = expiresAtDate.toISOString();
  const signatureHmac = signEdgeCommand({
    commandId,
    tenantId: input.tenantId,
    agentId: input.agentId,
    commandType: input.commandType,
    targetContainer: target,
    expiresAtIso
  });
  const canonicalCmd = [commandId, input.tenantId, input.agentId, input.commandType, target, expiresAtIso].join("|");
  const pqcKeys = getRuntimePqcKeys();
  const pqcSignature = pqcKeys.dsaPrivateKeyPem ? pqcSignMlDsa65(canonicalCmd, pqcKeys.dsaPrivateKeyPem) : "";
  const pqcKeyId = pqcSignature ? pqcKeys.keyId || "" : "";

  const ins = await pool.query<{ created_at: string }>(
    `INSERT INTO edge_agent_commands (
       id, tenant_id, agent_id, command_type, target_container, payload, signature_hmac, pqc_signature, pqc_key_id, status, requested_by, expires_at
     ) VALUES (
       $1::uuid, $2::uuid, $3::uuid, $4, $5, $6::jsonb, $7, $8, $9, 'queued', $10, $11::timestamptz
     )
     RETURNING created_at::text`,
    [
      commandId,
      input.tenantId,
      input.agentId,
      input.commandType,
      target,
      JSON.stringify(input.payload || {}),
      signatureHmac,
      pqcSignature,
      pqcKeyId,
      input.requestedByUserId ?? null,
      expiresAtIso
    ]
  );

  return {
    id: commandId,
    tenantId: input.tenantId,
    agentId: input.agentId,
    commandType: input.commandType,
    targetContainer: target,
    payload: input.payload || {},
    signatureHmac,
    pqcSignature: pqcSignature || undefined,
    pqcKeyId: pqcKeyId || undefined,
    status: "queued",
    resultPayload: {},
    errorMessage: "",
    expiresAt: expiresAtIso,
    dispatchedAt: null,
    completedAt: null,
    createdAt: ins.rows[0].created_at
  };
}

export async function completeEdgeCommand(input: {
  tenantId: string;
  commandId: string;
  ok: boolean;
  result?: Record<string, unknown>;
  errorMessage?: string;
}): Promise<boolean> {
  if (!pool) throw new Error("Database unavailable");
  const nextStatus = input.ok ? "completed" : "failed";
  const resultJson = JSON.stringify(input.result || {}).slice(0, 32768);
  const res = await pool.query(
    `UPDATE edge_agent_commands
     SET status = $3,
         result_payload = $4::jsonb,
         error_message = $5,
         completed_at = NOW()
     WHERE id = $1::uuid AND tenant_id = $2::uuid AND status IN ('queued', 'dispatched')`,
    [
      input.commandId,
      input.tenantId,
      nextStatus,
      resultJson,
      String(input.errorMessage || "").slice(0, 1000)
    ]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function listTenantEdgeAgents(tenantId = FOUNDER_TENANT_ID): Promise<EdgeAgentView[]> {
  if (!pool) return [];
  const res = await pool.query<{
    id: string;
    tenant_id: string;
    hostname: string;
    os_info: string;
    agent_version: string;
    ip_address: string;
    status: string;
    capabilities: string[];
    host_metrics: Record<string, unknown>;
    containers_snapshot: EdgeContainerSnapshotItem[];
    containers_count: number;
    last_heartbeat_at: string;
    created_at: string;
    age_seconds: number;
  }>(
    `SELECT id::text, tenant_id::text, hostname, os_info, agent_version, ip_address,
            status, capabilities, host_metrics, containers_snapshot, containers_count,
            last_heartbeat_at::text, created_at::text,
            EXTRACT(EPOCH FROM (NOW() - last_heartbeat_at))::int AS age_seconds
     FROM edge_agents
     WHERE tenant_id = $1::uuid
     ORDER BY last_heartbeat_at DESC`,
    [tenantId]
  );

  return res.rows.map((r) => ({
    id: r.id,
    tenantId: r.tenant_id,
    hostname: r.hostname,
    osInfo: r.os_info,
    agentVersion: r.agent_version,
    ipAddress: r.ip_address,
    status: r.age_seconds > 180 ? "offline" : r.age_seconds > 60 ? "stale" : "online",
    capabilities: Array.isArray(r.capabilities) ? r.capabilities : [],
    hostMetrics: r.host_metrics || {},
    containersSnapshot: Array.isArray(r.containers_snapshot) ? r.containers_snapshot : [],
    containersCount: Number(r.containers_count || 0),
    lastHeartbeatAt: r.last_heartbeat_at,
    createdAt: r.created_at
  }));
}

export async function listTenantEdgeCommands(tenantId = FOUNDER_TENANT_ID, limit = 30): Promise<EdgeCommandView[]> {
  if (!pool) return [];
  const res = await pool.query<{
    id: string;
    tenant_id: string;
    agent_id: string;
    hostname: string;
    command_type: EdgeCommandType;
    target_container: string;
    payload: Record<string, unknown>;
    signature_hmac: string;
    pqc_signature: string;
    pqc_key_id: string;
    status: EdgeCommandView["status"];
    result_payload: Record<string, unknown>;
    error_message: string;
    expires_at: string;
    dispatched_at: string | null;
    completed_at: string | null;
    created_at: string;
  }>(
    `SELECT c.id::text, c.tenant_id::text, c.agent_id::text, a.hostname,
            c.command_type, c.target_container, c.payload, c.signature_hmac,
            CASE WHEN c.status = 'queued' AND c.expires_at <= NOW() THEN 'expired' ELSE c.status END AS status,
            c.result_payload, c.error_message, c.expires_at::text,
            c.dispatched_at::text, c.completed_at::text, c.created_at::text
     FROM edge_agent_commands c
     JOIN edge_agents a ON a.id = c.agent_id
     WHERE c.tenant_id = $1::uuid
     ORDER BY c.created_at DESC
     LIMIT $2`,
    [tenantId, Math.max(1, Math.min(100, limit))]
  );
  return res.rows.map((r) => ({
    id: r.id,
    tenantId: r.tenant_id,
    agentId: r.agent_id,
    hostname: r.hostname,
    commandType: r.command_type,
    targetContainer: r.target_container,
    payload: r.payload || {},
    signatureHmac: r.signature_hmac,
    pqcSignature: r.pqc_signature || undefined,
    pqcKeyId: r.pqc_key_id || undefined,
    status: r.status,
    resultPayload: r.result_payload || {},
    errorMessage: r.error_message || "",
    expiresAt: r.expires_at,
    dispatchedAt: r.dispatched_at,
    completedAt: r.completed_at,
    createdAt: r.created_at
  }));
}

export function buildEdgeAgentInstallCommand(opts: { baseUrl?: string; apiKeyPlaceholder?: string } = {}): string {
  const baseUrl = (opts.baseUrl || config.saasPublicBaseUrl).replace(/\/+$/, "");
  const token = opts.apiKeyPlaceholder || "ars_ing_SUA_CHAVE_EDGE_AGENT";
  return [
    `docker run -d --name ars-edge-agent --restart unless-stopped`,
    `-e ARS_CONTROL_PLANE_URL="${baseUrl}"`,
    `-e ARS_EDGE_API_KEY="${token}"`,
    `-v /var/run/docker.sock:/var/run/docker.sock:ro`,
    `node:22-alpine sh -c 'node -e "fetch(process.env.ARS_CONTROL_PLANE_URL+\\"/api/v1/edge/agent.mjs\\").then(r=>r.text()).then(s=>require(\\"fs\\").writeFileSync(\\"/tmp/agent.mjs\\",s)).then(()=>import(\\"/tmp/agent.mjs\\"))"'`
  ].join(" ");
}

/**
 * Zero-dependency outbound Node.js edge agent script served over HTTPS.
 * Connects outbound via HTTPS to `/api/v1/edge/heartbeat` & `/api/v1/edge/commands/poll`.
 */
export function renderOutboundEdgeAgentScript(): string {
  return `// Ars Observabilidade 360 - Outbound Edge Agent (v1.0.0)
import { execFile } from "node:child_process";
import os from "node:os";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const CONTROL_PLANE = (process.env.ARS_CONTROL_PLANE_URL || "https://ars-observabilidade360.arsdatascience.com").replace(/\\/+$/, "");
const API_KEY = process.env.ARS_EDGE_API_KEY || "";
const INTERVAL_MS = Math.max(10_000, Number(process.env.ARS_EDGE_INTERVAL_MS || 30_000));

if (!API_KEY) {
  console.error("ARS_EDGE_API_KEY is required");
  process.exit(1);
}

async function listDockerContainers() {
  try {
    const { stdout } = await execFileAsync("docker", ["ps", "--format", "{{.Names}}\\t{{.Image}}\\t{{.Status}}\\t{{.State}}"], { timeout: 5000 });
    return stdout.trim().split("\\n").filter(Boolean).map((line) => {
      const [name, image, status, state] = line.split("\\t");
      return { name, image, status, state };
    });
  } catch {
    return [];
  }
}

async function executeCommand(cmd) {
  if (cmd.commandType === "ping") return { pong: true, ts: new Date().toISOString(), host: os.hostname() };
  if (cmd.commandType === "host_df") {
    const { stdout } = await execFileAsync("df", ["-h", "/"], { timeout: 5000 });
    return { output: stdout.trim() };
  }
  if (cmd.commandType === "container_logs" && cmd.targetContainer) {
    const { stdout } = await execFileAsync("docker", ["logs", "--tail", "60", cmd.targetContainer], { timeout: 8000 });
    return { logs: stdout.slice(-8000) };
  }
  if (cmd.commandType === "container_inspect" && cmd.targetContainer) {
    const { stdout } = await execFileAsync("docker", ["inspect", cmd.targetContainer], { timeout: 5000 });
    return { inspect: JSON.parse(stdout)[0]?.State || {} };
  }
  throw new Error("Unsupported commandType: " + cmd.commandType);
}

async function tick() {
  const containers = await listDockerContainers();
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const payload = {
    hostname: os.hostname(),
    osInfo: \`\${os.type()} \${os.release()} (\${os.arch()})\`,
    agentVersion: "1.0.0",
    hostMetrics: {
      load1m: os.loadavg()[0],
      memUsedPercent: totalMem > 0 ? Number((((totalMem - freeMem) / totalMem) * 100).toFixed(2)) : 0,
      uptimeSec: Math.floor(os.uptime())
    },
    containers
  };
  const res = await fetch(\`\${CONTROL_PLANE}/api/v1/edge/heartbeat\`, {
    method: "POST",
    headers: { Authorization: \`Bearer \${API_KEY}\`, "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  for (const cmd of data.commands || []) {
    try {
      const result = await executeCommand(cmd);
      await fetch(\`\${CONTROL_PLANE}/api/v1/edge/commands/\${cmd.id}/result\`, {
        method: "POST",
        headers: { Authorization: \`Bearer \${API_KEY}\`, "Content-Type": "application/json" },
        body: JSON.stringify({ ok: true, result })
      });
    } catch (err) {
      await fetch(\`\${CONTROL_PLANE}/api/v1/edge/commands/\${cmd.id}/result\`, {
        method: "POST",
        headers: { Authorization: \`Bearer \${API_KEY}\`, "Content-Type": "application/json" },
        body: JSON.stringify({ ok: false, errorMessage: err?.message || "Command failed" })
      });
    }
  }
}

void tick();
setInterval(() => void tick().catch((err) => console.error("Heartbeat error:", err.message)), INTERVAL_MS);
`;
}
