import { FOUNDER_TENANT_ID, pool } from "../db/index.js";
import { decryptSecret, encryptSecret, isEncryptedSecret } from "./crypto-vault.js";
import { getObservabilityOverview } from "./observability.js";
import { scrubText } from "./privacy-scrubber.js";
import { transitionIncidentStatus } from "./p0-governance.js";

export type ChannelType = "telegram" | "whatsapp" | "slack" | "discord" | "webhook" | "email";
export type EventCategory = "incident_sev1" | "incident_sev2" | "slo_burn" | "security_cve" | "ebpf_alert" | "anomaly" | "budget_alert" | "all";

export interface OmnichannelChannelRecord {
  id: number;
  name: string;
  channelType: ChannelType;
  endpointTarget: string;
  enabled: boolean;
  updatedAt: string;
}

export interface OmnichannelRuleRecord {
  id: number;
  name: string;
  eventCategory: EventCategory;
  minSeverity: string;
  channelId: number;
  channelName: string;
  channelType: string;
  allowBidirectionalAck: boolean;
  enabled: boolean;
}

export interface OmnichannelDeliveryRecord {
  id: number;
  channelName: string;
  eventCategory: string;
  title: string;
  status: string;
  responseDetail: string;
  deliveredAt: string;
}

export interface FinOpsSystemCost {
  systemSlug: string;
  systemName: string;
  containers: number;
  vcpusUsed: number;
  ramGb: number;
  diskGb: number;
  llmCost: number;
  monthlyProjectedCost: number;
  monthlyBudget: number;
  budgetUtilizationPct: number;
  overBudget: boolean;
}

export async function getOmnichannelOverview() {
  if (!pool) return { available: false, channels: [], rules: [], deliveries: [], scheduledReports: [] };
  const [chRes, ruleRes, delRes, repRes] = await Promise.all([
    pool.query(`SELECT id, name, channel_type, endpoint_target, enabled, updated_at FROM omnichannel_channels ORDER BY id ASC`),
    pool.query(`
      SELECT r.*, c.name AS channel_name, c.channel_type
      FROM omnichannel_routing_rules r
      JOIN omnichannel_channels c ON c.id = r.channel_id
      ORDER BY r.id ASC
    `),
    pool.query(`
      SELECT d.id, COALESCE(c.name, '—') AS channel_name, d.event_category, d.title, d.status, d.response_detail, d.delivered_at
      FROM omnichannel_deliveries d
      LEFT JOIN omnichannel_channels c ON c.id = d.channel_id
      ORDER BY d.delivered_at DESC LIMIT 40
    `),
    pool.query(`
      SELECT s.*, c.name AS channel_name
      FROM scheduled_reports s
      LEFT JOIN omnichannel_channels c ON c.id = s.channel_id
      ORDER BY s.id ASC
    `)
  ]);
  return {
    available: true,
    channels: chRes.rows.map((r: Record<string, unknown>) => ({
      id: Number(r.id),
      name: String(r.name),
      channelType: r.channel_type as ChannelType,
      endpointTarget: String(r.endpoint_target || ""),
      enabled: Boolean(r.enabled),
      updatedAt: new Date(String(r.updated_at)).toISOString()
    })),
    rules: ruleRes.rows.map((r: Record<string, unknown>) => ({
      id: Number(r.id),
      name: String(r.name),
      eventCategory: r.event_category as EventCategory,
      minSeverity: String(r.min_severity),
      channelId: Number(r.channel_id),
      channelName: String(r.channel_name),
      channelType: String(r.channel_type),
      allowBidirectionalAck: Boolean(r.allow_bidirectional_ack),
      enabled: Boolean(r.enabled)
    })),
    deliveries: delRes.rows.map((r: Record<string, unknown>) => ({
      id: Number(r.id),
      channelName: String(r.channel_name),
      eventCategory: String(r.event_category),
      title: String(r.title),
      status: String(r.status),
      responseDetail: String(r.response_detail || ""),
      deliveredAt: new Date(String(r.delivered_at)).toISOString()
    })),
    scheduledReports: repRes.rows.map((r: Record<string, unknown>) => ({
      id: Number(r.id),
      name: String(r.name),
      format: String(r.format),
      cadence: String(r.cadence),
      channelName: r.channel_name ? String(r.channel_name) : "—",
      enabled: Boolean(r.enabled),
      lastSentAt: r.last_sent_at ? new Date(String(r.last_sent_at)).toISOString() : null
    }))
  };
}

