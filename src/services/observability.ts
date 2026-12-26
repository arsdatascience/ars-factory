import { config } from "../config.js";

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
  description: string;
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

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = config.observability.requestTimeoutMs): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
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
    { id: "grafana", name: "Grafana", description: "Dashboards de métricas, logs, backups, SOC e alertas", url: grafana, category: "principal" },
    { id: "uptime-kuma", name: "Uptime Kuma", description: "Monitoramento contínuo de disponibilidade e /health", url: uptime, category: "principal" },
    { id: "ars-factory", name: "Ars Factory", description: "Mission Control de automação e observabilidade 360°", url: "https://factory.arsdatascience.com", category: "principal" },
    { id: "coolify", name: "Coolify", description: "Orquestrador de containers, deploys e telemetria do host", url: coolify, category: "principal" }
  ];

  const grafanaDashboards: MonitoringCatalogLink[] = [
    { id: "node-exporter", uid: "rYdddlPWk", name: "Node Exporter Full", description: "CPU (80 vCPUs), RAM, Swap, Rede, I/O e discos do host", url: `${grafana}/d/rYdddlPWk/node-exporter-full`, category: "grafana" },
    { id: "cadvisor", uid: "pMEd7m0Mz", name: "cAdvisor Exporter", description: "Consumo de CPU, memória e rede por container Docker", url: `${grafana}/d/pMEd7m0Mz/cadvisor-exporter`, category: "grafana" },
    { id: "loki-logs", uid: "docker-logs-explorer", name: "Central de Logs (Loki)", description: "Busca agregada de logs (docker, backup, security, system)", url: `${grafana}/d/docker-logs-explorer/`, category: "grafana" },
    { id: "soc", uid: "cybersecurity-threat-soc", name: "SOC & Cybersecurity", description: "Ameaças SSH, CrowdSec, integridade e eventos de segurança", url: `${grafana}/d/cybersecurity-threat-soc/`, category: "grafana" },
    { id: "backups-r2", uid: "backups-pqc-r2", name: "Backups — Restic (R2) e Coolify", description: "Snapshots criptografados, retenção, deduplicação e dumps", url: `${grafana}/d/backups-pqc-r2/`, category: "grafana" },
    { id: "contdigital-360", uid: "contdigital-platform-360", name: "ContDigital Platform 360", description: "Saúde dos microsserviços e sondas HTTP do ContDigital", url: `${grafana}/d/contdigital-platform-360/`, category: "grafana" },
    { id: "agrointel-360", uid: "agrointel-platform-360", name: "Agrointel / Tempo Agro 360", description: "Operações, ingestão e observabilidade da plataforma Agro", url: `${grafana}/d/agrointel-platform-360/`, category: "grafana" }
  ];

  const coolifyNative: MonitoringCatalogLink[] = [
    { id: "fleet-metrics", name: "Fleet Metrics", description: "CPU, RAM e Disk I/O de todos os containers ativos no host", url: `${coolify}/metrics`, category: "coolify" },
    { id: "http-analytics", name: "HTTP Traffic Analytics", description: "Requisições, latência e códigos HTTP roteados pelo Traefik", url: `${coolify}/analytics`, category: "coolify" },
    { id: "host-sentinel", name: "Host Sentinel", description: "Status de saúde e telemetria do nó físico EVEO Cloud", url: `${coolify}/server/7p5nfb1vwriy7toqq7usgiea/sentinel`, category: "coolify" },
    { id: "terminal", name: "Terminal & Containers", description: "Acesso interativo e inspeção dos containers em execução", url: `${coolify}/terminal`, category: "coolify" }
  ];

  const stack = [
    { name: "Prometheus", container: "prometheus-uenauovgxblihpw9qyn2juln", role: "Métricas Time-Series", scrapeEndpoint: "/metrics" },
    { name: "Grafana", container: "grafana-uenauovgxblihpw9qyn2juln", role: "Dashboards e Alertas" },
    { name: "Uptime Kuma", container: "uptime-kuma-uenauovgxblihpw9qyn2juln", role: "Monitoramento de Uptime & SLAs" },
    { name: "Loki & Promtail", container: "loki-uenauovgxblihpw9qyn2juln", role: "Central de Agregação de Logs" },
    { name: "cAdvisor & Node Exporter", container: "cadvisor-uenauovgxblihpw9qyn2juln", role: "Telemetria de Hardware e Containers" },
    { name: "Tempo & OpenTelemetry", container: "tempo-uenauovgxblihpw9qyn2juln", role: "Tracing distribuído de chamadas" }
  ];

  return { principal, grafanaDashboards, coolifyNative, observabilityStack: stack };
}

