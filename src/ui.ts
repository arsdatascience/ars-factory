import { config } from "./config.js";
import { SYSTEM_DEFINITIONS, VIEW_DEFINITIONS } from "./services/observability.js";
import { dashboardCss, PALETTES, renderPalettePickerMarkup, renderPrePaintScript, SIDEBAR_WATERMARK_SVG } from "./theme.js";

export interface InitialRouteState {
  tab: string;
  systemSlug?: string;
}

export function renderDashboardHtml(nonce: string, demoMode: boolean, initial: InitialRouteState = { tab: "overview" }): string {
  const grafana = config.observability.grafanaPublicUrl;
  const uptime = config.observability.uptimeKumaPublicUrl;
  const coolify = config.observability.coolifyPublicUrl;
  const initTab = initial.tab || "overview";
  const initSys = initial.systemSlug || "";

  const hermesProjects = [
    "ars-factory",
    "tempo-agro",
    "contdigital",
    "sistema-insight",
    "cidade-do-agro",
    "legalpro",
    "colibri",
    "edital-reader",
    "aios-matraix",
    "marketing"
  ];

  const safeServices = [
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
  ];

  const palettesJson = JSON.stringify(PALETTES);

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Ars Factory | Painel 360° Mission Control &amp; Observability</title>
  <link rel="icon" href="/favicon.svg">
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
  ${renderPrePaintScript(nonce)}
  <style nonce="${nonce}">${dashboardCss}</style>
</head>
<body class="font-sans antialiased min-h-screen bg-background text-foreground" data-initial-tab="${initTab}" data-initial-system="${initSys}">
  <div class="min-h-screen flex flex-col lg:flex-row bg-background text-foreground">
    <a href="#main-content" class="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:px-3 focus:py-2 focus:rounded-xl focus:bg-clinical-btn focus:text-white focus:text-xs focus:font-bold">Ir para o conteúdo principal</a>
    <div id="sidebar-backdrop" aria-hidden="true" class="hidden fixed inset-0 z-40 bg-black/50 backdrop-blur-xs lg:hidden"></div>

    <!-- Collapsible / Reversible 256px Navigation Sidebar (ArsvitA Genomics pattern) -->
    <aside id="workspace-sidebar" aria-label="Menu de navegação Painel 360" class="hidden lg:flex lg:w-[256px] lg:order-1 border-r lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto shrink-0 border-border bg-card px-3 py-4 flex-col justify-between gap-4 relative scroll-slim">
      ${SIDEBAR_WATERMARK_SVG}
      <div class="relative z-10 space-y-4">
        <div class="flex items-center justify-between gap-2 px-0.5">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="p-2 rounded-xl bg-clinical-btn text-white shrink-0">
              <i class="fa-solid fa-gauge-high text-base"></i>
            </div>
            <div class="min-w-0">
              <div class="text-[10px] font-bold uppercase tracking-widest text-clinical-600 dark:text-clinical-500">Ars Data Science</div>
              <div class="font-black text-[15px] leading-tight truncate text-foreground">Ars Factory 360°</div>
            </div>
          </div>
          <button id="btn-close-menu" type="button" aria-label="Fechar menu lateral" class="lg:hidden p-2 rounded-lg border border-border hover:bg-muted text-muted-foreground cursor-pointer">
            <i class="fa-solid fa-xmark text-sm"></i>
          </button>
        </div>

        <nav aria-label="Visões do Painel 360" class="space-y-3">
          <div class="space-y-1.5">
            <div class="px-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Observabilidade</div>
            <button type="button" class="tab-btn active" data-tab="overview" data-path="/visoes/visao-360"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-compass shrink-0 text-clinical-500"></i><span class="truncate">Visão 360°</span></span></button>
            <button type="button" class="tab-btn" data-tab="systems" data-path="/sistemas"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-sitemap shrink-0"></i><span class="truncate">Sistemas (${SYSTEM_DEFINITIONS.length})</span></span></button>
            <button type="button" class="tab-btn" data-tab="incidents" data-path="/visoes/hermes-alerts"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-triangle-exclamation shrink-0 text-status-warning"></i><span class="truncate">Incidentes &amp; Correções</span></span><span id="nav-alert-badge" class="hidden px-1.5 py-0.5 rounded-full text-[10px] bg-status-danger/15 text-status-danger font-mono font-bold shrink-0">0</span></button>
            <button type="button" class="tab-btn" data-tab="security" data-path="/visoes/soc-seguranca"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-shield-halved shrink-0 text-status-danger"></i><span class="truncate">SOC &amp; Segurança</span></span></button>
          </div>

          <div class="space-y-1.5">
            <div class="px-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Infraestrutura</div>
            <button type="button" class="tab-btn" data-tab="uptime" data-path="/visoes/uptime-tracing"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-wave-square shrink-0 text-status-success"></i><span class="truncate">Uptime &amp; Tempo</span></span></button>
            <button type="button" class="tab-btn" data-tab="network" data-path="/visoes/network-pqc"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-network-wired shrink-0 text-clinical-500"></i><span class="truncate">Rede &amp; PQC</span></span></button>
            <button type="button" class="tab-btn" data-tab="storage" data-path="/visoes/databases-storage"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-server shrink-0"></i><span class="truncate">Bancos &amp; NVMe</span></span></button>
            <button type="button" class="tab-btn" data-tab="host" data-path="/visoes/host-nvme"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-microchip shrink-0"></i><span class="truncate">Host &amp; NVMe</span></span></button>
            <button type="button" class="tab-btn" data-tab="containers" data-path="/visoes/containers"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-cubes shrink-0"></i><span class="truncate">Containers</span></span></button>
            <button type="button" class="tab-btn" data-tab="backups" data-path="/visoes/backups-r2"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-database shrink-0"></i><span class="truncate">Backups R2</span></span></button>
            <button type="button" class="tab-btn" data-tab="logs" data-path="/visoes/logs-loki"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-terminal shrink-0"></i><span class="truncate">Logs (Loki)</span></span></button>
          </div>

          <div class="space-y-1.5">
            <div class="px-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Plataformas</div>
            <button type="button" class="tab-btn" data-tab="platforms" data-path="/visoes/plataformas-360"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-diagram-project shrink-0"></i><span class="truncate">Plataformas 360</span></span></button>
            <button type="button" class="tab-btn" data-tab="factory" data-path="/visoes/ars-factory"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-industry shrink-0"></i><span class="truncate">Ars Factory</span></span></button>
            <button type="button" class="tab-btn" data-tab="catalog" data-path="/visoes/catalogo"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-grip shrink-0"></i><span class="truncate">Catálogo</span></span></button>
          </div>

          <div class="pt-1 space-y-1.5">
            <div class="px-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Consoles Externos</div>
            <a href="${grafana}" target="_blank" rel="noopener noreferrer" class="group w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[11.5px] font-bold border border-clinical-500/45 bg-clinical-500/12 text-clinical-600 dark:text-clinical-500 hover:bg-clinical-btn hover:text-foreground transition-all">
              <span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-chart-line shrink-0"></i><span class="truncate">Grafana Dashboards</span></span>
              <i class="fa-solid fa-arrow-up-right-from-square text-[10px] shrink-0 opacity-80"></i>
            </a>
            <a href="${uptime}" target="_blank" rel="noopener noreferrer" class="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold border border-border/80 bg-card/90 text-foreground/85 hover:bg-muted/80 hover:border-clinical-500/40 transition-all">
              <span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-signal text-status-success shrink-0"></i><span class="truncate">Uptime Kuma</span></span>
              <i class="fa-solid fa-arrow-up-right-from-square text-[10px] text-muted-foreground shrink-0"></i>
            </a>
            <a href="${coolify}" target="_blank" rel="noopener noreferrer" class="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold border border-border/80 bg-card/90 text-foreground/85 hover:bg-muted/80 hover:border-clinical-500/40 transition-all">
              <span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-server text-clinical-500 shrink-0"></i><span class="truncate">Coolify Console</span></span>
              <i class="fa-solid fa-arrow-up-right-from-square text-[10px] text-muted-foreground shrink-0"></i>
            </a>
          </div>
        </nav>
      </div>

      <div class="relative z-10 shrink-0 space-y-2.5 pt-3 border-t border-border text-xs">
        <div class="flex items-center gap-2 text-muted-foreground">
          <span class="w-2 h-2 rounded-full bg-status-success shrink-0"></span>
          <span class="truncate font-semibold">Operador EVEO · PQC</span>
        </div>
        <div class="flex items-center gap-1.5">
          <button id="btn-theme-toggle" type="button" title="Alternar tema claro / escuro" aria-label="Alternar tema claro / escuro" class="p-1.5 rounded-lg border border-border hover:bg-muted cursor-pointer text-foreground">
            <i id="theme-icon" class="fa-solid fa-sun text-xs"></i>
          </button>
          <button id="btn-sidebar-side" type="button" title="Mover barra lateral para a direita" aria-label="Mover barra lateral" class="p-1.5 rounded-lg border border-border hover:bg-muted cursor-pointer text-foreground">
            <i id="sidebar-side-icon" class="fa-solid fa-table-columns text-xs"></i>
          </button>
          <button id="btn-logout" type="button" class="ml-auto px-2.5 py-1.5 rounded-lg border border-border hover:bg-status-danger/10 hover:text-status-danger flex items-center gap-1 font-bold cursor-pointer text-foreground transition-colors">
            <i class="fa-solid fa-right-from-bracket text-xs"></i>
            <span>Sair</span>
          </button>
        </div>
      </div>
    </aside>

    <!-- Workspace Main Container -->
    <div id="workspace-main" class="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-5 max-w-[1440px] mx-auto w-full lg:order-2 flex flex-col">
      <header class="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-4 border-b border-border/80">
        <div class="flex items-start gap-3 min-w-0">
          <button id="btn-mobile-menu" type="button" aria-label="Abrir menu de módulos" aria-expanded="false" class="lg:hidden p-2 rounded-xl border border-border bg-card hover:bg-muted shrink-0 mt-0.5 cursor-pointer">
            <i class="fa-solid fa-bars text-base"></i>
          </button>
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <h1 id="page-title" class="text-xl sm:text-2xl font-black tracking-tight text-foreground truncate">Visão 360°</h1>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-clinical-500/12 text-clinical-600 dark:text-clinical-500 border border-clinical-500/35">Painel 360°</span>
            </div>
            <p id="page-subtitle" class="text-xs text-muted-foreground mt-0.5 line-clamp-1">EVEO Cloud · Observabilidade &amp; Cibersegurança · ${demoMode ? "Modo demonstrativo" : "Operação &amp; Controle"}</p>
          </div>
        </div>

        <div class="flex flex-wrap xl:flex-nowrap items-center gap-2 xl:shrink-0 text-xs">
          <span class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-status-success/15 text-status-success border border-status-success/30 font-bold">
            <span class="w-2 h-2 rounded-full bg-status-success animate-pulse"></span>
            <span id="readiness" role="status">Verificando prontidão…</span>
          </span>
          <span id="last-updated" class="text-[11px] text-muted-foreground hidden sm:inline font-mono">--:--:--</span>
          ${renderPalettePickerMarkup()}
          <button id="btn-toggle-auto" type="button" class="px-2.5 py-1.5 rounded-xl border border-border bg-card hover:bg-muted/70 transition text-foreground font-bold flex items-center gap-1.5 cursor-pointer">
            <i class="fa-solid fa-pause text-status-warning"></i> <span id="auto-label">Auto 15s</span>
          </button>
          <button id="btn-refresh" type="button" class="px-3 py-1.5 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white font-bold flex items-center gap-1.5 transition-colors cursor-pointer">
            <i class="fa-solid fa-rotate"></i> Atualizar
          </button>
        </div>
      </header>

      <!-- Main Content -->
      <main id="main-content" class="flex-1 space-y-5">

    <!-- ================= TAB: OVERVIEW 360 ================= -->
    <section id="tab-overview" class="tab-panel space-y-5">
      <!-- 6 Executive KPIs -->
      <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <div class="glass-card rounded-2xl p-4">
          <p class="text-[11px] text-muted-foreground font-medium flex items-center justify-between">CPU Host <i class="fa-solid fa-microchip text-clinical-500"></i></p>
          <p id="ov-cpu" class="text-2xl font-bold text-foreground mt-1">--%</p>
          <p id="ov-cpu-sub" class="text-[11px] text-muted-foreground mt-1 font-mono">Load --</p>
        </div>
        <div class="glass-card rounded-2xl p-4">
          <p class="text-[11px] text-muted-foreground font-medium flex items-center justify-between">RAM Usada <i class="fa-solid fa-memory text-clinical-500"></i></p>
          <p id="ov-ram" class="text-2xl font-bold text-foreground mt-1">--%</p>
          <p id="ov-ram-sub" class="text-[11px] text-muted-foreground mt-1 font-mono">-- / -- GB</p>
        </div>
        <div class="glass-card rounded-2xl p-4">
          <p class="text-[11px] text-muted-foreground font-medium flex items-center justify-between">Disco Raiz / <i class="fa-solid fa-hard-drive text-status-warning"></i></p>
          <p id="ov-disk" class="text-2xl font-bold text-foreground mt-1">--%</p>
          <p id="ov-disk-sub" class="text-[11px] text-muted-foreground mt-1 font-mono">-- livre</p>
        </div>
        <div class="glass-card rounded-2xl p-4">
          <p class="text-[11px] text-muted-foreground font-medium flex items-center justify-between">Containers <i class="fa-solid fa-cubes text-clinical-500"></i></p>
          <p id="ov-containers" class="text-2xl font-bold text-foreground mt-1">--</p>
          <p id="ov-uptime" class="text-[11px] text-muted-foreground mt-1 font-mono">Uptime --</p>
        </div>
        <div class="glass-card rounded-2xl p-4">
          <p class="text-[11px] text-muted-foreground font-medium flex items-center justify-between">Backup PQC R2 <i class="fa-solid fa-cloud-arrow-up text-status-success"></i></p>
          <p id="ov-backup" class="text-2xl font-bold text-status-success mt-1">--</p>
          <p id="ov-backup-sub" class="text-[11px] text-muted-foreground mt-1 font-mono">-- snapshots</p>
        </div>
        <div class="glass-card rounded-2xl p-4">
          <p class="text-[11px] text-muted-foreground font-medium flex items-center justify-between">Edge &amp; SOC <i class="fa-solid fa-shield-halved text-status-danger"></i></p>
          <p id="ov-sec" class="text-2xl font-bold text-foreground mt-1">--</p>
          <p id="ov-sec-sub" class="text-[11px] text-muted-foreground mt-1 font-mono">SSH fail 10m: --</p>
        </div>
      </div>

      <!-- Active Alert Banner -->
      <div id="ov-alerts-banner" class="hidden glass-card rounded-2xl px-4 py-3 border border-status-warning/35 bg-status-warning/10 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div class="flex items-center gap-2">
          <i class="fa-solid fa-triangle-exclamation text-status-warning"></i>
          <span id="ov-alerts-text" class="text-foreground font-medium">—</span>
        </div>
        <a href="/visoes/hermes-alerts" data-nav-tab="incidents" class="px-3 py-1 rounded-lg bg-status-warning/20 hover:bg-status-warning/30 text-status-warning font-semibold">Abrir Incidentes &amp; Correções →</a>
      </div>

      <!-- Time Series Charts Row -->
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-wave-square text-clinical-500"></i> Tendências em Tempo Real (Prometheus + Traefik Edge)</h2>
          <div class="flex items-center gap-1.5">
            <button type="button" class="range-btn active" data-range="1h">1h</button>
            <button type="button" class="range-btn" data-range="6h">6h</button>
            <button type="button" class="range-btn" data-range="24h">24h</button>
          </div>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3">
          <div class="rounded-lg bg-muted/35 border border-border/80 p-3">
            <div class="flex justify-between text-[11px] mb-1"><span class="text-muted-foreground">CPU Host (%)</span><span id="chart-cpu-val" class="text-clinical-600 dark:text-clinical-500 font-mono">--</span></div>
            <div id="chart-cpu" class="h-24"></div>
          </div>
          <div class="rounded-lg bg-muted/35 border border-border/80 p-3">
            <div class="flex justify-between text-[11px] mb-1"><span class="text-muted-foreground">Memória RAM (%)</span><span id="chart-ram-val" class="text-clinical-600 dark:text-clinical-500 font-mono">--</span></div>
            <div id="chart-ram" class="h-24"></div>
          </div>
          <div class="rounded-lg bg-muted/35 border border-border/80 p-3">
            <div class="flex justify-between text-[11px] mb-1"><span class="text-muted-foreground">Load Average (1m)</span><span id="chart-load-val" class="text-status-warning font-mono">--</span></div>
            <div id="chart-load" class="h-24"></div>
          </div>
          <div class="rounded-lg bg-muted/35 border border-border/80 p-3">
            <div class="flex justify-between text-[11px] mb-1"><span class="text-muted-foreground">Rede RX (MB/s)</span><span id="chart-net_rx-val" class="text-status-success font-mono">--</span></div>
            <div id="chart-net_rx" class="h-24"></div>
          </div>
          <div class="rounded-lg bg-muted/35 border border-border/80 p-3">
            <div class="flex justify-between text-[11px] mb-1"><span class="text-muted-foreground">Traefik Edge (req/s)</span><span id="chart-traefik_rps-val" class="text-clinical-600 dark:text-clinical-500 font-mono">--</span></div>
            <div id="chart-traefik_rps" class="h-24"></div>
          </div>
          <div class="rounded-lg bg-muted/35 border border-border/80 p-3">
            <div class="flex justify-between text-[11px] mb-1"><span class="text-muted-foreground">Swap Usada (%)</span><span id="chart-swap-val" class="text-clinical-600 dark:text-clinical-500 font-mono">--</span></div>
            <div id="chart-swap" class="h-24"></div>
          </div>
        </div>
      </div>

      <!-- Stack Health + Hermes + Targets + NVMe -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-plug-circle-check text-status-success"></i> Backends de Observabilidade</h3>
          <div id="ov-services" class="space-y-2 text-xs text-muted-foreground">Carregando…</div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-bullseye text-clinical-500"></i> Alvos Prometheus</h3>
          <div id="ov-targets" class="space-y-2 text-xs text-muted-foreground">Carregando…</div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-hard-drive text-status-warning"></i> NVMe SMART &amp; Guardiões Hermes</h3>
          <div id="ov-nvme-hermes" class="space-y-2 text-xs text-muted-foreground">Carregando…</div>
        </div>
      </div>

      <!-- Systems Overview Strip -->
      <div class="glass-card rounded-2xl p-5 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-sitemap text-clinical-500"></i> Sistemas &amp; Ecossistemas do Servidor (Clique para abrir página dedicada)</h2>
          <a href="/sistemas" data-nav-tab="systems" class="text-xs text-clinical-600 dark:text-clinical-500 hover:text-clinical-500">Ver todos (${SYSTEM_DEFINITIONS.length}) →</a>
        </div>
        <div id="ov-systems-grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3"></div>
      </div>

      <!-- Quick Access Grid -->
      <div class="glass-card rounded-2xl p-5 space-y-4">
        <div>
          <h2 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-layer-group text-clinical-500"></i> Acesso Direto — Todos os Painéis Grafana, Uptime Kuma &amp; Coolify</h2>
          <p class="text-[11px] text-muted-foreground mt-0.5">Os painéis embutem telemetria ao vivo via Prometheus, Loki, Tempo, Uptime Kuma e Ars Ops Agent.</p>
        </div>
        <div id="ov-links-grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3"></div>
      </div>
    </section>

    <!-- ================= TAB: SYSTEMS DIRECTORY ================= -->
    <section id="tab-systems" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <div>
          <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-sitemap text-clinical-500"></i> Todos os Sistemas &amp; Ecossistemas do Servidor EVEO</h2>
          <p class="text-xs text-muted-foreground mt-0.5">Cada sistema possui página dedicada com métricas cAdvisor, backups R2/S3, logs ao vivo no Loki e controles de container.</p>
        </div>
      </div>
      <div id="systems-grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"></div>
    </section>

    <!-- ================= TAB: SINGLE SYSTEM DETAIL ================= -->
    <section id="tab-system" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-3">
        <div>
          <div class="flex items-center gap-2 text-xs text-muted-foreground mb-1">
            <a href="/sistemas" id="sys-back" class="hover:text-foreground"><i class="fa-solid fa-arrow-left mr-1"></i> Todos os Sistemas</a>
            <span>/</span>
            <span id="sys-slug-crumb" class="font-mono text-clinical-600 dark:text-clinical-500">—</span>
          </div>
          <h2 id="sys-title" class="text-lg font-bold text-foreground">Carregando sistema…</h2>
          <p id="sys-desc" class="text-xs text-muted-foreground mt-0.5"></p>
        </div>
        <div class="flex items-center gap-2">
          <a id="sys-grafana-btn" href="${grafana}" target="_blank" rel="noopener noreferrer" class="hidden px-3 py-1.5 rounded-lg bg-status-warning/15 hover:bg-status-warning/25 text-status-warning border border-status-warning/35 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> Dashboard Grafana</a>
        </div>
      </div>
      <div id="sys-kpis" class="grid grid-cols-2 md:grid-cols-4 gap-4"></div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <h3 class="text-sm font-bold text-foreground">Containers do Sistema (cAdvisor · Clique em Logs / Reiniciar)</h3>
        <div id="sys-containers" class="overflow-x-auto"></div>
        <pre id="sys-ops-output" class="hidden ops-output p-3 rounded-lg bg-muted/40 border border-border text-[11px] text-foreground max-h-60 overflow-y-auto"></pre>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground">Backups Restic &amp; Coolify S3 Associados</h3>
          <div id="sys-backups" class="overflow-x-auto space-y-3"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground">Logs Recentes do Sistema (Loki · fallback até 7d)</h3>
          <div id="sys-logs" class="space-y-1 max-h-80 overflow-y-auto scroll-slim font-mono text-[11px]"></div>
        </div>
      </div>
    </section>

    <!-- ================= TAB: INCIDENTS & REMEDIATION ================= -->
    <section id="tab-incidents" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <div>
          <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-triangle-exclamation text-status-warning"></i> Incidentes Ativos, Guardiões Hermes &amp; Ferramentas de Correção</h2>
          <p class="text-xs text-muted-foreground mt-0.5">Todas as ações corretivas passam por validação estrita no micro-agente isolado <code>10.0.1.1:9455</code> e são gravadas na auditoria do PostgreSQL.</p>
        </div>
        <button id="btn-reload-ops" type="button" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-semibold">Atualizar Diagnóstico Live</button>
      </div>

      <div id="ops-kpis" class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5"></div>

      <!-- Active Synthesized Alerts + Hermes Project Checks -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground">Alertas &amp; Anomalias Detectadas Agora</h3>
          <div id="ops-alerts-list" class="space-y-1.5 max-h-72 overflow-y-auto scroll-slim text-xs"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground">Executar Guardião Hermes On-Demand (checks.sh)</h3>
          <div class="flex flex-wrap gap-2">
            ${hermesProjects.map((p) => `<button type="button" class="ops-hermes-btn px-2.5 py-1.5 rounded-lg bg-muted/50 hover:bg-clinical-500/15 border border-border text-foreground text-[11px] font-mono" data-hermes-project="${p}">${p}</button>`).join("")}
          </div>
          <h4 class="text-xs font-semibold text-foreground/90 pt-2">Assinaturas Recentes (guarda.json)</h4>
          <div id="ops-hermes-sigs" class="space-y-1 max-h-40 overflow-y-auto scroll-slim text-[11px]"></div>
        </div>
      </div>

      <!-- Anomalous Containers + Systemd Services & Safe Host Sanitation -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground">Containers Anômalos (Exited / Unhealthy / Restarting)</h3>
          <div id="ops-anomalies" class="space-y-2 max-h-72 overflow-y-auto scroll-slim text-xs">Carregando…</div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground">Serviços Systemd &amp; Saneamento Seguro do Host</h3>
          <div id="ops-failed-services" class="space-y-1 text-xs"></div>
          <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
            <select id="ops-service-select" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-xs text-foreground">
              ${safeServices.map((s) => `<option value="${s}">${s}.service</option>`).join("")}
            </select>
            <button id="btn-ops-restart-svc" type="button" class="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold">Reiniciar Serviço</button>
          </div>
          <div class="flex flex-wrap gap-2 pt-2 border-t border-border text-xs">
            <button id="btn-ops-prune" type="button" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold"><i class="fa-solid fa-broom mr-1"></i> Docker Prune Seguro (sem volumes)</button>
            <button id="btn-ops-journal" type="button" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold"><i class="fa-solid fa-box-archive mr-1"></i> Journald Vacuum (500M)</button>
            <button id="btn-ops-unlock" type="button" class="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold"><i class="fa-solid fa-unlock-keyhole mr-1"></i> Restic Unlock Seguro</button>
          </div>
          <p id="ops-watchdog-info" class="text-[11px] font-mono text-muted-foreground pt-1">Watchdog: —</p>
        </div>
      </div>

      <!-- Armable Storage Guard & Selective Docker/File Prune -->
      <div class="glass-card rounded-2xl p-4 space-y-4 border border-clinical-500/35">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <div>
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-broom text-clinical-500"></i> Guardião de Armazenamento &amp; Docker Prune Seletivo (Armável)</h3>
            <p class="text-[11px] text-muted-foreground mt-0.5">Arme para limpeza automática quando o disco atingir nível inseguro (respeitando deploys ativos) ou selecione manualmente abaixo exatamente quais imagens, caches, containers ou arquivos remover.</p>
          </div>
          <div id="dg-status-badges" class="flex flex-wrap items-center gap-2 text-xs"></div>
        </div>

        <!-- Policy / Arming Bar -->
        <div class="rounded-lg bg-muted/35 border border-border p-3 space-y-3 text-xs">
          <div class="flex flex-wrap items-center gap-4">
            <label class="inline-flex items-center gap-2 text-foreground font-semibold cursor-pointer">
              <input id="dg-armed" type="checkbox" class="rounded bg-background border-border text-clinical-600">
              <span>Armar Guardião Automático</span>
            </label>
            <label class="inline-flex items-center gap-1.5 text-foreground/90">Aviso (%)
              <input id="dg-warn-pct" type="number" min="60" max="95" value="82" class="w-16 px-2 py-1 rounded bg-background border border-border text-foreground font-mono">
            </label>
            <label class="inline-flex items-center gap-1.5 text-foreground/90">Crítico (%)
              <input id="dg-crit-pct" type="number" min="65" max="98" value="88" class="w-16 px-2 py-1 rounded bg-background border border-border text-foreground font-mono">
            </label>
            <label class="inline-flex items-center gap-1.5 text-foreground/90">Mín. Livre (GB)
              <input id="dg-min-free-gb" type="number" min="20" max="1000" value="250" class="w-20 px-2 py-1 rounded bg-background border border-border text-foreground font-mono">
            </label>
            <label class="inline-flex items-center gap-1.5 text-foreground/90 cursor-pointer">
              <input id="dg-respect-deploys" type="checkbox" checked class="rounded bg-background border border-border">
              <span>Pausar se houver deploy ativo</span>
            </label>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/80">
            <div class="flex flex-wrap items-center gap-3 text-[11px] text-foreground/90">
              <span class="text-muted-foreground">Escopo automático:</span>
              <label class="inline-flex items-center gap-1 cursor-pointer"><input id="dg-auto-dangling" type="checkbox" checked> Dangling</label>
              <label class="inline-flex items-center gap-1 cursor-pointer"><input id="dg-auto-cache24h" type="checkbox" checked> Build Cache &gt;24h</label>
              <label class="inline-flex items-center gap-1 cursor-pointer"><input id="dg-auto-journal" type="checkbox" checked> Journald 500M</label>
              <label class="inline-flex items-center gap-1 cursor-pointer"><input id="dg-auto-gz" type="checkbox"> Logs .gz antigos</label>
            </div>
            <button id="btn-dg-save" type="button" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold">Salvar / Aplicar Estado</button>
          </div>
          <p id="dg-policy-msg" class="text-[11px] font-mono text-muted-foreground">Último status: carregando…</p>
        </div>

        <!-- Candidate Selector Toolbar -->
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div class="flex flex-wrap items-center gap-2">
            <input id="dg-filter" type="search" placeholder="Filtrar arquivo, imagem ou ID…" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground placeholder-muted-foreground">
            <select id="dg-cat-filter" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
              <option value="all">Todas as categorias</option>
              <option value="dangling_image">Imagens Dangling (&lt;none&gt;)</option>
              <option value="build_cache">Build Cache Docker</option>
              <option value="old_file">Arquivos &amp; Logs antigos</option>
              <option value="unused_image">Imagens Sem Container</option>
              <option value="exited_container">Containers Parados</option>
            </select>
            <button id="btn-dg-sel-safe" type="button" class="px-2.5 py-1.5 rounded-lg glass-card hover:bg-muted text-foreground">Marcar Seguros</button>
            <button id="btn-dg-sel-all" type="button" class="px-2.5 py-1.5 rounded-lg glass-card hover:bg-muted text-foreground">Marcar Visíveis</button>
            <button id="btn-dg-sel-none" type="button" class="px-2.5 py-1.5 rounded-lg glass-card hover:bg-muted text-foreground">Desmarcar Todos</button>
            <button id="btn-dg-reload" type="button" class="px-2.5 py-1.5 rounded-lg glass-card hover:bg-muted text-clinical-600 dark:text-clinical-500"><i class="fa-solid fa-rotate mr-1"></i> Escanear</button>
          </div>
          <div class="flex flex-wrap items-center gap-3">
            <label class="inline-flex items-center gap-1.5 text-[11px] text-status-warning cursor-pointer">
              <input id="dg-allow-deploy" type="checkbox">
              <span>Permitir com deploy ativo</span>
            </label>
            <span id="dg-selected-summary" class="font-mono text-clinical-600 dark:text-clinical-500">0 selecionados · 0 B</span>
            <button id="btn-dg-execute" type="button" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"><i class="fa-solid fa-play mr-1"></i> Executar Limpeza Selecionada</button>
          </div>
        </div>

        <div id="dg-candidates-table" class="overflow-x-auto max-h-96 overflow-y-auto scroll-slim">Clique em Escanear ou aguarde o carregamento da lista…</div>
      </div>

      <!-- Command Output & Immutable PostgreSQL Audit Log -->
      <div class="glass-card rounded-2xl p-4 space-y-2">
        <h3 class="text-sm font-bold text-foreground">Saída da Última Ação Corretiva</h3>
        <pre id="ops-action-output" class="ops-output p-3 rounded-lg bg-muted/40 border border-border text-[11px] text-status-success max-h-64 overflow-y-auto">Nenhuma ação executada nesta sessão.</pre>
      </div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <h3 class="text-sm font-bold text-foreground">Trilha Imutável de Auditoria (PostgreSQL · ops_audit_log)</h3>
        <div id="ops-audit-table" class="overflow-x-auto"></div>
      </div>
    </section>

    <!-- ================= TAB: SOC & SEGURANÇA ================= -->
    <section id="tab-security" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-shield-halved text-status-danger"></i> SOC &amp; Cibersegurança (Zero-Trust / CrowdSec / Fail2ban / PQC)</h2>
        <div class="flex flex-wrap gap-2">
          <button id="btn-reload-sec" type="button" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-semibold">Atualizar SOC Live</button>
          <a href="${coolify}/server/7p5nfb1vwriy7toqq7usgiea/sentinel" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground"><i class="fa-solid fa-shield-halved mr-1"></i> Host Sentinel</a>
          <a href="${grafana}/d/cybersecurity-threat-soc/" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-status-warning/15 hover:bg-status-warning/25 text-status-warning border border-status-warning/35 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> Abrir SOC no Grafana</a>
        </div>
      </div>
      <div id="sec-kpis" class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5"></div>

      <!-- Active Cybersecurity Controls -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-ban text-status-danger"></i> Bloqueio Ativo de IP (CrowdSec + Fail2ban SSH)</h3>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <input id="sec-ip-input" type="text" placeholder="IPv4/IPv6 ou CIDR" class="px-3 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono">
            <select id="sec-ban-duration" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
              <option value="1h">1 hora</option>
              <option value="4h" selected>4 horas</option>
              <option value="24h">24 horas</option>
              <option value="72h">72 horas</option>
              <option value="168h">7 dias</option>
            </select>
            <input id="sec-ban-reason" type="text" value="painel-360-manual" maxlength="80" class="px-3 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono">
          </div>
          <div class="flex flex-wrap gap-2 text-xs">
            <button id="btn-sec-cs-ban" type="button" class="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold">Banir CrowdSec</button>
            <button id="btn-sec-cs-unban" type="button" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold">Desbanir CrowdSec</button>
            <button id="btn-sec-f2b-ban" type="button" class="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold">Banir Fail2ban SSH</button>
            <button id="btn-sec-f2b-unban" type="button" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold">Desbanir Fail2ban SSH</button>
          </div>
          <p id="sec-live-summary" class="text-[11px] font-mono text-muted-foreground">CrowdSec / Fail2ban: aguardando consulta…</p>
        </div>

        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-lock text-clinical-500"></i> Auditoria PQC, Borda Cloudflare &amp; Integridade FIM</h3>
          <div class="flex flex-wrap gap-2 text-xs">
            <button id="btn-sec-pqc" type="button" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold">Executar audit-pqc.sh Agora</button>
            <button id="btn-sec-cf-sync" type="button" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold">Sync CIDRs Cloudflare</button>
            <button id="btn-sec-maint-30m" type="button" class="px-2.5 py-1.5 rounded-lg glass-card hover:bg-muted text-foreground">Manutenção 30m</button>
            <button id="btn-sec-maint-2h" type="button" class="px-2.5 py-1.5 rounded-lg glass-card hover:bg-muted text-foreground">Manutenção 2h</button>
            <button id="btn-sec-maint-end" type="button" class="px-2.5 py-1.5 rounded-lg glass-card hover:bg-muted text-foreground">Encerrar Manutenção</button>
            <button id="btn-sec-accept" type="button" class="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold">Aceitar Baseline (--aceitar)</button>
          </div>
          <p id="sec-maint-status" class="text-[11px] font-mono text-muted-foreground">Manutenção FIM: —</p>
        </div>
      </div>

      <pre id="sec-action-output" class="hidden ops-output p-3 rounded-lg bg-muted/40 border border-border text-[11px] text-status-success max-h-64 overflow-y-auto"></pre>

      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-2">
          <h3 class="text-sm font-bold text-foreground">Serviços &amp; Guardiões Hermes</h3>
          <div id="sec-services" class="space-y-1.5 text-xs"></div>
          <div id="sec-hermes" class="space-y-1.5 text-xs pt-2 border-t border-border"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-2 lg:col-span-2">
          <h3 class="text-sm font-bold text-foreground">Eventos SOC Detalhados (seguranca_evento)</h3>
          <div id="sec-events" class="space-y-1.5 text-xs max-h-72 overflow-y-auto scroll-slim"></div>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-2">
          <h3 class="text-sm font-bold text-foreground">CrowdSec Alertas &amp; Decisões Locais + Bloqueios DOCKER_EXT_GUARD</h3>
          <div id="sec-crowdsec-live" class="space-y-1.5 max-h-72 overflow-y-auto scroll-slim text-xs"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-2">
          <h3 class="text-sm font-bold text-foreground">Streams SOC no Loki (SSH Auth / Fail2ban / HTTP 401-5xx)</h3>
          <div id="sec-loki-logs" class="space-y-1 max-h-72 overflow-y-auto scroll-slim font-mono text-[11px]"></div>
        </div>
      </div>
    </section>

    <!-- ================= TAB: UPTIME, TEMPO & TRAEFIK ================= -->
    <section id="tab-uptime" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-wave-square text-status-success"></i> Disponibilidade (Uptime Kuma), Tracing (Tempo) &amp; Traefik Edge</h2>
        <div class="flex gap-2">
          <button id="btn-reload-uptime" type="button" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-semibold">Atualizar Kuma &amp; Tempo</button>
          <a href="${uptime}" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-emerald-500/15 text-status-success border border-emerald-500/30 text-xs font-medium">Abrir Uptime Kuma</a>
        </div>
      </div>
      <div id="uptime-kpis" class="grid grid-cols-2 md:grid-cols-4 gap-4"></div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <h3 class="text-sm font-bold text-foreground">Todos os Monitores do Uptime Kuma (SQLite ao vivo)</h3>
        <div id="uptime-kuma-table" class="overflow-x-auto max-h-[420px] overflow-y-auto scroll-slim">Carregando monitores…</div>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground">Traefik Top Routers (req/s ao vivo)</h3>
          <div id="uptime-traefik-routers" class="overflow-x-auto"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground">Grafana Tempo — Traces Recentes (OTel)</h3>
          <div id="uptime-tempo-traces" class="overflow-x-auto"></div>
        </div>
      </div>
    </section>

    <!-- ================= TAB: REDE, BORDA & PQC ================= -->
    <section id="tab-network" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-network-wired text-clinical-500"></i> Rede, Sockets TCP, Borda Cloudflare &amp; Postura PQC</h2>
        <a href="${coolify}/analytics" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground">HTTP Analytics Coolify</a>
      </div>
      <div id="net-kpis" class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5"></div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground">Taxa HTTP por Status &amp; Top Routers Traefik</h3>
          <div id="net-traefik" class="space-y-3 text-xs"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground">Túnel Cloudflare, TLS PQC &amp; Firewall DOCKER_EXT_GUARD</h3>
          <div id="net-firewall" class="space-y-2 text-xs"></div>
        </div>
      </div>
    </section>

    <!-- ================= TAB: BANCOS & STORAGE NVME ================= -->
    <section id="tab-storage" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-server text-clinical-500"></i> Bancos de Dados, RAID/NVMe IOPS &amp; Pressão de Swap</h2>
        <a href="/visoes/hermes-alerts" data-nav-tab="incidents" class="px-3 py-1.5 rounded-lg bg-clinical-500/12 hover:bg-clinical-500/20 text-clinical-600 dark:text-clinical-500 border border-clinical-500/35 text-xs font-semibold"><i class="fa-solid fa-broom mr-1"></i> Armar / Selecionar Limpeza de Disco →</a>
      </div>
      <div id="storage-kpis" class="grid grid-cols-2 md:grid-cols-4 gap-4"></div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <h3 class="text-sm font-bold text-foreground">I/O &amp; SMART por Dispositivo NVMe / RAID (md0)</h3>
        <div id="storage-disk-io" class="overflow-x-auto"></div>
      </div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <h3 class="text-sm font-bold text-foreground">Containers de Bancos, Caches &amp; Object Storage (PostgreSQL, TimescaleDB, Redis, Neo4j, MinIO, Qdrant)</h3>
        <div id="storage-dbs" class="overflow-x-auto"></div>
      </div>
    </section>

    <!-- ================= TAB: HOST & NVME ================= -->
    <section id="tab-host" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-server text-clinical-500"></i> Host &amp; Hardware (Node Exporter Full)</h2>
        <a href="${grafana}/d/rYdddlPWk/node-exporter-full" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-status-warning/15 hover:bg-status-warning/25 text-status-warning border border-status-warning/35 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> Abrir Node Exporter no Grafana</a>
      </div>
      <div id="host-stats" class="grid grid-cols-2 md:grid-cols-4 gap-4"></div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <h3 class="text-sm font-bold text-foreground">Detalhamento de Memória, Swap e Rede</h3>
        <div id="host-breakdown" class="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs"></div>
      </div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <h3 class="text-sm font-bold text-foreground"><i class="fa-solid fa-hard-drive text-status-warning mr-1.5"></i> Saúde dos Discos NVMe (SMART)</h3>
        <div id="host-nvme" class="overflow-x-auto"></div>
      </div>
    </section>

    <!-- ================= TAB: CONTAINERS ================= -->
    <section id="tab-containers" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-cubes text-clinical-500"></i> Containers Docker (cAdvisor Exporter)</h2>
        <div class="flex flex-wrap items-center gap-2">
          <input id="container-filter" type="search" placeholder="Filtrar container ou projeto…" class="px-3 py-1.5 rounded-lg bg-background border border-border text-xs text-foreground placeholder-muted-foreground focus:outline-none focus:border-clinical-500">
          <a href="${coolify}/terminal" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground"><i class="fa-solid fa-terminal mr-1"></i> Terminal Coolify</a>
          <a href="${grafana}/d/pMEd7m0Mz/cadvisor-exporter" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-status-warning/15 hover:bg-status-warning/25 text-status-warning border border-status-warning/35 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> Abrir cAdvisor no Grafana</a>
        </div>
      </div>
      <div id="containers-projects" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3"></div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground">Top 15 Containers por Memória</h3>
          <div id="containers-mem" class="space-y-2"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground">Top 15 Containers por CPU</h3>
          <div id="containers-cpu" class="space-y-2"></div>
        </div>
      </div>
    </section>

    <!-- ================= TAB: BACKUPS R2 ================= -->
    <section id="tab-backups" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-database text-status-success"></i> Backups Imutáveis — Todos os Bancos Restic (R2) &amp; Coolify S3</h2>
        <div class="flex flex-wrap gap-2 text-xs">
          <button id="btn-bkp-factory" type="button" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold">Disparar Ars Factory Restic</button>
          <button id="btn-bkp-colibri" type="button" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold">Disparar Colibri PG</button>
          <button id="btn-bkp-unlock" type="button" class="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold">Restic Unlock Seguro</button>
          <a href="${grafana}/d/backups-pqc-r2/" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-status-warning/15 hover:bg-status-warning/25 text-status-warning border border-status-warning/35 font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> Abrir Backups no Grafana</a>
        </div>
      </div>
      <pre id="backups-ops-output" class="hidden ops-output p-3 rounded-lg bg-muted/40 border border-border text-[11px] text-status-success max-h-48 overflow-y-auto"></pre>
      <div id="backups-kpis" class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5"></div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground">Todos os Dumps / Bancos Enviados (Última Execução Restic)</h3>
          <div id="backups-items" class="overflow-x-auto max-h-[480px] overflow-y-auto scroll-slim"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground">Rotinas de Backup Coolify (S3 / R2)</h3>
          <div id="backups-coolify" class="overflow-x-auto"></div>
        </div>
      </div>
    </section>

    <!-- ================= TAB: LOGS (LOKI) ================= -->
    <section id="tab-logs" class="tab-panel hidden space-y-4">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-terminal text-clinical-500"></i> Central de Logs em Tempo Real (Loki)</h2>
        <a href="${grafana}/d/docker-logs-explorer/" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-status-warning/15 hover:bg-status-warning/25 text-status-warning border border-status-warning/35 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> Abrir Loki no Grafana</a>
      </div>
      <div class="glass-card rounded-2xl p-4 flex flex-wrap items-end gap-3 text-xs">
        <label class="flex flex-col gap-1 text-muted-foreground">Fonte
          <select id="log-job" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
            <option value="all">Todas</option>
            <option value="docker">docker</option>
            <option value="backup">backup</option>
            <option value="security">security</option>
            <option value="system">system</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-muted-foreground">Severidade
          <select id="log-level" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
            <option value="all">Todas</option>
            <option value="error">Error / Fail</option>
            <option value="warn">Warn</option>
            <option value="info">Info</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-muted-foreground">Janela
          <select id="log-since" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
            <option value="15m">15 min</option>
            <option value="1h" selected>1 hora</option>
            <option value="6h">6 horas</option>
            <option value="24h">24 horas</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-muted-foreground">Limite
          <select id="log-limit" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
            <option value="50">50</option>
            <option value="100" selected>100</option>
            <option value="200">200</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-muted-foreground flex-1 min-w-[200px]">Busca literal
          <input id="log-query" type="search" maxlength="120" placeholder="ex.: postgres, timeout, 502, backup…" class="px-3 py-1.5 rounded-lg bg-background border border-border text-foreground placeholder-muted-foreground">
        </label>
        <button id="btn-fetch-logs" type="button" class="px-4 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold">Consultar</button>
      </div>
      <div class="glass-card rounded-2xl p-4 space-y-2">
        <div class="flex flex-wrap justify-between text-[11px] text-muted-foreground font-mono">
          <span id="log-selector">Seletor: —</span>
          <span id="log-count">0 linhas</span>
        </div>
        <div id="logs-list" class="space-y-1 max-h-[540px] overflow-y-auto scroll-slim font-mono text-[11px]">Clique em Consultar ou aguarde o carregamento…</div>
      </div>
    </section>

    <!-- ================= TAB: PLATAFORMAS 360 ================= -->
    <section id="tab-platforms" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-diagram-project text-clinical-500"></i> Plataformas 360 — AgroIntel, ContDigital &amp; Uptime</h2>
        <div class="flex flex-wrap gap-2">
          <a href="${grafana}/d/agrointel-platform-360/" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-status-success/15 hover:bg-status-success/25 text-status-success border border-status-success/30 text-xs font-medium">AgroIntel 360</a>
          <a href="${grafana}/d/contdigital-platform-360/" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-clinical-500/12 hover:bg-clinical-500/20 text-clinical-600 dark:text-clinical-500 border border-clinical-500/35 text-xs font-medium">ContDigital 360</a>
          <a href="${coolify}/analytics" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground">HTTP Analytics</a>
          <a href="${uptime}" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground">Uptime Kuma</a>
        </div>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground">Sondas HTTP &amp; Validade SSL (Blackbox)</h3>
          <div id="plat-probes" class="space-y-2 text-xs"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground">Frescor de Dados (Pipelines)</h3>
          <div id="plat-freshness" class="space-y-2 text-xs"></div>
        </div>
      </div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <h3 class="text-sm font-bold text-foreground">Containers Ativos por Ecossistema / Projeto Coolify</h3>
        <div id="plat-projects" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs"></div>
      </div>
    </section>

    <!-- ================= TAB: ARS FACTORY ================= -->
    <section id="tab-factory" class="tab-panel hidden space-y-5">
      <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div class="glass-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p class="text-xs text-muted-foreground font-medium">Tarefas Simuladas</p>
            <p class="text-2xl font-bold text-foreground mt-1" id="kpi-completed">--</p>
          </div>
          <div class="w-10 h-10 rounded-lg bg-emerald-500/10 text-status-success flex items-center justify-center"><i class="fa-solid fa-check-double"></i></div>
        </div>
        <div class="glass-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p class="text-xs text-muted-foreground font-medium">Tarefas na Fila</p>
            <p class="text-2xl font-bold text-clinical-500 mt-1" id="kpi-active">--</p>
          </div>
          <div class="w-10 h-10 rounded-lg bg-purple-500/10 text-clinical-500 flex items-center justify-center"><i class="fa-solid fa-gears"></i></div>
        </div>
        <div class="glass-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p class="text-xs text-muted-foreground font-medium">Builds Simulados</p>
            <p class="text-2xl font-bold text-clinical-500 mt-1" id="kpi-builds">--</p>
          </div>
          <div class="w-10 h-10 rounded-lg bg-indigo-500/10 text-clinical-500 flex items-center justify-center"><i class="fa-solid fa-robot"></i></div>
        </div>
        <div class="glass-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p class="text-xs text-muted-foreground font-medium">Memória RSS</p>
            <p class="text-2xl font-bold text-clinical-500 mt-1" id="kpi-memory">-- MB</p>
          </div>
          <div class="w-10 h-10 rounded-lg bg-cyan-500/10 text-clinical-500 flex items-center justify-center"><i class="fa-solid fa-microchip"></i></div>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div class="glass-card rounded-2xl p-5 space-y-4">
          <div class="flex justify-between items-center">
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-list-check text-clinical-500"></i> Fila de Tarefas da Fábrica</h3>
            ${demoMode ? '<button id="new-task" type="button" class="px-3 py-1 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs">Simular tarefa</button>' : ""}
          </div>
          <div id="tasks-container" class="space-y-2 max-h-96 overflow-y-auto pr-1 scroll-slim">
            <div class="text-xs text-muted-foreground py-4 text-center">Carregando tarefas…</div>
          </div>
        </div>
        <div class="glass-card rounded-2xl p-5 space-y-4">
          <div class="flex justify-between items-center">
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-box-archive text-clinical-500"></i> Histórico de Builds RPA</h3>
            ${demoMode ? '<button id="new-build" type="button" class="px-3 py-1 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs">Simular build</button>' : ""}
          </div>
          <div id="builds-container" class="space-y-2 max-h-96 overflow-y-auto pr-1 scroll-slim">
            <div class="text-xs text-muted-foreground py-4 text-center">Carregando pacotes de robôs…</div>
          </div>
        </div>
      </div>
      <p id="action-status" role="status" class="text-sm text-foreground/90"></p>
    </section>

    <!-- ================= TAB: CATÁLOGO ================= -->
    <section id="tab-catalog" class="tab-panel hidden space-y-5">
      <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-grip text-clinical-500"></i> Catálogo Completo de Monitoramento &amp; APIs</h2>
      <div class="glass-card rounded-2xl p-5 space-y-3">
        <h3 class="text-sm font-bold text-foreground">Páginas de Visões Dedicadas (/visoes/*)</h3>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          ${VIEW_DEFINITIONS.map((v) => `<a href="/visoes/${v.slug}" class="link-tile rounded-lg bg-muted/35 border border-border p-3 block"><strong class="text-foreground">${v.title}</strong><p class="text-[11px] text-muted-foreground mt-1">${v.description}</p><span class="text-[10px] font-mono text-clinical-600 dark:text-clinical-500 mt-1 inline-block">/visoes/${v.slug}</span></a>`).join("")}
        </div>
      </div>
      <div class="glass-card rounded-2xl p-5 space-y-3">
        <h3 class="text-sm font-bold text-foreground">Páginas Dedicadas por Sistema (/sistemas/*)</h3>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 text-xs">
          ${SYSTEM_DEFINITIONS.map((s) => `<a href="/sistemas/${s.slug}" class="link-tile rounded-lg bg-muted/35 border border-border p-3 block"><strong class="text-foreground">${s.name}</strong><p class="text-[11px] text-muted-foreground mt-1">${s.description}</p><span class="text-[10px] font-mono text-clinical-600 dark:text-clinical-500 mt-1 inline-block">/sistemas/${s.slug}</span></a>`).join("")}
        </div>
      </div>
      <div id="catalog-sections" class="space-y-5"></div>
    </section>
    </main>

    <footer class="glass-card rounded-2xl mt-auto px-5 py-3.5 text-center text-[11px] text-muted-foreground flex flex-wrap justify-between items-center gap-2">
      <span>Ars Factory · Painel 360° Mission Control &amp; Observability · EVEO Cloud</span>
      <span class="flex items-center gap-3">
        <a href="/metrics" target="_blank" rel="noopener noreferrer" class="hover:text-foreground">Prometheus /metrics</a>
        <a href="/health" target="_blank" rel="noopener noreferrer" class="hover:text-foreground">/health</a>
        <a href="/ready" target="_blank" rel="noopener noreferrer" class="hover:text-foreground">/ready</a>
        <a href="/api/v1/monitoring/services" target="_blank" rel="noopener noreferrer" class="hover:text-foreground">Catálogo JSON</a>
      </span>
    </footer>
    </div>
  </div>

  <script nonce="${nonce}">
    const PALETTES = ${palettesJson};
    const TAB_META = {
      overview: ['Visão 360°', 'Resumo executivo em tempo real da nuvem EVEO, containers, backups R2 e defesa SOC'],
      systems: ['Sistemas em Produção', 'Inventário unificado dos 12 projetos e stacks em operação na EVEO'],
      system: ['Detalhe do Sistema', 'Containers, logs recentes, saúde HTTP e backups dedicados do sistema'],
      incidents: ['Incidentes & Correções', 'Guardião Hermes, reinício seguro de serviços systemd e Guarda de Armazenamento Seletiva'],
      security: ['SOC & Cibersegurança', 'CrowdSec, Fail2ban SSH, auditoria PQC Enterprise, integridade e manutenção controlada'],
      uptime: ['Uptime & Rastreamento Tempo', 'Monitores Uptime Kuma e traces distribuídos OpenTelemetry / Grafana Tempo'],
      network: ['Rede, Borda & PQC', 'Cloudflared, Traefik Edge, TLS pós-quântico e regras nftables/ipset'],
      storage: ['Bancos & Storage NVMe', 'Saúde SMART NVMe, PostgreSQL/TimescaleDB, Redis e volumes persistentes'],
      host: ['Host & Hardware NVMe', 'CPU, RAM, Swap, carga do kernel, discos montados e temperaturas SMART'],
      containers: ['Containers Docker', 'Uso de CPU, memória e status dos containers em execução no servidor'],
      backups: ['Backups PQC R2', 'Snapshots Restic criptografados no Cloudflare R2 e disparos sob demanda'],
      logs: ['Central de Logs (Loki)', 'Consulta e filtragem estruturada em tempo real nos logs agregados pelo Loki'],
      platforms: ['Plataformas 360°', 'Painéis Grafana, Uptime Kuma e consoles operacionais dedicados'],
      factory: ['Ars Factory · RPA & Agentes', 'Filas de execução, builds ativos e estado do banco transacional do orquestrador'],
      catalog: ['Catálogo de Visões & APIs', 'Mapa completo das rotas /visoes/*, /sistemas/* e endpoints de observabilidade']
    };
    const statusLabels = { queued: 'Na fila', simulated: 'Simulado', cancelled: 'Cancelado' };
    const byId = (id) => document.getElementById(id);
    const hasDomLists = typeof document.querySelectorAll === 'function';
    const hasSvg = typeof document.createElementNS === 'function';

    let currentTab = 'overview';
    let currentSystemSlug = '';
    let currentRange = '1h';
    let autoEnabled = true;
    let lastOverview = null;
    let lastSeriesData = {};
    let refreshTimer = null;
    let dgState = { disk: null, config: null, activeDeploys: null, candidates: [], selected: new Set() };

    function getCurrentPalette() {
      const p = (typeof document !== 'undefined' && document.documentElement && document.documentElement.dataset && document.documentElement.dataset.palette) || 'clinical-slate';
      return PALETTES.find((x) => x.id === p) || PALETTES[0];
    }

    function isDarkMode() {
      return typeof document !== 'undefined' && document.documentElement && document.documentElement.classList
        ? document.documentElement.classList.contains('dark')
        : true;
    }

    function getSeriesColors() {
      const p = getCurrentPalette();
      return (isDarkMode() ? p.dark : p.light).series;
    }

    function setMobileMenu(open) {
      if (!hasDomLists) return;
      const sb = byId('workspace-sidebar');
      const bd = byId('sidebar-backdrop');
      const btn = byId('btn-mobile-menu');
      const side = (typeof localStorage !== 'undefined' && localStorage.getItem('ars-factory-sidebar-side')) === 'right' ? 'right' : 'left';
      if (!sb) return;
      if (open) {
        sb.classList.remove('hidden');
        sb.classList.add('flex', 'fixed', 'inset-y-0', side === 'right' ? 'right-0' : 'left-0', 'z-50', 'w-[256px]', 'max-w-[85vw]', 'shadow-2xl');
        bd?.classList.remove('hidden');
        btn?.setAttribute('aria-expanded', 'true');
      } else {
        sb.classList.add('hidden');
        sb.classList.remove('flex', 'fixed', 'inset-y-0', 'left-0', 'right-0', 'z-50', 'w-[256px]', 'max-w-[85vw]', 'shadow-2xl');
        bd?.classList.add('hidden');
        btn?.setAttribute('aria-expanded', 'false');
      }
    }

    function applySidebarSide(side) {
      if (!hasDomLists) return;
      const sb = byId('workspace-sidebar');
      const mn = byId('workspace-main');
      const sideBtn = byId('btn-sidebar-side');
      const right = side === 'right';
      if (sb) {
        sb.classList.toggle('lg:order-2', right);
        sb.classList.toggle('border-l', right);
        sb.classList.toggle('lg:order-1', !right);
        sb.classList.toggle('border-r', !right);
      }
      if (mn) {
        mn.classList.toggle('lg:order-1', right);
        mn.classList.toggle('lg:order-2', !right);
      }
      if (sideBtn) {
        sideBtn.title = right ? 'Mover barra lateral para a esquerda' : 'Mover barra lateral para a direita';
      }
    }

    function renderPaletteChrome() {
      if (!hasDomLists) return;
      const current = getCurrentPalette();
      const dark = isDarkMode();
      const cMode = dark ? current.dark : current.light;

      const dotA = byId('palette-dot-a');
      const dotB = byId('palette-dot-b');
      const ord = byId('palette-order-label');
      if (dotA) dotA.style.backgroundColor = cMode.primary;
      if (dotB) dotB.style.backgroundColor = cMode.series[2];
      if (ord) ord.textContent = String(current.order);

      const themeIcon = byId('theme-icon');
      if (themeIcon) themeIcon.className = dark ? 'fa-solid fa-sun text-xs' : 'fa-solid fa-moon text-xs';

      const list = byId('palette-options-list');
      if (!list) return;
      const nodes = PALETTES.map((p) => {
        const active = p.id === current.id;
        const m = dark ? p.dark : p.light;
        const btn = el('button', 'w-full text-left px-2.5 py-2 rounded-xl flex items-start gap-2.5 transition-colors cursor-pointer ' + (active ? 'bg-clinical-500/12 text-foreground' : 'hover:bg-muted/70 text-foreground/90'));
        btn.type = 'button';
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');

        const dots = el('span', 'inline-flex items-center shrink-0 pt-1');
        for (const [idx, clr] of [m.primary, m.secondary, m.series[2]].entries()) {
          const d = el('span', (idx === 0 ? 'w-3 h-3 shadow-2xs ' : '-ml-1 w-2.5 h-2.5 ') + 'rounded-full border border-white/60');
          d.style.backgroundColor = clr;
          dots.append(d);
        }

        const copy = el('span', 'min-w-0 flex-1');
        copy.append(
          el('span', 'block text-xs font-bold leading-snug', p.label),
          el('span', 'block text-[11px] text-muted-foreground leading-snug mt-0.5', p.description)
        );
        btn.append(dots, copy);
        if (active) btn.append(el('i', 'fa-solid fa-check text-clinical-500 text-xs shrink-0 mt-0.5'));

        btn.addEventListener('click', () => {
          document.documentElement.dataset.palette = p.id;
          try {
            localStorage.setItem('ars-factory-palette', p.id);
            localStorage.setItem('arsvita-genomics-palette', p.id);
          } catch {}
          byId('palette-popover')?.classList.add('hidden');
          byId('btn-palette-toggle')?.setAttribute('aria-expanded', 'false');
          byId('palette-chevron')?.classList.remove('rotate-180');
          renderPaletteChrome();
          redrawCachedSparklines();
        });
        return btn;
      });
      list.replaceChildren(...nodes);
    }

    function redrawCachedSparklines() {
      const series = getSeriesColors();
      const map = [
        ['cpu', series[0], '%'],
        ['ram', series[1], '%'],
        ['load', series[3], ''],
        ['net_rx', series[2], 'MB/s'],
        ['traefik_rps', series[4], 'req/s'],
        ['swap', series[5], '%']
      ];
      for (const [metric, color, defaultUnit] of map) {
        const cached = lastSeriesData[metric];
        if (cached) renderSparkline('chart-' + metric, cached.points, color, cached.unit || defaultUnit);
      }
    }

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
      if (bytes === null || bytes === undefined) return '—';
      const units = ['B', 'KB', 'MB', 'GB', 'TB'];
      let v = Number(bytes), i = 0;
      while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
      return (i === 0 ? v : v.toFixed(2)) + ' ' + units[i];
    }

    function fmtUptime(secs) {
      if (!secs) return '—';
      const d = Math.floor(secs / 86400);
      const h = Math.floor((secs % 86400) / 3600);
      const m = Math.floor((secs % 3600) / 60);
      return d > 0 ? d + 'd ' + h + 'h' : h + 'h ' + m + 'm';
    }

    function fmtEpoch(ts) {
      if (!ts) return '—';
      return new Date(ts * 1000).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    }

    function fmtDuration(secs) {
      if (secs === null || secs === undefined) return '—';
      const m = Math.floor(secs / 60), s = Math.round(secs % 60);
      return m > 0 ? m + 'm ' + s + 's' : s + 's';
    }

    function badge(ok, okText, failText) {
      const span = el('span', 'px-2 py-0.5 rounded-full text-[10px] font-semibold border ');
      span.className += ok
        ? 'bg-status-success/15 text-status-success border-status-success/30'
        : 'bg-status-danger/15 text-status-danger border-status-danger/35';
      span.textContent = ok ? okText : failText;
      return span;
    }

    function actionButton(label, cls, onClick) {
      const b = el('button', cls, label);
      b.type = 'button';
      b.addEventListener('click', onClick);
      return b;
    }

    function kpiCard(title, value, sub, accentClass) {
      const card = el('div', 'glass-card rounded-2xl p-4');
      card.append(
        el('p', 'text-[11px] text-muted-foreground font-medium', title),
        el('p', 'text-2xl font-bold mt-1 ' + (accentClass || 'text-foreground'), value),
        el('p', 'text-[11px] text-muted-foreground mt-1 font-mono', sub)
      );
      return card;
    }

    function renderSparkline(containerId, points, color, unit) {
      const host = byId(containerId);
      const valNode = byId(containerId + '-val');
      if (!host || !hasSvg) return;
      const valid = (points || []).filter((p) => p.value !== null && Number.isFinite(p.value));
      if (valid.length < 2) {
        host.textContent = 'Sem dados no intervalo';
        if (valNode) valNode.textContent = '—';
        return;
      }
      const lastVal = valid[valid.length - 1].value;
      if (valNode) valNode.textContent = lastVal + (unit ? ' ' + unit : '');

      const w = 260, h = 86, pad = 4;
      const vals = valid.map((p) => p.value);
      const min = Math.min(...vals);
      const max = Math.max(...vals);
      const span = max - min || 1;

      const coords = valid.map((p, idx) => {
        const x = pad + (idx / (valid.length - 1)) * (w - pad * 2);
        const y = h - pad - ((p.value - min) / span) * (h - pad * 2);
        return x.toFixed(1) + ',' + y.toFixed(1);
      });

      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      svg.setAttribute('class', 'w-full h-full overflow-visible');

      const area = document.createElementNS(svgNS, 'polygon');
      area.setAttribute('fill', color);
      area.setAttribute('fill-opacity', '0.14');
      area.setAttribute('points', pad + ',' + (h - pad) + ' ' + coords.join(' ') + ' ' + (w - pad) + ',' + (h - pad));

      const line = document.createElementNS(svgNS, 'polyline');
      line.setAttribute('fill', 'none');
      line.setAttribute('stroke', color);
      line.setAttribute('stroke-width', '2');
      line.setAttribute('stroke-linejoin', 'round');
      line.setAttribute('points', coords.join(' '));

      svg.append(area, line);
      host.replaceChildren(svg);
    }

    function simpleTable(headers, rows) {
      const table = el('table', 'w-full text-left border-collapse text-xs');
      const thead = el('thead');
      const htr = el('tr', 'border-b border-border text-[11px] text-muted-foreground');
      for (const h of headers) htr.append(el('th', 'py-2 px-2.5 font-semibold', h));
      thead.append(htr);

      const tbody = el('tbody', 'divide-y divide-border/70');
      if (!rows.length) {
        const tr = el('tr');
        const td = el('td', 'py-4 px-2.5 text-muted-foreground text-center', 'Sem registros no momento.');
        td.colSpan = headers.length;
        tr.append(td);
        tbody.append(tr);
      } else {
        for (const r of rows) {
          const tr = el('tr', 'hover:bg-muted/50');
          for (const cell of r) {
            const td = el('td', 'py-2 px-2.5 font-mono text-[11px] text-foreground');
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
      if (!items.length) return [el('p', 'text-xs text-muted-foreground py-3', 'Nenhum container correspondente.')];
      return items.map((item) => {
        const wrap = el('div', 'space-y-1');
        const top = el('div', 'flex justify-between items-center text-[11px] gap-2');
        top.append(
          el('span', 'text-foreground font-mono truncate', item.name + (item.project ? ' (' + item.project + ')' : '')),
          el('span', 'text-foreground/90 font-mono shrink-0', labelFmt(item))
        );
        const track = el('div', 'h-1.5 w-full rounded-full bg-muted overflow-hidden');
        const bar = el('div', 'h-full rounded-full ' + colorClass);
        const pct = maxVal > 0 ? Math.max(2, Math.min(100, (valueFn(item) / maxVal) * 100)) : 2;
        bar.style.width = pct.toFixed(1) + '%';
        track.append(bar);
        wrap.append(top, track);
        return wrap;
      });
    }

    function buildLinkTile(item) {
      const a = linkEl(item.url, 'link-tile rounded-xl bg-muted/35 border border-border p-3.5 flex flex-col justify-between gap-2');
      const top = el('div', 'flex items-center justify-between gap-2');
      top.append(
        el('strong', 'text-xs font-bold text-foreground', item.name),
        el('i', 'fa-solid fa-arrow-up-right-from-square text-[11px] text-clinical-500')
      );
      const desc = el('p', 'text-[11px] text-muted-foreground leading-snug', item.description);
      const urlLine = el('span', 'text-[10px] font-mono text-muted-foreground truncate', item.url.replace(/^https?:\\/\\//, ''));
      a.append(top, desc, urlLine);
      return a;
    }

    function confirmDangerous(message) {
      if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        return window.confirm(message);
      }
      return true;
    }

    async function postJson(path, body) {
      const res = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok && data.ok !== false, status: res.status, data };
    }

    function formatActionResult(label, res) {
      const head = '[' + new Date().toLocaleTimeString('pt-BR') + '] ' + label + ' -> HTTP ' + res.status + (res.ok ? ' (OK)' : ' (FALHA)');
      const parts = [head, res.data?.stdout, res.data?.stderr, res.data?.error].filter(Boolean);
      return parts.join('\\n');
    }

    async function runOpsAction(payload, label, outputId) {
      const out = byId(outputId || 'ops-action-output');
      if (out) {
        out.classList.remove('hidden');
        out.textContent = 'Executando ' + label + '…';
      }
      const res = await postJson('/api/v1/ops/actions', payload);
      if (out) out.textContent = formatActionResult(label, res);
      if (currentTab === 'incidents') await loadOpsLive();
      if (currentTab === 'overview' || currentTab === 'backups') await loadOverview();
      return res;
    }

    async function runSecurityAction(payload, label, outputId) {
      const out = byId(outputId || 'sec-action-output');
      if (out) {
        out.classList.remove('hidden');
        out.textContent = 'Executando ' + label + '…';
      }
      const res = await postJson('/api/v1/security/actions', payload);
      if (out) out.textContent = formatActionResult(label, res);
      await loadSecurityLive();
      return res;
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
      ovB.className = 'text-2xl font-bold mt-1 ' + (b.running ? 'text-clinical-600 dark:text-clinical-500' : b.lastSuccess ? 'text-status-success' : 'text-status-danger');
      byId('ov-backup-sub').textContent = (b.snapshots ?? '—') + ' snapshots · ' + fmtBytes(b.repoBytes);
      const rpsText = d.traefik?.rps !== null && d.traefik?.rps !== undefined ? d.traefik.rps + ' req/s' : (s.crowdsecActiveDecisions ?? '—') + ' ban(s)';
      byId('ov-sec').textContent = rpsText;
      byId('ov-sec-sub').textContent = 'CrowdSec: ' + (s.crowdsecActiveDecisions ?? '—') + ' · SSH fail: ' + (s.sshFailures10m ?? '—');

      const alerts = d.alerts || [];
      const critWarn = alerts.filter((a) => a.severity === 'critical' || a.severity === 'warn');
      const badgeEl = byId('nav-alert-badge');
      if (badgeEl) {
        badgeEl.textContent = String(critWarn.length);
        badgeEl.classList.toggle('hidden', critWarn.length === 0);
      }
      const banner = byId('ov-alerts-banner');
      if (banner) {
        banner.classList.toggle('hidden', critWarn.length === 0);
        if (critWarn.length > 0) {
          byId('ov-alerts-text').textContent = critWarn.length + ' alerta(s) ativo(s): ' + critWarn.slice(0, 3).map((x) => x.title).join(' · ');
        }
      }

      const svcRows = (d.services || []).map((svc) => {
        const row = el('div', 'flex items-center justify-between px-3 py-2 rounded-lg bg-muted/35 border border-border/80');
        row.append(el('span', 'text-foreground font-medium', svc.name));
        const right = el('div', 'flex items-center gap-2 font-mono text-[11px]');
        right.append(el('span', 'text-muted-foreground', svc.latencyMs + 'ms'), badge(svc.status === 'up', 'UP', 'DOWN'));
        row.append(right);
        return row;
      });
      byId('ov-services').replaceChildren(...svcRows);

      const tgtRows = (d.prometheusTargets || []).map((t) => {
        const row = el('div', 'flex items-center justify-between px-3 py-2 rounded-lg bg-muted/35 border border-border/80');
        row.append(el('span', 'text-foreground truncate font-mono text-[11px]', t.job), badge(t.up, 'UP', 'DOWN'));
        return row;
      });
      byId('ov-targets').replaceChildren(...(tgtRows.length ? tgtRows : [el('p', 'text-muted-foreground', 'Sem targets.')]));

      const nhNodes = [];
      for (const n of h.nvme || []) {
        const row = el('div', 'flex items-center justify-between px-3 py-1.5 rounded-lg bg-muted/35 border border-border/80');
        row.append(
          el('span', 'text-foreground font-mono text-[11px]', n.device.replace('/dev/', '')),
          el('span', 'text-muted-foreground font-mono text-[11px]', (n.temperatureC ?? '—') + '°C · uso ' + (n.percentageUsed ?? '—') + '%'),
          badge(n.smartOk !== false && (n.mediaErrors ?? 0) === 0, 'SMART OK', 'ALERTA')
        );
        nhNodes.push(row);
      }
      for (const g of s.hermesGates || []) {
        const row = el('div', 'flex items-center justify-between px-3 py-1.5 rounded-lg bg-muted/35 border border-border/80');
        row.append(el('span', 'text-foreground text-[11px]', 'Hermes gate: ' + g.unit), badge(g.ok, 'OK', 'FALHA'));
        nhNodes.push(row);
      }
      byId('ov-nvme-hermes').replaceChildren(...(nhNodes.length ? nhNodes : [el('p', 'text-muted-foreground', 'Sem telemetria SMART/Hermes.')]));

      const allLinks = [
        ...(d.catalog?.principal || []),
        ...(d.catalog?.grafanaDashboards || []),
        ...(d.catalog?.coolifyNative || [])
      ];
      byId('ov-links-grid').replaceChildren(...allLinks.map(buildLinkTile));

      const sysTile = (sys) => {
        const a = el('a', 'link-tile rounded-xl bg-muted/35 border border-border p-3.5 flex flex-col justify-between gap-2');
        a.href = '/sistemas/' + sys.slug;
        a.addEventListener('click', (e) => {
          e.preventDefault();
          openSystem(sys.slug, true);
        });
        const top = el('div', 'flex items-center justify-between gap-2');
        top.append(
          el('strong', 'text-xs font-bold text-foreground truncate', sys.name),
          el('span', 'px-1.5 py-0.5 rounded text-[10px] font-mono bg-clinical-500/12 text-clinical-600 dark:text-clinical-500 border border-clinical-500/35', sys.containers + ' cnt')
        );
        const mid = el('p', 'text-[11px] text-muted-foreground leading-snug', sys.description);
        const bot = el('div', 'flex justify-between text-[10px] font-mono text-muted-foreground pt-1 border-t border-border/70');
        bot.append(
          el('span', '', 'RAM: ' + fmtBytes(sys.memoryBytes)),
          el('span', '', 'CPU: ' + (sys.cpuPercent ?? 0) + '% · Bkp: ' + (sys.backupsCount ?? 0))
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
        kpiCard('CPU Host (' + (h.cpuCores ?? '?') + ' vCPUs)', (h.cpuPercent ?? '—') + '%', 'Load 1m/5m/15m: ' + [h.load.m1, h.load.m5, h.load.m15].join(' / '), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Memória RAM', (h.memory.usedPercent ?? '—') + '%', fmtBytes(h.memory.usedBytes) + ' de ' + fmtBytes(h.memory.totalBytes), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Swap (cryptswap_lvm)', (h.swap.usedPercent ?? '—') + '%', fmtBytes(h.swap.usedBytes) + ' de ' + fmtBytes(h.swap.totalBytes), 'text-status-warning'),
        kpiCard('Uptime do Servidor', fmtUptime(h.uptimeSeconds), 'Disco /: ' + (h.diskRoot.usedPercent ?? '—') + '% usado', 'text-status-success')
      );
      const memBox = el('div', 'space-y-1.5');
      memBox.append(
        el('p', 'text-foreground/90 font-semibold', 'Memória'),
        el('p', 'font-mono text-muted-foreground', 'Disponível: ' + fmtBytes(h.memory.availableBytes)),
        el('p', 'font-mono text-muted-foreground', 'Shared (Shmem): ' + fmtBytes(h.memory.sharedBytes)),
        el('p', 'font-mono text-muted-foreground', 'Buffers / Cache: ' + fmtBytes(h.memory.buffersBytes) + ' / ' + fmtBytes(h.memory.cachedBytes))
      );
      const diskBox = el('div', 'space-y-1.5');
      diskBox.append(
        el('p', 'text-foreground/90 font-semibold', 'Armazenamento (/)'),
        el('p', 'font-mono text-muted-foreground', 'Total: ' + fmtBytes(h.diskRoot.totalBytes)),
        el('p', 'font-mono text-muted-foreground', 'Usado: ' + fmtBytes(h.diskRoot.usedBytes)),
        el('p', 'font-mono text-muted-foreground', 'Livre: ' + fmtBytes(h.diskRoot.availableBytes))
      );
      const netBox = el('div', 'space-y-1.5');
      netBox.append(
        el('p', 'text-foreground/90 font-semibold', 'Rede Externa'),
        el('p', 'font-mono text-muted-foreground', 'RX: ' + fmtBytes(h.network.rxBytesPerSec) + '/s'),
        el('p', 'font-mono text-muted-foreground', 'TX: ' + fmtBytes(h.network.txBytesPerSec) + '/s'),
        el('p', 'font-mono text-muted-foreground', 'TCP ativos: ' + (h.network.tcpCurrEstab ?? '—'))
      );
      byId('host-breakdown').replaceChildren(memBox, diskBox, netBox);
      byId('host-nvme').replaceChildren(simpleTable(
        ['Dispositivo', 'Temp.', 'Desgaste', 'Spare', 'Erros Mídia', 'I/O Busy', 'Status'],
        (h.nvme || []).map((n) => [
          n.device,
          (n.temperatureC ?? '—') + ' °C',
          (n.percentageUsed ?? '—') + ' %',
          (n.availableSpare ?? '—') + ' %',
          n.mediaErrors ?? '—',
          n.ioUtilPercent !== null && n.ioUtilPercent !== undefined ? n.ioUtilPercent + '%' : '—',
          badge(n.smartOk !== false && (n.mediaErrors ?? 0) === 0, 'OK', 'ALERTA')
        ])
      ));
    }

    function renderContainers(d) {
      if (!d || !d.containers) return;
      const filter = (byId('container-filter')?.value || '').trim().toLowerCase();
      const projs = (d.containers.byProject || []).slice(0, 15).map((p) => {
        const c = el('div', 'rounded-xl bg-muted/35 border border-border/80 p-3');
        c.append(el('p', 'text-[11px] text-muted-foreground truncate', p.project), el('p', 'text-lg font-bold text-foreground mt-0.5', p.count));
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
      const stateColor = b.running ? 'text-clinical-600 dark:text-clinical-500' : b.lastSuccess ? 'text-status-success' : 'text-status-danger';
      byId('backups-kpis').replaceChildren(
        kpiCard('Status PQC Restic', stateText, 'Falhas: ' + (b.lastFailures ?? '—'), stateColor),
        kpiCard('Bancos Enviados', b.itemsOk ?? '—', 'Duração: ' + fmtDuration(b.lastDurationSeconds), 'text-foreground'),
        kpiCard('Snapshots R2', b.snapshots ?? '—', 'Deduplicação: ' + (b.dedupRatio ?? '—') + 'x', 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Tamanho no R2', fmtBytes(b.repoBytes), 'Bruto: ' + fmtBytes(b.repoUncompressedBytes), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Última Execução', b.lastEndTimestamp ? new Date(b.lastEndTimestamp * 1000).toLocaleDateString('pt-BR') : '—', fmtEpoch(b.lastEndTimestamp), 'text-foreground'),
        kpiCard('Último Sucesso', b.lastSuccessTimestamp ? new Date(b.lastSuccessTimestamp * 1000).toLocaleDateString('pt-BR') : '—', fmtEpoch(b.lastSuccessTimestamp), 'text-status-success')
      );
      byId('backups-items').replaceChildren(simpleTable(
        ['Banco / Dump (' + (b.topItems || []).length + ')', 'Lido', 'Novo no R2', 'Duração'],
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
        kpiCard('Decisões CrowdSec', s.crowdsecActiveDecisions ?? '—', s.crowdsecOk === false ? 'Consulta falhou' : 'IPS ativo', s.crowdsecOk === false ? 'text-status-danger' : 'text-status-success'),
        kpiCard('Falhas SSH (10m)', s.sshFailures10m ?? '—', 'Logins OK: ' + (s.sshLogins10m ?? '—'), (s.sshFailures10m ?? 0) > 20 ? 'text-status-warning' : 'text-foreground'),
        kpiCard('Logins SSH (10m)', s.sshLogins10m ?? '—', 'Apenas chave pública', 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('UID 0 Extras', s.extraUid0Accounts ?? '—', 'Esperado: 0', (s.extraUid0Accounts ?? 0) > 0 ? 'text-status-danger' : 'text-status-success'),
        kpiCard('Arquivos Vigiados', s.watchedFiles ?? '—', 'Integridade FIM', 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Uso Disco (SOC)', (s.securityDiskPercent ?? '—') + '%', 'Threshold alerta: 85%', (s.securityDiskPercent ?? 0) >= 85 ? 'text-status-danger' : 'text-status-success')
      );
      const svcNodes = (s.services || []).map((x) => {
        const r = el('div', 'flex justify-between items-center px-3 py-1.5 rounded-lg bg-muted/35 border border-border/80');
        r.append(el('span', 'text-foreground font-mono text-[11px]', x.name), badge(x.active, 'ATIVO', 'INATIVO'));
        return r;
      });
      byId('sec-services').replaceChildren(...(svcNodes.length ? svcNodes : [el('p', 'text-muted-foreground', 'Sem métricas de serviços.')]));

      const hNodes = (s.hermesGates || []).map((g) => {
        const r = el('div', 'flex justify-between items-center px-3 py-1.5 rounded-lg bg-muted/35 border border-border/80');
        r.append(el('span', 'text-foreground font-mono text-[11px]', g.unit), badge(g.ok, 'OK', 'FALHA'));
        return r;
      });
      byId('sec-hermes').replaceChildren(...(hNodes.length ? hNodes : [el('p', 'text-muted-foreground', 'Sem métricas Hermes.')]));

      const allSecEvents = [
        ...(s.summary || []).map((x) => ({ label: 'Resumo: ' + x.label, detail: x.detail || '', when: '', value: x.value })),
        ...(s.events || [])
      ];
      const evNodes = allSecEvents.slice(0, 35).map((e) => {
        const r = el('div', 'px-3 py-2 rounded-lg bg-muted/35 border border-border/80 space-y-0.5');
        const top = el('div', 'flex justify-between items-center gap-2');
        top.append(
          el('span', 'text-foreground font-semibold text-[11px]', e.label),
          el('span', 'font-mono text-muted-foreground text-[10px] shrink-0', e.when || ('val=' + (e.value ?? '1')))
        );
        r.append(top);
        if (e.detail) r.append(el('p', 'font-mono text-[10px] text-muted-foreground break-all', e.detail));
        return r;
      });
      byId('sec-events').replaceChildren(...(evNodes.length ? evNodes : [el('p', 'text-muted-foreground', 'Sem eventos recentes.')]));
    }

    function renderNetworkAndStorage(d) {
      if (!d || !d.host) return;
      const net = d.host.network || {};
      const tr = d.traefik || {};
      const sc = tr.statusRps || {};
      byId('net-kpis').replaceChildren(
        kpiCard('Throughput RX', fmtBytes(net.rxBytesPerSec) + '/s', 'Interface externa host', 'text-status-success'),
        kpiCard('Throughput TX', fmtBytes(net.txBytesPerSec) + '/s', 'Saída host EVEO', 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Traefik Edge', (tr.rps ?? '—') + ' req/s', 'Latência p95: ' + (tr.p95Ms ?? '—') + ' ms', 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('TCP Sockets InUse', net.tcpInuse ?? '—', 'CurrEstab: ' + (net.tcpCurrEstab ?? '—'), 'text-foreground'),
        kpiCard('HTTP 4xx / 5xx Edge', (sc.c4xx ?? 0) + ' / ' + (sc.c5xx ?? 0), '2xx/s: ' + (sc.c2xx ?? 0) + ' · 3xx/s: ' + (sc.c3xx ?? 0), (sc.c5xx ?? 0) > 1 ? 'text-status-danger' : 'text-status-warning'),
        kpiCard('Retransmissões TCP', net.tcpRetransPerSec ?? '—', 'ListenOverflows/s: ' + (net.listenOverflowsPerSec ?? '—'), 'text-clinical-600 dark:text-clinical-500')
      );

      byId('net-traefik').replaceChildren(simpleTable(
        ['Router Traefik', 'Taxa (req/s)'],
        (tr.topRouters || []).map((r) => [r.router, r.rps ?? '—'])
      ));

      const fwNodes = [
        el('p', 'text-foreground/90', 'Túnel Cloudflare PQC: cloudflared.service -> localhost:443 (X25519MLKEM768)'),
        el('p', 'text-foreground/90', 'SSH Admin Hardened: porta 2247/tcp · PasswordAuthentication=no · sntrup761x25519'),
        el('p', 'text-foreground/90', 'Borda Docker: chain DOCKER_EXT_GUARD (IPv4 + IPv6) + CROWDSEC_CHAIN ativa na DOCKER-USER'),
        el('p', 'text-muted-foreground font-mono text-[11px]', 'Traefik Proxy port 8080 fechada externamente (coleta apenas na rede interna coolify)')
      ];
      byId('net-firewall').replaceChildren(...fwNodes);

      const h = d.host;
      byId('storage-kpis').replaceChildren(
        kpiCard('Disco Raiz / Usado', (h.diskRoot.usedPercent ?? '—') + '%', fmtBytes(h.diskRoot.usedBytes) + ' / ' + fmtBytes(h.diskRoot.totalBytes), 'text-status-warning'),
        kpiCard('Memória Disponível', fmtBytes(h.memory.availableBytes), 'Shared: ' + fmtBytes(h.memory.sharedBytes), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Swap (cryptswap_lvm)', (h.swap.usedPercent ?? '—') + '%', fmtBytes(h.swap.usedBytes) + ' de ' + fmtBytes(h.swap.totalBytes), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Bancos Monitorados', (d.containers?.databases || []).length, 'Dumps Restic OK: ' + (d.backups?.itemsOk ?? '—'), 'text-status-success')
      );

      const nvmeByShort = new Map((h.nvme || []).map((n) => [n.device.replace('/dev/', ''), n]));
      byId('storage-disk-io').replaceChildren(simpleTable(
        ['Dispositivo', 'Reads/s', 'Writes/s', 'I/O Busy %', 'Temp.', 'Desgaste %', 'SMART'],
        (h.diskIo || []).map((io) => {
          const sm = nvmeByShort.get(io.device);
          return [
            io.device,
            io.readsPerSec ?? '—',
            io.writesPerSec ?? '—',
            (io.utilPercent ?? '—') + '%',
            sm ? (sm.temperatureC ?? '—') + ' °C' : '—',
            sm ? (sm.percentageUsed ?? '—') + ' %' : '—',
            sm ? badge(sm.smartOk !== false, 'OK', 'ALERTA') : 'RAID'
          ];
        })
      ));

      byId('storage-dbs').replaceChildren(simpleTable(
        ['Banco / Cache / Object Store', 'Sistema', 'RAM Working Set', 'CPU %'],
        (d.containers?.databases || []).map((db) => [db.name, db.systemSlug, fmtBytes(db.memoryBytes), (db.cpuPercent ?? 0) + '%'])
      ));

      const alerts = d.alerts || [];
      const aNodes = alerts.map((a) => {
        const box = el('div', 'px-3 py-2 rounded-lg border ' + (a.severity === 'critical' ? 'log-row-error border-status-danger/35' : a.severity === 'warn' ? 'log-row-warn border-status-warning/35' : 'log-row-info border-border'));
        const top = el('div', 'flex justify-between items-center gap-2');
        top.append(
          el('span', 'text-foreground font-semibold text-[11px]', a.title),
          el('span', 'font-mono text-[10px] text-muted-foreground shrink-0', '[' + a.source + ']')
        );
        box.append(top, el('p', 'font-mono text-[10px] text-muted-foreground mt-0.5 break-all', a.detail));
        return box;
      });
      byId('ops-alerts-list')?.replaceChildren(...(aNodes.length ? aNodes : [el('p', 'text-status-success text-xs', 'Nenhum alerta ativo nas fontes Prometheus/Blackbox/Dados/SOC.')]));
    }

    function renderPlatforms(d) {
      if (!d || !d.platforms) return;
      const pNodes = (d.platforms.probes || []).map((p) => {
        const r = el('div', 'flex flex-wrap justify-between items-center gap-2 px-3 py-2 rounded-lg bg-muted/35 border border-border/80');
        r.append(el('span', 'text-foreground font-mono text-[11px] truncate', p.instance));
        const right = el('div', 'flex items-center gap-2 font-mono text-[10px]');
        right.append(
          el('span', 'text-muted-foreground', 'HTTP ' + (p.httpStatus ?? '—')),
          el('span', 'text-muted-foreground', (p.latencyMs ?? '—') + 'ms'),
          el('span', 'text-muted-foreground', 'SSL ' + (p.sslDaysRemaining ?? '—') + 'd'),
          badge(p.up, 'ONLINE', 'OFFLINE')
        );
        r.append(right);
        return r;
      });
      byId('plat-probes').replaceChildren(...(pNodes.length ? pNodes : [el('p', 'text-muted-foreground', 'Sem sondas configuradas.')]));

      const fNodes = (d.platforms.dataFreshness || []).map((f) => {
        const r = el('div', 'flex justify-between items-center gap-2 px-3 py-2 rounded-lg bg-muted/35 border border-border/80');
        r.append(
          el('span', 'text-foreground font-mono text-[11px] truncate', f.name),
          el('span', 'text-muted-foreground font-mono text-[11px]', (f.ageHours ?? '—') + 'h / lim ' + (f.limitHours ?? '—') + 'h'),
          badge(!f.delayed, 'EM DIA', 'ATRASADO')
        );
        return r;
      });
      byId('plat-freshness').replaceChildren(...(fNodes.length ? fNodes : [el('p', 'text-muted-foreground', 'Sem métricas de frescor.')]));

      const prjNodes = (d.containers?.byProject || []).map((p) => {
        const c = el('div', 'rounded-xl bg-muted/35 border border-border/80 p-3');
        c.append(el('p', 'text-[11px] text-muted-foreground truncate', p.project), el('p', 'text-xl font-bold text-foreground mt-0.5', p.count));
        return c;
      });
      byId('plat-projects').replaceChildren(...prjNodes);
    }

    function renderCatalog(d) {
      if (!d || !d.catalog) return;
      const host = byId('catalog-sections');
      const section = (title, items) => {
        const wrap = el('div', 'glass-card rounded-2xl p-5 space-y-3');
        wrap.append(el('h3', 'text-sm font-bold text-foreground', title));
        const grid = el('div', 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3');
        grid.append(...items.map(buildLinkTile));
        wrap.append(grid);
        return wrap;
      };
      const stackWrap = el('div', 'glass-card rounded-2xl p-5 space-y-3');
      stackWrap.append(
        el('h3', 'text-sm font-bold text-foreground', 'Pilha Interna de Observabilidade'),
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
      card.className = 'p-3 rounded-lg bg-muted/35 border border-border/80';
      const title = document.createElement('strong');
      title.className = 'text-xs font-semibold text-foreground';
      title.textContent = job.name;
      const details = document.createElement('p');
      details.className = 'text-[11px] text-muted-foreground mt-1 font-mono';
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
        renderNetworkAndStorage(d);
        renderPlatforms(d);
        renderCatalog(d);
        const lu = byId('last-updated');
        if (lu) lu.textContent = new Date().toLocaleTimeString('pt-BR');
      } catch {
        // Keep previous UI state
      }
    }

    async function loadSeries() {
      const series = getSeriesColors();
      const defs = [
        ['cpu', series[0]],
        ['ram', series[1]],
        ['load', series[3]],
        ['net_rx', series[2]],
        ['traefik_rps', series[4]],
        ['swap', series[5]]
      ];
      await Promise.all(defs.map(async ([metric, color]) => {
        try {
          const data = await getJson('/api/v1/observability/series?metric=' + metric + '&range=' + currentRange);
          lastSeriesData[metric] = data;
          renderSparkline('chart-' + metric, data.points, color, data.unit);
        } catch {
          // ignore
        }
      }));
    }

    async function loadUptimeAndTempo() {
      if (!hasDomLists) return;
      try {
        const [kuma, tempo] = await Promise.all([
          getJson('/api/v1/observability/kuma').catch(() => ({ available: false, total: 0, up: 0, down: 0, monitors: [] })),
          getJson('/api/v1/observability/tempo').catch(() => ({ available: false, traces: [] }))
        ]);
        const tr = lastOverview?.traefik || {};
        byId('uptime-kpis').replaceChildren(
          kpiCard('Monitores Kuma UP', kuma.available ? kuma.up + ' / ' + kuma.total : 'Indisponível', 'Offline: ' + (kuma.down ?? '—'), kuma.down > 0 ? 'text-status-danger' : 'text-status-success'),
          kpiCard('Traefik Edge RPS', tr.rps ?? '—', '2xx/s: ' + (tr.statusRps?.c2xx ?? '—') + ' · 5xx/s: ' + (tr.statusRps?.c5xx ?? '—'), 'text-clinical-600 dark:text-clinical-500'),
          kpiCard('Latência p95 Edge', (tr.p95Ms ?? '—') + ' ms', 'Janela 5m Traefik', 'text-clinical-600 dark:text-clinical-500'),
          kpiCard('Grafana Tempo Traces', tempo.available ? (tempo.traces?.length ?? 0) : 'Indisponível', 'OTel Collector -> Tempo:3200', 'text-status-warning')
        );
        byId('uptime-kuma-table').replaceChildren(simpleTable(
          ['Monitor', 'Tipo', 'Alvo', 'Ping', 'Uptime 24h', 'Status', 'Mensagem'],
          (kuma.monitors || []).map((m) => [
            m.name,
            m.type,
            m.target,
            m.pingMs !== null && m.pingMs !== undefined ? m.pingMs + 'ms' : '—',
            m.uptime24h !== null && m.uptime24h !== undefined ? m.uptime24h + '%' : '—',
            badge(m.status === 'up', 'UP', m.status === 'pending' ? 'PEND' : 'DOWN'),
            m.message || 'OK'
          ])
        ));
        byId('uptime-traefik-routers').replaceChildren(simpleTable(
          ['Router Traefik', 'req/s'],
          (tr.topRouters || []).map((r) => [r.router, r.rps ?? '—'])
        ));
        byId('uptime-tempo-traces').replaceChildren(simpleTable(
          ['Trace ID', 'Serviço', 'Operação', 'Duração', 'Spans'],
          (tempo.traces || []).map((t) => [t.traceId.slice(0, 12), t.service, t.operation, (t.durationMs ?? '—') + 'ms', t.spans ?? '—'])
        ));
      } catch {
        // ignore
      }
    }

    async function loadSecurityLive() {
      if (!hasDomLists) return;
      try {
        const res = await getJson('/api/v1/security/live');
        if (!res.available || !res.live) {
          byId('sec-live-summary').textContent = 'Ops-agent indisponível: ' + (res.error || 'verifique OPS_AGENT_TOKEN');
        } else {
          const live = res.live;
          const cs = live.crowdsec || {};
          const f2b = live.fail2ban || {};
          const fw = live.firewall || {};
          byId('sec-live-summary').textContent =
            'CrowdSec decisões: ' + (cs.activeDecisionsCount ?? 0) +
            ' (bouncers: ' + (cs.bouncers?.length ?? 0) + ', chain drops: ' + (cs.chainBlockedPackets ?? 0) + ')' +
            ' | Fail2ban sshd: ' + (f2b.currentlyBanned ?? 0) + ' ban(s), falhas totais: ' + (f2b.totalFailed ?? 0) +
            ' | DOCKER_EXT_GUARD drops: ' + (fw.dockerExtGuardDrops ?? 0);

          const maint = live.maintenance || {};
          byId('sec-maint-status').textContent = maint.ate
            ? 'Manutenção ativa até ' + new Date(maint.ate * 1000).toLocaleString('pt-BR')
            : 'Modo vigilância normal (sem janela de manutenção ativa)';

          const csNodes = [];
          for (const dec of (cs.decisions || []).slice(0, 20)) {
            const row = el('div', 'flex justify-between items-center gap-2 px-3 py-1.5 rounded-lg bg-muted/35 border border-border/80');
            row.append(
              el('span', 'font-mono text-status-danger', dec.value + ' (' + dec.duration + ')'),
              el('span', 'text-muted-foreground truncate', dec.scenario || dec.origin),
              actionButton('Desbanir', 'px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px]', () => {
                runSecurityAction({ action: 'crowdsec_unban', ip: String(dec.value) }, 'Desbanir ' + dec.value);
              })
            );
            csNodes.push(row);
          }
          for (const ip of (f2b.bannedIps || [])) {
            const row = el('div', 'flex justify-between items-center gap-2 px-3 py-1.5 rounded-lg bg-muted/35 border border-status-warning/35');
            row.append(
              el('span', 'font-mono text-status-warning', 'Fail2ban SSH: ' + ip),
              actionButton('Desbanir SSH', 'px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px]', () => {
                runSecurityAction({ action: 'fail2ban_unban', ip }, 'Desbanir Fail2ban ' + ip);
              })
            );
            csNodes.push(row);
          }
          for (const al of (cs.alerts || []).slice(0, 10)) {
            const row = el('div', 'px-3 py-1.5 rounded-lg bg-muted/35 border border-border/80 text-[11px]');
            row.append(el('span', 'font-mono text-clinical-600 dark:text-clinical-500', '[' + (al.country || '?') + ' ' + (al.sourceIp || '—') + '] '), el('span', 'text-foreground/90', al.scenario || 'alert'));
            csNodes.push(row);
          }
          for (const kl of (fw.recentBlocks || []).slice(0, 8)) {
            csNodes.push(el('div', 'px-2.5 py-1 rounded bg-muted/40 border border-border/70 font-mono text-[10px] text-muted-foreground break-all', kl));
          }
          byId('sec-crowdsec-live').replaceChildren(...(csNodes.length ? csNodes : [el('p', 'text-muted-foreground', 'Nenhum banimento local ou bloqueio recente.')]));
        }

        const secLogNodes = (res.logs || []).map((entry) => {
          const row = el('div', 'px-2.5 py-1.5 rounded log-row-' + (entry.level === 'error' ? 'error' : entry.level === 'warn' ? 'warn' : 'info'));
          const meta = el('div', 'flex gap-2 text-[10px] text-muted-foreground');
          meta.append(el('span', 'text-muted-foreground', entry.ts.replace('T', ' ').slice(0, 19)), el('span', 'text-status-danger', entry.container));
          row.append(meta, el('div', 'text-foreground break-all', entry.line));
          return row;
        });
        byId('sec-loki-logs').replaceChildren(...(secLogNodes.length ? secLogNodes : [el('p', 'text-muted-foreground', 'Sem eventos SSH/HTTP de ameaça recentes no Loki.')]));
      } catch {
        // ignore
      }
    }

    async function loadOpsLive() {
      if (!hasDomLists) return;
      try {
        const res = await getJson('/api/v1/ops/live');
        const live = res.live;
        if (res.available && live) {
          const mem = live.memory || {};
          byId('ops-kpis').replaceChildren(
            kpiCard('Containers Running', live.containersRunning + ' / ' + live.containersTotal, 'Anomalias: ' + (live.anomalies?.length ?? 0), live.anomalies?.length ? 'text-status-warning' : 'text-status-success'),
            kpiCard('Systemd Failed', (live.failedServices?.length ?? 0), 'Unidades com falha', (live.failedServices?.length ?? 0) > 0 ? 'text-status-danger' : 'text-status-success'),
            kpiCard('Alertas Ativos', (lastOverview?.alerts || []).filter((x) => x.severity !== 'info').length, 'Prometheus + Blackbox + Dados', 'text-status-warning'),
            kpiCard('RAM Disponível Host', fmtBytes(mem.available), 'Swap usada: ' + fmtBytes(mem.swapUsed), 'text-clinical-600 dark:text-clinical-500'),
            kpiCard('Watchdog IPMI', String(live.watchdog || '').includes('Started/Running') ? 'ARMADO' : 'VERIFICAR', 'Reset hardware 120s', 'text-status-success'),
            kpiCard('Registros Auditoria', (res.audit?.length ?? 0), 'Tabela ops_audit_log', 'text-clinical-600 dark:text-clinical-500')
          );
          byId('ops-watchdog-info').textContent = 'IPMI Watchdog: ' + String(live.watchdog || '—').replace(/\\s+/g, ' ').slice(0, 140);

          const anomNodes = (live.anomalies || []).map((c) => {
            const box = el('div', 'flex flex-wrap justify-between items-center gap-2 px-3 py-2 rounded-lg bg-muted/35 border border-status-warning/35');
            const left = el('div', 'min-w-0 flex-1');
            left.append(el('p', 'font-mono text-foreground font-semibold truncate', c.name), el('p', 'font-mono text-[10px] text-status-warning', c.status));
            const btns = el('div', 'flex gap-1.5 shrink-0');
            btns.append(
              actionButton('Logs', 'px-2 py-1 rounded bg-muted hover:bg-muted/70 text-foreground text-[10px]', () => {
                runOpsAction({ action: 'container_logs', container: c.name, tail: 80 }, 'Logs ' + c.name);
              }),
              actionButton('Reiniciar', 'px-2 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-semibold', () => {
                const needsConfirm = /(postgres|timescale|redis|neo4j|db|minio|zljexo7)/i.test(c.name);
                if (!confirmDangerous('Confirmar reinício do container "' + c.name + '"?')) return;
                runOpsAction({ action: 'container_restart', container: c.name, ...(needsConfirm ? { confirm: 'CONFIRMAR' } : {}) }, 'Reiniciar ' + c.name);
              })
            );
            box.append(left, btns);
            return box;
          });
          byId('ops-anomalies').replaceChildren(...(anomNodes.length ? anomNodes : [el('p', 'text-status-success', 'Todos os containers essenciais em execução normal.')]));

          const failNodes = (live.failedServices || []).map((s) => el('p', 'font-mono text-status-danger text-[11px] bg-rose-500/10 px-2.5 py-1 rounded border border-rose-500/25', s));
          byId('ops-failed-services').replaceChildren(...(failNodes.length ? failNodes : [el('p', 'text-status-success text-[11px]', 'Nenhuma unidade systemd com falha reportada.')]));

          const sigNodes = (live.hermesSignatures || []).slice(0, 10).map((sg) => {
            const d = el('div', 'px-2.5 py-1.5 rounded bg-muted/35 border border-border/80 font-mono text-foreground/90 flex justify-between gap-2');
            d.append(el('span', 'truncate', sg.signature), el('span', 'text-muted-foreground shrink-0', (sg.count ?? 1) + 'x'));
            return d;
          });
          byId('ops-hermes-sigs').replaceChildren(...(sigNodes.length ? sigNodes : [el('p', 'text-muted-foreground', 'Sem assinaturas recentes.')]));
        } else {
          byId('ops-anomalies').textContent = 'Ops-agent indisponível: ' + (res.error || 'verifique OPS_AGENT_TOKEN');
        }

        byId('ops-audit-table').replaceChildren(simpleTable(
          ['Data/Hora', 'Categoria', 'Ação', 'Alvo', 'IP', 'Status', 'Duração', 'Resumo'],
          (res.audit || []).map((row) => [
            new Date(row.createdAt).toLocaleString('pt-BR'),
            row.category,
            row.action,
            row.target,
            row.actorIp,
            badge(row.ok, 'OK', 'FALHA (' + row.statusCode + ')'),
            (row.durationMs ?? 0) + 'ms',
            String(row.outputExcerpt || '').replace(/\\s+/g, ' ').slice(0, 90)
          ])
        ));
      } catch {
        // ignore
      }
    }

    function updateDgSelectionSummary() {
      let count = 0, bytes = 0;
      for (const c of dgState.candidates || []) {
        if (!c.protected && dgState.selected.has(c.id)) {
          count += 1;
          bytes += Number(c.sizeBytes || 0);
        }
      }
      const elSum = byId('dg-selected-summary');
      if (elSum) elSum.textContent = count + ' selecionado(s) · ' + fmtBytes(bytes) + ' est.';
    }

    function filteredDgCandidates() {
      const q = (byId('dg-filter')?.value || '').trim().toLowerCase();
      const cat = byId('dg-cat-filter')?.value || 'all';
      return (dgState.candidates || []).filter((c) => {
        if (cat !== 'all' && c.category !== cat) return false;
        if (q && !(c.label + ' ' + c.detail + ' ' + c.reason + ' ' + c.id).toLowerCase().includes(q)) return false;
        return true;
      });
    }

    function renderDgCandidates() {
      const host = byId('dg-candidates-table');
      if (!host) return;
      const catLabels = {
        dangling_image: 'Dangling',
        build_cache: 'Build Cache',
        old_file: 'Arquivo/Log',
        unused_image: 'Imagem s/ uso',
        exited_container: 'Container Exited'
      };
      const rows = filteredDgCandidates().map((c) => {
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = !c.protected && dgState.selected.has(c.id);
        chk.disabled = Boolean(c.protected);
        chk.addEventListener('change', () => {
          if (chk.checked) dgState.selected.add(c.id);
          else dgState.selected.delete(c.id);
          updateDgSelectionSummary();
        });
        const lblWrap = el('div', 'space-y-0.5');
        lblWrap.append(el('div', 'text-foreground font-mono text-[11px] break-all', c.label));
        if (c.detail) lblWrap.append(el('div', 'text-[10px] text-muted-foreground', c.detail));
        return [
          chk,
          el('span', 'px-1.5 py-0.5 rounded bg-muted text-[10px] text-foreground', catLabels[c.category] || c.category),
          lblWrap,
          c.reason || '—',
          el('span', 'font-mono text-clinical-600 dark:text-clinical-500', c.sizeLabel || fmtBytes(c.sizeBytes))
        ];
      });
      host.replaceChildren(simpleTable(['Sel.', 'Categoria', 'Item / Arquivo', 'Segurança / Motivo', 'Tamanho'], rows));
      updateDgSelectionSummary();
    }

    async function loadDiskGuard(preserveSelection) {
      if (!hasDomLists) return;
      try {
        const d = await getJson('/api/v1/ops/disk-guard');
        if (!d || !d.disk) return;
        dgState.disk = d.disk;
        dgState.config = d.config || {};
        dgState.activeDeploys = d.activeDeploys || { busy: false, count: 0, deploys: [] };
        dgState.candidates = d.candidates || [];
        if (!preserveSelection) {
          dgState.selected = new Set(dgState.candidates.filter((c) => c.defaultSelected && !c.protected).map((c) => c.id));
        } else {
          const validIds = new Set(dgState.candidates.map((c) => c.id));
          dgState.selected = new Set([...dgState.selected].filter((id) => validIds.has(id)));
        }
        const cfg = dgState.config;
        if (byId('dg-armed')) byId('dg-armed').checked = Boolean(cfg.armed);
        if (byId('dg-warn-pct')) byId('dg-warn-pct').value = cfg.warnPct ?? 82;
        if (byId('dg-crit-pct')) byId('dg-crit-pct').value = cfg.critPct ?? 88;
        if (byId('dg-min-free-gb')) byId('dg-min-free-gb').value = cfg.minFreeGb ?? 250;
        if (byId('dg-respect-deploys')) byId('dg-respect-deploys').checked = cfg.respectActiveDeploys !== false;
        if (byId('dg-auto-dangling')) byId('dg-auto-dangling').checked = cfg.autoIncludeDangling !== false;
        if (byId('dg-auto-cache24h')) byId('dg-auto-cache24h').checked = cfg.autoIncludeBuildCache24h !== false;
        if (byId('dg-auto-journal')) byId('dg-auto-journal').checked = cfg.autoIncludeJournal500m !== false;
        if (byId('dg-auto-gz')) byId('dg-auto-gz').checked = Boolean(cfg.autoIncludeOldGzLogs);

        const busy = dgState.activeDeploys.busy;
        const depBadge = badge(!busy, 'Deploys livres', 'Deploy ativo (' + dgState.activeDeploys.count + ')');
        const armBadge = badge(Boolean(cfg.armed), 'ARMADO (' + (cfg.warnPct ?? 82) + '%)', 'DESARMADO');
        const diskBadge = el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-background border border-border text-clinical-600 dark:text-clinical-500',
          'Disco /: ' + d.disk.usedPct + '% (' + d.disk.availGb + ' GB livres)');
        byId('dg-status-badges')?.replaceChildren(diskBadge, armBadge, depBadge);
        const pMsg = byId('dg-policy-msg');
        if (pMsg) {
          const depNames = (dgState.activeDeploys.deploys || []).map((x) => x.app + ' (' + x.status + ')').join(', ');
          pMsg.textContent = (cfg.lastMessage || 'Pronto') + (depNames ? ' · Em fila: ' + depNames : '');
        }
        renderDgCandidates();
      } catch {
        const host = byId('dg-candidates-table');
        if (host) host.textContent = 'Não foi possível carregar o inventário do Disk Guard.';
      }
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
          const meta = el('div', 'flex flex-wrap gap-2 text-[10px] text-muted-foreground');
          meta.append(
            el('span', 'text-muted-foreground', entry.ts.replace('T', ' ').slice(0, 19)),
            el('span', 'text-clinical-600 dark:text-clinical-500', '[' + entry.job + ']'),
            el('span', 'text-clinical-600 dark:text-clinical-500', entry.container),
            entry.project ? el('span', 'text-muted-foreground', entry.project) : el('span', '', '')
          );
          const msg = el('div', 'text-foreground break-all whitespace-pre-wrap mt-0.5', entry.line);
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
      byId('sys-ops-output')?.classList.add('hidden');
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
        const totalBkp = (d.backups?.length || 0) + (d.coolifyBackups?.length || 0);
        byId('sys-kpis').replaceChildren(
          kpiCard('Containers Ativos', d.summary.containersCount, 'Categoria: ' + d.system.category, 'text-clinical-600 dark:text-clinical-500'),
          kpiCard('RAM Total (Working Set)', fmtBytes(d.summary.totalMemoryBytes), 'Soma cAdvisor ao vivo', 'text-clinical-600 dark:text-clinical-500'),
          kpiCard('CPU Total', (d.summary.totalCpuPercent ?? 0) + '%', 'Taxa 2m (vCPUs)', 'text-status-warning'),
          kpiCard('Backups Associados', totalBkp, 'Restic R2 + Coolify S3', 'text-status-success')
        );
        byId('sys-containers').replaceChildren(simpleTable(
          ['Container', 'Ambiente', 'RAM', 'CPU %', 'RX/s', 'TX/s', 'Ações'],
          (d.containers || []).map((c) => {
            const act = el('div', 'flex gap-1.5');
            act.append(
              actionButton('Logs', 'px-2 py-0.5 rounded bg-muted hover:bg-muted/70 text-foreground text-[10px]', () => {
                runOpsAction({ action: 'container_logs', container: c.name, tail: 80 }, 'Logs ' + c.name, 'sys-ops-output');
              }),
              actionButton('Reiniciar', 'px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px]', () => {
                const needsConfirm = /(postgres|timescale|redis|neo4j|db|minio|zljexo7)/i.test(c.name);
                if (!confirmDangerous('Confirmar reinício de "' + c.name + '"?')) return;
                runOpsAction({ action: 'container_restart', container: c.name, ...(needsConfirm ? { confirm: 'CONFIRMAR' } : {}) }, 'Reiniciar ' + c.name, 'sys-ops-output');
              })
            );
            return [
              c.name,
              c.environment,
              fmtBytes(c.memoryBytes),
              (c.cpuPercent ?? 0) + '%',
              fmtBytes(c.rxBytesPerSec) + '/s',
              fmtBytes(c.txBytesPerSec) + '/s',
              act
            ];
          })
        ));
        const bNodes = [
          simpleTable(
            ['Dump / Banco Restic R2', 'Lido', 'Novo no R2', 'Duração'],
            (d.backups || []).map((b) => [b.item, fmtBytes(b.readBytes), fmtBytes(b.newBytes), fmtDuration(b.durationSeconds)])
          )
        ];
        if ((d.coolifyBackups || []).length) {
          bNodes.push(simpleTable(
            ['Rotina Coolify S3', 'Último Sucesso', 'Status'],
            d.coolifyBackups.map((cb) => [cb.database, fmtEpoch(cb.lastSuccessTimestamp), badge(!cb.lastFailed, 'OK', 'FALHA')])
          ));
        }
        byId('sys-backups').replaceChildren(...bNodes);

        const logNodes = (d.logs || []).map((entry) => {
          const row = el('div', 'px-2.5 py-1.5 rounded log-row-' + (entry.level === 'error' ? 'error' : entry.level === 'warn' ? 'warn' : 'info'));
          const meta = el('div', 'flex flex-wrap gap-2 text-[10px] text-muted-foreground');
          meta.append(el('span', 'text-muted-foreground', entry.ts.replace('T', ' ').slice(0, 19)), el('span', 'text-clinical-600 dark:text-clinical-500', entry.container));
          const msg = el('div', 'text-foreground break-all whitespace-pre-wrap mt-0.5', entry.line);
          row.append(meta, msg);
          return row;
        });
        byId('sys-logs').replaceChildren(...(logNodes.length ? logNodes : [el('p', 'text-muted-foreground', 'Sem logs no Loki nos últimos 7 dias para este sistema.')]));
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
      setMobileMenu(false);
      document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.tab === tab || (tab === 'system' && btn.dataset.tab === 'systems'));
      });
      document.querySelectorAll('.tab-panel').forEach((panel) => {
        panel.classList.toggle('hidden', panel.id !== 'tab-' + tab);
      });
      const meta = TAB_META[tab];
      if (meta) {
        const pt = byId('page-title');
        const ps = byId('page-subtitle');
        if (pt) pt.textContent = meta[0];
        if (ps) ps.textContent = meta[1];
      }
      if (pushPath && typeof history !== 'undefined' && history.pushState) {
        history.pushState({ tab }, '', pushPath);
      }
      if (tab === 'logs') loadLogs();
      else if (tab === 'uptime') loadUptimeAndTempo();
      else if (tab === 'security') loadSecurityLive();
      else if (tab === 'incidents') { loadOpsLive(); loadDiskGuard(false); }
    }

    async function refresh() {
      await Promise.all([loadMetrics(), loadJobs('tasks', 'type'), loadJobs('builds', 'targetPlatform')]);
      if (hasDomLists) {
        await Promise.all([loadOverview(), loadSeries()]);
        if (currentTab === 'logs') await loadLogs();
        else if (currentTab === 'uptime') await loadUptimeAndTempo();
        else if (currentTab === 'security') await loadSecurityLive();
        else if (currentTab === 'incidents') { await loadOpsLive(); await loadDiskGuard(true); }
        else if (currentTab === 'system' && currentSystemSlug) await loadSystemDetail(currentSystemSlug);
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
      renderPaletteChrome();
      try {
        applySidebarSide(localStorage.getItem('ars-factory-sidebar-side') || 'left');
      } catch {}

      byId('btn-mobile-menu')?.addEventListener('click', () => setMobileMenu(true));
      byId('btn-close-menu')?.addEventListener('click', () => setMobileMenu(false));
      byId('sidebar-backdrop')?.addEventListener('click', () => setMobileMenu(false));

      byId('btn-palette-toggle')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const pop = byId('palette-popover');
        if (!pop) return;
        const hidden = pop.classList.toggle('hidden');
        byId('btn-palette-toggle')?.setAttribute('aria-expanded', hidden ? 'false' : 'true');
        byId('palette-chevron')?.classList.toggle('rotate-180', !hidden);
      });

      document.addEventListener('pointerdown', (e) => {
        const wrap = byId('palette-picker-wrap');
        const pop = byId('palette-popover');
        if (wrap && pop && !pop.classList.contains('hidden') && !wrap.contains(e.target)) {
          pop.classList.add('hidden');
          byId('btn-palette-toggle')?.setAttribute('aria-expanded', 'false');
          byId('palette-chevron')?.classList.remove('rotate-180');
        }
      });

      byId('btn-theme-toggle')?.addEventListener('click', () => {
        const next = isDarkMode() ? 'light' : 'dark';
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(next);
        document.documentElement.style.colorScheme = next;
        try {
          localStorage.setItem('ars-factory-theme', next);
          localStorage.setItem('theme', next);
        } catch {}
        renderPaletteChrome();
        redrawCachedSparklines();
      });

      byId('btn-sidebar-side')?.addEventListener('click', () => {
        let next = 'right';
        try {
          next = localStorage.getItem('ars-factory-sidebar-side') === 'right' ? 'left' : 'right';
          localStorage.setItem('ars-factory-sidebar-side', next);
        } catch {}
        applySidebarSide(next);
      });

      byId('btn-logout')?.addEventListener('click', async () => {
        try {
          await fetch('/api/v1/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        } catch {}
        window.location.href = '/login';
      });

      document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => setTab(btn.dataset.tab, btn.dataset.path));
      });
      document.querySelectorAll('[data-nav-tab]').forEach((a) => {
        a.addEventListener('click', (e) => {
          e.preventDefault();
          setTab(a.dataset.navTab, a.getAttribute('href'));
        });
      });
      document.querySelectorAll('.ops-hermes-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const p = btn.dataset.hermesProject;
          runOpsAction({ action: 'hermes_check', project: p }, 'Guardião Hermes: ' + p);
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

      byId('btn-reload-uptime')?.addEventListener('click', loadUptimeAndTempo);
      byId('btn-reload-sec')?.addEventListener('click', loadSecurityLive);
      byId('btn-reload-ops')?.addEventListener('click', loadOpsLive);

      // Cybersecurity controls
      byId('btn-sec-cs-ban')?.addEventListener('click', () => {
        const ip = (byId('sec-ip-input')?.value || '').trim();
        const duration = byId('sec-ban-duration')?.value || '4h';
        const reason = (byId('sec-ban-reason')?.value || 'painel-360-manual').trim();
        if (!ip || !confirmDangerous('Confirmar banimento no CrowdSec do IP/CIDR "' + ip + '" por ' + duration + '?')) return;
        runSecurityAction({ action: 'crowdsec_ban', ip, duration, reason }, 'CrowdSec Ban ' + ip);
      });
      byId('btn-sec-cs-unban')?.addEventListener('click', () => {
        const ip = (byId('sec-ip-input')?.value || '').trim();
        if (!ip) return;
        runSecurityAction({ action: 'crowdsec_unban', ip }, 'CrowdSec Unban ' + ip);
      });
      byId('btn-sec-f2b-ban')?.addEventListener('click', () => {
        const ip = (byId('sec-ip-input')?.value || '').trim();
        if (!ip || !confirmDangerous('Confirmar banimento Fail2ban SSH do IP "' + ip + '"?')) return;
        runSecurityAction({ action: 'fail2ban_ban', ip }, 'Fail2ban Ban ' + ip);
      });
      byId('btn-sec-f2b-unban')?.addEventListener('click', () => {
        const ip = (byId('sec-ip-input')?.value || '').trim();
        if (!ip) return;
        runSecurityAction({ action: 'fail2ban_unban', ip }, 'Fail2ban Unban ' + ip);
      });
      byId('btn-sec-pqc')?.addEventListener('click', () => runSecurityAction({ action: 'pqc_audit' }, 'Auditoria PQC Enterprise'));
      byId('btn-sec-cf-sync')?.addEventListener('click', () => runSecurityAction({ action: 'cloudflare_sync' }, 'Sync CIDRs Cloudflare'));
      byId('btn-sec-maint-30m')?.addEventListener('click', () => runSecurityAction({ action: 'sec_maintenance', window: '30m' }, 'Manutenção 30m'));
      byId('btn-sec-maint-2h')?.addEventListener('click', () => runSecurityAction({ action: 'sec_maintenance', window: '2h' }, 'Manutenção 2h'));
      byId('btn-sec-maint-end')?.addEventListener('click', () => runSecurityAction({ action: 'sec_maintenance', window: 'fim' }, 'Encerrar Manutenção'));
      byId('btn-sec-accept')?.addEventListener('click', () => {
        if (!confirmDangerous('Aceitar a nova linha de base de arquivos/portas/containers (--aceitar)?')) return;
        runSecurityAction({ action: 'sec_accept_baseline', confirm: 'CONFIRMAR' }, 'Aceitar Baseline SOC');
      });

      // Remediation & backup controls
      byId('btn-ops-restart-svc')?.addEventListener('click', () => {
        const svc = byId('ops-service-select')?.value;
        if (!svc || !confirmDangerous('Confirmar reinício do serviço "' + svc + '.service"?')) return;
        runOpsAction({ action: 'service_restart', service: svc, confirm: 'CONFIRMAR' }, 'Reiniciar ' + svc + '.service');
      });
      byId('btn-ops-prune')?.addEventListener('click', () => {
        if (!confirmDangerous('Executar Docker Prune Seguro (imagens dangling e cache >24h, SEM volumes)?')) return;
        runOpsAction({ action: 'docker_prune_safe', confirm: 'CONFIRMAR' }, 'Docker Prune Seguro');
      });
      byId('btn-ops-journal')?.addEventListener('click', () => {
        if (!confirmDangerous('Reduzir logs antigos do journald para 500M?')) return;
        runOpsAction({ action: 'journal_vacuum', confirm: 'CONFIRMAR' }, 'Journald Vacuum 500M');
      });
      byId('btn-ops-unlock')?.addEventListener('click', () => {
        if (!confirmDangerous('Desbloquear locks órfãos do Restic (abortado se houver processo ativo)?')) return;
        runOpsAction({ action: 'restic_unlock', confirm: 'CONFIRMAR' }, 'Restic Unlock Seguro');
      });
      byId('btn-bkp-factory')?.addEventListener('click', () => runOpsAction({ action: 'backup_trigger', target: 'ars-factory-restic' }, 'Backup Ars Factory Restic', 'backups-ops-output'));
      byId('btn-bkp-colibri')?.addEventListener('click', () => runOpsAction({ action: 'backup_trigger', target: 'backup-colibri-pg' }, 'Backup Colibri PG', 'backups-ops-output'));
      byId('btn-bkp-unlock')?.addEventListener('click', () => {
        if (!confirmDangerous('Executar Restic Unlock Seguro?')) return;
        runOpsAction({ action: 'restic_unlock', confirm: 'CONFIRMAR' }, 'Restic Unlock Seguro', 'backups-ops-output');
      });

      // Armable Disk Guard & Selective Prune controls
      byId('dg-filter')?.addEventListener('input', renderDgCandidates);
      byId('dg-cat-filter')?.addEventListener('change', renderDgCandidates);
      byId('btn-dg-reload')?.addEventListener('click', () => loadDiskGuard(true));
      byId('btn-dg-sel-safe')?.addEventListener('click', () => {
        dgState.selected = new Set((dgState.candidates || []).filter((c) => c.defaultSelected && !c.protected).map((c) => c.id));
        renderDgCandidates();
      });
      byId('btn-dg-sel-all')?.addEventListener('click', () => {
        for (const c of filteredDgCandidates()) {
          if (!c.protected) dgState.selected.add(c.id);
        }
        renderDgCandidates();
      });
      byId('btn-dg-sel-none')?.addEventListener('click', () => {
        dgState.selected.clear();
        renderDgCandidates();
      });
      byId('btn-dg-save')?.addEventListener('click', async () => {
        const payload = {
          armed: Boolean(byId('dg-armed')?.checked),
          warnPct: Number(byId('dg-warn-pct')?.value || 82),
          critPct: Number(byId('dg-crit-pct')?.value || 88),
          minFreeGb: Number(byId('dg-min-free-gb')?.value || 250),
          respectActiveDeploys: Boolean(byId('dg-respect-deploys')?.checked),
          autoIncludeDangling: Boolean(byId('dg-auto-dangling')?.checked),
          autoIncludeBuildCache24h: Boolean(byId('dg-auto-cache24h')?.checked),
          autoIncludeJournal500m: Boolean(byId('dg-auto-journal')?.checked),
          autoIncludeOldGzLogs: Boolean(byId('dg-auto-gz')?.checked)
        };
        const out = byId('ops-action-output');
        if (out) { out.classList.remove('hidden'); out.textContent = 'Salvando política Disk Guard…'; }
        const res = await postJson('/api/v1/ops/disk-guard/config', payload);
        if (out) out.textContent = formatActionResult('Configurar Disk Guard', res);
        await loadDiskGuard(true);
        await loadOpsLive();
      });
      byId('btn-dg-execute')?.addEventListener('click', async () => {
        const ids = [...dgState.selected];
        if (!ids.length) {
          const out = byId('ops-action-output');
          if (out) { out.classList.remove('hidden'); out.textContent = 'Selecione pelo menos 1 item para limpar.'; }
          return;
        }
        let bytes = 0;
        for (const c of dgState.candidates || []) if (dgState.selected.has(c.id)) bytes += Number(c.sizeBytes || 0);
        if (!confirmDangerous('Confirmar limpeza seletiva de ' + ids.length + ' item(ns) (~' + fmtBytes(bytes) + ')? Volumes nunca são removidos.')) return;
        const allowDuringDeploy = Boolean(byId('dg-allow-deploy')?.checked);
        const out = byId('ops-action-output');
        if (out) { out.classList.remove('hidden'); out.textContent = 'Executando limpeza seletiva…'; }
        const res = await postJson('/api/v1/ops/disk-guard/execute', { confirm: 'CONFIRMAR', allowDuringDeploy, itemIds: ids });
        if (out) out.textContent = formatActionResult('Limpeza Seletiva (' + ids.length + ' itens)', res);
        await loadDiskGuard(false);
        await loadOpsLive();
        await loadOverview();
      });
    }

    byId('new-task')?.addEventListener('click', () => submitDemo('tasks', 'Nome da tarefa de demonstração'));
    byId('new-build')?.addEventListener('click', () => submitDemo('builds', 'Nome do build de demonstração'));
    refresh();
  </script>
</body>
</html>`;
}

