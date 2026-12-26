import { Hono } from "hono";
import { z } from "zod";
import { clientIpFromHeaders } from "../auth.js";
import { listOpsAudit, recordOpsAudit } from "../services/audit.js";
import { getSecurityLogs, getTempoTraces } from "../services/observability.js";
import { callOpsAgent } from "../services/ops.js";

export const opsRoutes = new Hono();

const IP_OR_CIDR_RE = /^[0-9a-fA-F:./]{3,48}$/;
const CONTAINER_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{1,120}$/;
const REASON_RE = /^[A-Za-z0-9 .,:/_-]{3,120}$/;

const securityActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("crowdsec_ban"),
    ip: z.string().regex(IP_OR_CIDR_RE),
    duration: z.enum(["1h", "4h", "12h", "24h", "48h", "72h", "168h"]).default("4h"),
    reason: z.string().regex(REASON_RE).default("painel-360-manual")
  }),
  z.object({
    action: z.literal("crowdsec_unban"),
    ip: z.string().regex(IP_OR_CIDR_RE)
  }),
  z.object({
    action: z.literal("fail2ban_ban"),
    ip: z.string().regex(IP_OR_CIDR_RE)
  }),
  z.object({
    action: z.literal("fail2ban_unban"),
    ip: z.string().regex(IP_OR_CIDR_RE)
  }),
  z.object({
    action: z.literal("cloudflare_sync")
  }),
  z.object({
    action: z.literal("pqc_audit")
  }),
  z.object({
    action: z.literal("sec_maintenance"),
    window: z.enum(["30m", "1h", "2h", "fim"])
  }),
  z.object({
    action: z.literal("sec_accept_baseline"),
    confirm: z.literal("CONFIRMAR")
  })
]);

const opsActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("container_logs"),
    container: z.string().regex(CONTAINER_RE),
    tail: z.number().int().min(10).max(300).default(80)
  }),
  z.object({
    action: z.literal("container_restart"),
    container: z.string().regex(CONTAINER_RE),
    confirm: z.string().max(16).optional()
  }),
  z.object({
    action: z.literal("service_restart"),
    service: z.enum([
      "pqc-ipset",
      "earlyoom",
      "coletor-seguranca",
      "coletor-saude",
      "coletor-dados",
      "hermes-projects-gate",
      "hermes-wake-gate",
      "fail2ban",
      "crowdsec-firewall-bouncer",
      "cloudflared",
      "contdigital-proxy-network"
    ]),
    confirm: z.literal("CONFIRMAR")
  }),
  z.object({
    action: z.literal("hermes_check"),
    project: z.enum([
      "ars-factory",
      "cidade-do-agro",
      "contdigital",
      "sistema-insight",
      "tempo-agro",
      "colibri",
      "edital-reader",
      "legalpro",
      "marketing",
      "aios-matraix"
    ])
  }),
  z.object({
    action: z.literal("backup_trigger"),
    target: z.enum(["ars-factory-restic", "backup-colibri-pg"])
  }),
  z.object({
    action: z.literal("restic_unlock"),
    confirm: z.literal("CONFIRMAR")
  }),
  z.object({
    action: z.literal("docker_prune_safe"),
    confirm: z.literal("CONFIRMAR")
  }),
  z.object({
    action: z.literal("journal_vacuum"),
    confirm: z.literal("CONFIRMAR")
  })
]);

opsRoutes.get("/api/v1/observability/kuma", async (c) => {
  const res = await callOpsAgent("/v1/kuma/monitors", { timeoutMs: 4500 });
  if (!res.available) {
    return c.json({ available: false, total: 0, up: 0, down: 0, monitors: [], error: res.error });
  }
  return c.json(res.data);
});

opsRoutes.get("/api/v1/observability/tempo", async (c) => {
  const limit = Number(c.req.query("limit") || 20);
  return c.json(await getTempoTraces(Number.isFinite(limit) ? limit : 20));
});

opsRoutes.get("/api/v1/security/live", async (c) => {
  const [agentRes, securityLogs, audit] = await Promise.all([
    callOpsAgent("/v1/security/status", { timeoutMs: 12000 }),
    getSecurityLogs(30),
    listOpsAudit(25)
  ]);
  return c.json({
    available: agentRes.available,
    error: agentRes.error,
    live: agentRes.data ?? null,
    logs: securityLogs,
    audit: audit.filter((a) => a.category === "security")
  });
});

