import { config } from "../config.js";
import { FOUNDER_TENANT_ID } from "../db/index.js";
import { getTenantScope } from "../db/tenant-context.js";
import { autoTriageAlerts } from "./anomaly-triage.js";
import { traceSpan } from "./otel.js";
import { getRedisTelemetry, redisGetJson, redisSetJson } from "./redis-client.js";
import { getTenantSystem, listTenantSystems } from "./system-catalog.js";

type PromVectorItem = { metric: Record<string, string>; value: [number, string] };
type PromMatrixItem = { metric: Record<string, string>; values: [number, string][] };

export interface ServiceProbe {
  id: string;
  name: string;
  status: "up" | "down";
  latencyMs: number;
  httpStatus?: number;
}

export interface MonitoringCatalogLink {
  id: string;
  name: string;
  nameEn?: string;
  description: string;
  descriptionEn?: string;
  url: string;
  category: "principal" | "grafana" | "coolify" | "endpoint";
  uid?: string;
}

const num = (v: string | undefined | null): number | null => {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const round = (v: number | null, digits = 2): number | null => {
  if (v === null || !Number.isFinite(v)) return null;
  const m = 10 ** digits;
  return Math.round(v * m) / m;
};

function sanitizeContainerName(raw: string | undefined): string {
  if (!raw) return "unknown";
  return raw.replace(/^\//, "").slice(0, 80);
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = config.observability.requestTimeoutMs,
  extraHeaders?: Record<string, string>
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json", ...(extraHeaders || {}) }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function tenantOrgHeader(): Record<string, string> {
  const scope = getTenantScope();
  return { "X-Scope-OrgID": scope?.tenantId || FOUNDER_TENANT_ID };
}

async function probeService(id: string, name: string, url: string): Promise<ServiceProbe> {
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(url, { signal: controller.signal, redirect: "manual" });
    return {
      id,
      name,
      status: res.status >= 200 && res.status < 400 ? "up" : "down",
      latencyMs: Date.now() - start,
      httpStatus: res.status
    };
  } catch {
    return { id, name, status: "down", latencyMs: Date.now() - start };
  } finally {
    clearTimeout(timer);
  }
}

async function promQuery(expr: string): Promise<PromVectorItem[]> {
  const url = `${config.observability.prometheusUrl}/api/v1/query?query=${encodeURIComponent(expr)}`;
  const body = await fetchJsonWithTimeout<{ status: string; data?: { result?: PromVectorItem[] } }>(url);
  if (body.status !== "success") throw new Error("Prometheus query failed");
  return body.data?.result ?? [];
}

async function promQuerySafe(expr: string): Promise<PromVectorItem[]> {
  try {
    return await promQuery(expr);
  } catch {
    return [];
  }
}

async function promScalar(expr: string): Promise<number | null> {
  const res = await promQuerySafe(expr);
  return res.length > 0 ? num(res[0].value[1]) : null;
}

export async function getContainerNetworkRates(): Promise<{
  rxByName: Record<string, number>;
  txByName: Record<string, number>;
  dropByName: Record<string, number>;
}> {
  const [rxVec, txVec, dropVec] = await Promise.all([
    promQuerySafe('sum by (name) (rate(container_network_receive_bytes_total{name!="",name!="POD"}[2m]))'),
    promQuerySafe('sum by (name) (rate(container_network_transmit_bytes_total{name!="",name!="POD"}[2m]))'),
    promQuerySafe('sum by (name) (rate(container_network_receive_dropped_total{name!="",name!="POD"}[5m]) + rate(container_network_transmit_dropped_total{name!="",name!="POD"}[5m]))')
  ]);
  const toRecord = (vec: PromVectorItem[]): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const item of vec) {
      const name = item.metric?.name;
      if (name) out[name] = Math.round(num(item.value[1]) || 0);
    }
    return out;
  };
  return { rxByName: toRecord(rxVec), txByName: toRecord(txVec), dropByName: toRecord(dropVec) };
}

const SERIES_EXPRESSIONS = {
  cpu: {
    label: "CPU Host (%)",
    unit: "%",
    expr: '100 - (avg(rate(node_cpu_seconds_total{mode="idle"}[2m])) * 100)'
  },
  ram: {
    label: "Memória RAM Usada (%)",
    unit: "%",
    expr: "(1 - (node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)) * 100"
  },
  disk: {
    label: "Disco Raiz / (%)",
    unit: "%",
    expr: '(1 - (node_filesystem_avail_bytes{mountpoint="/",fstype!~"tmpfs|overlay"} / node_filesystem_size_bytes{mountpoint="/",fstype!~"tmpfs|overlay"})) * 100'
  },
  load: {
    label: "Load Average (1m)",
    unit: "",
    expr: "node_load1"
  },
  net_rx: {
    label: "Rede RX (MB/s)",
    unit: "MB/s",
    expr: 'sum(rate(node_network_receive_bytes_total{device!~"lo|veth.*|docker.*|br-.*"}[2m])) / 1048576'
  },
  net_tx: {
    label: "Rede TX (MB/s)",
    unit: "MB/s",
    expr: 'sum(rate(node_network_transmit_bytes_total{device!~"lo|veth.*|docker.*|br-.*"}[2m])) / 1048576'
  },
  swap: {
    label: "Swap Usada (%)",
    unit: "%",
    expr: "(1 - (node_memory_SwapFree_bytes / clamp_min(node_memory_SwapTotal_bytes, 1))) * 100"
  },
  traefik_rps: {
    label: "Traefik Edge (req/s)",
    unit: "req/s",
    expr: "sum(rate(traefik_entrypoint_requests_total[2m]))"
  },
  disk_io: {
    label: "NVMe I/O Busy (%)",
    unit: "%",
    expr: 'avg(rate(node_disk_io_time_seconds_total{device=~"nvme.*"}[2m])) * 100'
  }
} as const;

export type SeriesMetricKey = keyof typeof SERIES_EXPRESSIONS;
export type SeriesRangeKey = "1h" | "6h" | "24h";

const RANGE_CONFIG: Record<SeriesRangeKey, { seconds: number; step: number }> = {
  "1h": { seconds: 3600, step: 60 },
  "6h": { seconds: 21600, step: 300 },
  "24h": { seconds: 86400, step: 900 }
};