export function isSafeExternalWebhookUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^fc00:|^fd[0-9a-f]{2}:|^fe80:/i.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function createOmnichannelChannel(input: {
  name: string;
  channelType: ChannelType;
  endpointTarget: string;
  secretToken?: string;
}): Promise<number> {
  if (!pool) throw new Error("Database unavailable");
  if (input.endpointTarget && /^https?:\/\//i.test(input.endpointTarget) && !isSafeExternalWebhookUrl(input.endpointTarget)) {
    throw new Error("URL de webhook insegura (SSRF bloqueado): use HTTPS público.");
  }
  const encryptedToken = input.secretToken ? encryptSecret(input.secretToken) : "";
  const res = await pool.query(
    `INSERT INTO omnichannel_channels (name, channel_type, endpoint_target, secret_token)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (name) DO UPDATE SET
       channel_type = EXCLUDED.channel_type,
       endpoint_target = EXCLUDED.endpoint_target,
       secret_token = CASE WHEN EXCLUDED.secret_token <> '' THEN EXCLUDED.secret_token ELSE omnichannel_channels.secret_token END,
       updated_at = NOW()
     RETURNING id`,
    [input.name, input.channelType, input.endpointTarget, encryptedToken]
  );
  return Number(res.rows[0].id);
}

/**
 * Encrypts any legacy plaintext `secret_token` rows in-place using AES-256-GCM (`crypto-vault.ts`).
 */
export async function migratePlaintextChannelSecrets(): Promise<number> {
  if (!pool) return 0;
  const res = await pool.query<{ id: number; secret_token: string }>(
    `SELECT id, secret_token FROM omnichannel_channels WHERE secret_token <> ''`
  );
  let migrated = 0;
  for (const row of res.rows) {
    if (!isEncryptedSecret(row.secret_token)) {
      await pool.query(
        `UPDATE omnichannel_channels SET secret_token = $2, updated_at = NOW() WHERE id = $1`,
        [row.id, encryptSecret(row.secret_token)]
      );
      migrated++;
    }
  }
  return migrated;
}

export async function createOmnichannelRule(input: {
  name: string;
  eventCategory: EventCategory;
  minSeverity: string;
  channelId: number;
  allowBidirectionalAck: boolean;
}): Promise<number> {
  if (!pool) throw new Error("Database unavailable");
  const res = await pool.query(
    `INSERT INTO omnichannel_routing_rules (name, event_category, min_severity, channel_id, allow_bidirectional_ack)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (name) DO UPDATE SET
       event_category = EXCLUDED.event_category,
       min_severity = EXCLUDED.min_severity,
       channel_id = EXCLUDED.channel_id,
       allow_bidirectional_ack = EXCLUDED.allow_bidirectional_ack
     RETURNING id`,
    [input.name, input.eventCategory, input.minSeverity, input.channelId, input.allowBidirectionalAck]
  );
  return Number(res.rows[0].id);
}

function escapeTelegramHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Monta URL, cabeçalhos e payload de entrega para cada tipo de canal omnichannel.
 */
export function resolveOmnichannelRequest(
  chType: string,
  target: string,
  secretToken: string,
  input: { eventCategory: EventCategory; title: string; message: string }
): { url: string; headers: Record<string, string>; body: Record<string, unknown> } | null {
  const trimmedTarget = target.trim();
  const trimmedToken = secretToken.trim();
  const safeTitle = scrubText(input.title);
  const safeMessage = scrubText(input.message);

  if (chType === "telegram") {
    const htmlText = `<b>[${escapeTelegramHtml(input.eventCategory.toUpperCase())}] ${escapeTelegramHtml(safeTitle)}</b>\n${escapeTelegramHtml(safeMessage)}`;
    if (/^https:\/\/api\.telegram\.org\//i.test(trimmedTarget)) {
      const parsed = new URL(trimmedTarget);
      const chatId = parsed.searchParams.get("chat_id") || trimmedToken;
      parsed.searchParams.delete("chat_id");
      if (!chatId) return null;
      return {
        url: parsed.toString(),
        headers: { "Content-Type": "application/json" },
        body: { chat_id: chatId, text: htmlText, parse_mode: "HTML", disable_web_page_preview: true }
      };
    }
    const botToken = trimmedToken || (process.env.TELEGRAM_BOT_TOKEN || "").trim();
    if (/^(-?\d+|@[A-Za-z0-9_]{5,})$/.test(trimmedTarget) && botToken) {
      return {
        url: `https://api.telegram.org/bot${botToken}/sendMessage`,
        headers: { "Content-Type": "application/json" },
        body: { chat_id: trimmedTarget, text: htmlText, parse_mode: "HTML", disable_web_page_preview: true }
      };
    }
  }

  if (!trimmedTarget.startsWith("https://")) return null;

  let body: Record<string, unknown> = {
    source: "ars-factory",
    eventCategory: input.eventCategory,
    title: safeTitle,
    message: safeMessage
  };
  if (chType === "discord") body = { content: `**[${input.eventCategory.toUpperCase()}] ${safeTitle}**\n${safeMessage}` };
  else if (chType === "slack") body = { text: `*[${input.eventCategory.toUpperCase()}] ${safeTitle}*\n${safeMessage}` };

  return {
    url: trimmedTarget,
    headers: {
      "Content-Type": "application/json",
      ...(trimmedToken ? { Authorization: `Bearer ${trimmedToken}` } : {})
    },
    body
  };
}