let overviewCache: { expiresAt: number; payload: unknown } | null = null;
const OVERVIEW_TTL_MS = 5000;

export async function getObservabilityOverview() {
  if (overviewCache && Date.now() < overviewCache.expiresAt) {
    return overviewCache.payload;
  }

  const now = new Date().toISOString();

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
    uptimeSecs,
    activeContainers,
    topMemRaw,
    topCpuRaw,
    projectsRaw,
    projMemRaw,
    projCpuRaw,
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
    dadosLimiteRaw
  ] = await Promise.all([
    Promise.all([
      probeService("prometheus", "Prometheus", `${config.observability.prometheusUrl}/-/ready`),
      probeService("loki", "Loki", `${config.observability.lokiUrl}/ready`),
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
    promScalar("time() - node_boot_time_seconds"),
    promScalar('count(container_last_seen{name!="",name!~"POD"})'),
    promQuerySafe('topk(15, container_memory_working_set_bytes{name!=""})'),
    promQuerySafe('topk(15, rate(container_cpu_usage_seconds_total{name!=""}[2m]) * 100)'),
    promQuerySafe('count by (project) (container_last_seen{name!=""})'),
    promQuerySafe('sum by (project) (container_memory_working_set_bytes{name!=""})'),
    promQuerySafe('sum by (project) (rate(container_cpu_usage_seconds_total{name!=""}[2m]) * 100)'),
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
    promQuerySafe("topk(12, backup_restic_item_lidos_bytes)"),
    promQuerySafe("backup_restic_item_novos_bytes"),
    promQuerySafe("backup_restic_item_duracao_segundos"),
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
    promQuerySafe("dados_limite_horas")
  ]);

  const memUsed = memTotal !== null && memAvail !== null ? memTotal - memAvail : null;
  const swapUsed = swapTotal !== null && swapFree !== null ? swapTotal - swapFree : null;
  const diskUsed = diskTotal !== null && diskAvail !== null ? diskTotal - diskAvail : null;

  // Merge NVMe SMART rows by device
  const nvmeMap = new Map<string, {
    device: string;
    temperatureC: number | null;
    percentageUsed: number | null;
    availableSpare: number | null;
    mediaErrors: number | null;
    smartOk: boolean | null;
    unsafeShutdowns: number | null;
  }>();
  const ensureNvme = (dev: string) => {
    let row = nvmeMap.get(dev);
    if (!row) {
      row = { device: dev, temperatureC: null, percentageUsed: null, availableSpare: null, mediaErrors: null, smartOk: null, unsafeShutdowns: null };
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

  // Merge backup items
  const newBytesMap = new Map<string, number | null>();
  for (const r of backupItemsNewRaw) newBytesMap.set(r.metric.item || "", num(r.value[1]));
  const durMap = new Map<string, number | null>();
  for (const r of backupItemsDurRaw) durMap.set(r.metric.item || "", num(r.value[1]));
  const topBackupItems = backupItemsBytesRaw.map((r) => {
    const item = r.metric.item || "unknown";
    return {
      item,
      readBytes: num(r.value[1]),
      newBytes: newBytesMap.get(item) ?? null,
      durationSeconds: durMap.get(item) ?? null
    };
  });

  // Merge Coolify S3 backups
  const coolifyOkMap = new Map<string, number | null>();
  for (const r of coolifyBackupOkTsRaw) coolifyOkMap.set(r.metric.backup_id || r.metric.banco || "", num(r.value[1]));
  const coolifyBackups = coolifyBackupFailRaw.map((r) => {
    const id = r.metric.backup_id || "";
    return {
      id,
      database: r.metric.banco || id || "unknown",
      s3: r.metric.s3 === "t" || r.metric.s3 === "true",
      lastFailed: num(r.value[1]) === 1,
      lastSuccessTimestamp: coolifyOkMap.get(id) ?? null
    };
  });

  // Merge Blackbox probes
  const probeStatusMap = new Map<string, number | null>();
  const probeDurMap = new Map<string, number | null>();
  const probeSslMap = new Map<string, number | null>();
  for (const r of probesStatusRaw) probeStatusMap.set(r.metric.instance || "", num(r.value[1]));
  for (const r of probesDurationRaw) probeDurMap.set(r.metric.instance || "", num(r.value[1]));
  for (const r of probesSslRaw) probeSslMap.set(r.metric.instance || "", num(r.value[1]));
  const probes = probesSuccessRaw.map((r) => {
    const instance = r.metric.instance || "unknown";
    const sslExpiry = probeSslMap.get(instance) ?? null;
    const sslDays = sslExpiry ? Math.floor((sslExpiry - Date.now() / 1000) / 86400) : null;
    return {
      instance,
      job: r.metric.job || "probe",
      up: num(r.value[1]) === 1,
      httpStatus: probeStatusMap.get(instance) ?? null,
      latencyMs: round((probeDurMap.get(instance) ?? 0) * 1000, 1),
      sslDaysRemaining: sslDays
    };
  });

  // Merge data freshness (dados_*)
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

  const projMemMap = new Map<string, number>();
  for (const r of projMemRaw) projMemMap.set(r.metric.project || "", num(r.value[1]) ?? 0);
  const projCpuMap = new Map<string, number>();
  for (const r of projCpuRaw) projCpuMap.set(r.metric.project || "", num(r.value[1]) ?? 0);

  const byProject = projectsRaw
    .map((r) => {
      const projKey = r.metric.project || r.metric.container_label_coolify_projectName || "";
      return {
        project: projKey || "Sem projeto / Host",
        rawProject: projKey,
        count: Math.round(num(r.value[1]) ?? 0),
        memoryBytes: projMemMap.get(projKey) ?? 0,
        cpuPercent: round(projCpuMap.get(projKey) ?? 0, 1) ?? 0
      };
    })
    .sort((a, b) => b.count - a.count);

  const systems = SYSTEM_DEFINITIONS.map((sys) => {
    const matched = byProject.filter((p) => sys.projects.includes(p.rawProject));
    const containers = matched.reduce((acc, p) => acc + p.count, 0);
    const memoryBytes = matched.reduce((acc, p) => acc + p.memoryBytes, 0);
    const cpuPercent = round(matched.reduce((acc, p) => acc + p.cpuPercent, 0), 1) ?? 0;
    return {
      slug: sys.slug,
      name: sys.name,
      description: sys.description,
      category: sys.category,
      grafanaUrl: sys.grafanaPath ? `${config.observability.grafanaPublicUrl}${sys.grafanaPath}` : null,
      containers,
      memoryBytes,
      cpuPercent
    };
  });

  const payload = {
    timestamp: now,
    services: serviceProbes,
    prometheusTargets: targetsRaw.map((r) => ({
      job: r.metric.job || "unknown",
      instance: r.metric.instance || "unknown",
      up: num(r.value[1]) === 1
    })),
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
        txBytesPerSec: round(netTxBps, 0)
      },
      uptimeSeconds: uptimeSecs !== null ? Math.floor(uptimeSecs) : null,
      nvme: [...nvmeMap.values()].sort((a, b) => a.device.localeCompare(b.device))
    },
    containers: {
      active: activeContainers !== null ? Math.round(activeContainers) : null,
      byProject,
      topMemory: topMemRaw.map((r) => ({
        name: sanitizeContainerName(r.metric.name),
        project: r.metric.project || r.metric.container_label_coolify_projectName || "",
        bytes: num(r.value[1])
      })),
      topCpu: topCpuRaw.map((r) => ({
        name: sanitizeContainerName(r.metric.name),
        project: r.metric.project || r.metric.container_label_coolify_projectName || "",
        percent: round(num(r.value[1]), 1)
      }))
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
        value: num(r.value[1])
      })),
      events: secEventsRaw
        .map((r) => ({
          label: r.metric.tipo || r.metric.evento || r.metric.nome || r.metric.regra || "evento",
          severity: r.metric.severidade || r.metric.nivel || "info",
          value: num(r.value[1])
        }))
        .sort((a, b) => (b.value ?? 0) - (a.value ?? 0)),
      services: secServicesRaw.map((r) => ({
        name: r.metric.servico || r.metric.service || r.metric.unidade || "service",
        active: num(r.value[1]) === 1
      })),
      hermesGates: hermesGateRaw.map((r) => ({
        unit: r.metric.unidade || r.metric.unit || "gate",
        ok: num(r.value[1]) === 1
      }))
    },
    platforms: {
      probes,
      dataFreshness
    },
    catalog: getMonitoringCatalog()
  };

  overviewCache = { expiresAt: Date.now() + OVERVIEW_TTL_MS, payload };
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
  const endNs = BigInt(Date.now()) * 1_000_000n;
  const startNs = endNs - BigInt(sinceSeconds[opts.since]) * 1_000_000_000n;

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

  const params = new URLSearchParams({
    query: fullQuery,
    limit: String(opts.limit),
    start: startNs.toString(),
    end: endNs.toString(),
    direction: "backward"
  });

  const url = `${config.observability.lokiUrl}/loki/api/v1/query_range?${params.toString()}`;
  const body = await fetchJsonWithTimeout<{
    status: string;
    data?: { result?: Array<{ stream: Record<string, string>; values: [string, string][] }> };
  }>(url);

  if (body.status !== "success") throw new Error("Loki query failed");

  const entries: LogEntry[] = [];
  for (const stream of body.data?.result ?? []) {
    const s = stream.stream || {};
    const container = sanitizeContainerName(s.container || s.docker_name || s.coolify_name || s.filename || s.job);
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
  return { entries: entries.slice(0, opts.limit), selector: fullQuery };
}