export function getMonitoringCatalog() {
  const grafana = config.observability.grafanaPublicUrl;
  const uptime = config.observability.uptimeKumaPublicUrl;
  const coolify = config.observability.coolifyPublicUrl;

  const principal: MonitoringCatalogLink[] = [
    { id: "grafana", name: "Grafana", description: "Dashboards de métricas, logs, backups, SOC e alertas", descriptionEn: "Metrics, logs, backups, SOC, and alerting dashboards", url: grafana, category: "principal" },
    { id: "uptime-kuma", name: "Uptime Kuma", description: "Monitoramento contínuo de disponibilidade e /health", descriptionEn: "Continuous availability and /health endpoint monitoring", url: uptime, category: "principal" },
    { id: "ars-factory", name: "Ars Factory", description: "Mission Control de automação e observabilidade 360°", descriptionEn: "Automation Mission Control and 360° observability workspace", url: "https://factory.arsdatascience.com", category: "principal" },
    { id: "coolify", name: "Coolify", description: "Orquestrador de containers, deploys e telemetria do host", descriptionEn: "Container orchestrator, deployments, and host telemetry", url: coolify, category: "principal" }
  ];

  const grafanaDashboards: MonitoringCatalogLink[] = [
    { id: "eveo-all-360", uid: "eveo-all-systems-360", name: "Global 360° — Todos os 11 Sistemas + Infra", nameEn: "Global 360° — All 11 Systems + Infra", description: "Visão consolidada no Grafana de todos os 11 sistemas, infra EVEO, Blackbox e Loki", descriptionEn: "Consolidated Grafana view across all 11 systems, EVEO infra, Blackbox, and Loki", url: `${grafana}/d/eveo-all-systems-360/`, category: "grafana" },
    { id: "node-exporter", uid: "rYdddlPWk", name: "Node Exporter Full", description: "CPU (80 vCPUs), RAM, Swap, Rede, I/O e discos do host", descriptionEn: "CPU (80 vCPUs), RAM, Swap, network, I/O, and host disks", url: `${grafana}/d/rYdddlPWk/node-exporter-full`, category: "grafana" },
    { id: "cadvisor", uid: "pMEd7m0Mz", name: "cAdvisor Exporter", description: "Consumo de CPU, memória e rede por container Docker", descriptionEn: "CPU, memory, and network usage per Docker container", url: `${grafana}/d/pMEd7m0Mz/cadvisor-exporter`, category: "grafana" },
    { id: "loki-logs", uid: "docker-logs-explorer", name: "Central de Logs (Loki)", nameEn: "Logs Explorer (Loki)", description: "Busca agregada de logs (docker, backup, security, system)", descriptionEn: "Aggregated log search across docker, backup, security, and system", url: `${grafana}/d/docker-logs-explorer/`, category: "grafana" },
    { id: "soc", uid: "cybersecurity-threat-soc", name: "SOC & Cybersecurity", description: "Ameaças SSH, CrowdSec, integridade e eventos de segurança", descriptionEn: "SSH threats, CrowdSec bans, file integrity, and security events", url: `${grafana}/d/cybersecurity-threat-soc/`, category: "grafana" },
    { id: "backups-r2", uid: "backups-pqc-r2", name: "Backups — Restic (R2) e Coolify", nameEn: "Backups — Restic (R2) & Coolify", description: "Snapshots criptografados, retenção, deduplicação e dumps", descriptionEn: "Encrypted snapshots, retention policy, deduplication, and dumps", url: `${grafana}/d/backups-pqc-r2/`, category: "grafana" },
    { id: "eveo-infra-360", uid: "eveo-infra-platform-360", name: "Infra EVEO, Coolify & Borda PQC 360", nameEn: "EVEO Infra, Coolify & PQC Edge 360", description: "Coolify PaaS, Traefik Edge, Cloudflared PQC, SMART NVMe e Host EVEO", descriptionEn: "Coolify PaaS, Traefik Edge, Cloudflared PQC, NVMe SMART, and EVEO Host", url: `${grafana}/d/eveo-infra-platform-360/`, category: "grafana" },
    { id: "agrointel-360", uid: "agrointel-platform-360", name: "Tempo Agro / AgroIntel 360", description: "Operações, ingestão climática, Blackbox e Loki da plataforma Agro", descriptionEn: "Operations, climate ingestion, Blackbox, and Loki for Tempo Agro", url: `${grafana}/d/agrointel-platform-360/`, category: "grafana" },
    { id: "contdigital-360", uid: "contdigital-platform-360", name: "ContDigital Platform 360", description: "Saúde dos microsserviços e sondas HTTP do ContDigital", descriptionEn: "Microservice health and HTTP probes for ContDigital", url: `${grafana}/d/contdigital-platform-360/`, category: "grafana" },
    { id: "legalpro-360", uid: "legalpro-platform-360", name: "LegalPro 360 & Eveo", description: "Ecossistema jurídico Prod/Stg, ArsClaw, Hermes, DataJus e bancos", descriptionEn: "Legal ecosystem Prod/Stg, ArsClaw, Hermes, DataJus, and databases", url: `${grafana}/d/legalpro-platform-360/`, category: "grafana" },
    { id: "insight-360", uid: "insight-platform-360", name: "Sistema Insight 360", description: "ArsvitA Web Genomics, API Insight, Research Ext, Validation e MinIO", descriptionEn: "ArsvitA Web Genomics, Insight API, Research Ext, Validation, and MinIO", url: `${grafana}/d/insight-platform-360/`, category: "grafana" },
    { id: "aios-matraix-360", uid: "aios-matraix-platform-360", name: "AIOS-Ars & MatrAIx 360", description: "AIOS Web/API, MatrAIx Core/Operator, Hermes, REA, Qdrant e Sandbox", descriptionEn: "AIOS Web/API, MatrAIx Core/Operator, Hermes, REA, Qdrant, and Sandbox", url: `${grafana}/d/aios-matraix-platform-360/`, category: "grafana" },
    { id: "colibri-360", uid: "colibri-platform-360", name: "Colibri Hub 360", description: "Colibri Edge, Hub Gateway, Ingest, Pools LLM e Postgres/Redis", descriptionEn: "Colibri Edge, Hub Gateway, Ingest, LLM Pools, and Postgres/Redis", url: `${grafana}/d/colibri-platform-360/`, category: "grafana" },
    { id: "ars-factory-360", uid: "ars-factory-platform-360", name: "Ars Factory & Observabilidade 360", description: "Mission Control, Prometheus, Grafana, Loki, Tempo, OTel e Uptime Kuma", descriptionEn: "Mission Control, Prometheus, Grafana, Loki, Tempo, OTel, and Uptime Kuma", url: `${grafana}/d/ars-factory-platform-360/`, category: "grafana" },
    { id: "cidade-do-agro-360", uid: "cidade-do-agro-platform-360", name: "Cidade do Agro 360", description: "API Core, Frontend, EMQX MQTT AU915, Hermes, Neo4j e PgBouncer", descriptionEn: "API Core, Frontend, EMQX MQTT AU915, Hermes, Neo4j, and PgBouncer", url: `${grafana}/d/cidade-do-agro-platform-360/`, category: "grafana" },
    { id: "nadia-360", uid: "nadia-platform-360", name: "Nad.IA Project Manager 360", description: "Backend, Frontend, TimescaleDB, Neo4j e Qdrant do Nad.IA", descriptionEn: "Backend, Frontend, TimescaleDB, Neo4j, and Qdrant for Nad.IA", url: `${grafana}/d/nadia-platform-360/`, category: "grafana" },
    { id: "marketing-360", uid: "marketing-platform-360", name: "Gestão de Marketing 360", nameEn: "Marketing Management 360", description: "MarketingHub API, AI Engine, Workers, Hermes, MinIO e Neo4j", descriptionEn: "MarketingHub API, AI Engine, Workers, Hermes, MinIO, and Neo4j", url: `${grafana}/d/marketing-platform-360/`, category: "grafana" },
    { id: "edital-reader-360", uid: "edital-reader-platform-360", name: "Edital Reader 360", description: "Aplicação Edital Reader, sonda HTTPS e stream de logs Loki", descriptionEn: "Edital Reader app, HTTPS probe, and live Loki log stream", url: `${grafana}/d/edital-reader-platform-360/`, category: "grafana" }
  ];

  const coolifyNative: MonitoringCatalogLink[] = [
    { id: "fleet-metrics", name: "Fleet Metrics", description: "CPU, RAM e Disk I/O de todos os containers ativos no host", descriptionEn: "CPU, RAM, and disk I/O across all running containers on the host", url: `${coolify}/metrics`, category: "coolify" },
    { id: "http-analytics", name: "HTTP Traffic Analytics", description: "Requisições, latência e códigos HTTP roteados pelo Traefik", descriptionEn: "Requests, latency, and HTTP status codes routed by Traefik", url: `${coolify}/analytics`, category: "coolify" },
    { id: "host-sentinel", name: "Host Sentinel", description: "Status de saúde e telemetria do nó físico EVEO Cloud", descriptionEn: "Health status and hardware telemetry of the EVEO Cloud bare-metal node", url: `${coolify}/server/7p5nfb1vwriy7toqq7usgiea/sentinel`, category: "coolify" },
    { id: "terminal", name: "Terminal & Containers", description: "Acesso interativo e inspeção dos containers em execução", descriptionEn: "Interactive shell access and inspection of running containers", url: `${coolify}/terminal`, category: "coolify" }
  ];

  const stack = [
    { name: "Prometheus", container: "prometheus-uenauovgxblihpw9qyn2juln", role: "Métricas Time-Series", roleEn: "Time-Series Metrics", scrapeEndpoint: "/metrics" },
    { name: "Grafana", container: "grafana-uenauovgxblihpw9qyn2juln", role: "Dashboards e Alertas", roleEn: "Dashboards & Alerting" },
    { name: "Uptime Kuma", container: "uptime-kuma-uenauovgxblihpw9qyn2juln", role: "Monitoramento de Uptime & SLAs", roleEn: "Uptime & SLA Monitoring" },
    { name: "Loki & Promtail", container: "loki-uenauovgxblihpw9qyn2juln", role: "Central de Agregação de Logs", roleEn: "Centralized Log Aggregation" },
    { name: "cAdvisor & Node Exporter", container: "cadvisor-uenauovgxblihpw9qyn2juln", role: "Telemetria de Hardware e Containers", roleEn: "Hardware & Container Telemetry" },
    { name: "Tempo & OpenTelemetry", container: "tempo-uenauovgxblihpw9qyn2juln", role: "Tracing distribuído de chamadas", roleEn: "Distributed Request Tracing" },
    { name: "Ars Ops Agent", container: "systemd:ars-ops-agent.service", role: "Ponte isolada 10.0.1.1:9455 (Correções & Cibersegurança)", roleEn: "Isolated Bridge 10.0.1.1:9455 (Remediation & Cybersecurity)" }
  ];

  return { principal, grafanaDashboards, coolifyNative, observabilityStack: stack };
}

export interface ViewDefinition {
  slug: string;
  tab: string;
  title: string;
  titleEn?: string;
  description: string;
  descriptionEn?: string;
}

export const VIEW_DEFINITIONS: ViewDefinition[] = [
  { slug: "visao-360", tab: "overview", title: "Visão 360° Executiva", titleEn: "Executive 360° Overview", description: "Consolidado em tempo real de host, containers, backups, segurança, edge e incidentes.", descriptionEn: "Real-time summary of host, containers, backups, security, edge, and incidents." },
  { slug: "governanca-sistemica", tab: "governance-360", title: "Governança Sistêmica 360°", titleEn: "Systemic Governance 360°", description: "Painel unificado em tempo real de CPU, Memória/Swap e Rede QoS por sistema, serviço e container.", descriptionEn: "Unified real-time control plane for CPU, Memory/Swap, and Network QoS across all systems and containers." },
  { slug: "slo-incidentes", tab: "slo-incidents", title: "SLOs, Error Budgets & Incidentes", titleEn: "SLOs, Error Budgets & Incidents", description: "Objetivos de nível de serviço (SLOs), queima de Error Budget, gestão de incidentes (MTTA/MTTR), On-Call e Runbooks.", descriptionEn: "Service Level Objectives, Error Budget burn-rate, incident lifecycle (MTTA/MTTR), On-Call schedules, and Runbooks." },
  { slug: "inteligencia-p1", tab: "p1-intel", title: "AIOps RCA, DORA & CNAPP", titleEn: "AIOps RCA, DORA & CNAPP", description: "Correlação causal AIOps, métricas DORA por sistema e postura Docker CIS Benchmark (CNAPP).", descriptionEn: "AIOps causal root-cause analysis, per-system DORA scorecard, and Docker CIS Benchmark CNAPP posture." },
  { slug: "synthetics-servicemap", tab: "p2-synthetics", title: "Synthetics & Service Map", titleEn: "Synthetics & Service Map", description: "Jornadas sintéticas multi-endpoint com asserções JSON/latência e mapa de dependências Tempo/OTel.", descriptionEn: "Multi-endpoint synthetic journeys with JSON/latency assertions and Tempo/OTel dependency Service Map." },
  { slug: "omnichannel-finops", tab: "omni-finops", title: "Omnichannel & FinOps 360°", titleEn: "Omnichannel & FinOps 360°", description: "Roteador omnichannel de alertas com ação bidirecional e rateio de custos FinOps 360° por sistema.", descriptionEn: "Omnichannel alert router with bidirectional actions and FinOps 360° cost allocation per system." },
  { slug: "automacao-rum-status", tab: "fase-b", title: "Self-Healing, RUM & Filas", titleEn: "Self-Healing, RUM & Queues", description: "Playbooks autônomos de auto-remediação, Core Web Vitals (RUM), saúde de filas e Status Page.", descriptionEn: "Autonomous self-healing playbooks, RUM Core Web Vitals, queue health, and Status Page feed." },
  { slug: "operacao-equipe", tab: "team-ops", title: "Tarefas & Radar 360°", titleEn: "Team Tasks & Activity Radar", description: "Controle de tarefas Dev & Suporte (Kanban, SLA, WIP, Sistemas) + Radar de logins Coolify, IDEs, terminais e agentes.", descriptionEn: "Dev & Support task control (Kanban, SLA, WIP, Systems) + Coolify login, IDE, terminal, and agent radar." },
  { slug: "usuarios-acessos", tab: "users-rbac", title: "Usuários & Acessos RBAC", titleEn: "Users & RBAC Access", description: "Cadastro da equipe, papéis RBAC, permissões granulares, escopo por sistema e sessões.", descriptionEn: "Team directory, RBAC roles, granular permissions, per-system scopes, and active sessions." },
  { slug: "saas-multitenant", tab: "saas-b2b", title: "SaaS Multi-Tenant & Contratos B2B", titleEn: "SaaS Multi-Tenant & B2B Contracts", description: "Workspaces B2B isolados via RLS, convites contratuais (/signup), catálogo dinâmico de sistemas, chaves SHA-256 e TOTP 2FA / SSO Cloudflare Access.", descriptionEn: "RLS-isolated B2B workspaces, contract invitations (/signup), dynamic system catalog, SHA-256 API keys, and TOTP 2FA / Cloudflare Access SSO." },
  { slug: "grafo-topologia", tab: "graph-explorer", title: "Grafo Bitemporal, pgvector & DLQ", titleEn: "Bitemporal Graph, pgvector & DLQ", description: "Topologia bitemporal nativa em PostgreSQL 16 (adapter Neo4j opcional), Blast Radius, GraphRAG híbrido, capacidades pgvector/DiskANN, DLQ e quotas SaaS-6.", descriptionEn: "Bitemporal PostgreSQL 16 property graph (optional Neo4j adapter), Blast Radius, hybrid GraphRAG, pgvector/DiskANN capabilities, DLQ, and SaaS-6 quotas." },
  { slug: "host-nvme", tab: "host", title: "Host & NVMe (Node Exporter)", titleEn: "Host & NVMe (Node Exporter)", description: "80 vCPUs, memória RAM, swap, disco raiz, rede e saúde SMART NVMe.", descriptionEn: "80 vCPUs, RAM, swap, root disk, network, and NVMe SMART health." },
  { slug: "containers", tab: "containers", title: "Containers Docker (cAdvisor)", titleEn: "Docker Containers (cAdvisor)", description: "Consumo por projeto e top containers por CPU e memória.", descriptionEn: "Resource usage by project and top containers by CPU and memory." },
  { slug: "backups-r2", tab: "backups", title: "Backups Restic (R2) & Coolify S3", titleEn: "Restic (R2) & Coolify S3 Backups", description: "Todos os 29 bancos Restic no Cloudflare R2, deduplicação e rotinas S3.", descriptionEn: "All 29 Restic databases on Cloudflare R2, deduplication, and S3 routines." },
  { slug: "logs-loki", tab: "logs", title: "Central de Logs (Loki)", titleEn: "Logs Explorer (Loki)", description: "Busca ao vivo por fonte (docker, backup, security, system) e severidade.", descriptionEn: "Live log search by source (docker, backup, security, system) and severity." },
  { slug: "soc-seguranca", tab: "security", title: "SOC & Cibersegurança", titleEn: "SOC & Cybersecurity", description: "CrowdSec IPS, Fail2ban, SSH, integridade PQC e bloqueio ativo de invasões.", descriptionEn: "CrowdSec IPS, Fail2ban, SSH, PQC integrity, and active intrusion blocking." },
  { slug: "uptime-tracing", tab: "uptime", title: "Uptime Kuma, Tempo & Traefik", titleEn: "Uptime Kuma, Tempo & Traefik", description: "Monitores Uptime Kuma, traces Tempo/OTel e métricas HTTP do Traefik.", descriptionEn: "Uptime Kuma monitors, Tempo/OTel traces, and Traefik HTTP metrics." },
  { slug: "network-pqc", tab: "network", title: "Rede, Borda Cloudflare & PQC", titleEn: "Network, Cloudflare Edge & PQC", description: "Tráfego RX/TX, sockets TCP, rotas HTTP do edge, firewall DOCKER_EXT_GUARD e PQC.", descriptionEn: "RX/TX traffic, TCP sockets, edge HTTP routes, DOCKER_EXT_GUARD firewall, and PQC." },
  { slug: "databases-storage", tab: "storage", title: "Bancos & Storage NVMe", titleEn: "Databases & NVMe Storage", description: "Inventário dos bancos, idade de backup R2/S3, IOPS NVMe e pressão de swap.", descriptionEn: "Database inventory, R2/S3 backup age, NVMe IOPS, and swap pressure." },
  { slug: "hermes-alerts", tab: "incidents", title: "Incidentes, Hermes & Correções", titleEn: "Incidents, Hermes & Remediation", description: "Motor de alertas ativos, Guardiões Hermes, ações corretivas e trilha de auditoria.", descriptionEn: "Active alert engine, Hermes Guardians, corrective actions, and audit trail." },
  { slug: "ssd-server-1", tab: "ssd-server", title: "SSD Server 1", titleEn: "SSD Server 1", description: "Guardião de Armazenamento & Docker Prune Seletivo (Armável).", descriptionEn: "Armable Storage Guard & Selective Docker Prune." },
  { slug: "memoria-server-1", tab: "memory-server", title: "Memoria Server 1", titleEn: "Memory Server 1", description: "Governança Global de RAM, Swap & Pressão Kernel PSI (Todos os Sistemas).", descriptionEn: "Global RAM, Swap & Kernel PSI Governance (All Systems)." },
  { slug: "cpu-server-1", tab: "cpu-server", title: "CPU Server 1", titleEn: "CPU Server 1", description: "Governança Global de vCPU, Shares & cgroup v2 (40 cores / 80 threads).", descriptionEn: "Global vCPU, Shares & cgroup v2 Governance (40 cores / 80 threads)." },
  { slug: "plataformas-360", tab: "platforms", title: "Plataformas 360 & Uptime", titleEn: "360 Platforms & Uptime", description: "Sondas HTTP/SSL Blackbox, frescor de dados e ecossistemas.", descriptionEn: "HTTP/SSL Blackbox probes, data freshness, and platform ecosystems." },
  { slug: "catalogo", tab: "catalog", title: "Catálogo Completo", titleEn: "Full Catalog", description: "Links diretos para Grafana, Uptime Kuma, Coolify, visões e sistemas.", descriptionEn: "Direct links to Grafana, Uptime Kuma, Coolify, views, and systems." }
];