export async function dispatchOmnichannelAlert(input: {
  eventCategory: EventCategory;
  title: string;
  message: string;
  dryRun?: boolean;
}): Promise<{ dispatched: number; failed: number }> {
  if (!pool) return { dispatched: 0, failed: 0 };
  const rulesRes = await pool.query(
    `SELECT r.id AS rule_id, c.id AS channel_id, c.channel_type, c.endpoint_target, c.secret_token
     FROM omnichannel_routing_rules r
     JOIN omnichannel_channels c ON c.id = r.channel_id
     WHERE r.enabled = TRUE AND c.enabled = TRUE AND (r.event_category = $1 OR r.event_category = 'all')`,
    [input.eventCategory]
  );

  let dispatched = 0;
  let failed = 0;

  for (const row of rulesRes.rows) {
    const chType = String(row.channel_type);
    const target = String(row.endpoint_target || "");
    let tok = "";
    try {
      tok = decryptSecret(String(row.secret_token || ""));
    } catch {
      tok = "";
    }
    let status: "sent" | "failed" | "dry_run" = input.dryRun ? "dry_run" : "sent";
    let detail = input.dryRun ? "Simulação dry-run registrada" : "Entregue";

    const reqSpec = !input.dryRun ? resolveOmnichannelRequest(chType, target, tok, input) : null;
    if (!input.dryRun && reqSpec) {
      if (!isSafeExternalWebhookUrl(reqSpec.url)) {
        status = "failed";
        detail = "Bloqueado por guarda SSRF (destino interno/privado)";
      } else {
        try {
          const resp = await fetch(reqSpec.url, {
            method: "POST",
            headers: reqSpec.headers,
            body: JSON.stringify(reqSpec.body),
            redirect: "error",
            signal: AbortSignal.timeout(5000)
          });
          if (!resp.ok) {
            status = "failed";
            detail = `HTTP ${resp.status}`;
          }
        } catch (err) {
          status = "failed";
          detail = err instanceof Error ? err.message : "Delivery failed";
        }
      }
    } else if (!input.dryRun) {
      detail = "Canal sem URL HTTPS externa (registrado internamente)";
    }

    await pool.query(
      `INSERT INTO omnichannel_deliveries (channel_id, rule_id, event_category, title, payload, status, response_detail)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)`,
      [row.channel_id, row.rule_id, input.eventCategory, input.title.slice(0, 200), JSON.stringify({ message: input.message }), status, detail.slice(0, 300)]
    );
    if (status === "failed") failed++;
    else dispatched++;
  }

  return { dispatched, failed };
}

export async function handleBidirectionalAction(input: {
  incidentId: number;
  command: "ack" | "mitigate" | "resolve";
  actorName: string;
  note?: string;
}): Promise<void> {
  const nextStatus = input.command === "ack" ? "acknowledged" : input.command === "mitigate" ? "mitigated" : "resolved";
  await transitionIncidentStatus({
    incidentId: input.incidentId,
    nextStatus,
    actorName: `${input.actorName} (omnichannel)`,
    note: input.note || `Ação bidirecional ${input.command.toUpperCase()}`,
    postmortemSummary: input.command === "resolve" ? (input.note || "Resolvido via comando bidirecional omnichannel") : undefined
  });
  if (pool) {
    await pool.query(
      `INSERT INTO omnichannel_deliveries (event_category, title, payload, status, response_detail)
       VALUES ('incident_sev1', $1, $2::jsonb, 'action_received', $3)`,
      [`Bidirecional #${input.incidentId} -> ${nextStatus}`, JSON.stringify(input), `Executado por ${input.actorName}`]
    );
  }
}