export interface ViewDefinition {
  slug: string;
  tab: string;
  title: string;
  description: string;
}

export const VIEW_DEFINITIONS: ViewDefinition[] = [
  { slug: "visao-360", tab: "overview", title: "Visão 360° Executiva", description: "Consolidado em tempo real de host, containers, backups, segurança e serviços." },
  { slug: "host-nvme", tab: "host", title: "Host & NVMe (Node Exporter)", description: "80 vCPUs, memória RAM, swap, disco raiz, rede e saúde SMART NVMe." },
  { slug: "containers", tab: "containers", title: "Containers Docker (cAdvisor)", description: "Consumo por projeto e top containers por CPU e memória." },
  { slug: "backups-r2", tab: "backups", title: "Backups Restic (R2) & Coolify S3", description: "Snapshots criptografados, deduplicação, dumps e status diário." },
  { slug: "logs-loki", tab: "logs", title: "Central de Logs (Loki)", description: "Busca ao vivo por fonte (docker, backup, security, system) e severidade." },
  { slug: "soc-seguranca", tab: "security", title: "SOC & Cibersegurança", description: "CrowdSec IPS, SSH, integridade de arquivos e Guardiões Hermes." },
  { slug: "plataformas-360", tab: "platforms", title: "Plataformas 360 & Uptime", description: "Sondas HTTP/SSL Blackbox, frescor de dados e ecossistemas." },
  { slug: "ars-factory", tab: "factory", title: "Ars Factory (Mission Control)", description: "Fila de tarefas, builds RPA e métricas do runtime Node.js." },
  { slug: "catalogo", tab: "catalog", title: "Catálogo Completo", description: "Links diretos para Grafana, Uptime Kuma, Coolify, visões e sistemas." }
];