export interface SystemDefinition {
  slug: string;
  name: string;
  nameEn?: string;
  description: string;
  descriptionEn?: string;
  category: "core" | "platform" | "ai" | "infra";
  projects: string[];
  extraContainerRegex?: string;
  excludeContainerRegex?: string;
  lokiProjectRegex: string;
  backupHint: string[];
  grafanaPath?: string;
}

export const SYSTEM_DEFINITIONS: SystemDefinition[] = [
  {
    slug: "tempo-agro",
    name: "Tempo Agro / AgroIntel",
    description: "Plataforma agrícola, ingestão climática, satélite GOES, TimescaleDB 291 GB e agentes.",
    descriptionEn: "Agricultural platform, climate ingestion, GOES satellite imagery, 291 GB TimescaleDB, and AI agents.",
    category: "platform",
    projects: ["tempo-agro"],
    extraContainerRegex: "^agro-goes-.*",
    lokiProjectRegex: "tempo-agro",
    backupHint: ["euugx1qb7ubgu5iejpwsteb7", "a25cpkaxdtpt4lxw8il9bsrz"],
    grafanaPath: "/d/agrointel-platform-360/"
  },
  {
    slug: "legalpro-360",
    name: "LegalPro 360 & Eveo",
    description: "Ecossistema jurídico (produção, staging, tunnel frontend, OCR edital, TimescaleDB e workers).",
    descriptionEn: "Legal platform ecosystem (production, staging, frontend tunnel, gazette OCR, TimescaleDB, and workers).",
    category: "platform",
    projects: ["legalpro-360", "legalpro-eveo-production", "legalpro-eveo-staging"],
    extraContainerRegex: "^legalpro-.*",
    lokiProjectRegex: "legalpro-360|legalpro-eveo-production|legalpro-eveo-staging",
    backupHint: ["dtxp5g8el5gllrzvmk6r1s8f", "zazepwplvrniyg9m83mpdu83", "o6hc08lhgeomtomtzw8z4wuw", "tjd4aymxqewyxpkharrtvogm"],
    grafanaPath: "/d/legalpro-platform-360/"
  },
  {
    slug: "contdigital",
    name: "ContDigital",
    description: "Plataforma contábil (microsserviços, BaaS, fiscal, gestão, Postgres lógico, Neo4j e Blackbox).",
    descriptionEn: "Accounting platform (microservices, BaaS, tax, management, logical Postgres, Neo4j, and Blackbox probes).",
    category: "platform",
    projects: ["contdigital"],
    extraContainerRegex: "^contdigital-(production|staging)-.*",
    lokiProjectRegex: "contdigital",
    backupHint: ["s4mjtjtj9xrvhfnvllrjo4u2", "6imgkypmu2f5hzkc0ignk6xe", "contdigital"],
    grafanaPath: "/d/contdigital-platform-360/"
  },
  {
    slug: "sistema-insight",
    name: "Sistema Insight",
    description: "Análise clínica, genômica, Research Ext, MinIO KMS e bancos TimescaleDB (150 GB + 40 GB).",
    descriptionEn: "Clinical analysis, genomics, Research Ext, MinIO KMS, and TimescaleDB clusters (150 GB + 40 GB).",
    category: "platform",
    projects: ["sistema-insight"],
    extraContainerRegex: "^(insight-|research-ext-|validation-|server-|clinicas-).*",
    lokiProjectRegex: "sistema-insight",
    backupHint: ["irudk2qrr5uwyaem2kwdrp4k", "x2cdsnxppl42hsmxeemayns0", "lcy6xe4vfqlt9dmtappoeycj", "vzwvw97tjovwirdxi10tqdzr", "insight-analitico", "insight-neo4j", "research-ext-"],
    grafanaPath: "/d/insight-platform-360/"
  },
  {
    slug: "aios-ars-matraix",
    name: "AIOS-Ars & MatrAIx",
    description: "Orquestração agêntica, MatrAIx Core/Operator, Hermes, REA Engine, Qdrant, Neo4j e Sandbox.",
    descriptionEn: "Agentic orchestration, MatrAIx Core/Operator, Hermes, REA Engine, Qdrant, Neo4j, and Sandbox.",
    category: "ai",
    projects: ["aios-ars-matraix"],
    extraContainerRegex: "^aios-preview.*",
    lokiProjectRegex: "aios-ars-matraix",
    backupHint: ["casv4rh5nreeirfe4rfpg3qp", "lllekahecjw8ntdpwihd0105"],
    grafanaPath: "/d/aios-matraix-platform-360/"
  },
  {
    slug: "colibri-hub",
    name: "Colibri Hub",
    description: "Gateway, ingestão, edge, modelos locais (GLM-5.3 / Qwen-3.6) e Postgres/Redis dedicados.",
    descriptionEn: "Gateway, ingestion, edge, local LLM models (GLM-5.3 / Qwen-3.6), and dedicated Postgres/Redis.",
    category: "ai",
    projects: ["colibri-hub"],
    lokiProjectRegex: "colibri-hub",
    backupHint: ["colibri-postgres"],
    grafanaPath: "/d/colibri-platform-360/"
  },
  {
    slug: "ars-factory",
    name: "Ars Factory & Observabilidade",
    nameEn: "Ars Factory & Observability",
    description: "Mission Control, Prometheus, Grafana, Loki, Tempo, OTel Collector, cAdvisor, Node Exporter e Uptime Kuma.",
    descriptionEn: "Mission Control, Prometheus, Grafana, Loki, Tempo, OTel Collector, cAdvisor, Node Exporter, and Uptime Kuma.",
    category: "core",
    projects: ["ars-factory"],
    extraContainerRegex: "^contdigital-web-blackbox$",
    lokiProjectRegex: "ars-factory",
    backupHint: ["twsokwifhat66vhk477zcw9r"],
    grafanaPath: "/d/ars-factory-platform-360/"
  },
  {
    slug: "cidade-do-agro",
    name: "Cidade do Agro",
    description: "Plataforma IoT LoRaWAN, EMQX MQTT, Neo4j e TimescaleDB.",
    descriptionEn: "LoRaWAN IoT platform, EMQX MQTT, Neo4j, and TimescaleDB.",
    category: "platform",
    projects: ["Cidade do Agro", "cidade-do-agro"],
    lokiProjectRegex: "Cidade do Agro|cidade-do-agro",
    backupHint: ["6tgg8emdqhtgf4ac4etemimw", "cidade_agro_neo4j"],
    grafanaPath: "/d/cidade-do-agro-platform-360/"
  },
  {
    slug: "nadia-project-manager",
    name: "Nad.IA Project Manager",
    description: "Gestão de projetos com TimescaleDB, Neo4j e Qdrant.",
    descriptionEn: "Project management platform backed by TimescaleDB, Neo4j, and Qdrant.",
    category: "ai",
    projects: ["nadia-project-manager"],
    lokiProjectRegex: "nadia-project-manager",
    backupHint: ["4ikjersp4ihorgprqbwcplra"],
    grafanaPath: "/d/nadia-platform-360/"
  },
  {
    slug: "gestao-de-marketing",
    name: "Gestão de Marketing",
    nameEn: "Marketing Management",
    description: "Automação de marketing, Neo4j, Postgres e Redis.",
    descriptionEn: "Marketing automation powered by Neo4j, Postgres, and Redis.",
    category: "platform",
    projects: ["gestao-de-marketing"],
    lokiProjectRegex: "gestao-de-marketing",
    backupHint: ["ai6kltsu13bxjkrdicnavjoa", "ph4amneclhutuvimdayxrtl0", "l0ne8d22sgqs92dzw51s6tjx"],
    grafanaPath: "/d/marketing-platform-360/"
  },
  {
    slug: "edital-reader",
    name: "Edital Reader",
    description: "Leitura e extração automatizada de editais.",
    descriptionEn: "Automated public tender reading and structured extraction.",
    category: "ai",
    projects: ["edital-reader"],
    lokiProjectRegex: "edital-reader",
    backupHint: [],
    grafanaPath: "/d/edital-reader-platform-360/"
  },
  {
    slug: "coolify-core",
    name: "Infra EVEO, Coolify & Proxy",
    nameEn: "EVEO Infra, Coolify & Proxy",
    description: "Orquestrador Coolify, Traefik Proxy, túnel PQC e serviços de infraestrutura standalone do host EVEO.",
    descriptionEn: "Coolify orchestrator, Traefik Proxy, PQC tunnel, and standalone EVEO host infrastructure services.",
    category: "infra",
    projects: [""],
    excludeContainerRegex: "^(agro-goes-|legalpro-|insight-|research-ext-|validation-|server-|clinicas-|contdigital-|aios-preview|contdigital-web-blackbox).*",
    lokiProjectRegex: "coolify|proxy",
    backupHint: ["coolify-db"],
    grafanaPath: "/d/eveo-infra-platform-360/"
  }
];