export async function getFinOpsOverview(tenantId = FOUNDER_TENANT_ID): Promise<{
  available: boolean;
  currency: string;
  model: { vcpuHourRate: number; ramGbHourRate: number; diskGbMonthRate: number; r2GbMonthRate: number } | null;
  totalMonthlyProjected: number;
  totalMonthlyBudget: number;
  bySystem: FinOpsSystemCost[];
}> {
  if (!pool) {
    return { available: false, currency: "BRL", model: null, totalMonthlyProjected: 0, totalMonthlyBudget: 0, bySystem: [] };
  }
  const [modelRes, budgetRes, llmRes, overviewRaw] = await Promise.all([
    pool.query(`SELECT * FROM finops_cost_models WHERE active = TRUE ORDER BY id ASC LIMIT 1`),
    pool.query(`SELECT system_slug, monthly_budget_amount, alert_threshold_pct FROM finops_budgets WHERE tenant_id = $1::uuid`, [tenantId]),
    pool.query(`SELECT system_slug, COALESCE(SUM(cost_brl), 0) AS llm_cost FROM finops_llm_usage WHERE tenant_id = $1::uuid AND recorded_at >= NOW() - INTERVAL '30 days' GROUP BY system_slug`, [tenantId]),
    getObservabilityOverview(tenantId)
  ]);

  const mRow = modelRes.rows[0] || { currency: "BRL", vcpu_hour_rate: 0.045, ram_gb_hour_rate: 0.012, disk_gb_month_rate: 0.35, r2_gb_month_rate: 0.085 };
  const vcpuRate = Number(mRow.vcpu_hour_rate);
  const ramRate = Number(mRow.ram_gb_hour_rate);
  const diskRate = Number(mRow.disk_gb_month_rate);
  const r2Rate = Number(mRow.r2_gb_month_rate);
  const currency = String(mRow.currency || "BRL");

  const budgetMap = new Map<string, number>();
  for (const b of budgetRes.rows) {
    budgetMap.set(String(b.system_slug), Number(b.monthly_budget_amount));
  }
  const llmMap = new Map<string, number>();
  for (const l of llmRes.rows) {
    llmMap.set(String(l.system_slug), Number(l.llm_cost || 0));
  }

  const overview = overviewRaw as {
    systems?: Array<{ slug: string; name: string; containers?: number; cpuPercent?: number; memoryBytes?: number; diskBytes?: number; backupsCount?: number }>;
    backups?: { totalBytes?: number };
  };
  const totalBackupsCount = Math.max(1, (overview.systems || []).reduce((acc, s) => acc + (s.backupsCount || 0), 0));
  const totalR2Gb = Number(overview.backups?.totalBytes || 0) / 1073741824;

  const hoursPerMonth = 730;
  let totalCost = 0;
  let totalBudget = 0;

  const bySystem: FinOpsSystemCost[] = (overview.systems || []).map((s) => {
    const vcpusUsed = Number(((s.cpuPercent ?? 0) / 100).toFixed(2));
    const ramGb = Number(((s.memoryBytes ?? 0) / 1073741824).toFixed(2));
    const diskGb = Number(((s.diskBytes ?? 0) / 1073741824).toFixed(2));
    const r2ShareGb = totalR2Gb * ((s.backupsCount || 0) / totalBackupsCount);
    const llmCost = Number((llmMap.get(s.slug) ?? 0).toFixed(2));
    const cost = Number((vcpusUsed * vcpuRate * hoursPerMonth + ramGb * ramRate * hoursPerMonth + diskGb * diskRate + r2ShareGb * r2Rate + llmCost).toFixed(2));
    const budget = budgetMap.get(s.slug) ?? 500;
    const utilPct = budget > 0 ? Number(((cost / budget) * 100).toFixed(1)) : 0;
    totalCost += cost;
    totalBudget += budget;
    return {
      systemSlug: s.slug,
      systemName: s.name,
      containers: s.containers ?? 0,
      vcpusUsed,
      ramGb,
      diskGb,
      llmCost,
      monthlyProjectedCost: cost,
      monthlyBudget: budget,
      budgetUtilizationPct: utilPct,
      overBudget: cost > budget
    };
  });

  bySystem.sort((a, b) => b.monthlyProjectedCost - a.monthlyProjectedCost);

  return {
    available: true,
    currency,
    model: {
      vcpuHourRate: vcpuRate,
      ramGbHourRate: ramRate,
      diskGbMonthRate: diskRate,
      r2GbMonthRate: Number(mRow.r2_gb_month_rate)
    },
    totalMonthlyProjected: Number(totalCost.toFixed(2)),
    totalMonthlyBudget: Number(totalBudget.toFixed(2)),
    bySystem
  };
}