export interface SystemDefinition {
  slug: string;
  name: string;
  description: string;
  category: "core" | "platform" | "ai" | "infra";
  projects: string[];
  lokiProjectRegex: string;
  backupHint: string[];
  grafanaPath?: string;
}

export const SYSTEM_DEFINITIONS: SystemDefinition[] = [
  {
    slug: "tempo-agro",
    name: "Tempo Agro / AgroIntel",
    description: "Plataforma agrícola, ingestão climática, TimescaleDB 291 GB, ML workers e agentes.",
    category: "platform",
    projects: ["tempo-agro"],
    lokiProjectRegex: "tempo-agro",
    backupHint: ["euugx1qb7ubgu5iejpwsteb7", "a25cpkaxdtpt4lxw8il9bsrz"],
    grafanaPath: "/d/agrointel-platform-360/"
  },
  {
    slug: "legalpro-360",
    name: "LegalPro 360 & Eveo",
    description: "Ecossistema jurídico (produção, staging, tunnel frontend, TimescaleDB e workers).",
    category: "platform",
    projects: ["legalpro-360", "legalpro-eveo-production", "legalpro-eveo-staging"],
    lokiProjectRegex: "legalpro-360|legalpro-eveo-production|legalpro-eveo-staging",
    backupHint: ["dtxp5g8el5gllrzvmk6r1s8f", "zazepwplvrniyg9m83mpdu83", "lcy6xe4vfqlt9dmtappoeycj"]
  },
  {
    slug: "contdigital",
    name: "ContDigital",
    description: "Plataforma contábil (microsserviços, BaaS, fiscal, gestão, Postgres lógico, Neo4j e Blackbox).",
    category: "platform",
    projects: ["contdigital"],
    lokiProjectRegex: "contdigital",
    backupHint: ["s4mjtjtj9xrvhfnvllrjo4u2", "6imgkypmu2f5hzkc0ignk6xe", "contdigital"],
    grafanaPath: "/d/contdigital-platform-360/"
  },
  {
    slug: "sistema-insight",
    name: "Sistema Insight",
    description: "Análise clínica, genômica, ML, MinIO KMS e bancos TimescaleDB (150 GB + 40 GB).",
    category: "platform",
    projects: ["sistema-insight"],
    lokiProjectRegex: "sistema-insight",
    backupHint: ["irudk2qrr5uwyaem2kwdrp4k", "x2cdsnxppl42hsmxeemayns0", "insight-analitico", "vzwvw97tjovwirdxi10tqdzr", "insight-neo4j"]
  },
  {
    slug: "aios-ars-matraix",
    name: "AIOS-Ars & MatrAIx",
    description: "Orquestração agêntica, MatrAIx Core/Operator, Hermes, REA Engine, Qdrant, Neo4j e Sandbox.",
    category: "ai",
    projects: ["aios-ars-matraix"],
    lokiProjectRegex: "aios-ars-matraix",
    backupHint: ["lllekahecjw8ntdpwihd0105", "o6hc08lhgeomtomtzw8z4wuw", "tjd4aymxqewyxpkharrtvogm"]
  },
  {
    slug: "colibri-hub",
    name: "Colibri Hub",
    description: "Gateway, ingestão, edge, modelos locais (GLM-5.3 / Qwen-3.6) e Postgres/Redis dedicados.",
    category: "ai",
    projects: ["colibri-hub"],
    lokiProjectRegex: "colibri-hub",
    backupHint: ["colibri-postgres"]
  },
  {
    slug: "ars-factory",
    name: "Ars Factory & Observabilidade",
    description: "Mission Control, Prometheus, Grafana, Loki, Tempo, OTel Collector, cAdvisor, Node Exporter e Uptime Kuma.",
    category: "core",
    projects: ["ars-factory"],
    lokiProjectRegex: "ars-factory",
    backupHint: ["twsokwifhat66vhk477zcw9r"],
    grafanaPath: "/d/rYdddlPWk/node-exporter-full"
  },
  {
    slug: "cidade-do-agro",
    name: "Cidade do Agro",
    description: "Plataforma IoT LoRaWAN, EMQX MQTT, Neo4j e TimescaleDB.",
    category: "platform",
    projects: ["Cidade do Agro", "cidade-do-agro"],
    lokiProjectRegex: "Cidade do Agro|cidade-do-agro",
    backupHint: ["6tgg8emdqhtgf4ac4etemimw", "cidade_agro_neo4j"]
  },
  {
    slug: "nadia-project-manager",
    name: "Nad.IA Project Manager",
    description: "Gestão de projetos com TimescaleDB, Neo4j e Qdrant.",
    category: "ai",
    projects: ["nadia-project-manager"],
    lokiProjectRegex: "nadia-project-manager",
    backupHint: ["4ikjersp4ihorgprqbwcplra"]
  },
  {
    slug: "gestao-de-marketing",
    name: "Gestão de Marketing",
    description: "Automação de marketing, Neo4j, Postgres e Redis.",
    category: "platform",
    projects: ["gestao-de-marketing"],
    lokiProjectRegex: "gestao-de-marketing",
    backupHint: ["ai6kltsu13bxjkrdicnavjoa", "ph4amneclhutuvimdayxrtl0", "l0ne8d22sgqs92dzw51s6tjx"]
  },
  {
    slug: "edital-reader",
    name: "Edital Reader",
    description: "Leitura e extração automatizada de editais.",
    category: "ai",
    projects: ["edital-reader"],
    lokiProjectRegex: "edital-reader",
    backupHint: []
  },
  {
    slug: "coolify-core",
    name: "Coolify, Proxy & Serviços Host",
    description: "Orquestrador Coolify, Traefik Proxy, Blackbox e serviços standalone do host EVEO.",
    category: "infra",
    projects: [""],
    lokiProjectRegex: "coolify|proxy|standalone",
    backupHint: ["coolify-db", "research-ext-staging"]
  }
];