function matchSystemForContainer(name: string, project: string): string {
  for (const sys of SYSTEM_DEFINITIONS) {
    if (sys.slug === "coolify-core") continue;
    if (project && sys.projects.includes(project)) return sys.slug;
    if (sys.extraContainerRegex && new RegExp(sys.extraContainerRegex).test(name)) return sys.slug;
  }
  return "coolify-core";
}

const CANONICAL_SLUG_SET = new Set(SYSTEM_DEFINITIONS.map((s) => s.slug));
const LEGACY_SLUG_ALIASES: Record<string, string> = {
  host: "coolify-core",
  "coolify-edge": "coolify-core",
  "security-edge": "coolify-core",
  databases: "coolify-core",
  observability: "ars-factory",
  "insight-clinico": "sistema-insight",
  "cont-digital": "contdigital",
  legalpro: "legalpro-360",
  arsclaw: "tempo-agro",
  hermes: "aios-ars-matraix"
};

/**
 * Normalizes any collector or legacy system slug into one of the 12 canonical `systems(slug)` keys.
 */
export function normalizeCanonicalSystemSlug(rawSlug: string | null | undefined): string {
  const cleaned = String(rawSlug || "").trim().toLowerCase();
  if (!cleaned) return "coolify-core";
  if (CANONICAL_SLUG_SET.has(cleaned)) return cleaned;
  return LEGACY_SLUG_ALIASES[cleaned] || "coolify-core";
}

function getSystemMeta(slug: string): { slug: string; name: string; nameEn: string } {
  const sys = SYSTEM_DEFINITIONS.find((s) => s.slug === slug);
  return {
    slug,
    name: sys?.name ?? slug,
    nameEn: sys?.nameEn ?? sys?.name ?? slug
  };
}

function matchSystemForBackupItem(item: string): { slug: string; name: string; nameEn: string } {
  const low = item.toLowerCase();
  for (const sys of SYSTEM_DEFINITIONS) {
    if (sys.backupHint.some((h) => low.includes(h.toLowerCase()))) {
      return { slug: sys.slug, name: sys.name, nameEn: sys.nameEn ?? sys.name };
    }
  }
  const cleaned = item.replace(/^(pg|neo4j)_/, "").replace(/\.(sql|tar)$/, "");
  return getSystemMeta(matchSystemForContainer(cleaned, ""));
}

function buildContainerMetricExpr(metric: string, extraLabel: string, sys: SystemDefinition, rateWindow?: string): string {
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const wrap = (sel: string) => rateWindow ? `rate(${metric}{${sel}}[${rateWindow}])` : `${metric}{${sel}}`;
  const baseLabel = extraLabel ? `${extraLabel},` : "";
  if (sys.projects.length === 1 && sys.projects[0] === "") {
    const excl = sys.excludeContainerRegex ? `,name!~"${esc(sys.excludeContainerRegex)}"` : "";
    return wrap(`name!="",${baseLabel}project=""${excl}`);
  }
  const projSel = `project=~"${sys.projects.map(esc).join("|")}"`;
  const primary = wrap(`name!="",${baseLabel}${projSel}`);
  if (!sys.extraContainerRegex) return primary;
  return `(${primary} or ${wrap(`name!="",${baseLabel}name=~"${esc(sys.extraContainerRegex)}"`)})`;
}

const overviewCache = new Map<string, { expiresAt: number; payload: unknown }>();
const OVERVIEW_TTL_MS = 5000;

export async function getObservabilityOverview(tenantId = FOUNDER_TENANT_ID) {
  const tid = tenantId || FOUNDER_TENANT_ID;
  const hit = overviewCache.get(tid);
  if (hit && Date.now() < hit.expiresAt) {
    return hit.payload;
  }
  const redisHit = await redisGetJson<unknown>(`obs:overview:${tid}`);
  if (redisHit) {
    overviewCache.set(tid, { expiresAt: Date.now() + OVERVIEW_TTL_MS, payload: redisHit });
    return redisHit;
  }
  return traceSpan("observability.overview", { "cache.hit": false, "tenant.id": tid }, () => computeObservabilityOverview(tid));
}

