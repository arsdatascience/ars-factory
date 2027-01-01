import { config } from "./config.js";
import { SYSTEM_DEFINITIONS, VIEW_DEFINITIONS } from "./services/observability.js";
import { dashboardCss, PALETTES, renderPalettePickerMarkup, renderPrePaintScript, SIDEBAR_WATERMARK_SVG } from "./theme.js";
import { P2_CLIENT_SCRIPT, renderP2SectionHtml } from "./views/p2-panel.js";
import { renderStackGuardianSectionHtml, STACK_GUARDIAN_CLIENT_SCRIPT } from "./views/stack-guardian-panel.js";
import { GIT_TEAM_CLIENT_SCRIPT } from "./views/git-team-panel.js";
import { CONTAINER_INSPECTOR_CLIENT_SCRIPT, renderContainerInspectorModalHtml } from "./views/container-inspector-modal.js";
import { renderReportModalHtml, REPORT_MODAL_CLIENT_SCRIPT } from "./views/report-modal.js";
import { OMNI_FINOPS_CLIENT_SCRIPT, renderOmniFinopsSectionHtml } from "./views/omnichannel-finops-panel.js";
import { FASE_B_CLIENT_SCRIPT, renderFaseBSectionHtml } from "./views/fase-b-panel.js";
import { renderSaasB2bSectionHtml, SAAS_B2B_CLIENT_SCRIPT } from "./views/saas-b2b-panel.js";
import { GRAPH_EXPLORER_CLIENT_SCRIPT, renderGraphExplorerSectionHtml } from "./views/graph-explorer-panel.js";
import { P0_SLO_CLIENT_SCRIPT, renderP0SloSectionHtml } from "./views/p0-slo-panel.js";
import { P1_INTEL_CLIENT_SCRIPT, renderP1IntelSectionHtml } from "./views/p1-intel-panel.js";
import { renderLegacyAdminPanelsHtml } from "./views/legacy-admin-panels.js";
import { renderLegacyInfraPanelsHtml } from "./views/legacy-infra-panels.js";
import { renderLegacyOpsPanelsHtml } from "./views/legacy-ops-panels.js";
import { CLIENT_CORE_HELPERS_SCRIPT } from "./views/client-core-helpers.js";
import { CLIENT_OBS_SECURITY_SCRIPT } from "./views/client-obs-security.js";
import { CLIENT_GUARDS_ADMIN_SCRIPT } from "./views/client-guards-admin.js";
import { CLIENT_ROUTER_EVENTS_SCRIPT } from "./views/client-router-events.js";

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
  const systemOptionsHtml = SYSTEM_DEFINITIONS.map((s) => `<option value="${s.slug}" data-en="${s.nameEn}">${s.name}</option>`).join("");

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
  const escAttr = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Ars Factory | Painel 360° Mission Control &amp; Observability</title>
  <link rel="icon" href="/favicon.svg?v=2">
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
  ${renderPrePaintScript(nonce)}
  <style nonce="${nonce}">${dashboardCss}</style>