export function getViewDefinition(slug: string): ViewDefinition | undefined {
  return VIEW_DEFINITIONS.find((v) => v.slug === slug);
}

export function getSystemDefinition(slug: string): SystemDefinition | undefined {
  return SYSTEM_DEFINITIONS.find((s) => s.slug === slug);
}

function promProjectSelector(projects: string[]): string {
  const escaped = projects.map((p) => p.replace(/\\/g, "\\\\").replace(/"/g, '\\"')).join("|");
  if (projects.length === 1 && projects[0] === "") {
    return 'project=""';
  }
  return `project=~"${escaped}"`;
}

export async function getSystemDetail(slug: string) {
  const sys = getSystemDefinition(slug);
  if (!sys) return null;

  const sel = promProjectSelector(sys.projects);

  const [memRaw, cpuRaw, rxRaw, txRaw, seenRaw, overview, logsResult] = await Promise.all([
    promQuerySafe(`container_memory_working_set_bytes{name!="",${sel}}`),
    promQuerySafe(`rate(container_cpu_usage_seconds_total{name!="",${sel}}[2m]) * 100`),
    promQuerySafe(`sum by (name) (rate(container_network_receive_bytes_total{name!="",${sel}}[2m]))`),
    promQuerySafe(`sum by (name) (rate(container_network_transmit_bytes_total{name!="",${sel}}[2m]))`),
    promQuerySafe(`container_last_seen{name!="",${sel}}`),
    getObservabilityOverview() as Promise<{
      backups?: { topItems?: Array<{ item: string; readBytes: number | null; newBytes: number | null; durationSeconds: number | null }> };
      platforms?: { probes?: Array<{ instance: string; up: boolean; httpStatus: number | null; latencyMs: number | null; sslDaysRemaining: number | null }> };
    }>,
    (async () => {
      try {
        const endNs = BigInt(Date.now()) * 1_000_000n;
        const startNs = endNs - 3600n * 1_000_000_000n;
        const query = sys.projects[0] === ""
          ? '{job="docker",coolify_project=""}'
          : `{job="docker",coolify_project=~"${sys.lokiProjectRegex}"}`;
        const params = new URLSearchParams({
          query,
          limit: "60",
          start: startNs.toString(),
          end: endNs.toString(),
          direction: "backward"
        });
        const body = await fetchJsonWithTimeout<{
          status: string;
          data?: { result?: Array<{ stream: Record<string, string>; values: [string, string][] }> };
        }>(`${config.observability.lokiUrl}/loki/api/v1/query_range?${params.toString()}`);
        const entries: LogEntry[] = [];
        for (const stream of body.data?.result ?? []) {
          const s = stream.stream || {};
          const container = sanitizeContainerName(s.container || s.docker_name || s.coolify_name || s.job);
          const project = (s.coolify_project || s.project || "").slice(0, 60);
          for (const [ns, rawLine] of stream.values ?? []) {
            const ms = Number(BigInt(ns) / 1_000_000n);
            const line = rawLine.slice(0, 500);
            entries.push({ ts: new Date(ms).toISOString(), job: s.job || "docker", container, project, level: detectLogLevel(line, s.nivel), line });
          }
        }
        entries.sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0));
        return entries.slice(0, 60);
      } catch {
        return [] as LogEntry[];
      }
    })()
  ]);

  type ContainerRow = {
    name: string;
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
      row = {
        name: sanitizeContainerName(r.metric.name),
        environment: r.metric.environment || "—",
        project: r.metric.project || "host/standalone",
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
  for (const r of cpuRaw) ensure(r).cpuPercent = round(num(r.value[1]), 2);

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
  const backups = sys.backupHint.length
    ? allBackups.filter((b) => sys.backupHint.some((h) => b.item.includes(h)))
    : [];

  return {
    system: {
      slug: sys.slug,
      name: sys.name,
      description: sys.description,
      category: sys.category,
      grafanaUrl: sys.grafanaPath ? `${config.observability.grafanaPublicUrl}${sys.grafanaPath}` : null
    },
    summary: {
      containersCount: containers.length,
      totalMemoryBytes,
      totalCpuPercent
    },
    containers,
    backups,
    logs: logsResult
  };
}