async function computeObservabilityOverview(tenantId: string) {
  const now = new Date().toISOString();
  const tenantSystems = await listTenantSystems(tenantId);

  const [
    serviceProbes,
    cpuPct,
    cpuCores,
    load1,
    load5,
    load15,
    memTotal,
    memAvail,
    memShmem,
    memBuffers,
    memCached,
    swapTotal,
    swapFree,
    diskTotal,
    diskAvail,
    netRxBps,
    netTxBps,
    tcpInuse,
    tcpCurrEstab,
    tcpRetrans,
    tcpListenOverflows,
    uptimeSecs,
    allContMemRaw,
    allContCpuRaw,
    diskIoPctRaw,
    diskReadsRaw,
    diskWritesRaw,
    nvmeTemp,
    nvmeUsedPct,
    nvmeSpare,
    nvmeMediaErr,
    nvmeSmartOk,
    nvmeUnsafe,
    backupRunning,
    backupSuccess,
    backupFailures,
    backupItemsOk,
    backupSnapshots,
    backupSizeBytes,
    backupUncompBytes,
    backupDurationSecs,
    backupEndTs,
    backupLastOkTs,
    backupItemsBytesRaw,
    backupItemsNewRaw,
    backupItemsDurRaw,
    backupItemsTsRaw,
    coolifyBackupFailRaw,
    coolifyBackupOkTsRaw,
    secCrowdsecOk,
    secCrowdsecActive,
    secSshFail,
    secSshLogin,
    secUid0Extras,
    secWatchedFiles,
    secDiskPct,
    secSummaryRaw,
    secEventsRaw,
    secServicesRaw,
    hermesGateRaw,
    targetsRaw,
    probesSuccessRaw,
    probesStatusRaw,
    probesDurationRaw,
    probesSslRaw,
    dadosAtrasadoRaw,
    dadosIdadeRaw,
    dadosLimiteRaw,
    traefikRps,
    traefikByCodeRaw,
    traefikP95Sec,
    traefikTopRoutersRaw,
    sysDiskRaw,
    dbDiskRaw
  ] = await Promise.all([
    Promise.all([
      probeService("prometheus", "Prometheus", `${config.observability.prometheusUrl}/-/ready`),
      probeService("loki", "Loki", `${config.observability.lokiUrl}/ready`),
      probeService("tempo", "Tempo", `${config.observability.tempoUrl}/ready`),
      probeService("grafana", "Grafana", `${config.observability.grafanaInternalUrl}/api/health`),
      probeService("uptime-kuma", "Uptime Kuma", `${config.observability.uptimeKumaInternalUrl}/`)
    ]),
    promScalar('100 - (avg(rate(node_cpu_seconds_total{mode="idle"}[2m])) * 100)'),
    promScalar('count(node_cpu_seconds_total{mode="idle"})'),
    promScalar("node_load1"),
    promScalar("node_load5"),
    promScalar("node_load15"),
    promScalar("node_memory_MemTotal_bytes"),
    promScalar("node_memory_MemAvailable_bytes"),
    promScalar("node_memory_Shmem_bytes"),
    promScalar("node_memory_Buffers_bytes"),
    promScalar("node_memory_Cached_bytes"),
    promScalar("node_memory_SwapTotal_bytes"),
    promScalar("node_memory_SwapFree_bytes"),
    promScalar('node_filesystem_size_bytes{mountpoint="/",fstype!~"tmpfs|overlay"}'),
    promScalar('node_filesystem_avail_bytes{mountpoint="/",fstype!~"tmpfs|overlay"}'),
    promScalar('sum(rate(node_network_receive_bytes_total{device!~"lo|veth.*|docker.*|br-.*"}[2m]))'),
    promScalar('sum(rate(node_network_transmit_bytes_total{device!~"lo|veth.*|docker.*|br-.*"}[2m]))'),
    promScalar("node_sockstat_TCP_inuse"),
    promScalar("node_netstat_Tcp_CurrEstab"),
    promScalar("rate(node_netstat_Tcp_RetransSegs[5m])"),
    promScalar("rate(node_netstat_TcpExt_ListenOverflows[5m])"),
    promScalar("time() - node_boot_time_seconds"),
    promQuerySafe('container_memory_working_set_bytes{name!="",name!="POD"}'),
    promQuerySafe('rate(container_cpu_usage_seconds_total{name!="",name!="POD"}[2m]) * 100'),
    promQuerySafe('rate(node_disk_io_time_seconds_total{device=~"nvme.*|md0"}[2m]) * 100'),
    promQuerySafe('rate(node_disk_reads_completed_total{device=~"nvme.*|md0"}[2m])'),
    promQuerySafe('rate(node_disk_writes_completed_total{device=~"nvme.*|md0"}[2m])'),
    promQuerySafe("saude_nvme_temperature"),
    promQuerySafe("saude_nvme_percentage_used"),
    promQuerySafe("saude_nvme_available_spare"),
    promQuerySafe("saude_nvme_media_errors"),
    promQuerySafe("saude_nvme_smart_ok"),
    promQuerySafe("saude_nvme_unsafe_shutdowns"),
    promScalar("backup_restic_em_andamento"),
    promScalar("backup_restic_ultima_execucao_sucesso"),
    promScalar("backup_restic_ultima_execucao_falhas"),
    promScalar("backup_restic_itens_ok"),
    promScalar("backup_restic_snapshots"),
    promScalar("backup_restic_repositorio_bytes"),
    promScalar("backup_restic_repositorio_descomprimido_bytes"),
    promScalar("backup_restic_ultima_execucao_duracao_segundos"),
    promScalar("backup_restic_ultima_execucao_fim_timestamp"),
    promScalar("backup_restic_ultimo_sucesso_timestamp"),
    promQuerySafe("backup_restic_item_lidos_bytes"),
    promQuerySafe("backup_restic_item_novos_bytes"),
    promQuerySafe("backup_restic_item_duracao_segundos"),
    promQuerySafe("backup_restic_item_criado_timestamp"),
    promQuerySafe("saude_backup_ultima_falhou"),
    promQuerySafe("saude_backup_ultimo_sucesso_timestamp"),
    promScalar("seguranca_crowdsec_consulta_ok"),
    promScalar("seguranca_crowdsec_decisoes_ativas"),
    promScalar("seguranca_ssh_falhas_10min"),
    promScalar("seguranca_ssh_logins_10min"),
    promScalar("seguranca_contas_uid0_extras"),
    promScalar("seguranca_arquivos_vigiados"),
    promScalar("seguranca_disco_uso_pct"),
    promQuerySafe("seguranca_resumo"),
    promQuerySafe("seguranca_evento"),
    promQuerySafe("seguranca_servico_ativo"),
    promQuerySafe("hermes_gate_ok"),
    promQuerySafe("up"),
    promQuerySafe("probe_success"),
    promQuerySafe("probe_http_status_code"),
    promQuerySafe("probe_duration_seconds"),
    promQuerySafe("probe_ssl_earliest_cert_expiry"),
    promQuerySafe("dados_atrasado"),
    promQuerySafe("dados_idade_horas"),
    promQuerySafe("dados_limite_horas"),
    promScalar("sum(rate(traefik_entrypoint_requests_total[2m]))"),
    promQuerySafe("sum by (code) (rate(traefik_entrypoint_requests_total[2m]))"),
    promScalar("histogram_quantile(0.95, sum by (le) (rate(traefik_entrypoint_request_duration_seconds_bucket[5m])))"),
    promQuerySafe("topk(12, sum by (router) (rate(traefik_router_requests_total[2m])))"),
    promQuerySafe("ars_system_disk_bytes"),
    promQuerySafe("ars_container_disk_bytes")
  ]);

  const memUsed = memTotal !== null && memAvail !== null ? memTotal - memAvail : null;
  const swapUsed = swapTotal !== null && swapFree !== null ? swapTotal - swapFree : null;
  const diskUsed = diskTotal !== null && diskAvail !== null ? diskTotal - diskAvail : null;

  // NVMe SMART + Disk I/O
  const diskIoMap = new Map<string, { utilPct: number | null; readsPerSec: number | null; writesPerSec: number | null }>();
  const ensureDiskIo = (dev: string) => {
    let d = diskIoMap.get(dev);
    if (!d) {
      d = { utilPct: null, readsPerSec: null, writesPerSec: null };
      diskIoMap.set(dev, d);
    }
    return d;
  };
  for (const r of diskIoPctRaw) ensureDiskIo(r.metric.device || "unknown").utilPct = round(num(r.value[1]), 2);
  for (const r of diskReadsRaw) ensureDiskIo(r.metric.device || "unknown").readsPerSec = round(num(r.value[1]), 1);
  for (const r of diskWritesRaw) ensureDiskIo(r.metric.device || "unknown").writesPerSec = round(num(r.value[1]), 1);

  const nvmeMap = new Map<string, {
    device: string;
    temperatureC: number | null;
    percentageUsed: number | null;
    availableSpare: number | null;
    mediaErrors: number | null;
    smartOk: boolean | null;
    unsafeShutdowns: number | null;
    ioUtilPercent: number | null;
    readsPerSec: number | null;
    writesPerSec: number | null;
  }>();
  const ensureNvme = (dev: string) => {
    let row = nvmeMap.get(dev);
    const shortDev = dev.replace("/dev/", "");
    const io = diskIoMap.get(shortDev);
    if (!row) {
      row = {
        device: dev,
        temperatureC: null,
        percentageUsed: null,
        availableSpare: null,
        mediaErrors: null,
        smartOk: null,
        unsafeShutdowns: null,
        ioUtilPercent: io?.utilPct ?? null,
        readsPerSec: io?.readsPerSec ?? null,
        writesPerSec: io?.writesPerSec ?? null
      };
      nvmeMap.set(dev, row);
    }
    return row;
  };
  for (const r of nvmeTemp) ensureNvme(r.metric.device || "unknown").temperatureC = num(r.value[1]);
  for (const r of nvmeUsedPct) ensureNvme(r.metric.device || "unknown").percentageUsed = num(r.value[1]);
  for (const r of nvmeSpare) ensureNvme(r.metric.device || "unknown").availableSpare = num(r.value[1]);
  for (const r of nvmeMediaErr) ensureNvme(r.metric.device || "unknown").mediaErrors = num(r.value[1]);
  for (const r of nvmeSmartOk) ensureNvme(r.metric.device || "unknown").smartOk = num(r.value[1]) === 1;
  for (const r of nvmeUnsafe) ensureNvme(r.metric.device || "unknown").unsafeShutdowns = num(r.value[1]);

  // All 29+ Restic backup items (no topk truncation)
  const newBytesMap = new Map<string, number | null>();
  for (const r of backupItemsNewRaw) newBytesMap.set(r.metric.item || "", num(r.value[1]));
  const durMap = new Map<string, number | null>();
  for (const r of backupItemsDurRaw) durMap.set(r.metric.item || "", num(r.value[1]));
  const createdTsMap = new Map<string, number | null>();
  for (const r of backupItemsTsRaw) createdTsMap.set(r.metric.item || "", num(r.value[1]));
  const fallbackEndEpoch = backupEndTs !== null ? Math.floor(backupEndTs) : null;
  const topBackupItems = backupItemsBytesRaw
    .map((r) => {
      const item = r.metric.item || "unknown";
      const sysMeta = matchSystemForBackupItem(item);
      const rawCreated = createdTsMap.get(item);
      return {
        item,
        systemSlug: sysMeta.slug,
        systemName: sysMeta.name,
        systemNameEn: sysMeta.nameEn,
        createdAtTimestamp: rawCreated !== null && rawCreated !== undefined ? Math.floor(rawCreated) : fallbackEndEpoch,
        readBytes: num(r.value[1]),
        newBytes: newBytesMap.get(item) ?? null,
        durationSeconds: durMap.get(item) ?? null
      };
    })
    .sort((a, b) => (b.readBytes ?? 0) - (a.readBytes ?? 0));

  // Coolify S3 backups
  const coolifyOkMap = new Map<string, number | null>();
  for (const r of coolifyBackupOkTsRaw) coolifyOkMap.set(r.metric.backup_id || r.metric.banco || "", num(r.value[1]));
  const coolifyBackups = coolifyBackupFailRaw.map((r) => {
    const id = r.metric.backup_id || "";
    const database = r.metric.banco || id || "unknown";
    const sysMeta = matchSystemForBackupItem(`${database} ${id}`);
    return {
      id,
      database,
      systemSlug: sysMeta.slug,
      systemName: sysMeta.name,
      systemNameEn: sysMeta.nameEn,
      s3: r.metric.s3 === "t" || r.metric.s3 === "true",
      lastFailed: num(r.value[1]) === 1,
      lastSuccessTimestamp: coolifyOkMap.get(id) ?? null
    };
  });

  // Blackbox probes (dedup by instance, preferring non-null system label)
  const probeStatusMap = new Map<string, number | null>();
  const probeDurMap = new Map<string, number | null>();
  const probeSslMap = new Map<string, number | null>();
  for (const r of probesStatusRaw) probeStatusMap.set(r.metric.instance || "", num(r.value[1]));
  for (const r of probesDurationRaw) probeDurMap.set(r.metric.instance || "", num(r.value[1]));
  for (const r of probesSslRaw) probeSslMap.set(r.metric.instance || "", num(r.value[1]));
  const probeByInstance = new Map<string, {
    instance: string;
    job: string;
    system: string | null;
    up: boolean;
    httpStatus: number | null;
    latencyMs: number | null;
    sslDaysRemaining: number | null;
  }>();
  for (const r of probesSuccessRaw) {
    const instance = r.metric.instance || "unknown";
    const job = r.metric.job || "probe";
    const system = r.metric.system || null;
    const prev = probeByInstance.get(instance);
    if (prev && prev.system && (!system || job === "contdigital-web-probe")) continue;
    const sslExpiry = probeSslMap.get(instance) ?? null;
    const sslDays = sslExpiry ? Math.floor((sslExpiry - Date.now() / 1000) / 86400) : null;
    probeByInstance.set(instance, {
      instance,
      job,
      system,
      up: num(r.value[1]) === 1,
      httpStatus: probeStatusMap.get(instance) ?? null,
      latencyMs: round((probeDurMap.get(instance) ?? 0) * 1000, 1),
      sslDaysRemaining: sslDays
    });
  }
  const probes = Array.from(probeByInstance.values()).sort((a, b) =>
    `${a.system || "zzz"}|${a.instance}`.localeCompare(`${b.system || "zzz"}|${b.instance}`)
  );

  // Data freshness (dados_*)
  const idadeMap = new Map<string, number | null>();
  const limiteMap = new Map<string, number | null>();
  const keyOf = (m: Record<string, string>) => m.fonte || m.tabela || m.serie || m.nome || m.dataset || JSON.stringify(m);
  for (const r of dadosIdadeRaw) idadeMap.set(keyOf(r.metric), num(r.value[1]));
  for (const r of dadosLimiteRaw) limiteMap.set(keyOf(r.metric), num(r.value[1]));
  const dataFreshness = dadosAtrasadoRaw.map((r) => {
    const k = keyOf(r.metric);
    return {
      name: r.metric.fonte || r.metric.tabela || r.metric.serie || r.metric.nome || r.metric.dataset || "dataset",
      delayed: num(r.value[1]) === 1,
      ageHours: round(idadeMap.get(k) ?? null, 1),
      limitHours: round(limiteMap.get(k) ?? null, 1)
    };
  });

  // Aggregate live containers cleanly (deduped by cAdvisor id/name, attributed to true systems)
  const contMap = new Map<string, {
    name: string;
    project: string;
    env: string;
    composeService: string;
    composeProject: string;
    bytes: number;
    cpu: number;
    sysSlug: string;
  }>();
  const inferEnv = (rawEnv: string, name: string) => {
    const clean = rawEnv.trim();
    if (clean) return clean;
    if (/(^|-)prod(uction)?(-|$)/i.test(name)) return "production";
    if (/(^|-)stag(ing)?(-|$)/i.test(name)) return "staging";
    return "";
  };
  for (const r of allContMemRaw) {
    const name = sanitizeContainerName(r.metric.name);
    const project = r.metric.project || r.metric.container_label_coolify_projectName || "";
    const env = inferEnv(r.metric.environment || r.metric.container_label_coolify_environmentName || "", name);
    const composeService = (r.metric.container_label_com_docker_compose_service || "").trim();
    const composeProject = (r.metric.container_label_com_docker_compose_project || "").trim();
    const key = `${name}::${r.metric.id || name}`;
    contMap.set(key, {
      name,
      project,
      env,
      composeService,
      composeProject,
      bytes: num(r.value[1]) ?? 0,
      cpu: 0,
      sysSlug: matchSystemForContainer(name, project)
    });
  }
  for (const r of allContCpuRaw) {
    const name = sanitizeContainerName(r.metric.name);
    const project = r.metric.project || r.metric.container_label_coolify_projectName || "";
    const env = inferEnv(r.metric.environment || r.metric.container_label_coolify_environmentName || "", name);
    const composeService = (r.metric.container_label_com_docker_compose_service || "").trim();
    const composeProject = (r.metric.container_label_com_docker_compose_project || "").trim();
    const key = `${name}::${r.metric.id || name}`;
    const existing = contMap.get(key);
    const cpuVal = num(r.value[1]) ?? 0;
    if (existing) {
      existing.cpu = cpuVal;
    } else {
      contMap.set(key, {
        name,
        project,
        env,
        composeService,
        composeProject,
        bytes: 0,
        cpu: cpuVal,
        sysSlug: matchSystemForContainer(name, project)
      });
    }
  }

  const allContList = [...contMap.values()];
  const projAgg = new Map<string, { count: number; memoryBytes: number; cpuPercent: number }>();
  const sysAgg = new Map<string, { count: number; memoryBytes: number; cpuPercent: number }>();
  for (const item of allContList) {
    const p = projAgg.get(item.project) ?? { count: 0, memoryBytes: 0, cpuPercent: 0 };
    p.count += 1;
    p.memoryBytes += item.bytes;
    p.cpuPercent += item.cpu;
    projAgg.set(item.project, p);

    const s = sysAgg.get(item.sysSlug) ?? { count: 0, memoryBytes: 0, cpuPercent: 0 };
    s.count += 1;
    s.memoryBytes += item.bytes;
    s.cpuPercent += item.cpu;
    sysAgg.set(item.sysSlug, s);
  }

  const byProject = [...projAgg.entries()]
    .map(([projKey, agg]) => ({
      project: projKey || "Sem projeto / Host",
      rawProject: projKey,
      count: agg.count,
      memoryBytes: agg.memoryBytes,
      cpuPercent: round(agg.cpuPercent, 1) ?? 0
    }))
    .sort((a, b) => b.count - a.count);

  const topMemory = [...allContList]
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 15)
    .map((c) => ({ name: c.name, project: c.project, systemSlug: c.sysSlug, bytes: c.bytes }));

  const topCpu = [...allContList]
    .sort((a, b) => b.cpu - a.cpu)
    .slice(0, 15)
    .map((c) => ({ name: c.name, project: c.project, systemSlug: c.sysSlug, percent: round(c.cpu, 1) }));

  type DiskAgg = { total: number | null; volumes: number; images: number; binds: number; containers: number };
  const sysDiskMap = new Map<string, DiskAgg>();
  for (const r of sysDiskRaw) {
    const slug = r.metric.system || "";
    const kind = r.metric.kind || "";
    const val = num(r.value[1]);
    if (!slug || val === null) continue;
    const entry = sysDiskMap.get(slug) ?? { total: null, volumes: 0, images: 0, binds: 0, containers: 0 };
    if (kind === "total") entry.total = val;
    else if (kind === "volumes") entry.volumes = val;
    else if (kind === "images") entry.images = val;
    else if (kind === "binds") entry.binds = val;
    else if (kind === "containers") entry.containers = val;
    sysDiskMap.set(slug, entry);
  }

  const systems = tenantSystems.map((sys) => {
    const agg = sysAgg.get(sys.slug) ?? { count: 0, memoryBytes: 0, cpuPercent: 0 };
    const matchedBackups = (sys.backupHint || []).filter((h) => topBackupItems.some((b) => b.item.includes(h))).length;
    const dsk = sysDiskMap.get(sys.slug);
    return {
      slug: sys.slug,
      name: sys.name,
      nameEn: sys.nameEn ?? sys.name,
      description: sys.description,
      descriptionEn: sys.descriptionEn ?? sys.description,
      category: sys.category,
      projects: sys.projects,
      grafanaUrl: sys.grafanaPath ? `${config.observability.grafanaPublicUrl}${sys.grafanaPath}` : null,
      containers: agg.count,
      memoryBytes: agg.memoryBytes,
      cpuPercent: round(agg.cpuPercent, 1) ?? 0,
      backupsCount: matchedBackups,
      diskBytes: dsk?.total ?? null,
      diskVolumesBytes: dsk ? dsk.volumes : null,
      diskImagesBytes: dsk ? dsk.images : null,
      diskBindsBytes: dsk ? dsk.binds : null,
      diskContainersBytes: dsk ? dsk.containers : null
    };
  });

  const prometheusTargets = targetsRaw.map((r) => ({
    job: r.metric.job || "unknown",
    instance: r.metric.instance || "unknown",
    up: num(r.value[1]) === 1
  }));

  const secEvents = secEventsRaw
    .map((r) => ({
      label: r.metric.tipo || r.metric.evento || r.metric.nome || r.metric.regra || "evento",
      detail: r.metric.detalhe || "",
      when: r.metric.quando || "",
      severity: r.metric.severidade || r.metric.nivel || "info",
      value: num(r.value[1])
    }))
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

  const secServices = secServicesRaw.map((r) => ({
    name: r.metric.servico || r.metric.service || r.metric.unidade || "service",
    active: num(r.value[1]) === 1
  }));

  const hermesGates = hermesGateRaw.map((r) => ({
    unit: r.metric.unidade || r.metric.unit || "gate",
    ok: num(r.value[1]) === 1
  }));

  // Synthesize actionable active alerts from all telemetry sources
  const activeAlerts: Array<{ severity: "critical" | "warn" | "info"; source: string; title: string; detail: string }> = [];
  for (const svc of serviceProbes) {
    if (svc.status !== "up") activeAlerts.push({ severity: "critical", source: "stack", title: `Serviço ${svc.name} fora do ar`, detail: `Probe HTTP falhou (${svc.latencyMs}ms)` });
  }
  for (const t of prometheusTargets) {
    if (!t.up) activeAlerts.push({ severity: "critical", source: "prometheus", title: `Target ${t.job} DOWN`, detail: t.instance });
  }
  for (const p of probes) {
    if (!p.up) activeAlerts.push({ severity: "critical", source: "blackbox", title: `Sonda HTTP offline: ${p.instance}`, detail: `HTTP ${p.httpStatus ?? "erro"}` });
    else if (p.sslDaysRemaining !== null && p.sslDaysRemaining < 15) {
      activeAlerts.push({ severity: "warn", source: "ssl", title: `Certificado SSL próximo do vencimento`, detail: `${p.instance}: ${p.sslDaysRemaining} dias` });
    }
  }
  for (const df of dataFreshness) {
    if (df.delayed) activeAlerts.push({ severity: "warn", source: "dados", title: `Fonte climática atrasada: ${df.name}`, detail: `Idade ${df.ageHours ?? "—"}h (limite ${df.limitHours ?? "—"}h)` });
  }
  for (const cb of coolifyBackups) {
    if (cb.lastFailed) activeAlerts.push({ severity: "critical", source: "backup", title: `Backup Coolify falhou: ${cb.database}`, detail: "Requer verificação" });
  }
  if (backupFailures !== null && backupFailures > 0) {
    activeAlerts.push({ severity: "critical", source: "backup", title: `Falhas no último Backup PQC Restic`, detail: `${Math.round(backupFailures)} item(ns) falharam` });
  }
  for (const g of hermesGates) {
    if (!g.ok) activeAlerts.push({ severity: "critical", source: "hermes", title: `Guardião Hermes com falha`, detail: g.unit });
  }
  for (const s of secServices) {
    if (!s.active) activeAlerts.push({ severity: "warn", source: "security", title: `Serviço de segurança inativo: ${s.name}`, detail: "Verificar systemd" });
  }
  if (diskTotal && diskUsed !== null && (diskUsed / diskTotal) * 100 >= 85) {
    activeAlerts.push({ severity: "warn", source: "disk", title: `Disco raiz acima de 85%`, detail: `${round((diskUsed / diskTotal) * 100, 1)}% em uso` });
  }
  for (const ev of secEvents.slice(0, 15)) {
    activeAlerts.push({
      severity: ev.label.toLowerCase().includes("porta") || ev.label.toLowerCase().includes("sem dono") ? "warn" : "info",
      source: "soc",
      title: `${ev.label}${ev.when ? ` (${ev.when})` : ""}`,
      detail: ev.detail || "Evento registrado pelo coletor_seguranca"
    });
  }

  // Traefik codes breakdown
  const statusCodes = { c2xx: 0, c3xx: 0, c4xx: 0, c5xx: 0 };
  for (const r of traefikByCodeRaw) {
    const code = r.metric.code || "";
    const val = num(r.value[1]) ?? 0;
    if (code.startsWith("2")) statusCodes.c2xx += val;
    else if (code.startsWith("3")) statusCodes.c3xx += val;
    else if (code.startsWith("4")) statusCodes.c4xx += val;
    else if (code.startsWith("5")) statusCodes.c5xx += val;
  }

  type DbDiskAgg = { system: string; total: number | null; volumes: number; binds: number; rw: number };
  const dbDiskMap = new Map<string, DbDiskAgg>();
  for (const r of dbDiskRaw) {
    const cname = r.metric.container || "";
    const kind = r.metric.kind || "";
    const sys = r.metric.system || "";
    const val = num(r.value[1]);
    if (!cname || val === null) continue;
    const entry = dbDiskMap.get(cname) ?? { system: sys, total: null, volumes: 0, binds: 0, rw: 0 };
    if (sys && !entry.system) entry.system = sys;
    if (kind === "total") entry.total = val;
    else if (kind === "volumes") entry.volumes = val;
    else if (kind === "binds") entry.binds = val;
    else if (kind === "rw") entry.rw = val;
    dbDiskMap.set(cname, entry);
  }

  const DB_TOKEN_RE = /(postgres|timescale|pgbouncer|redis|valkey|neo4j|qdrant|minio|silo|emqx|mongo|mariadb|mysql|clickhouse)/i;
  const resolveDbDisk = (c: { name: string; env: string; sysSlug: string; composeService: string; composeProject: string }): DbDiskAgg | undefined => {
    const directCandidates = [
      c.name,
      c.composeService,
      c.composeProject,
      c.composeProject ? `${c.name}-${c.composeProject}` : "",
      c.composeService && c.composeProject ? `${c.composeService}-${c.composeProject}` : "",
      c.env ? `${c.sysSlug}-${c.env}-${c.name}` : "",
      `${c.sysSlug}-${c.name}`
    ].filter(Boolean);
    for (const cand of directCandidates) {
      const hit = dbDiskMap.get(cand);
      if (hit) return hit;
    }
    const entries = [...dbDiskMap.entries()];
    if (c.composeProject) {
      const tok = DB_TOKEN_RE.exec(c.name)?.[1]?.toLowerCase() ?? DB_TOKEN_RE.exec(c.composeService)?.[1]?.toLowerCase();
      const projMatches = entries.filter(([k]) => k.includes(c.composeProject));
      const typedProjMatch = projMatches.find(([k]) => (k.startsWith(c.name) || (c.composeService && k.startsWith(c.composeService))) || (tok && k.toLowerCase().includes(tok)));
      if (typedProjMatch) return typedProjMatch[1];
      if (projMatches.length === 1) return projMatches[0][1];
    }
    const nameTok = DB_TOKEN_RE.exec(c.name)?.[1]?.toLowerCase() ?? DB_TOKEN_RE.exec(c.composeService)?.[1]?.toLowerCase();
    const sysMatches = entries.filter(([k, v]) => {
      if (v.system !== c.sysSlug) return false;
      if (c.env && /(production|staging)/i.test(k) && !k.toLowerCase().includes(c.env.toLowerCase())) return false;
      const cleanK = k.toLowerCase().replace(/[^a-z0-9]/g, "");
      const cleanN = c.name.toLowerCase().replace(/[^a-z0-9]/g, "");
      return cleanK.includes(cleanN) || (nameTok ? cleanK.includes(nameTok) : false);
    });
    if (sysMatches.length === 1) return sysMatches[0][1];
    return undefined;
  };

  const sysOrder = new Map(SYSTEM_DEFINITIONS.map((s, idx) => [s.slug, idx]));
  const databases = allContList
    .filter((c) => /(postgres|timescale|pgbouncer|redis|valkey|neo4j|qdrant|minio|emqx|mongo|mariadb|mysql|clickhouse|db\b)/i.test(c.name))
    .map((c) => {
      const meta = getSystemMeta(c.sysSlug);
      const dd = resolveDbDisk(c);
      return {
        name: c.name,
        environment: c.env || null,
        project: c.project,
        systemSlug: c.sysSlug,
        systemName: meta.name,
        systemNameEn: meta.nameEn,
        memoryBytes: c.bytes,
        cpuPercent: round(c.cpu, 1),
        diskBytes: dd?.total ?? null,
        diskVolumesBytes: dd ? dd.volumes : null,
        diskBindsBytes: dd ? dd.binds : null,
        diskContainersBytes: dd ? dd.rw : null
      };
    })
    .sort((a, b) => {
      const oa = sysOrder.get(a.systemSlug) ?? 999;
      const ob = sysOrder.get(b.systemSlug) ?? 999;
      if (oa !== ob) return oa - ob;
      const da = a.diskBytes ?? a.memoryBytes ?? 0;
      const db = b.diskBytes ?? b.memoryBytes ?? 0;
      return db - da;
    });

  const { activeAlerts: triagedAlerts, triageRecords } = await autoTriageAlerts(activeAlerts);

  const payload = {
    timestamp: now,
    services: serviceProbes,
    prometheusTargets,
    alerts: triagedAlerts,
    triageRecords,
    host: {
      cpuPercent: round(cpuPct, 1),
      cpuCores: cpuCores !== null ? Math.round(cpuCores) : null,
      load: { m1: round(load1, 2), m5: round(load5, 2), m15: round(load15, 2) },
      memory: {
        totalBytes: memTotal,
        usedBytes: memUsed,
        availableBytes: memAvail,
        sharedBytes: memShmem,
        buffersBytes: memBuffers,
        cachedBytes: memCached,
        usedPercent: memTotal && memUsed !== null ? round((memUsed / memTotal) * 100, 1) : null
      },
      swap: {
        totalBytes: swapTotal,
        usedBytes: swapUsed,
        usedPercent: swapTotal && swapUsed !== null ? round((swapUsed / swapTotal) * 100, 1) : null
      },
      diskRoot: {
        totalBytes: diskTotal,
        usedBytes: diskUsed,
        availableBytes: diskAvail,
        usedPercent: diskTotal && diskUsed !== null ? round((diskUsed / diskTotal) * 100, 1) : null
      },
      network: {
        rxBytesPerSec: round(netRxBps, 0),
        txBytesPerSec: round(netTxBps, 0),
        tcpInuse: tcpInuse !== null ? Math.round(tcpInuse) : null,
        tcpCurrEstab: tcpCurrEstab !== null ? Math.round(tcpCurrEstab) : null,
        tcpRetransPerSec: round(tcpRetrans, 2),
        listenOverflowsPerSec: round(tcpListenOverflows, 2)
      },
      uptimeSeconds: uptimeSecs !== null ? Math.floor(uptimeSecs) : null,
      nvme: [...nvmeMap.values()].sort((a, b) => a.device.localeCompare(b.device)),
      diskIo: [...diskIoMap.entries()].map(([device, d]) => ({ device, ...d })).sort((a, b) => a.device.localeCompare(b.device))
    },
    traefik: {
      rps: round(traefikRps, 2),
      p95Ms: traefikP95Sec !== null ? round(traefikP95Sec * 1000, 1) : null,
      statusRps: {
        c2xx: round(statusCodes.c2xx, 2),
        c3xx: round(statusCodes.c3xx, 2),
        c4xx: round(statusCodes.c4xx, 2),
        c5xx: round(statusCodes.c5xx, 2)
      },
      topRouters: traefikTopRoutersRaw.map((r) => ({
        router: r.metric.router || "unknown",
        rps: round(num(r.value[1]), 2)
      }))
    },
    containers: {
      active: allContList.length,
      byProject,
      topMemory,
      topCpu,
      databases
    },
    systems,
    backups: {
      running: backupRunning === 1,
      lastSuccess: backupSuccess === 1,
      lastFailures: backupFailures !== null ? Math.round(backupFailures) : null,
      itemsOk: backupItemsOk !== null ? Math.round(backupItemsOk) : null,
      snapshots: backupSnapshots !== null ? Math.round(backupSnapshots) : null,
      repoBytes: backupSizeBytes,
      repoUncompressedBytes: backupUncompBytes,
      dedupRatio: backupSizeBytes && backupUncompBytes ? round(backupUncompBytes / backupSizeBytes, 2) : null,
      lastDurationSeconds: backupDurationSecs !== null ? Math.round(backupDurationSecs) : null,
      lastEndTimestamp: backupEndTs !== null ? Math.floor(backupEndTs) : null,
      lastSuccessTimestamp: backupLastOkTs !== null ? Math.floor(backupLastOkTs) : null,
      topItems: topBackupItems,
      coolifyS3: coolifyBackups
    },
    security: {
      crowdsecOk: secCrowdsecOk === null ? null : secCrowdsecOk === 1,
      crowdsecActiveDecisions: secCrowdsecActive !== null ? Math.round(secCrowdsecActive) : null,
      sshFailures10m: secSshFail !== null ? Math.round(secSshFail) : null,
      sshLogins10m: secSshLogin !== null ? Math.round(secSshLogin) : null,
      extraUid0Accounts: secUid0Extras !== null ? Math.round(secUid0Extras) : null,
      watchedFiles: secWatchedFiles !== null ? Math.round(secWatchedFiles) : null,
      securityDiskPercent: round(secDiskPct, 1),
      summary: secSummaryRaw.map((r) => ({
        label: r.metric.tipo || r.metric.categoria || r.metric.severidade || r.metric.item || "resumo",
        detail: r.metric.detalhe || "",
        value: num(r.value[1])
      })),
      events: secEvents,
      services: secServices,
      hermesGates
    },
    platforms: {
      probes,
      dataFreshness
    },
    redis: await getRedisTelemetry(),
    catalog: getMonitoringCatalog()
  };

  overviewCache.set(tenantId, { expiresAt: Date.now() + OVERVIEW_TTL_MS, payload });
  void redisSetJson(`obs:overview:${tenantId}`, payload, 10);
  return payload;
}