</head>
<body class="font-sans antialiased min-h-screen bg-background text-foreground" data-initial-tab="${initTab}" data-initial-system="${initSys}" data-demo-mode="${demoMode ? "1" : "0"}">
  <div class="min-h-screen flex flex-col lg:flex-row bg-background text-foreground">
    <a href="#main-content" data-en="Skip to main content" class="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:px-3 focus:py-2 focus:rounded-xl focus:bg-clinical-btn focus:text-white focus:text-xs focus:font-bold">Ir para o conteúdo principal</a>
    <div id="sidebar-backdrop" aria-hidden="true" class="hidden fixed inset-0 z-40 bg-black/50 backdrop-blur-xs lg:hidden"></div>

    <!-- Collapsible / Reversible 256px Navigation Sidebar (ArsvitA Genomics pattern) -->
    <aside id="workspace-sidebar" aria-label="Menu de navegação Painel 360" data-en-aria-label="360 Dashboard navigation menu" class="hidden lg:flex lg:w-[256px] lg:order-1 border-r lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto shrink-0 border-border bg-card px-3 py-4 flex-col justify-between gap-4 relative scroll-slim">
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
          <button id="btn-close-menu" type="button" aria-label="Fechar menu lateral" data-en-aria-label="Close sidebar menu" class="lg:hidden p-2 rounded-lg border border-border hover:bg-muted text-muted-foreground cursor-pointer">
            <i class="fa-solid fa-xmark text-sm"></i>
          </button>
        </div>

        <nav aria-label="Visões do Painel 360" data-en-aria-label="360 Dashboard views" class="space-y-3">
          <div class="space-y-1.5">
            <div class="px-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground" data-en="Observability">Observabilidade</div>
            <button type="button" class="tab-btn active" data-tab="overview" data-path="/visoes/visao-360"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-compass shrink-0 text-clinical-500"></i><span class="truncate" data-en="360° Overview">Visão 360°</span></span></button>
            <button type="button" class="tab-btn" data-tab="governance-360" data-path="/visoes/governanca-sistemica"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-sliders shrink-0 text-clinical-500"></i><span class="truncate" data-en="Systemic Governance 360°">Governança Sistêmica 360°</span></span></button>
        <button type="button" class="tab-btn" data-tab="slo-incidents" data-path="/visoes/slo-incidentes"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-heart-pulse shrink-0 text-rose-500"></i><span class="truncate" data-en="SLOs & Incidents">SLOs &amp; Incidentes</span></span></button>
        <button type="button" class="tab-btn" data-tab="p1-intel" data-path="/visoes/inteligencia-p1"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-brain shrink-0 text-clinical-500"></i><span class="truncate" data-en="AIOps, DORA & CNAPP">AIOps, DORA &amp; CNAPP</span></span></button>
        <button type="button" class="tab-btn" data-tab="p2-synthetics" data-path="/visoes/synthetics-servicemap"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-route shrink-0 text-clinical-500"></i><span class="truncate" data-en="Synthetics & Service Map">Synthetics &amp; Service Map</span></span></button>
        <button type="button" class="tab-btn" data-tab="omni-finops" data-path="/visoes/omnichannel-finops"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-tower-broadcast shrink-0 text-emerald-500"></i><span class="truncate" data-en="Omnichannel & FinOps">Omnichannel &amp; FinOps</span></span></button>
        <button type="button" class="tab-btn" data-tab="fase-b" data-path="/visoes/automacao-rum-status"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-wand-magic-sparkles shrink-0 text-clinical-500"></i><span class="truncate" data-en="Self-Healing & RUM">Self-Healing &amp; RUM</span></span></button>
            <button type="button" class="tab-btn" data-tab="team-ops" data-path="/visoes/operacao-equipe"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-list-check shrink-0 text-clinical-500"></i><span class="truncate" data-en="Tasks & Activity Radar">Tarefas &amp; Radar 360°</span></span></button>
            <button type="button" class="tab-btn" data-tab="users-rbac" data-path="/visoes/usuarios-acessos"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-users-gear shrink-0 text-clinical-500"></i><span class="truncate" data-en="Users & RBAC">Usuários &amp; Acessos</span></span></button>
            <button type="button" class="tab-btn" data-tab="saas-b2b" data-path="/visoes/saas-multitenant"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-building-shield shrink-0 text-emerald-500"></i><span class="truncate" data-en="SaaS & B2B Workspaces">SaaS &amp; Workspaces B2B</span></span></button>
            <button type="button" class="tab-btn" data-tab="graph-explorer" data-path="/visoes/grafo-topologia"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-diagram-project shrink-0 text-clinical-500"></i><span class="truncate" data-en="Graph & pgvector V2">Grafo &amp; pgvector V2</span></span></button>
            <button type="button" class="tab-btn" data-tab="systems" data-path="/sistemas"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-sitemap shrink-0"></i><span class="truncate" data-en="Systems (${SYSTEM_DEFINITIONS.length})">Sistemas (${SYSTEM_DEFINITIONS.length})</span></span></button>
            <button type="button" class="tab-btn" data-tab="incidents" data-path="/visoes/hermes-alerts"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-triangle-exclamation shrink-0 text-status-warning"></i><span class="truncate" data-en="Incidents & Fixes">Incidentes &amp; Correções</span></span><span id="nav-alert-badge" class="hidden px-1.5 py-0.5 rounded-full text-[10px] bg-status-danger/15 text-status-danger font-mono font-bold shrink-0">0</span></button>
            <button type="button" class="tab-btn" data-tab="security" data-path="/visoes/soc-seguranca"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-shield-halved shrink-0 text-status-danger"></i><span class="truncate" data-en="SOC & Security">SOC &amp; Segurança</span></span></button>
          </div>

          <div class="space-y-1.5">
            <div class="px-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground" data-en="Infrastructure">Infraestrutura</div>
            <button type="button" class="tab-btn" data-tab="uptime" data-path="/visoes/uptime-tracing"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-wave-square shrink-0 text-status-success"></i><span class="truncate" data-en="Uptime & Tempo">Uptime &amp; Tempo</span></span></button>
            <button type="button" class="tab-btn" data-tab="network" data-path="/visoes/network-pqc"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-network-wired shrink-0 text-clinical-500"></i><span class="truncate" data-en="Network & PQC">Rede &amp; PQC</span></span></button>
            <button type="button" class="tab-btn" data-tab="storage" data-path="/visoes/databases-storage"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-server shrink-0"></i><span class="truncate" data-en="Databases & NVMe">Bancos &amp; NVMe</span></span></button>
            <button type="button" class="tab-btn" data-tab="host" data-path="/visoes/host-nvme"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-microchip shrink-0"></i><span class="truncate" data-en="Host & NVMe">Host &amp; NVMe</span></span></button>
            <button type="button" class="tab-btn" data-tab="ssd-server" data-path="/visoes/ssd-server-1"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-hard-drive shrink-0 text-clinical-500"></i><span class="truncate">SSD Server 1</span></span></button>
            <button type="button" class="tab-btn" data-tab="memory-server" data-path="/visoes/memoria-server-1"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-memory shrink-0 text-clinical-500"></i><span class="truncate">Memoria Server 1</span></span></button>
            <button type="button" class="tab-btn" data-tab="cpu-server" data-path="/visoes/cpu-server-1"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-gauge-high shrink-0 text-clinical-500"></i><span class="truncate">CPU Server 1</span></span></button>
            <button type="button" class="tab-btn" data-tab="containers" data-path="/visoes/containers"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-cubes shrink-0"></i><span class="truncate" data-en="Containers">Containers</span></span></button>
            <button type="button" class="tab-btn" data-tab="backups" data-path="/visoes/backups-r2"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-database shrink-0"></i><span class="truncate" data-en="R2 Backups">Backups R2</span></span></button>
            <button type="button" class="tab-btn" data-tab="logs" data-path="/visoes/logs-loki"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-terminal shrink-0"></i><span class="truncate" data-en="Logs (Loki)">Logs (Loki)</span></span></button>
          </div>

          <div class="space-y-1.5">
            <div class="px-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground" data-en="Platforms">Plataformas</div>
            <button type="button" class="tab-btn" data-tab="platforms" data-path="/visoes/plataformas-360"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-diagram-project shrink-0"></i><span class="truncate" data-en="360 Platforms">Plataformas 360</span></span></button>
            <button type="button" class="tab-btn" data-tab="catalog" data-path="/visoes/catalogo"><span class="flex items-center gap-2 min-w-0"><i class="fa-solid fa-grip shrink-0"></i><span class="truncate" data-en="Catalog">Catálogo</span></span></button>
          </div>

          <div class="pt-1 space-y-1.5">
            <div class="px-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground" data-en="External Consoles">Consoles Externos</div>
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
          <span class="truncate font-semibold" data-en="EVEO Operator · PQC">Operador EVEO · PQC</span>
        </div>
        <div class="flex items-center gap-1.5">
          <button id="btn-lang-toggle" type="button" title="Mudar idioma / Switch language" aria-label="Mudar idioma para Inglês (Switch to English)" class="px-2 py-1.5 rounded-lg border border-border hover:bg-muted cursor-pointer text-foreground inline-flex items-center gap-1 font-mono text-[11px] font-bold">
            <i class="fa-solid fa-globe text-[11px] text-clinical-500"></i>
            <span id="lang-code-label">PT</span>
          </button>
          <button id="btn-theme-toggle" type="button" title="Alternar tema claro / escuro" aria-label="Alternar tema claro / escuro" data-en-title="Toggle light / dark theme" data-en-aria-label="Toggle light / dark theme" class="p-1.5 rounded-lg border border-border hover:bg-muted cursor-pointer text-foreground">
            <i id="theme-icon" class="fa-solid fa-sun text-xs"></i>
          </button>
          <button id="btn-sidebar-side" type="button" title="Mover barra lateral para a direita" aria-label="Mover barra lateral" data-en-aria-label="Move sidebar" class="p-1.5 rounded-lg border border-border hover:bg-muted cursor-pointer text-foreground">
            <i id="sidebar-side-icon" class="fa-solid fa-table-columns text-xs"></i>
          </button>
          <button id="btn-logout" type="button" class="ml-auto px-2.5 py-1.5 rounded-lg border border-border hover:bg-status-danger/10 hover:text-status-danger flex items-center gap-1 font-bold cursor-pointer text-foreground transition-colors">
            <i class="fa-solid fa-right-from-bracket text-xs"></i>
            <span data-en="Sign out">Sair</span>
          </button>
        </div>
      </div>
    </aside>

    <!-- Workspace Main Container -->
    <div id="workspace-main" class="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-5 max-w-[1440px] mx-auto w-full lg:order-2 flex flex-col">
      <header class="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-4 border-b border-border/80">
        <div class="flex items-start gap-3 min-w-0">
          <button id="btn-mobile-menu" type="button" aria-label="Abrir menu de módulos" data-en-aria-label="Open module menu" aria-expanded="false" class="lg:hidden p-2 rounded-xl border border-border bg-card hover:bg-muted shrink-0 mt-0.5 cursor-pointer">
            <i class="fa-solid fa-bars text-base"></i>
          </button>
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <h1 id="page-title" class="text-xl sm:text-2xl font-black tracking-tight text-foreground truncate">Visão 360°</h1>
              <span data-en="360° Dashboard" class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-clinical-500/12 text-clinical-600 dark:text-clinical-500 border border-clinical-500/35">Painel 360°</span>
            </div>
            <p id="page-subtitle" class="text-xs text-muted-foreground mt-0.5 line-clamp-1">EVEO Cloud · Observabilidade &amp; Cibersegurança · ${demoMode ? "Modo demonstrativo" : "Operação &amp; Controle"}</p>
          </div>
        </div>

        <div class="flex flex-wrap xl:flex-nowrap items-center gap-2 xl:shrink-0 text-xs">
          <div id="tenant-workspace-wrap" class="hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-clinical-500/35 bg-card">
            <i class="fa-solid fa-building-shield text-clinical-500 text-[11px]"></i>
            <label for="tenant-workspace-select" class="sr-only">Workspace Ativo</label>
            <select id="tenant-workspace-select" aria-label="Selecionar Workspace Multi-Tenant" class="bg-transparent text-xs font-bold text-foreground focus:outline-none cursor-pointer max-w-[190px] truncate"></select>
          </div>
          <span class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-status-success/15 text-status-success border border-status-success/30 font-bold">
            <span class="w-2 h-2 rounded-full bg-status-success animate-pulse"></span>
            <span id="readiness" role="status" data-en="Checking readiness…">Verificando prontidão…</span>
          </span>
          <span id="last-updated" class="text-[11px] text-muted-foreground hidden sm:inline font-mono">--:--:--</span>
          ${renderPalettePickerMarkup()}
          <button id="btn-toggle-auto" type="button" class="px-2.5 py-1.5 rounded-xl border border-border bg-card hover:bg-muted/70 transition text-foreground font-bold flex items-center gap-1.5 cursor-pointer">
            <i class="fa-solid fa-pause text-status-warning"></i> <span id="auto-label">Auto 30s</span>
          </button>
          <button id="btn-open-report" type="button" class="px-3 py-1.5 rounded-xl border border-clinical-500/40 bg-clinical-500/15 hover:bg-clinical-500/25 text-clinical-600 dark:text-clinical-400 font-bold flex items-center gap-1.5 transition-colors cursor-pointer">
            <i class="fa-solid fa-file-export"></i> <span data-en="Report">Gerar Relatório</span>
          </button>
          <button id="btn-refresh" type="button" class="px-3 py-1.5 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white font-bold flex items-center gap-1.5 transition-colors cursor-pointer">
            <i class="fa-solid fa-rotate"></i> <span data-en="Refresh">Atualizar</span>
          </button>
        </div>
      </header>

      <!-- Main Content -->
      <main id="main-content" class="flex-1 space-y-5">

