import { readFileSync } from "node:fs";
import { config } from "./config.js";
import { SYSTEM_DEFINITIONS, VIEW_DEFINITIONS } from "./services/observability.js";

export interface InitialRouteState {
  tab: string;
  systemSlug?: string;
}

const dashboardCss = readFileSync(new URL("../dist/ui.css", import.meta.url), "utf8");

export function renderDashboardHtml(nonce: string, demoMode: boolean, initial: InitialRouteState = { tab: "overview" }): string {
  const grafana = config.observability.grafanaPublicUrl;
  const uptime = config.observability.uptimeKumaPublicUrl;
  const coolify = config.observability.coolifyPublicUrl;
  const initTab = initial.tab || "overview";
  const initSys = initial.systemSlug || "";

  return `<!DOCTYPE html>
<html lang="pt-BR" class="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Ars Factory | Painel 360° Mission Control & Observability</title>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
  <style nonce="${nonce}">${dashboardCss}</style>
</head>
<body class="min-h-screen flex flex-col" data-initial-tab="${initTab}" data-initial-system="${initSys}">
  <!-- Topbar -->
  <header class="glass-card sticky top-0 z-50 border-b border-gray-800/80">
    <div class="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap justify-between items-center gap-3">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-600 via-indigo-600 to-cyan-600 flex items-center justify-center text-white shadow-lg shadow-purple-500/20">
          <i class="fa-solid fa-gauge-high text-lg"></i>
        </div>
        <div>
          <h1 class="text-base sm:text-lg font-bold tracking-tight text-white flex items-center gap-2">
            Ars Factory <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/30">Painel 360°</span>
          </h1>
          <p class="text-[11px] text-gray-400">EVEO Cloud · Observabilidade Unificada · ${demoMode ? "Modo demonstrativo" : "Somente consulta"}</p>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2 text-xs">
        <span class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
          <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
          <span id="readiness" role="status">Verificando prontidão…</span>
        </span>
        <span id="last-updated" class="text-[11px] text-gray-400 hidden sm:inline font-mono">--:--:--</span>
        <button id="btn-refresh" type="button" class="px-2.5 py-1.5 rounded-lg glass-card hover:bg-gray-800 transition text-gray-200 flex items-center gap-1.5">
          <i class="fa-solid fa-rotate text-cyan-400"></i> Atualizar
        </button>
        <button id="btn-toggle-auto" type="button" class="px-2.5 py-1.5 rounded-lg glass-card hover:bg-gray-800 transition text-gray-300 flex items-center gap-1.5">
          <i class="fa-solid fa-pause text-amber-400"></i> <span id="auto-label">Auto 15s</span>
        </button>
        <a href="${grafana}" target="_blank" rel="noopener noreferrer" class="px-2.5 py-1.5 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 text-orange-300 border border-orange-500/30 transition flex items-center gap-1.5">
          <i class="fa-solid fa-chart-line"></i> Grafana
        </a>
        <a href="${uptime}" target="_blank" rel="noopener noreferrer" class="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 transition flex items-center gap-1.5">
          <i class="fa-solid fa-signal"></i> Uptime
        </a>
        <a href="${coolify}" target="_blank" rel="noopener noreferrer" class="px-2.5 py-1.5 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 text-purple-300 border border-purple-500/30 transition flex items-center gap-1.5">
          <i class="fa-solid fa-server"></i> Coolify
        </a>
      </div>
    </div>

    <!-- Navigation Tabs -->
    <nav class="max-w-[1440px] mx-auto px-4 sm:px-6 pb-2.5 flex items-center gap-1.5 overflow-x-auto scroll-slim" aria-label="Visões do Painel 360">
      <button type="button" class="tab-btn active" data-tab="overview" data-path="/visoes/visao-360"><i class="fa-solid fa-compass"></i> Visão 360°</button>
      <button type="button" class="tab-btn" data-tab="systems" data-path="/sistemas"><i class="fa-solid fa-sitemap"></i> Sistemas (${SYSTEM_DEFINITIONS.length})</button>
      <button type="button" class="tab-btn" data-tab="host" data-path="/visoes/host-nvme"><i class="fa-solid fa-microchip"></i> Host &amp; NVMe</button>
      <button type="button" class="tab-btn" data-tab="containers" data-path="/visoes/containers"><i class="fa-solid fa-cubes"></i> Containers</button>
      <button type="button" class="tab-btn" data-tab="backups" data-path="/visoes/backups-r2"><i class="fa-solid fa-database"></i> Backups R2</button>
      <button type="button" class="tab-btn" data-tab="logs" data-path="/visoes/logs-loki"><i class="fa-solid fa-terminal"></i> Logs (Loki)</button>
      <button type="button" class="tab-btn" data-tab="security" data-path="/visoes/soc-seguranca"><i class="fa-solid fa-shield-halved"></i> SOC &amp; Segurança</button>
      <button type="button" class="tab-btn" data-tab="platforms" data-path="/visoes/plataformas-360"><i class="fa-solid fa-diagram-project"></i> Plataformas 360</button>
      <button type="button" class="tab-btn" data-tab="factory" data-path="/visoes/ars-factory"><i class="fa-solid fa-industry"></i> Ars Factory</button>
      <button type="button" class="tab-btn" data-tab="catalog" data-path="/visoes/catalogo"><i class="fa-solid fa-grip"></i> Catálogo</button>
    </nav>
  </header>

  <!-- Main Content -->
  <main class="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 space-y-5">

    <!-- ================= TAB: OVERVIEW 360 ================= -->
    <section id="tab-overview" class="tab-panel space-y-5">
      <!-- 6 Executive KPIs -->
      <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <div class="glass-card rounded-xl p-4">
          <p class="text-[11px] text-gray-400 font-medium flex items-center justify-between">CPU Host <i class="fa-solid fa-microchip text-cyan-400"></i></p>
          <p id="ov-cpu" class="text-2xl font-bold text-white mt-1">--%</p>
          <p id="ov-cpu-sub" class="text-[11px] text-gray-400 mt-1 font-mono">Load --</p>
        </div>
        <div class="glass-card rounded-xl p-4">
          <p class="text-[11px] text-gray-400 font-medium flex items-center justify-between">RAM Usada <i class="fa-solid fa-memory text-purple-400"></i></p>
          <p id="ov-ram" class="text-2xl font-bold text-white mt-1">--%</p>
          <p id="ov-ram-sub" class="text-[11px] text-gray-400 mt-1 font-mono">-- / -- GB</p>
        </div>
        <div class="glass-card rounded-xl p-4">
          <p class="text-[11px] text-gray-400 font-medium flex items-center justify-between">Disco Raiz / <i class="fa-solid fa-hard-drive text-amber-400"></i></p>
          <p id="ov-disk" class="text-2xl font-bold text-white mt-1">--%</p>
          <p id="ov-disk-sub" class="text-[11px] text-gray-400 mt-1 font-mono">-- livre</p>
        </div>
        <div class="glass-card rounded-xl p-4">
          <p class="text-[11px] text-gray-400 font-medium flex items-center justify-between">Containers <i class="fa-solid fa-cubes text-indigo-400"></i></p>
          <p id="ov-containers" class="text-2xl font-bold text-white mt-1">--</p>
          <p id="ov-uptime" class="text-[11px] text-gray-400 mt-1 font-mono">Uptime --</p>
        </div>
        <div class="glass-card rounded-xl p-4">
          <p class="text-[11px] text-gray-400 font-medium flex items-center justify-between">Backup PQC R2 <i class="fa-solid fa-cloud-arrow-up text-emerald-400"></i></p>
          <p id="ov-backup" class="text-2xl font-bold text-emerald-400 mt-1">--</p>
          <p id="ov-backup-sub" class="text-[11px] text-gray-400 mt-1 font-mono">-- snapshots</p>
        </div>
        <div class="glass-card rounded-xl p-4">
          <p class="text-[11px] text-gray-400 font-medium flex items-center justify-between">SOC / CrowdSec <i class="fa-solid fa-shield-halved text-rose-400"></i></p>
          <p id="ov-sec" class="text-2xl font-bold text-white mt-1">--</p>
          <p id="ov-sec-sub" class="text-[11px] text-gray-400 mt-1 font-mono">SSH fail 10m: --</p>
        </div>
      </div>

      <!-- Time Series Charts Row -->
      <div class="glass-card rounded-xl p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-sm font-bold text-white flex items-center gap-2"><i class="fa-solid fa-wave-square text-cyan-400"></i> Tendências em Tempo Real (Prometheus)</h2>
          <div class="flex items-center gap-1.5">
            <button type="button" class="range-btn active" data-range="1h">1h</button>
            <button type="button" class="range-btn" data-range="6h">6h</button>
            <button type="button" class="range-btn" data-range="24h">24h</button>
          </div>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          <div class="rounded-lg bg-gray-900/60 border border-gray-800/80 p-3">
            <div class="flex justify-between text-[11px] mb-1"><span class="text-gray-400">CPU Host (%)</span><span id="chart-cpu-val" class="text-cyan-300 font-mono">--</span></div>
            <div id="chart-cpu" class="h-24"></div>
          </div>
          <div class="rounded-lg bg-gray-900/60 border border-gray-800/80 p-3">
            <div class="flex justify-between text-[11px] mb-1"><span class="text-gray-400">Memória RAM (%)</span><span id="chart-ram-val" class="text-purple-300 font-mono">--</span></div>
            <div id="chart-ram" class="h-24"></div>
          </div>
          <div class="rounded-lg bg-gray-900/60 border border-gray-800/80 p-3">
            <div class="flex justify-between text-[11px] mb-1"><span class="text-gray-400">Load Average (1m)</span><span id="chart-load-val" class="text-amber-300 font-mono">--</span></div>
            <div id="chart-load" class="h-24"></div>
          </div>
          <div class="rounded-lg bg-gray-900/60 border border-gray-800/80 p-3">
            <div class="flex justify-between text-[11px] mb-1"><span class="text-gray-400">Rede RX (MB/s)</span><span id="chart-net_rx-val" class="text-emerald-300 font-mono">--</span></div>
            <div id="chart-net_rx" class="h-24"></div>
          </div>
        </div>
      </div>

      <!-- Stack Health + Hermes + Targets + NVMe -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div class="glass-card rounded-xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-white flex items-center gap-2"><i class="fa-solid fa-plug-circle-check text-emerald-400"></i> Backends de Observabilidade</h3>
          <div id="ov-services" class="space-y-2 text-xs text-gray-400">Carregando…</div>
        </div>
        <div class="glass-card rounded-xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-white flex items-center gap-2"><i class="fa-solid fa-bullseye text-purple-400"></i> Alvos Prometheus</h3>
          <div id="ov-targets" class="space-y-2 text-xs text-gray-400">Carregando…</div>
        </div>
        <div class="glass-card rounded-xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-white flex items-center gap-2"><i class="fa-solid fa-hard-drive text-amber-400"></i> NVMe SMART &amp; Guardiões Hermes</h3>
          <div id="ov-nvme-hermes" class="space-y-2 text-xs text-gray-400">Carregando…</div>
        </div>
      </div>

      <!-- Systems Overview Strip -->
      <div class="glass-card rounded-xl p-5 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-sm font-bold text-white flex items-center gap-2"><i class="fa-solid fa-sitemap text-cyan-400"></i> Sistemas &amp; Ecossistemas do Servidor (Clique para abrir página dedicada)</h2>
          <a href="/sistemas" data-nav-tab="systems" class="text-xs text-purple-300 hover:text-purple-200">Ver todos (${SYSTEM_DEFINITIONS.length}) →</a>
        </div>
        <div id="ov-systems-grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3"></div>
      </div>

      <!-- Quick Access Grid: All Grafana Dashboards + Coolify + Tools -->
      <div class="glass-card rounded-xl p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-sm font-bold text-white flex items-center gap-2"><i class="fa-solid fa-layer-group text-purple-400"></i> Acesso Direto — Todos os Painéis Grafana, Uptime Kuma &amp; Coolify</h2>
            <p class="text-[11px] text-gray-400 mt-0.5">Os gráficos acima trazem dados ao vivo sem depender de iframe (o Grafana usa Cloudflare Access). Clique para abrir qualquer painel completo.</p>
          </div>
        </div>
        <div id="ov-links-grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3"></div>
      </div>
    </section>

    <!-- ================= TAB: SYSTEMS DIRECTORY ================= -->
    <section id="tab-systems" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <div>
          <h2 class="text-base font-bold text-white flex items-center gap-2"><i class="fa-solid fa-sitemap text-cyan-400"></i> Todos os Sistemas &amp; Ecossistemas do Servidor EVEO</h2>
          <p class="text-xs text-gray-400 mt-0.5">Cada sistema possui página dedicada com métricas cAdvisor, consumo de RAM/CPU, backups e logs ao vivo no Loki.</p>
        </div>
      </div>
      <div id="systems-grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"></div>
    </section>

    <!-- ================= TAB: SINGLE SYSTEM DETAIL ================= -->
    <section id="tab-system" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-3">
        <div>
          <div class="flex items-center gap-2 text-xs text-gray-400 mb-1">
            <a href="/sistemas" id="sys-back" class="hover:text-white"><i class="fa-solid fa-arrow-left mr-1"></i> Todos os Sistemas</a>
            <span>/</span>
            <span id="sys-slug-crumb" class="font-mono text-purple-300">—</span>
          </div>
          <h2 id="sys-title" class="text-lg font-bold text-white">Carregando sistema…</h2>
          <p id="sys-desc" class="text-xs text-gray-400 mt-0.5"></p>
        </div>
        <div class="flex items-center gap-2">
          <a id="sys-grafana-btn" href="${grafana}" target="_blank" rel="noopener noreferrer" class="hidden px-3 py-1.5 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 text-orange-300 border border-orange-500/30 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> Dashboard Grafana</a>
        </div>
      </div>
      <div id="sys-kpis" class="grid grid-cols-2 md:grid-cols-4 gap-4"></div>
      <div class="glass-card rounded-xl p-4 space-y-3">
        <h3 class="text-sm font-bold text-white">Containers do Sistema (cAdvisor / Prometheus)</h3>
        <div id="sys-containers" class="overflow-x-auto"></div>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-white">Backups Restic Associados</h3>
          <div id="sys-backups" class="overflow-x-auto"></div>
        </div>
        <div class="glass-card rounded-xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-white">Logs Recentes do Sistema (Loki · última 1h)</h3>
          <div id="sys-logs" class="space-y-1 max-h-80 overflow-y-auto scroll-slim font-mono text-[11px]"></div>
        </div>
      </div>
    </section>

    <!-- ================= TAB: HOST & NVME ================= -->
    <section id="tab-host" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-white flex items-center gap-2"><i class="fa-solid fa-server text-cyan-400"></i> Host &amp; Hardware (Node Exporter Full)</h2>
        <a href="${grafana}/d/rYdddlPWk/node-exporter-full" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 text-orange-300 border border-orange-500/30 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> Abrir Node Exporter no Grafana</a>
      </div>
      <div id="host-stats" class="grid grid-cols-2 md:grid-cols-4 gap-4"></div>
      <div class="glass-card rounded-xl p-4 space-y-3">
        <h3 class="text-sm font-bold text-white">Detalhamento de Memória, Swap e Rede</h3>
        <div id="host-breakdown" class="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs"></div>
      </div>
      <div class="glass-card rounded-xl p-4 space-y-3">
        <h3 class="text-sm font-bold text-white"><i class="fa-solid fa-hard-drive text-amber-400 mr-1.5"></i> Saúde dos Discos NVMe (SMART)</h3>
        <div id="host-nvme" class="overflow-x-auto"></div>
      </div>
    </section>

    <!-- ================= TAB: CONTAINERS ================= -->
    <section id="tab-containers" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-white flex items-center gap-2"><i class="fa-solid fa-cubes text-indigo-400"></i> Containers Docker (cAdvisor Exporter)</h2>
        <div class="flex flex-wrap items-center gap-2">
          <input id="container-filter" type="search" placeholder="Filtrar container ou projeto…" class="px-3 py-1.5 rounded-lg bg-gray-900 border border-gray-700 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-purple-500">
          <a href="${coolify}/terminal" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg glass-card hover:bg-gray-800 text-xs text-gray-200"><i class="fa-solid fa-terminal mr-1"></i> Terminal Coolify</a>
          <a href="${grafana}/d/pMEd7m0Mz/cadvisor-exporter" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 text-orange-300 border border-orange-500/30 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> Abrir cAdvisor no Grafana</a>
        </div>
      </div>
      <div id="containers-projects" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3"></div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-white">Top 15 Containers por Memória</h3>
          <div id="containers-mem" class="space-y-2"></div>
        </div>
        <div class="glass-card rounded-xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-white">Top 15 Containers por CPU</h3>
          <div id="containers-cpu" class="space-y-2"></div>
        </div>
      </div>
    </section>

    <!-- ================= TAB: BACKUPS R2 ================= -->
    <section id="tab-backups" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-white flex items-center gap-2"><i class="fa-solid fa-database text-emerald-400"></i> Backups Imutáveis — Restic (R2) &amp; Coolify S3</h2>
        <a href="${grafana}/d/backups-pqc-r2/" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 text-orange-300 border border-orange-500/30 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> Abrir Backups no Grafana</a>
      </div>
      <div id="backups-kpis" class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5"></div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-white">Maiores Bancos Enviados (Última Execução Restic)</h3>
          <div id="backups-items" class="overflow-x-auto"></div>
        </div>
        <div class="glass-card rounded-xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-white">Rotinas de Backup Coolify (S3 / R2)</h3>
          <div id="backups-coolify" class="overflow-x-auto"></div>
        </div>
      </div>
    </section>

    <!-- ================= TAB: LOGS (LOKI) ================= -->
    <section id="tab-logs" class="tab-panel hidden space-y-4">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-white flex items-center gap-2"><i class="fa-solid fa-terminal text-purple-400"></i> Central de Logs em Tempo Real (Loki)</h2>
        <a href="${grafana}/d/docker-logs-explorer/" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 text-orange-300 border border-orange-500/30 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> Abrir Loki no Grafana</a>
      </div>
      <div class="glass-card rounded-xl p-4 flex flex-wrap items-end gap-3 text-xs">
        <label class="flex flex-col gap-1 text-gray-400">Fonte
          <select id="log-job" class="px-2.5 py-1.5 rounded-lg bg-gray-900 border border-gray-700 text-white">
            <option value="all">Todas</option>
            <option value="docker">docker</option>
            <option value="backup">backup</option>
            <option value="security">security</option>
            <option value="system">system</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-gray-400">Severidade
          <select id="log-level" class="px-2.5 py-1.5 rounded-lg bg-gray-900 border border-gray-700 text-white">
            <option value="all">Todas</option>
            <option value="error">Error / Fail</option>
            <option value="warn">Warn</option>
            <option value="info">Info</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-gray-400">Janela
          <select id="log-since" class="px-2.5 py-1.5 rounded-lg bg-gray-900 border border-gray-700 text-white">
            <option value="15m">15 min</option>
            <option value="1h" selected>1 hora</option>
            <option value="6h">6 horas</option>
            <option value="24h">24 horas</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-gray-400">Limite
          <select id="log-limit" class="px-2.5 py-1.5 rounded-lg bg-gray-900 border border-gray-700 text-white">
            <option value="50">50</option>
            <option value="100" selected>100</option>
            <option value="200">200</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-gray-400 flex-1 min-w-[200px]">Busca literal
          <input id="log-query" type="search" maxlength="120" placeholder="ex.: postgres, timeout, 502, backup…" class="px-3 py-1.5 rounded-lg bg-gray-900 border border-gray-700 text-white placeholder-gray-500">
        </label>
        <button id="btn-fetch-logs" type="button" class="px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-semibold">Consultar</button>
      </div>
      <div class="glass-card rounded-xl p-4 space-y-2">
        <div class="flex flex-wrap justify-between text-[11px] text-gray-400 font-mono">
          <span id="log-selector">Seletor: —</span>
          <span id="log-count">0 linhas</span>
        </div>
        <div id="logs-list" class="space-y-1 max-h-[540px] overflow-y-auto scroll-slim font-mono text-[11px]">Clique em Consultar ou aguarde o carregamento…</div>
      </div>
    </section>

    <!-- ================= TAB: SOC & SEGURANÇA ================= -->
    <section id="tab-security" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-white flex items-center gap-2"><i class="fa-solid fa-shield-halved text-rose-400"></i> SOC &amp; Cibersegurança (Zero-Trust / CrowdSec / SSH)</h2>
        <div class="flex gap-2">
          <a href="${coolify}/server/7p5nfb1vwriy7toqq7usgiea/sentinel" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg glass-card hover:bg-gray-800 text-xs text-gray-200"><i class="fa-solid fa-shield-halved mr-1"></i> Host Sentinel</a>
          <a href="${grafana}/d/cybersecurity-threat-soc/" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 text-orange-300 border border-orange-500/30 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> Abrir SOC no Grafana</a>
        </div>
      </div>
      <div id="sec-kpis" class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5"></div>
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div class="glass-card rounded-xl p-4 space-y-2">
          <h3 class="text-sm font-bold text-white">Serviços de Segurança</h3>
          <div id="sec-services" class="space-y-1.5 text-xs"></div>
        </div>
        <div class="glass-card rounded-xl p-4 space-y-2">
          <h3 class="text-sm font-bold text-white">Guardiões Hermes</h3>
          <div id="sec-hermes" class="space-y-1.5 text-xs"></div>
        </div>
        <div class="glass-card rounded-xl p-4 space-y-2">
          <h3 class="text-sm font-bold text-white">Eventos &amp; Resumo SOC</h3>
          <div id="sec-events" class="space-y-1.5 text-xs max-h-64 overflow-y-auto scroll-slim"></div>
        </div>
      </div>
    </section>

    <!-- ================= TAB: PLATAFORMAS 360 ================= -->
    <section id="tab-platforms" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-white flex items-center gap-2"><i class="fa-solid fa-diagram-project text-cyan-400"></i> Plataformas 360 — AgroIntel, ContDigital &amp; Uptime</h2>
        <div class="flex flex-wrap gap-2">
          <a href="${grafana}/d/agrointel-platform-360/" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-medium">AgroIntel 360</a>
          <a href="${grafana}/d/contdigital-platform-360/" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 text-xs font-medium">ContDigital 360</a>
          <a href="${coolify}/analytics" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg glass-card hover:bg-gray-800 text-xs text-gray-200">HTTP Analytics</a>
          <a href="${uptime}" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg glass-card hover:bg-gray-800 text-xs text-gray-200">Uptime Kuma</a>
        </div>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-white">Sondas HTTP &amp; Validade SSL (Blackbox)</h3>
          <div id="plat-probes" class="space-y-2 text-xs"></div>
        </div>
        <div class="glass-card rounded-xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-white">Frescor de Dados (Pipelines)</h3>
          <div id="plat-freshness" class="space-y-2 text-xs"></div>
        </div>
      </div>
      <div class="glass-card rounded-xl p-4 space-y-3">
        <h3 class="text-sm font-bold text-white">Containers Ativos por Ecossistema / Projeto Coolify</h3>
        <div id="plat-projects" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs"></div>
      </div>
    </section>

    <!-- ================= TAB: ARS FACTORY (ORIGINAL MISSION CONTROL) ================= -->
    <section id="tab-factory" class="tab-panel hidden space-y-5">
      <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div class="glass-card rounded-xl p-4 flex items-center justify-between">
          <div>
            <p class="text-xs text-gray-400 font-medium">Tarefas Simuladas</p>
            <p class="text-2xl font-bold text-white mt-1" id="kpi-completed">--</p>
          </div>
          <div class="w-10 h-10 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center"><i class="fa-solid fa-check-double"></i></div>
        </div>
        <div class="glass-card rounded-xl p-4 flex items-center justify-between">
          <div>
            <p class="text-xs text-gray-400 font-medium">Tarefas na Fila</p>
            <p class="text-2xl font-bold text-purple-400 mt-1" id="kpi-active">--</p>
          </div>
          <div class="w-10 h-10 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center"><i class="fa-solid fa-gears"></i></div>
        </div>
        <div class="glass-card rounded-xl p-4 flex items-center justify-between">
          <div>
            <p class="text-xs text-gray-400 font-medium">Builds Simulados</p>
            <p class="text-2xl font-bold text-indigo-400 mt-1" id="kpi-builds">--</p>
          </div>
          <div class="w-10 h-10 rounded-lg bg-indigo-500/10 text-indigo-400 flex items-center justify-center"><i class="fa-solid fa-robot"></i></div>
        </div>
        <div class="glass-card rounded-xl p-4 flex items-center justify-between">
          <div>
            <p class="text-xs text-gray-400 font-medium">Memória RSS</p>
            <p class="text-2xl font-bold text-cyan-400 mt-1" id="kpi-memory">-- MB</p>
          </div>
          <div class="w-10 h-10 rounded-lg bg-cyan-500/10 text-cyan-400 flex items-center justify-center"><i class="fa-solid fa-microchip"></i></div>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div class="glass-card rounded-xl p-5 space-y-4">
          <div class="flex justify-between items-center">
            <h3 class="text-sm font-bold text-white flex items-center gap-2"><i class="fa-solid fa-list-check text-purple-400"></i> Fila de Tarefas da Fábrica</h3>
            ${demoMode ? '<button id="new-task" type="button" class="px-3 py-1 rounded-lg bg-purple-600 text-white text-xs">Simular tarefa</button>' : ""}
          </div>
          <div id="tasks-container" class="space-y-2 max-h-96 overflow-y-auto pr-1 scroll-slim">
            <div class="text-xs text-gray-500 py-4 text-center">Carregando tarefas…</div>
          </div>
        </div>
        <div class="glass-card rounded-xl p-5 space-y-4">
          <div class="flex justify-between items-center">
            <h3 class="text-sm font-bold text-white flex items-center gap-2"><i class="fa-solid fa-box-archive text-indigo-400"></i> Histórico de Builds RPA</h3>
            ${demoMode ? '<button id="new-build" type="button" class="px-3 py-1 rounded-lg bg-indigo-600 text-white text-xs">Simular build</button>' : ""}
          </div>
          <div id="builds-container" class="space-y-2 max-h-96 overflow-y-auto pr-1 scroll-slim">
            <div class="text-xs text-gray-500 py-4 text-center">Carregando pacotes de robôs…</div>
          </div>
        </div>
      </div>
      <p id="action-status" role="status" class="text-sm text-gray-300"></p>
    </section>

    <!-- ================= TAB: CATÁLOGO ================= -->
    <section id="tab-catalog" class="tab-panel hidden space-y-5">
      <h2 class="text-base font-bold text-white flex items-center gap-2"><i class="fa-solid fa-grip text-purple-400"></i> Catálogo Completo de Monitoramento &amp; APIs</h2>
      <div class="glass-card rounded-xl p-5 space-y-3">
        <h3 class="text-sm font-bold text-white">Páginas de Visões Dedicadas (/visoes/*)</h3>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          ${VIEW_DEFINITIONS.map((v) => `<a href="/visoes/${v.slug}" class="link-tile rounded-lg bg-gray-900/65 border border-gray-800 p-3 block"><strong class="text-white">${v.title}</strong><p class="text-[11px] text-gray-400 mt-1">${v.description}</p><span class="text-[10px] font-mono text-purple-300 mt-1 inline-block">/visoes/${v.slug}</span></a>`).join("")}
        </div>
      </div>
      <div class="glass-card rounded-xl p-5 space-y-3">
        <h3 class="text-sm font-bold text-white">Páginas Dedicadas por Sistema (/sistemas/*)</h3>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 text-xs">
          ${SYSTEM_DEFINITIONS.map((s) => `<a href="/sistemas/${s.slug}" class="link-tile rounded-lg bg-gray-900/65 border border-gray-800 p-3 block"><strong class="text-white">${s.name}</strong><p class="text-[11px] text-gray-400 mt-1">${s.description}</p><span class="text-[10px] font-mono text-cyan-300 mt-1 inline-block">/sistemas/${s.slug}</span></a>`).join("")}
        </div>
      </div>
      <div id="catalog-sections" class="space-y-5"></div>
    </section>
  </main>

  <footer class="glass-card mt-auto border-t border-gray-800/80 px-6 py-3.5 text-center text-[11px] text-gray-500 flex flex-wrap justify-between items-center gap-2">
    <span>Ars Factory · Painel 360° Mission Control &amp; Observability · EVEO Cloud</span>
    <span class="flex items-center gap-3">
      <a href="/metrics" target="_blank" rel="noopener noreferrer" class="hover:text-gray-300">Prometheus /metrics</a>
      <a href="/health" target="_blank" rel="noopener noreferrer" class="hover:text-gray-300">/health</a>
      <a href="/ready" target="_blank" rel="noopener noreferrer" class="hover:text-gray-300">/ready</a>
      <a href="/api/v1/monitoring/services" target="_blank" rel="noopener noreferrer" class="hover:text-gray-300">Catálogo JSON</a>
    </span>
  </footer>

  <script nonce="${nonce}">
    const statusLabels = { queued: 'Na fila', simulated: 'Simulado', cancelled: 'Cancelado' };
    const byId = (id) => document.getElementById(id);
    const hasDomLists = typeof document.querySelectorAll === 'function';
    const hasSvg = typeof document.createElementNS === 'function';

    let currentTab = 'overview';
    let currentSystemSlug = '';
    let currentRange = '1h';
    let autoEnabled = true;
    let lastOverview = null;
    let refreshTimer = null;

    function el(tag, className, text) {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined && text !== null) node.textContent = String(text);
      return node;
    }

    function linkEl(url, className) {
      const a = el('a', className);
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      return a;
    }

    function fmtBytes(bytes) {
      if (bytes === null || bytes === undefined || !isFinite(bytes)) return '—';
      const units = ['B', 'KB', 'MB', 'GB', 'TB'];
      let val = Number(bytes);
      let idx = 0;
      while (val >= 1024 && idx < units.length - 1) { val /= 1024; idx++; }
      return (val >= 100 ? val.toFixed(0) : val.toFixed(1)) + ' ' + units[idx];
    }

    function fmtUptime(secs) {
      if (secs === null || secs === undefined) return '—';
      const d = Math.floor(secs / 86400);
      const h = Math.floor((secs % 86400) / 3600);
      const m = Math.floor((secs % 3600) / 60);
      return (d > 0 ? d + 'd ' : '') + h + 'h ' + m + 'm';
    }

    function fmtEpoch(ts) {
      if (!ts) return '—';
      try { return new Date(ts * 1000).toLocaleString('pt-BR'); } catch { return String(ts); }
    }

    function fmtDuration(secs) {
      if (secs === null || secs === undefined) return '—';
      const h = Math.floor(secs / 3600);
      const m = Math.floor((secs % 3600) / 60);
      const s = Math.floor(secs % 60);
      return (h > 0 ? h + 'h ' : '') + m + 'm ' + s + 's';
    }

    function badge(ok, okText, failText) {
      const cls = ok
        ? 'px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
        : 'px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/30';
      return el('span', cls, ok ? okText : failText);
    }

    function kpiCard(title, value, sub, accentClass) {
      const c = el('div', 'glass-card rounded-xl p-4');
      c.append(
        el('p', 'text-[11px] text-gray-400 font-medium', title),
        el('p', 'text-xl font-bold mt-1 ' + (accentClass || 'text-white'), value),
        el('p', 'text-[11px] text-gray-400 mt-1 font-mono', sub || '')
      );
      return c;
    }

    function renderSparkline(containerId, points, color, unit) {
      const host = byId(containerId);
      const valEl = byId(containerId + '-val');
      if (!host) return;
      if (!hasSvg || !Array.isArray(points) || points.length < 2) {
        host.textContent = 'Sem dados no período.';
        if (valEl) valEl.textContent = '—';
        return;
      }
      const nums = points.map((p) => p.value).filter((v) => typeof v === 'number' && isFinite(v));
      if (nums.length < 2) { host.textContent = 'Sem dados.'; return; }
      const min = Math.min(...nums);
      const max = Math.max(...nums);
      const span = max - min || 1;
      const W = 320, H = 90, pad = 6;
      const coords = points.map((p, i) => {
        const x = pad + (i / (points.length - 1)) * (W - pad * 2);
        const y = H - pad - (((p.value ?? min) - min) / span) * (H - pad * 2);
        return [x.toFixed(1), y.toFixed(1)];
      });
      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      svg.setAttribute('class', 'w-full h-full');
      svg.setAttribute('preserveAspectRatio', 'none');

      const area = document.createElementNS(svgNS, 'path');
      const dLine = coords.map((c, i) => (i === 0 ? 'M' : 'L') + c[0] + ',' + c[1]).join(' ');
      const dArea = dLine + ' L' + coords.at(-1)[0] + ',' + (H - pad) + ' L' + coords[0][0] + ',' + (H - pad) + ' Z';
      area.setAttribute('d', dArea);
      area.setAttribute('fill', color);
      area.setAttribute('fill-opacity', '0.16');

      const line = document.createElementNS(svgNS, 'path');
      line.setAttribute('d', dLine);
      line.setAttribute('fill', 'none');
      line.setAttribute('stroke', color);
      line.setAttribute('stroke-width', '2');
      line.setAttribute('stroke-linejoin', 'round');

      svg.append(area, line);
      host.replaceChildren(svg);
      const latest = nums.at(-1);
      if (valEl) valEl.textContent = latest.toFixed(latest >= 10 ? 1 : 2) + (unit ? ' ' + unit : '');
    }

    function simpleTable(headers, rows) {
      const table = el('table', 'w-full text-left text-xs border-collapse');
      const thead = el('thead');
      const htr = el('tr', 'text-gray-400 border-b border-gray-800');
      for (const h of headers) htr.append(el('th', 'py-2 px-2 font-semibold whitespace-nowrap', h));
      thead.append(htr);
      const tbody = el('tbody');
      if (rows.length === 0) {
        const tr = el('tr');
        const td = el('td', 'py-3 px-2 text-gray-500', 'Sem dados disponíveis.');
        td.colSpan = headers.length;
        tr.append(td);
        tbody.append(tr);
      } else {
        for (const cells of rows) {
          const tr = el('tr', 'border-b border-gray-800/50 hover:bg-gray-800/30');
          for (const cell of cells) {
            const td = el('td', 'py-2 px-2 font-mono text-[11px] whitespace-nowrap');
            if (cell && typeof cell === 'object' && cell.nodeType) td.append(cell);
            else td.textContent = cell === null || cell === undefined ? '—' : String(cell);
            tr.append(td);
          }
          tbody.append(tr);
        }
      }
      table.append(thead, tbody);
      return table;
    }

    function barList(items, valueFn, maxVal, colorClass, labelFmt) {
      if (!items.length) return [el('p', 'text-xs text-gray-500', 'Sem dados disponíveis.')];
      return items.map((item) => {
        const wrap = el('div', 'space-y-1');
        const top = el('div', 'flex justify-between gap-2 text-[11px]');
        const name = el('span', 'text-gray-200 truncate font-mono', item.name + (item.project ? ' · ' + item.project : ''));
        const val = el('span', 'text-gray-300 font-mono whitespace-nowrap', labelFmt(item));
        top.append(name, val);
        const track = el('div', 'w-full h-1.5 rounded-full bg-gray-800 overflow-hidden');
        const pct = maxVal > 0 ? Math.min(100, (valueFn(item) / maxVal) * 100) : 0;
        const fill = el('div', 'h-full rounded-full ' + colorClass);
        fill.style.width = pct.toFixed(1) + '%';
        track.append(fill);
        wrap.append(top, track);
        return wrap;
      });
    }

    function buildLinkTile(item) {
      const a = linkEl(item.url, 'link-tile rounded-xl bg-gray-900/65 border border-gray-800 p-3.5 flex flex-col justify-between gap-2');
      const head = el('div', 'flex items-center justify-between gap-2');
      const catColor = item.category === 'grafana' ? 'text-orange-300 bg-orange-500/10 border-orange-500/25'
        : item.category === 'coolify' ? 'text-purple-300 bg-purple-500/10 border-purple-500/25'
        : 'text-cyan-300 bg-cyan-500/10 border-cyan-500/25';
      const catLabel = item.category === 'grafana' ? 'Grafana' : item.category === 'coolify' ? 'Coolify' : 'Principal';
      head.append(
        el('strong', 'text-xs font-bold text-white', item.name),
        el('span', 'px-1.5 py-0.5 rounded text-[10px] font-semibold border ' + catColor, catLabel)
      );
      const desc = el('p', 'text-[11px] text-gray-400 leading-snug', item.description);
      a.append(head, desc);
      return a;
    }

    function renderOverview(d) {
      if (!d || !d.host) return;
      const h = d.host, c = d.containers, b = d.backups, s = d.security;
      byId('ov-cpu').textContent = h.cpuPercent !== null ? h.cpuPercent + '%' : '—';
      byId('ov-cpu-sub').textContent = 'Load ' + [h.load.m1, h.load.m5, h.load.m15].map((x) => x ?? '—').join(' / ');
      byId('ov-ram').textContent = h.memory.usedPercent !== null ? h.memory.usedPercent + '%' : '—';
      byId('ov-ram-sub').textContent = fmtBytes(h.memory.usedBytes) + ' / ' + fmtBytes(h.memory.totalBytes);
      byId('ov-disk').textContent = h.diskRoot.usedPercent !== null ? h.diskRoot.usedPercent + '%' : '—';
      byId('ov-disk-sub').textContent = fmtBytes(h.diskRoot.availableBytes) + ' livre';
      byId('ov-containers').textContent = c.active !== null ? c.active : '—';
      byId('ov-uptime').textContent = 'Uptime ' + fmtUptime(h.uptimeSeconds);
      const bStatus = b.running ? 'Rodando' : b.lastSuccess ? 'OK (' + (b.itemsOk ?? '—') + ')' : 'Falha';
      const ovB = byId('ov-backup');
      ovB.textContent = bStatus;
      ovB.className = 'text-2xl font-bold mt-1 ' + (b.running ? 'text-cyan-300' : b.lastSuccess ? 'text-emerald-400' : 'text-rose-400');
      byId('ov-backup-sub').textContent = (b.snapshots ?? '—') + ' snapshots · ' + fmtBytes(b.repoBytes);
      byId('ov-sec').textContent = s.crowdsecActiveDecisions !== null ? s.crowdsecActiveDecisions + ' ban(s)' : '—';
      byId('ov-sec-sub').textContent = 'SSH fail 10m: ' + (s.sshFailures10m ?? '—');

      const svcRows = (d.services || []).map((svc) => {
        const row = el('div', 'flex items-center justify-between px-3 py-2 rounded-lg bg-gray-900/60 border border-gray-800/80');
        row.append(el('span', 'text-gray-200 font-medium', svc.name));
        const right = el('div', 'flex items-center gap-2 font-mono text-[11px]');
        right.append(el('span', 'text-gray-400', svc.latencyMs + 'ms'), badge(svc.status === 'up', 'UP', 'DOWN'));
        row.append(right);
        return row;
      });
      byId('ov-services').replaceChildren(...svcRows);

      const tgtRows = (d.prometheusTargets || []).map((t) => {
        const row = el('div', 'flex items-center justify-between px-3 py-2 rounded-lg bg-gray-900/60 border border-gray-800/80');
        row.append(el('span', 'text-gray-200 truncate font-mono text-[11px]', t.job), badge(t.up, 'UP', 'DOWN'));
        return row;
      });
      byId('ov-targets').replaceChildren(...(tgtRows.length ? tgtRows : [el('p', 'text-gray-500', 'Sem targets.')]));

      const nhNodes = [];
      for (const n of h.nvme || []) {
        const row = el('div', 'flex items-center justify-between px-3 py-1.5 rounded-lg bg-gray-900/60 border border-gray-800/80');
        row.append(
          el('span', 'text-gray-200 font-mono text-[11px]', n.device.replace('/dev/', '')),
          el('span', 'text-gray-400 font-mono text-[11px]', (n.temperatureC ?? '—') + '°C · uso ' + (n.percentageUsed ?? '—') + '%'),
          badge(n.smartOk !== false && (n.mediaErrors ?? 0) === 0, 'SMART OK', 'ALERTA')
        );
        nhNodes.push(row);
      }
      for (const g of s.hermesGates || []) {
        const row = el('div', 'flex items-center justify-between px-3 py-1.5 rounded-lg bg-gray-900/60 border border-gray-800/80');
        row.append(el('span', 'text-gray-200 text-[11px]', 'Hermes gate: ' + g.unit), badge(g.ok, 'OK', 'FALHA'));
        nhNodes.push(row);
      }
      byId('ov-nvme-hermes').replaceChildren(...(nhNodes.length ? nhNodes : [el('p', 'text-gray-500', 'Sem telemetria SMART/Hermes.')]));

      const allLinks = [
        ...(d.catalog?.principal || []),
        ...(d.catalog?.grafanaDashboards || []),
        ...(d.catalog?.coolifyNative || [])
      ];
      byId('ov-links-grid').replaceChildren(...allLinks.map(buildLinkTile));

      const sysTile = (sys) => {
        const a = el('a', 'link-tile rounded-xl bg-gray-900/65 border border-gray-800 p-3.5 flex flex-col justify-between gap-2');
        a.href = '/sistemas/' + sys.slug;
        a.addEventListener('click', (e) => {
          e.preventDefault();
          openSystem(sys.slug, true);
        });
        const top = el('div', 'flex items-center justify-between gap-2');
        top.append(
          el('strong', 'text-xs font-bold text-white truncate', sys.name),
          el('span', 'px-1.5 py-0.5 rounded text-[10px] font-mono bg-cyan-500/10 text-cyan-300 border border-cyan-500/25', sys.containers + ' cnt')
        );
        const mid = el('p', 'text-[11px] text-gray-400 leading-snug', sys.description);
        const bot = el('div', 'flex justify-between text-[10px] font-mono text-gray-400 pt-1 border-t border-gray-800/70');
        bot.append(
          el('span', '', 'RAM: ' + fmtBytes(sys.memoryBytes)),
          el('span', '', 'CPU: ' + (sys.cpuPercent ?? 0) + '%')
        );
        a.append(top, mid, bot);
        return a;
      };
      const sysList = d.systems || [];
      byId('ov-systems-grid')?.replaceChildren(...sysList.map(sysTile));
      byId('systems-grid')?.replaceChildren(...sysList.map(sysTile));
    }

    function renderHost(d) {
      if (!d || !d.host) return;
      const h = d.host;
      byId('host-stats').replaceChildren(
        kpiCard('CPU Host (' + (h.cpuCores ?? '?') + ' vCPUs)', (h.cpuPercent ?? '—') + '%', 'Load 1m/5m/15m: ' + [h.load.m1, h.load.m5, h.load.m15].join(' / '), 'text-cyan-300'),
        kpiCard('Memória RAM', (h.memory.usedPercent ?? '—') + '%', fmtBytes(h.memory.usedBytes) + ' de ' + fmtBytes(h.memory.totalBytes), 'text-purple-300'),
        kpiCard('Swap', (h.swap.usedPercent ?? '—') + '%', fmtBytes(h.swap.usedBytes) + ' de ' + fmtBytes(h.swap.totalBytes), 'text-amber-300'),
        kpiCard('Uptime do Servidor', fmtUptime(h.uptimeSeconds), 'Disco /: ' + (h.diskRoot.usedPercent ?? '—') + '% usado', 'text-emerald-300')
      );
      const memBox = el('div', 'space-y-1.5');
      memBox.append(
        el('p', 'text-gray-300 font-semibold', 'Memória'),
        el('p', 'font-mono text-gray-400', 'Disponível: ' + fmtBytes(h.memory.availableBytes)),
        el('p', 'font-mono text-gray-400', 'Shared (Shmem): ' + fmtBytes(h.memory.sharedBytes)),
        el('p', 'font-mono text-gray-400', 'Buffers / Cache: ' + fmtBytes(h.memory.buffersBytes) + ' / ' + fmtBytes(h.memory.cachedBytes))
      );
      const diskBox = el('div', 'space-y-1.5');
      diskBox.append(
        el('p', 'text-gray-300 font-semibold', 'Armazenamento (/)'),
        el('p', 'font-mono text-gray-400', 'Total: ' + fmtBytes(h.diskRoot.totalBytes)),
        el('p', 'font-mono text-gray-400', 'Usado: ' + fmtBytes(h.diskRoot.usedBytes)),
        el('p', 'font-mono text-gray-400', 'Livre: ' + fmtBytes(h.diskRoot.availableBytes))
      );
      const netBox = el('div', 'space-y-1.5');
      netBox.append(
        el('p', 'text-gray-300 font-semibold', 'Rede Externa'),
        el('p', 'font-mono text-gray-400', 'RX: ' + fmtBytes(h.network.rxBytesPerSec) + '/s'),
        el('p', 'font-mono text-gray-400', 'TX: ' + fmtBytes(h.network.txBytesPerSec) + '/s')
      );
      byId('host-breakdown').replaceChildren(memBox, diskBox, netBox);
      byId('host-nvme').replaceChildren(simpleTable(
        ['Dispositivo', 'Temp.', 'Desgaste', 'Spare', 'Erros Mídia', 'Deslig. Inseguros', 'Status'],
        (h.nvme || []).map((n) => [
          n.device,
          (n.temperatureC ?? '—') + ' °C',
          (n.percentageUsed ?? '—') + ' %',
          (n.availableSpare ?? '—') + ' %',
          n.mediaErrors ?? '—',
          n.unsafeShutdowns ?? '—',
          badge(n.smartOk !== false && (n.mediaErrors ?? 0) === 0, 'OK', 'ALERTA')
        ])
      ));
    }

    function renderContainers(d) {
      if (!d || !d.containers) return;
      const filter = (byId('container-filter')?.value || '').trim().toLowerCase();
      const projs = (d.containers.byProject || []).slice(0, 15).map((p) => {
        const c = el('div', 'rounded-xl bg-gray-900/60 border border-gray-800/80 p-3');
        c.append(el('p', 'text-[11px] text-gray-400 truncate', p.project), el('p', 'text-lg font-bold text-white mt-0.5', p.count));
        return c;
      });
      byId('containers-projects').replaceChildren(...projs);

      const memList = (d.containers.topMemory || []).filter((x) => !filter || (x.name + ' ' + x.project).toLowerCase().includes(filter));
      const cpuList = (d.containers.topCpu || []).filter((x) => !filter || (x.name + ' ' + x.project).toLowerCase().includes(filter));
      const maxMem = Math.max(1, ...memList.map((x) => x.bytes || 0));
      const maxCpu = Math.max(1, ...cpuList.map((x) => x.percent || 0));
      byId('containers-mem').replaceChildren(...barList(memList, (x) => x.bytes || 0, maxMem, 'bg-purple-500', (x) => fmtBytes(x.bytes)));
      byId('containers-cpu').replaceChildren(...barList(cpuList, (x) => x.percent || 0, maxCpu, 'bg-cyan-500', (x) => (x.percent ?? 0) + '%'));
    }

    function renderBackups(d) {
      if (!d || !d.backups) return;
      const b = d.backups;
      const stateText = b.running ? 'Em andamento' : b.lastSuccess ? 'Sucesso' : 'Falha';
      const stateColor = b.running ? 'text-cyan-300' : b.lastSuccess ? 'text-emerald-400' : 'text-rose-400';
      byId('backups-kpis').replaceChildren(
        kpiCard('Status PQC Restic', stateText, 'Falhas: ' + (b.lastFailures ?? '—'), stateColor),
        kpiCard('Bancos Enviados', b.itemsOk ?? '—', 'Duração: ' + fmtDuration(b.lastDurationSeconds), 'text-white'),
        kpiCard('Snapshots R2', b.snapshots ?? '—', 'Deduplicação: ' + (b.dedupRatio ?? '—') + 'x', 'text-purple-300'),
        kpiCard('Tamanho no R2', fmtBytes(b.repoBytes), 'Bruto: ' + fmtBytes(b.repoUncompressedBytes), 'text-cyan-300'),
        kpiCard('Última Execução', b.lastEndTimestamp ? new Date(b.lastEndTimestamp * 1000).toLocaleDateString('pt-BR') : '—', fmtEpoch(b.lastEndTimestamp), 'text-white'),
        kpiCard('Último Sucesso', b.lastSuccessTimestamp ? new Date(b.lastSuccessTimestamp * 1000).toLocaleDateString('pt-BR') : '—', fmtEpoch(b.lastSuccessTimestamp), 'text-emerald-300')
      );
      byId('backups-items').replaceChildren(simpleTable(
        ['Banco / Dump', 'Lido', 'Novo no R2', 'Duração'],
        (b.topItems || []).map((i) => [i.item, fmtBytes(i.readBytes), fmtBytes(i.newBytes), fmtDuration(i.durationSeconds)])
      ));
      byId('backups-coolify').replaceChildren(simpleTable(
        ['Banco Coolify', 'S3/R2', 'Último Sucesso', 'Status'],
        (b.coolifyS3 || []).map((cb) => [cb.database, cb.s3 ? 'Sim' : 'Não', fmtEpoch(cb.lastSuccessTimestamp), badge(!cb.lastFailed, 'OK', 'FALHA')])
      ));
    }

    function renderSecurity(d) {
      if (!d || !d.security) return;
      const s = d.security;
      byId('sec-kpis').replaceChildren(
        kpiCard('Decisões CrowdSec', s.crowdsecActiveDecisions ?? '—', s.crowdsecOk === false ? 'Consulta falhou' : 'IPS ativo', s.crowdsecOk === false ? 'text-rose-400' : 'text-emerald-300'),
        kpiCard('Falhas SSH (10m)', s.sshFailures10m ?? '—', 'Logins OK: ' + (s.sshLogins10m ?? '—'), (s.sshFailures10m ?? 0) > 20 ? 'text-amber-300' : 'text-white'),
        kpiCard('Logins SSH (10m)', s.sshLogins10m ?? '—', 'Apenas chave pública', 'text-cyan-300'),
        kpiCard('UID 0 Extras', s.extraUid0Accounts ?? '—', 'Esperado: 0', (s.extraUid0Accounts ?? 0) > 0 ? 'text-rose-400' : 'text-emerald-300'),
        kpiCard('Arquivos Vigiados', s.watchedFiles ?? '—', 'Integridade host', 'text-purple-300'),
        kpiCard('Uso Disco (SOC)', (s.securityDiskPercent ?? '—') + '%', 'Threshold alerta: 85%', (s.securityDiskPercent ?? 0) >= 85 ? 'text-rose-400' : 'text-emerald-300')
      );
      const svcNodes = (s.services || []).map((x) => {
        const r = el('div', 'flex justify-between items-center px-3 py-1.5 rounded-lg bg-gray-900/60 border border-gray-800/80');
        r.append(el('span', 'text-gray-200 font-mono text-[11px]', x.name), badge(x.active, 'ATIVO', 'INATIVO'));
        return r;
      });
      byId('sec-services').replaceChildren(...(svcNodes.length ? svcNodes : [el('p', 'text-gray-500', 'Sem métricas de serviços.')]));

      const hNodes = (s.hermesGates || []).map((g) => {
        const r = el('div', 'flex justify-between items-center px-3 py-1.5 rounded-lg bg-gray-900/60 border border-gray-800/80');
        r.append(el('span', 'text-gray-200 font-mono text-[11px]', g.unit), badge(g.ok, 'OK', 'FALHA'));
        return r;
      });
      byId('sec-hermes').replaceChildren(...(hNodes.length ? hNodes : [el('p', 'text-gray-500', 'Sem métricas Hermes.')]));

      const evNodes = [...(s.summary || []).map((x) => ({ label: 'Resumo: ' + x.label, value: x.value, severity: 'info' })), ...(s.events || [])]
        .slice(0, 20)
        .map((e) => {
          const r = el('div', 'flex justify-between items-center px-3 py-1.5 rounded-lg bg-gray-900/60 border border-gray-800/80 gap-2');
          r.append(el('span', 'text-gray-200 text-[11px] truncate', e.label), el('span', 'font-mono text-gray-300 text-[11px]', e.value ?? '—'));
          return r;
        });
      byId('sec-events').replaceChildren(...(evNodes.length ? evNodes : [el('p', 'text-gray-500', 'Sem eventos recentes.')]));
    }

    function renderPlatforms(d) {
      if (!d || !d.platforms) return;
      const pNodes = (d.platforms.probes || []).map((p) => {
        const r = el('div', 'flex flex-wrap justify-between items-center gap-2 px-3 py-2 rounded-lg bg-gray-900/60 border border-gray-800/80');
        r.append(el('span', 'text-gray-200 font-mono text-[11px] truncate', p.instance));
        const right = el('div', 'flex items-center gap-2 font-mono text-[10px]');
        right.append(
          el('span', 'text-gray-400', 'HTTP ' + (p.httpStatus ?? '—')),
          el('span', 'text-gray-400', (p.latencyMs ?? '—') + 'ms'),
          el('span', 'text-gray-400', 'SSL ' + (p.sslDaysRemaining ?? '—') + 'd'),
          badge(p.up, 'ONLINE', 'OFFLINE')
        );
        r.append(right);
        return r;
      });
      byId('plat-probes').replaceChildren(...(pNodes.length ? pNodes : [el('p', 'text-gray-500', 'Sem sondas configuradas.')]));

      const fNodes = (d.platforms.dataFreshness || []).map((f) => {
        const r = el('div', 'flex justify-between items-center gap-2 px-3 py-2 rounded-lg bg-gray-900/60 border border-gray-800/80');
        r.append(
          el('span', 'text-gray-200 font-mono text-[11px] truncate', f.name),
          el('span', 'text-gray-400 font-mono text-[11px]', (f.ageHours ?? '—') + 'h / lim ' + (f.limitHours ?? '—') + 'h'),
          badge(!f.delayed, 'EM DIA', 'ATRASADO')
        );
        return r;
      });
      byId('plat-freshness').replaceChildren(...(fNodes.length ? fNodes : [el('p', 'text-gray-500', 'Sem métricas de frescor.')]));

      const prjNodes = (d.containers?.byProject || []).map((p) => {
        const c = el('div', 'rounded-xl bg-gray-900/60 border border-gray-800/80 p-3');
        c.append(el('p', 'text-[11px] text-gray-400 truncate', p.project), el('p', 'text-xl font-bold text-white mt-0.5', p.count));
        return c;
      });
      byId('plat-projects').replaceChildren(...prjNodes);
    }

    function renderCatalog(d) {
      if (!d || !d.catalog) return;
      const host = byId('catalog-sections');
      const section = (title, items) => {
        const wrap = el('div', 'glass-card rounded-xl p-5 space-y-3');
        wrap.append(el('h3', 'text-sm font-bold text-white', title));
        const grid = el('div', 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3');
        grid.append(...items.map(buildLinkTile));
        wrap.append(grid);
        return wrap;
      };
      const stackWrap = el('div', 'glass-card rounded-xl p-5 space-y-3');
      stackWrap.append(
        el('h3', 'text-sm font-bold text-white', 'Pilha Interna de Observabilidade'),
        simpleTable(
          ['Serviço', 'Container', 'Função', 'Endpoint'],
          (d.catalog.observabilityStack || []).map((s) => [s.name, s.container, s.role, s.scrapeEndpoint || 'interno'])
        )
      );
      host.replaceChildren(
        section('Principais', d.catalog.principal || []),
        section('Dashboards do Grafana (7)', d.catalog.grafanaDashboards || []),
        section('Painéis Nativos do Coolify (4)', d.catalog.coolifyNative || []),
        stackWrap
      );
    }

    async function getJson(path) {
      const response = await fetch(path);
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.json();
    }

    async function loadMetrics() {
      try {
        const data = await getJson('/api/v1/metrics');
        byId('kpi-completed').textContent = data.tasks.simulated;
        byId('kpi-active').textContent = data.tasks.queued;
        byId('kpi-builds').textContent = data.builds.simulated;
        byId('kpi-memory').textContent = data.system.memory.rssMb + ' MB';
        byId('readiness').textContent = 'Painel 360° ativo';
      } catch {
        for (const id of ['kpi-completed', 'kpi-active', 'kpi-builds', 'kpi-memory']) byId(id).textContent = '—';
        byId('readiness').textContent = 'Dados indisponíveis';
      }
    }

    function jobCard(job, target) {
      const card = document.createElement('div');
      card.className = 'p-3 rounded-lg bg-gray-900/60 border border-gray-800/80';
      const title = document.createElement('strong');
      title.className = 'text-xs font-semibold text-white';
      title.textContent = job.name;
      const details = document.createElement('p');
      details.className = 'text-[11px] text-gray-400 mt-1 font-mono';
      details.textContent = [statusLabels[job.status] || job.status, target, job.id].join(' · ');
      card.append(title, details);
      return card;
    }

    async function loadJobs(kind, targetField) {
      const container = byId(kind + '-container');
      try {
        const data = await getJson('/api/v1/' + kind);
        const cards = data[kind].map(job => jobCard(job, job[targetField]));
        container.replaceChildren(...cards);
        if (cards.length === 0) container.textContent = 'Nenhum registro.';
      } catch {
        container.textContent = 'Histórico indisponível.';
      }
    }

    async function loadOverview() {
      try {
        const d = await getJson('/api/v1/observability/overview');
        if (!d || !d.host) return;
        lastOverview = d;
        renderOverview(d);
        renderHost(d);
        renderContainers(d);
        renderBackups(d);
        renderSecurity(d);
        renderPlatforms(d);
        renderCatalog(d);
        const lu = byId('last-updated');
        if (lu) lu.textContent = new Date().toLocaleTimeString('pt-BR');
      } catch {
        // Keep previous UI state if backend is momentarily unreachable
      }
    }

    async function loadSeries() {
      const defs = [
        ['cpu', '#22d3ee'],
        ['ram', '#a78bfa'],
        ['load', '#fbbf24'],
        ['net_rx', '#34d399']
      ];
      await Promise.all(defs.map(async ([metric, color]) => {
        try {
          const data = await getJson('/api/v1/observability/series?metric=' + metric + '&range=' + currentRange);
          renderSparkline('chart-' + metric, data.points, color, data.unit);
        } catch {
          // ignore
        }
      }));
    }

    async function loadLogs() {
      if (!hasDomLists) return;
      const job = byId('log-job').value;
      const level = byId('log-level').value;
      const since = byId('log-since').value;
      const limit = byId('log-limit').value;
      const q = byId('log-query').value || '';
      const list = byId('logs-list');
      list.textContent = 'Consultando Loki…';
      try {
        const params = 'job=' + encodeURIComponent(job) + '&level=' + encodeURIComponent(level) +
          '&since=' + encodeURIComponent(since) + '&limit=' + encodeURIComponent(limit) +
          '&q=' + encodeURIComponent(q);
        const data = await getJson('/api/v1/observability/logs?' + params);
        byId('log-selector').textContent = 'LogQL: ' + (data.selector || '—');
        byId('log-count').textContent = (data.entries?.length || 0) + ' linhas';
        if (!data.entries || data.entries.length === 0) {
          list.textContent = 'Nenhuma linha encontrada para os filtros selecionados.';
          return;
        }
        const nodes = data.entries.map((entry) => {
          const row = el('div', 'px-2.5 py-1.5 rounded log-row-' + (entry.level === 'error' ? 'error' : entry.level === 'warn' ? 'warn' : 'info'));
          const meta = el('div', 'flex flex-wrap gap-2 text-[10px] text-gray-400');
          meta.append(
            el('span', 'text-gray-500', entry.ts.replace('T', ' ').slice(0, 19)),
            el('span', 'text-purple-300', '[' + entry.job + ']'),
            el('span', 'text-cyan-300', entry.container),
            entry.project ? el('span', 'text-gray-500', entry.project) : el('span', '', '')
          );
          const msg = el('div', 'text-gray-200 break-all whitespace-pre-wrap mt-0.5', entry.line);
          row.append(meta, msg);
          return row;
        });
        list.replaceChildren(...nodes);
      } catch {
        list.textContent = 'Falha ao consultar o Loki.';
      }
    }

    async function loadSystemDetail(slug) {
      if (!hasDomLists || !slug) return;
      currentSystemSlug = slug;
      byId('sys-slug-crumb').textContent = slug;
      byId('sys-title').textContent = 'Carregando ' + slug + '…';
      try {
        const d = await getJson('/api/v1/observability/systems/' + encodeURIComponent(slug));
        byId('sys-title').textContent = d.system.name;
        byId('sys-desc').textContent = d.system.description;
        const gBtn = byId('sys-grafana-btn');
        if (d.system.grafanaUrl) {
          gBtn.href = d.system.grafanaUrl;
          gBtn.classList.remove('hidden');
        } else {
          gBtn.classList.add('hidden');
        }
        byId('sys-kpis').replaceChildren(
          kpiCard('Containers Ativos', d.summary.containersCount, 'Categoria: ' + d.system.category, 'text-cyan-300'),
          kpiCard('RAM Total (Working Set)', fmtBytes(d.summary.totalMemoryBytes), 'Soma cAdvisor ao vivo', 'text-purple-300'),
          kpiCard('CPU Total', (d.summary.totalCpuPercent ?? 0) + '%', 'Taxa 2m (vCPUs)', 'text-amber-300'),
          kpiCard('Backups Associados', (d.backups || []).length, 'Restic R2 (última exec.)', 'text-emerald-300')
        );
        byId('sys-containers').replaceChildren(simpleTable(
          ['Container', 'Ambiente', 'RAM', 'CPU %', 'Rede RX/s', 'Rede TX/s'],
          (d.containers || []).map((c) => [
            c.name,
            c.environment,
            fmtBytes(c.memoryBytes),
            (c.cpuPercent ?? 0) + '%',
            fmtBytes(c.rxBytesPerSec) + '/s',
            fmtBytes(c.txBytesPerSec) + '/s'
          ])
        ));
        byId('sys-backups').replaceChildren(simpleTable(
          ['Dump / Banco', 'Lido', 'Novo no R2', 'Duração'],
          (d.backups || []).map((b) => [b.item, fmtBytes(b.readBytes), fmtBytes(b.newBytes), fmtDuration(b.durationSeconds)])
        ));
        const logNodes = (d.logs || []).map((entry) => {
          const row = el('div', 'px-2.5 py-1.5 rounded log-row-' + (entry.level === 'error' ? 'error' : entry.level === 'warn' ? 'warn' : 'info'));
          const meta = el('div', 'flex flex-wrap gap-2 text-[10px] text-gray-400');
          meta.append(el('span', 'text-gray-500', entry.ts.replace('T', ' ').slice(0, 19)), el('span', 'text-cyan-300', entry.container));
          const msg = el('div', 'text-gray-200 break-all whitespace-pre-wrap mt-0.5', entry.line);
          row.append(meta, msg);
          return row;
        });
        byId('sys-logs').replaceChildren(...(logNodes.length ? logNodes : [el('p', 'text-gray-500', 'Sem logs no Loki na última 1h para este sistema.')]));
      } catch {
        byId('sys-title').textContent = 'Erro ao carregar sistema ' + slug;
      }
    }

    function openSystem(slug, push) {
      currentSystemSlug = slug;
      setTab('system', false);
      if (push && typeof history !== 'undefined' && history.pushState) {
        history.pushState({ tab: 'system', systemSlug: slug }, '', '/sistemas/' + slug);
      }
      loadSystemDetail(slug);
    }

    function setTab(tab, pushPath) {
      currentTab = tab;
      if (!hasDomLists) return;
      document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.tab === tab || (tab === 'system' && btn.dataset.tab === 'systems'));
      });
      document.querySelectorAll('.tab-panel').forEach((panel) => {
        panel.classList.toggle('hidden', panel.id !== 'tab-' + tab);
      });
      if (pushPath && typeof history !== 'undefined' && history.pushState) {
        history.pushState({ tab }, '', pushPath);
      }
      if (tab === 'logs') loadLogs();
    }

    async function refresh() {
      await Promise.all([loadMetrics(), loadJobs('tasks', 'type'), loadJobs('builds', 'targetPlatform')]);
      if (hasDomLists) {
        await Promise.all([loadOverview(), loadSeries()]);
        if (currentTab === 'logs') await loadLogs();
        if (currentTab === 'system' && currentSystemSlug) await loadSystemDetail(currentSystemSlug);
      }
      if (refreshTimer) clearTimeout(refreshTimer);
      if (autoEnabled) refreshTimer = setTimeout(refresh, 15000);
    }

    async function submitDemo(kind, label) {
      const name = prompt(label);
      if (!name) return;
      const status = byId('action-status');
      try {
        const response = await fetch('/api/v1/' + kind, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name })
        });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        status.textContent = 'Simulação enfileirada.';
      } catch (error) {
        status.textContent = 'Falha ao enfileirar a simulação. ' + error.message;
      }
    }

    if (hasDomLists) {
      document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => setTab(btn.dataset.tab, btn.dataset.path));
      });
      document.querySelectorAll('[data-nav-tab]').forEach((a) => {
        a.addEventListener('click', (e) => {
          e.preventDefault();
          setTab(a.dataset.navTab, a.getAttribute('href'));
        });
      });
      byId('sys-back')?.addEventListener('click', (e) => {
        e.preventDefault();
        setTab('systems', '/sistemas');
      });
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('popstate', (ev) => {
          const st = ev.state;
          if (st?.tab === 'system' && st.systemSlug) openSystem(st.systemSlug, false);
          else if (st?.tab) setTab(st.tab, false);
        });
      }
      const initTab = document.body?.dataset?.initialTab || 'overview';
      const initSys = document.body?.dataset?.initialSystem || '';
      if (initTab === 'system' && initSys) openSystem(initSys, false);
      else if (initTab !== 'overview') setTab(initTab, false);

      document.querySelectorAll('.range-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          currentRange = btn.dataset.range;
          document.querySelectorAll('.range-btn').forEach((b) => b.classList.toggle('active', b === btn));
          loadSeries();
        });
      });
      byId('btn-refresh')?.addEventListener('click', refresh);
      byId('btn-toggle-auto')?.addEventListener('click', () => {
        autoEnabled = !autoEnabled;
        byId('auto-label').textContent = autoEnabled ? 'Auto 15s' : 'Pausado';
        if (autoEnabled) refresh();
        else if (refreshTimer) clearTimeout(refreshTimer);
      });
      byId('btn-fetch-logs')?.addEventListener('click', loadLogs);
      byId('log-query')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') loadLogs(); });
      byId('container-filter')?.addEventListener('input', () => { if (lastOverview) renderContainers(lastOverview); });
    }

    byId('new-task')?.addEventListener('click', () => submitDemo('tasks', 'Nome da tarefa de demonstração'));
    byId('new-build')?.addEventListener('click', () => submitDemo('builds', 'Nome do build de demonstração'));
    refresh();
  </script>
</body>
</html>`;
}