export async function getObservabilitySeries(metric: SeriesMetricKey, range: SeriesRangeKey) {
  const def = SERIES_EXPRESSIONS[metric];
  const cfg = RANGE_CONFIG[range];
  const end = Math.floor(Date.now() / 1000);
  const start = end - cfg.seconds;
  const url = `${config.observability.prometheusUrl}/api/v1/query_range?query=${encodeURIComponent(def.expr)}&start=${start}&end=${end}&step=${cfg.step}`;
  const body = await fetchJsonWithTimeout<{ status: string; data?: { result?: PromMatrixItem[] } }>(url);
  if (body.status !== "success") throw new Error("Prometheus range query failed");
  const values = body.data?.result?.[0]?.values ?? [];
  return {
    metric,
    range,
    label: def.label,
    unit: def.unit,
    points: values.map(([ts, val]) => ({ ts: Math.floor(ts), value: round(num(val), 2) }))
  };
}

export interface LogEntry {
  ts: string;
  job: string;
  container: string;
  project: string;
  level: string;
  line: string;
}

function detectLogLevel(line: string, labelLevel?: string): string {
  if (labelLevel) {
    const l = labelLevel.toLowerCase();
    if (l.includes("err") || l.includes("crit") || l.includes("fatal")) return "error";
    if (l.includes("warn")) return "warn";
    if (l.includes("info")) return "info";
  }
  if (/\b(ERROR|FATAL|PANIC|CRITICAL|CRIT|\[ERRO\]|EXCEPTION|FAIL(ED)?)\b/i.test(line)) return "error";
  if (/\b(WARN|WARNING|\[AVISO\])\b/i.test(line)) return "warn";
  return "info";
}