opsRoutes.post("/api/v1/security/actions", async (c) => {
  const raw = await c.req.json();
  const parsed = securityActionSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: "Invalid security action payload" }, 400);

  const body = parsed.data;
  const actorIp = clientIpFromHeaders((name) => c.req.header(name));
  const target = "ip" in body ? body.ip : "window" in body ? body.window : body.action;
  const confirmProvided = "confirm" in body && body.confirm === "CONFIRMAR";

  const agentRes = await callOpsAgent<{
    ok?: boolean;
    stdout?: string;
    stderr?: string;
    durationMs?: number;
    target?: string;
    error?: string;
  }>("/v1/security/action", { method: "POST", body, timeoutMs: 65000 });

  const excerpt = [agentRes.data?.stdout, agentRes.data?.stderr, agentRes.error].filter(Boolean).join("\n").slice(0, 4000);
  const ok = agentRes.available && agentRes.status === 200 && agentRes.data?.ok !== false;

  await recordOpsAudit({
    category: "security",
    action: body.action,
    target: agentRes.data?.target || target,
    actorIp,
    confirmProvided,
    ok,
    statusCode: agentRes.status,
    durationMs: agentRes.data?.durationMs ?? 0,
    params: { ...body, confirm: undefined },
    outputExcerpt: excerpt
  });

  if (!agentRes.available) {
    return c.json({ error: agentRes.error || "Ops agent unavailable", ok: false }, 503);
  }
  return c.json(agentRes.data ?? { ok }, agentRes.status as 200 | 400 | 403 | 409 | 500);
});

opsRoutes.get("/api/v1/ops/live", async (c) => {
  const [agentRes, audit] = await Promise.all([
    callOpsAgent("/v1/ops/status", { timeoutMs: 12000 }),
    listOpsAudit(35)
  ]);
  return c.json({
    available: agentRes.available,
    error: agentRes.error,
    live: agentRes.data ?? null,
    audit
  });
});

opsRoutes.post("/api/v1/ops/actions", async (c) => {
  const raw = await c.req.json();
  const parsed = opsActionSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: "Invalid ops action payload" }, 400);

  const body = parsed.data;
  const actorIp = clientIpFromHeaders((name) => c.req.header(name));
  const target = "container" in body ? body.container
    : "service" in body ? body.service
    : "project" in body ? body.project
    : "target" in body ? body.target
    : body.action;
  const confirmProvided = "confirm" in body && body.confirm === "CONFIRMAR";

  const agentRes = await callOpsAgent<{
    ok?: boolean;
    stdout?: string;
    stderr?: string;
    durationMs?: number;
    target?: string;
    error?: string;
  }>("/v1/ops/action", { method: "POST", body, timeoutMs: 65000 });

  const excerpt = [agentRes.data?.stdout, agentRes.data?.stderr, agentRes.error].filter(Boolean).join("\n").slice(0, 4000);
  const ok = agentRes.available && agentRes.status === 200 && (agentRes.data?.ok !== false || body.action === "hermes_check");

  // Skip noisy audit inserts on read-only container_logs inspection if preferred, or audit everything!
  await recordOpsAudit({
    category: "ops",
    action: body.action,
    target: agentRes.data?.target || target,
    actorIp,
    confirmProvided,
    ok,
    statusCode: agentRes.status,
    durationMs: agentRes.data?.durationMs ?? 0,
    params: { ...body, confirm: undefined },
    outputExcerpt: excerpt
  });

  if (!agentRes.available) {
    return c.json({ error: agentRes.error || "Ops agent unavailable", ok: false }, 503);
  }
  return c.json(agentRes.data ?? { ok }, agentRes.status as 200 | 400 | 403 | 409 | 500);
});

opsRoutes.get("/api/v1/ops/audit", async (c) => {
  const limit = Number(c.req.query("limit") || 50);
  return c.json({ items: await listOpsAudit(Number.isFinite(limit) ? limit : 50) });
});