export async function upsertFinOpsBudget(systemSlug: string, monthlyBudgetAmount: number, tenantId?: string): Promise<void> {
  if (!pool) throw new Error("Database unavailable");
  await pool.query(
    `INSERT INTO finops_budgets (tenant_id, system_slug, monthly_budget_amount, updated_at)
     VALUES (COALESCE($3::uuid, app_active_tenant_id()), $1, $2, NOW())
     ON CONFLICT (tenant_id, system_slug) DO UPDATE SET monthly_budget_amount = EXCLUDED.monthly_budget_amount, updated_at = NOW()`,
    [systemSlug, monthlyBudgetAmount, tenantId || null]
  );
}

export async function recordLlmUsage(input: {
  systemSlug: string;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  costBrl: number;
}): Promise<void> {
  if (!pool) throw new Error("Database unavailable");
  await pool.query(
    `INSERT INTO finops_llm_usage (system_slug, provider, model, prompt_tokens, completion_tokens, cost_brl)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      input.systemSlug.slice(0, 64),
      input.provider.slice(0, 48),
      input.model.slice(0, 80),
      Math.max(0, Math.round(input.promptTokens)),
      Math.max(0, Math.round(input.completionTokens)),
      Math.max(0, input.costBrl)
    ]
  );
}

export async function deleteOmnichannelChannel(id: number): Promise<boolean> {
  if (!pool) return false;
  const r = await pool.query(`DELETE FROM omnichannel_channels WHERE id = $1`, [id]);
  return (r.rowCount || 0) > 0;
}

export async function createScheduledReport(input: {
  name: string;
  format: "pdf" | "xlsx" | "csv";
  cadence: "daily" | "weekly";
  datasets: string[];
  channelId?: number | null;
}): Promise<number> {
  if (!pool) throw new Error("Database unavailable");
  const r = await pool.query(
    `INSERT INTO scheduled_reports (name, format, datasets, cadence, channel_id, enabled)
     VALUES ($1, $2, $3::jsonb, $4, $5, TRUE)
     ON CONFLICT (name) DO UPDATE SET
       format = EXCLUDED.format, datasets = EXCLUDED.datasets, cadence = EXCLUDED.cadence, channel_id = EXCLUDED.channel_id, enabled = TRUE
     RETURNING id`,
    [input.name, input.format, JSON.stringify(input.datasets), input.cadence, input.channelId ?? null]
  );
  return Number(r.rows[0].id);
}

export async function deleteScheduledReport(id: number): Promise<boolean> {
  if (!pool) return false;
  const r = await pool.query(`DELETE FROM scheduled_reports WHERE id = $1`, [id]);
  return (r.rowCount || 0) > 0;
}

export async function runDueScheduledReports(forceId?: number): Promise<{ sent: number }> {
  if (!pool) return { sent: 0 };
  const res = forceId
    ? await pool.query(`SELECT * FROM scheduled_reports WHERE id = $1`, [forceId])
    : await pool.query(
        `SELECT * FROM scheduled_reports
         WHERE enabled = TRUE AND (
           last_sent_at IS NULL
           OR (cadence = 'daily' AND last_sent_at < NOW() - INTERVAL '24 hours')
           OR (cadence = 'weekly' AND last_sent_at < NOW() - INTERVAL '7 days')
         )`
      );
  let sent = 0;
  for (const rep of res.rows) {
    await dispatchOmnichannelAlert({
      eventCategory: "all",
      title: `Relatório Agendado: ${rep.name} (${String(rep.format).toUpperCase()})`,
      message: `Blocos: ${JSON.stringify(rep.datasets)} · Cadência: ${rep.cadence}`,
      dryRun: false
    });
    await pool.query(`UPDATE scheduled_reports SET last_sent_at = NOW() WHERE id = $1`, [rep.id]);
    sent++;
  }
  return { sent };
}

export async function checkAndAlertFinOpsBudgets(): Promise<number> {
  const ov = await getFinOpsOverview();
  let alerted = 0;
  for (const s of ov.bySystem) {
    if (s.overBudget) {
      await dispatchOmnichannelAlert({
        eventCategory: "budget_alert",
        title: `FinOps Alerta de Orçamento: ${s.systemSlug}`,
        message: `Custo projetado ${ov.currency} ${s.monthlyProjectedCost.toFixed(2)} acima do teto ${ov.currency} ${s.monthlyBudget.toFixed(2)} (${s.budgetUtilizationPct}%).`,
        dryRun: false
      });
      alerted++;
    }
  }
  return alerted;
}