function escapeLogqlLiteral(input: string): string {
  return input.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]/g, " ");
}

async function queryLokiRange(query: string, secondsBack: number, limit: number): Promise<LogEntry[]> {
  return traceSpan("loki.query_range", { "loki.limit": limit, "loki.window_s": secondsBack }, async () => {
    const endNs = BigInt(Date.now()) * 1_000_000n;
    const startNs = endNs - BigInt(secondsBack) * 1_000_000_000n;
    const params = new URLSearchParams({
      query,
      limit: String(limit),
      start: startNs.toString(),
      end: endNs.toString(),
      direction: "backward"
    });
    const url = `${config.observability.lokiUrl}/loki/api/v1/query_range?${params.toString()}`;
    const body = await fetchJsonWithTimeout<{
      status: string;
      data?: { result?: Array<{ stream: Record<string, string>; values: [string, string][] }> };
    }>(url, config.observability.requestTimeoutMs, tenantOrgHeader());

    if (body.status !== "success") throw new Error("Loki query failed");

    const entries: LogEntry[] = [];
    for (const stream of body.data?.result ?? []) {
      const s = stream.stream || {};
      const container = sanitizeContainerName(s.container || s.docker_name || s.coolify_name || s.filename || s.log_type || s.job);
      const project = (s.coolify_project || s.project || "").slice(0, 60);
      for (const [ns, rawLine] of stream.values ?? []) {
        const ms = Number(BigInt(ns) / 1_000_000n);
        const line = rawLine.slice(0, 500);
        entries.push({
          ts: new Date(ms).toISOString(),
          job: s.job || "unknown",
          container,
          project,
          level: detectLogLevel(line, s.nivel),
          line
        });
      }
    }
    entries.sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0));
    return entries.slice(0, limit);
  });
}