${renderLegacyAdminPanelsHtml(systemOptionsHtml)}

${renderP0SloSectionHtml()}
${renderP1IntelSectionHtml()}
${renderP2SectionHtml()}
${renderOmniFinopsSectionHtml()}
${renderFaseBSectionHtml()}
${renderSaasB2bSectionHtml()}
${renderGraphExplorerSectionHtml(systemOptionsHtml)}
${renderContainerInspectorModalHtml()}
${renderReportModalHtml(systemOptionsHtml)}

${renderLegacyInfraPanelsHtml({ systemOptionsHtml, grafana, hermesProjects, safeServices })}

${renderLegacyOpsPanelsHtml({ systemOptionsHtml, grafana, uptime, coolify, escAttr })}
    </main>

    <footer class="glass-card rounded-2xl mt-auto px-5 py-3.5 text-center text-[11px] text-muted-foreground flex flex-wrap justify-between items-center gap-2">
      <span>Ars Factory · Painel 360° Mission Control &amp; Observability · EVEO Cloud</span>
      <span class="flex items-center gap-3">
        <a href="/metrics" target="_blank" rel="noopener noreferrer" class="hover:text-foreground">Prometheus /metrics</a>
        <a href="/health" target="_blank" rel="noopener noreferrer" class="hover:text-foreground">/health</a>
        <a href="/ready" target="_blank" rel="noopener noreferrer" class="hover:text-foreground">/ready</a>
        <a href="/api/v1/monitoring/services" target="_blank" rel="noopener noreferrer" data-en="JSON Catalog" class="hover:text-foreground">Catálogo JSON</a>
      </span>
    </footer>
    </div>
  </div>

  <script nonce="${nonce}">
    const PALETTES = ${palettesJson};
${CLIENT_CORE_HELPERS_SCRIPT}
${CLIENT_OBS_SECURITY_SCRIPT}
${CLIENT_GUARDS_ADMIN_SCRIPT}
${P0_SLO_CLIENT_SCRIPT}
${P1_INTEL_CLIENT_SCRIPT}
${P2_CLIENT_SCRIPT}
${STACK_GUARDIAN_CLIENT_SCRIPT}
${GIT_TEAM_CLIENT_SCRIPT}
${CONTAINER_INSPECTOR_CLIENT_SCRIPT}
${REPORT_MODAL_CLIENT_SCRIPT}
${OMNI_FINOPS_CLIENT_SCRIPT}
${FASE_B_CLIENT_SCRIPT}
${SAAS_B2B_CLIENT_SCRIPT}
${GRAPH_EXPLORER_CLIENT_SCRIPT}
${CLIENT_ROUTER_EVENTS_SCRIPT}
  </script>
</body>
</html>`;
}