export async function getObservabilityLogs(opts: {
  job: "all" | "docker" | "backup" | "security" | "system";
  level: "all" | "error" | "warn" | "info";
  since: "15m" | "1h" | "6h" | "24h";
  query: string;
  limit: number;
}): Promise<{ entries: LogEntry[]; selector: string }> {
  const sinceSeconds: Record<string, number> = {
    "15m": 900,
    "1h": 3600,
    "6h": 21600,
    "24h": 86400
  };
  const baseSelector = opts.job === "all"
    ? '{job=~"docker|backup|security|system"}'
    : `{job="${opts.job}"}`;

  const filters: string[] = [];
  if (opts.level === "error") {
    filters.push('|~ "(?i)(error|fatal|panic|crit|\\[erro\\]|exception|failed)"');
  } else if (opts.level === "warn") {
    filters.push('|~ "(?i)(warn|warning|\\[aviso\\])"');
  } else if (opts.level === "info") {
    filters.push('!~ "(?i)(error|fatal|panic|crit|\\[erro\\]|warn|warning|\\[aviso\\])"');
  }
  const trimmed = opts.query.trim();
  if (trimmed.length > 0) {
    filters.push(`|= "${escapeLogqlLiteral(trimmed)}"`);
  }
  const fullQuery = `${baseSelector} ${filters.join(" ")}`.trim();
  const entries = await queryLokiRange(fullQuery, sinceSeconds[opts.since], opts.limit);
  return { entries, selector: fullQuery };
}

export async function getSecurityLogs(limit = 30): Promise<LogEntry[]> {
  try {
    const [secEntries, httpErrEntries] = await Promise.all([
      queryLokiRange('{job="security", log_type=~"ssh_auth|fail2ban"}', 86400, limit).catch(() => [] as LogEntry[]),
      queryLokiRange('{job="docker", container="coolify-proxy"} |~ "DownstreamStatus\\\\":(401|403|429|5)"', 3600, Math.min(15, limit)).catch(() => [] as LogEntry[])
    ]);
    return [...secEntries, ...httpErrEntries]
      .sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0))
      .slice(0, limit);
  } catch {
    return [];
  }
}

export async function getTempoTraces(limit = 20) {
  const safeLimit = Math.min(Math.max(1, limit), 50);
  const fetchLimit = Math.max(safeLimit * 10, 200);
  try {
    const body = await traceSpan("tempo.search", { "tempo.limit": safeLimit }, () =>
      fetchJsonWithTimeout<{
        traces?: Array<{
          traceID?: string;
          rootServiceName?: string;
          rootTraceName?: string;
          startTimeUnixNano?: string;
          durationMs?: number;
          spanSet?: { matched?: number };
          spanSets?: Array<{ matched?: number }>;
        }>;
        metrics?: { completedJobs?: number; totalJobs?: number; inspectedBytes?: number | string };
      }>(`${config.observability.tempoUrl}/api/search?q=${encodeURIComponent("{}")}&limit=${fetchLimit}`, config.observability.requestTimeoutMs, tenantOrgHeader())
    );
    const sortedTraces = [...(body.traces ?? [])]
      .filter((t) => !String(t.rootTraceName || "").includes("/ready"))
      .sort((a, b) => {
        const ta = BigInt(a.startTimeUnixNano || "0");
        const tb = BigInt(b.startTimeUnixNano || "0");
        return tb > ta ? 1 : tb < ta ? -1 : 0;
      })
      .slice(0, safeLimit);
    return {
      available: true,
      traces: sortedTraces.map((t) => ({
        traceId: t.traceID || "",
        service: t.rootServiceName || "unknown",
        operation: t.rootTraceName || "—",
        durationMs: t.durationMs ?? null,
        spans: t.spanSet?.matched ?? t.spanSets?.[0]?.matched ?? null,
        timestamp: t.startTimeUnixNano ? new Date(Number(BigInt(t.startTimeUnixNano) / 1_000_000n)).toISOString() : null
      })),
      metrics: body.metrics ?? {}
    };
  } catch {
    return { available: false, traces: [], metrics: {} };
  }
}

export function getViewDefinition(slug: string): ViewDefinition | undefined {
  return VIEW_DEFINITIONS.find((v) => v.slug === slug);
}

export function getSystemDefinition(slug: string): SystemDefinition | undefined {
  return SYSTEM_DEFINITIONS.find((s) => s.slug === slug);
}

export async function getSystemDetail(slug: string, tenantId = FOUNDER_TENANT_ID) {
  const sys = (await getTenantSystem(tenantId, slug)) || (tenantId === FOUNDER_TENANT_ID ? getSystemDefinition(slug) : undefined);
  if (!sys) return null;

  const [memRaw, cpuVectors, rxRaw, txRaw, seenRaw, overview, logsResult] = await Promise.all([
    promQuerySafe(buildContainerMetricExpr("container_memory_working_set_bytes", "", sys)),
    promQuerySafe(`${buildContainerMetricExpr("container_cpu_usage_seconds_total", "", sys, "2m")} * 100`),
    promQuerySafe(`sum by (name) (${buildContainerMetricExpr("container_network_receive_bytes_total", "", sys, "2m")})`),
    promQuerySafe(`sum by (name) (${buildContainerMetricExpr("container_network_transmit_bytes_total", "", sys, "2m")})`),
    promQuerySafe(buildContainerMetricExpr("container_last_seen", "", sys)),
    getObservabilityOverview(tenantId) as Promise<{
      systems?: Array<{
        slug: string;
        diskBytes: number | null;
        diskVolumesBytes: number | null;
        diskImagesBytes: number | null;
        diskBindsBytes: number | null;
        diskContainersBytes: number | null;
      }>;
      backups?: {
        topItems?: Array<{
          item: string;
          systemSlug?: string;
          readBytes: number | null;
          newBytes: number | null;
          durationSeconds: number | null;
          createdAtTimestamp?: number | null;
        }>;
        coolifyS3?: Array<{ id: string; database: string; s3: boolean; lastFailed: boolean; lastSuccessTimestamp: number | null }>;
      };
    }>,
    (async () => {
      try {
        const query = sys.projects[0] === ""
          ? '{job="docker",coolify_project=""}'
          : `{job="docker",coolify_project=~"${sys.lokiProjectRegex}"}`;
        let entries = await queryLokiRange(query, 3600, 60);
        if (entries.length < 3 && sys.extraContainerRegex) {
          const extraEntries = await queryLokiRange(`{job="docker",docker_name=~"${sys.extraContainerRegex}"}`, 21600, 30).catch(() => [] as LogEntry[]);
          entries = [...entries, ...extraEntries]
            .sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0))
            .slice(0, 60);
        }
        if (entries.length === 0) {
          entries = await queryLokiRange(query, 604800, 60);
        }
        return entries;
      } catch {
        return [] as LogEntry[];
      }
    })()
  ]);

  type ContainerRow = {
    name: string;
    dockerName: string;
    environment: string;
    project: string;
    memoryBytes: number | null;
    cpuPercent: number | null;
    rxBytesPerSec: number | null;
    txBytesPerSec: number | null;
    lastSeenEpoch: number | null;
  };
  const map = new Map<string, ContainerRow>();
  const ensure = (r: PromVectorItem) => {
    const key = sanitizeContainerName(r.metric.name) + "::" + (r.metric.id || r.metric.name || "");
    let row = map.get(key);
    if (!row) {
      const cidMatch = /([0-9a-f]{12,64})(?:\.scope)?$/i.exec(r.metric.id || "");
      row = {
        name: sanitizeContainerName(r.metric.name),
        dockerName: cidMatch ? cidMatch[1].slice(0, 12) : (r.metric.name || sanitizeContainerName(r.metric.name)),
        environment: r.metric.environment || "—",
        project: r.metric.project || sys.slug,
        memoryBytes: null,
        cpuPercent: null,
        rxBytesPerSec: null,
        txBytesPerSec: null,
        lastSeenEpoch: null
      };
      map.set(key, row);
    }
    return row;
  };

  for (const r of seenRaw) ensure(r).lastSeenEpoch = num(r.value[1]);
  for (const r of memRaw) ensure(r).memoryBytes = num(r.value[1]);
  for (const r of cpuVectors) ensure(r).cpuPercent = round(num(r.value[1]), 2);

  const rxByName = new Map<string, number | null>();
  for (const r of rxRaw) rxByName.set(sanitizeContainerName(r.metric.name), round(num(r.value[1]), 0));
  const txByName = new Map<string, number | null>();
  for (const r of txRaw) txByName.set(sanitizeContainerName(r.metric.name), round(num(r.value[1]), 0));

  const containers = [...map.values()]
    .map((c) => ({
      ...c,
      rxBytesPerSec: rxByName.get(c.name) ?? null,
      txBytesPerSec: txByName.get(c.name) ?? null
    }))
    .sort((a, b) => (b.memoryBytes ?? 0) - (a.memoryBytes ?? 0));

  const totalMemoryBytes = containers.reduce((acc, c) => acc + (c.memoryBytes ?? 0), 0);
  const totalCpuPercent = round(containers.reduce((acc, c) => acc + (c.cpuPercent ?? 0), 0), 1) ?? 0;

  const allBackups = overview.backups?.topItems ?? [];
  const backups = allBackups.filter((b) => b.systemSlug === sys.slug || sys.backupHint.some((h) => b.item.includes(h)));

  const allS3 = overview.backups?.coolifyS3 ?? [];
  const coolifyBackups = sys.backupHint.length
    ? allS3.filter((b) => sys.backupHint.some((h) => b.database.includes(h) || b.id.includes(h)))
    : [];

  const overviewSys = (overview.systems || []).find((s) => s.slug === sys.slug);

  return {
    system: {
      slug: sys.slug,
      name: sys.name,
      nameEn: sys.nameEn ?? sys.name,
      description: sys.description,
      descriptionEn: sys.descriptionEn ?? sys.description,
      category: sys.category,
      grafanaUrl: sys.grafanaPath ? `${config.observability.grafanaPublicUrl}${sys.grafanaPath}` : null
    },
    summary: {
      containersCount: containers.length,
      totalMemoryBytes,
      totalCpuPercent,
      diskBytes: overviewSys?.diskBytes ?? null,
      diskVolumesBytes: overviewSys?.diskVolumesBytes ?? null,
      diskImagesBytes: overviewSys?.diskImagesBytes ?? null,
      diskBindsBytes: overviewSys?.diskBindsBytes ?? null,
      diskContainersBytes: overviewSys?.diskContainersBytes ?? null
    },
    containers,
    backups,
    coolifyBackups,
    logs: logsResult
  };
}
