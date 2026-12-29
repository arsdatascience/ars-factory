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

    <!-- ================= TAB: USUÁRIOS & ACESSOS RBAC ================= -->
    <section id="tab-users-rbac" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <div>
          <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-users-gear text-clinical-500"></i> <span data-en="Team Users, RBAC Roles & System Access Scopes">Usuários da Equipe, Papéis RBAC &amp; Escopo por Sistema</span></h2>
          <p class="text-[11px] text-muted-foreground mt-0.5" data-en="Manage team members, assign RBAC roles, configure per-system access scopes, set passwords, and revoke active sessions.">Gerencie membros da equipe, atribua papéis RBAC, defina acesso por sistema, senhas individuais e revogue sessões ativas.</p>
        </div>
        <button id="btn-users-reload" type="button" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-semibold cursor-pointer"><i class="fa-solid fa-rotate mr-1"></i> Atualizar Usuários</button>
      </div>

      <div id="users-kpis" class="grid grid-cols-2 md:grid-cols-4 gap-3.5"></div>

      <div class="glass-card rounded-2xl p-4 space-y-3 border border-clinical-500/35 text-xs">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-user-plus text-clinical-500"></i> <span data-en="Register Team Member">Cadastrar Membro da Equipe</span></h3>
          <span id="users-form-status" class="font-mono text-[11px] text-muted-foreground"></span>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-6 gap-2.5">
          <input id="usr-new-name" type="text" placeholder="Nome completo…" class="px-3 py-1.5 rounded-lg bg-background border border-border text-foreground">
          <input id="usr-new-email" type="email" placeholder="email@arsdatascience.com.br" class="md:col-span-2 px-3 py-1.5 rounded-lg bg-background border border-border text-foreground">
          <input id="usr-new-title" type="text" placeholder="Cargo (ex: CEO, CTO, Dev)" value="Dev" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
          <select id="usr-new-role" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
            <option value="super_admin">super_admin (CEO/Root)</option>
            <option value="cto_ops">cto_ops (CTO/Infra)</option>
            <option value="cpo_product">cpo_product (CPO/Produto)</option>
            <option value="dev" selected>dev (Desenvolvedor)</option>
            <option value="support">support (Suporte N1/N2)</option>
            <option value="viewer">viewer (Observador)</option>
          </select>
          <select id="usr-new-scope" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
            <option value="*">* (Todos os Sistemas)</option>
            ${systemOptionsHtml}
          </select>
        </div>
        <div class="flex flex-wrap items-center gap-2.5">
          <select id="usr-new-level" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
            <option value="admin">Nível: admin</option>
            <option value="operator" selected>Nível: operator</option>
            <option value="viewer">Nível: viewer</option>
          </select>
          <input id="usr-new-password" type="password" placeholder="Senha inicial (mín. 8 caracteres, opcional)…" class="flex-1 min-w-[220px] px-3 py-1.5 rounded-lg bg-background border border-border text-foreground">
          <button id="btn-usr-create" type="button" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"><i class="fa-solid fa-user-check mr-1"></i> Cadastrar Usuário</button>
        </div>
      </div>

      <div class="glass-card rounded-2xl p-4 space-y-3 border border-clinical-500/35">
        <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-address-book text-clinical-500"></i> <span data-en="Registered Team & Access Control">Equipe Cadastrada &amp; Controle de Acessos</span></h3>
        <div id="users-table" class="overflow-x-auto"></div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3 border border-clinical-500/35">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-key text-clinical-500"></i> <span data-en="RBAC Roles & Permissions Matrix">Matriz de Papéis RBAC &amp; Permissões</span></h3>
          <div id="users-roles-table" class="overflow-x-auto"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3 border border-clinical-500/35">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-shield-halved text-clinical-500"></i> <span data-en="Active User Sessions (user_sessions)">Sessões Individuais (user_sessions)</span></h3>
          <div id="users-sessions-table" class="overflow-x-auto max-h-72 overflow-y-auto scroll-slim"></div>
        </div>
      </div>
    </section>

    <!-- ================= TAB: TAREFAS & RADAR 360° ================= -->
    <section id="tab-team-ops" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <div>
          <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-list-check text-clinical-500"></i> <span data-en="Team Tasks, SLA & Coolify / IDE / Terminal Radar">Tarefas da Equipe, SLA &amp; Radar Coolify / IDEs / Terminais</span></h2>
          <p class="text-[11px] text-muted-foreground mt-0.5" data-en="Dev & Support task control (Kanban, SLA, WIP, Systems) + real-time Coolify logins, activity_log, SSH/IDE sessions, and sudo commands.">Controle de tarefas Dev &amp; Suporte (Kanban, Fila SLA, Carga WIP, Sistemas) + monitoramento ao vivo de logins Coolify, alterações, IDEs, terminais e agentes.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <span id="tops-updated-at" class="text-[11px] font-mono text-muted-foreground">—</span>
          <button id="btn-tops-reload" type="button" data-en="Refresh Tasks & Radar" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-semibold cursor-pointer"><i class="fa-solid fa-rotate mr-1"></i> Atualizar Tudo</button>
        </div>
      </div>

      <div id="tops-kpis" class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5"></div>

      <!-- Quick Task Creation -->
      <div class="glass-card rounded-2xl p-4 space-y-3 border border-clinical-500/35 text-xs">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-plus-circle text-clinical-500"></i> <span data-en="New Task / Support Ticket">Nova Tarefa / Chamado</span></h3>
          <span id="tops-form-status" class="font-mono text-[11px] text-muted-foreground"></span>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-6 gap-2.5">
          <input id="tops-new-title" type="text" placeholder="Título da tarefa ou chamado…" class="md:col-span-2 px-3 py-1.5 rounded-lg bg-background border border-border text-foreground">
          <select id="tops-new-system" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
            <option value="coolify-core">coolify-core</option>
            ${systemOptionsHtml}
          </select>
          <select id="tops-new-type" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
            <option value="dev">Dev / Feature</option>
            <option value="support">Suporte N1/N2</option>
            <option value="bug">Bug / Incidente</option>
            <option value="infra">Infra / Segurança</option>
          </select>
          <select id="tops-new-prio" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
            <option value="P0">P0 · Crítico</option>
            <option value="P1">P1 · Alto</option>
            <option value="P2" selected>P2 · Normal</option>
            <option value="P3">P3 · Baixo</option>
          </select>
          <input id="tops-new-assignee" type="text" placeholder="Responsável (ex: Denis, Agente)" value="Denis" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
        </div>
        <div class="flex flex-wrap items-center gap-2.5">
          <input id="tops-new-desc" type="text" placeholder="Descrição curta, contexto ou link de PR/deploy (opcional)…" class="flex-1 min-w-[220px] px-3 py-1.5 rounded-lg bg-background border border-border text-foreground">
          <label class="inline-flex items-center gap-1.5 text-muted-foreground">SLA (h):
            <input id="tops-new-sla" type="number" min="1" max="720" value="24" class="w-16 px-2 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono">
          </label>
          <button id="btn-tops-create" type="button" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"><i class="fa-solid fa-plus mr-1"></i> Criar Tarefa</button>
        </div>
      </div>

      <!-- Sub-navigation & Filters -->
      <div class="glass-card rounded-2xl p-4 space-y-4 border border-clinical-500/35">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div class="flex flex-wrap gap-1.5 text-xs">
            <button type="button" class="tops-sub-btn px-3 py-1.5 rounded-lg font-semibold bg-clinical-btn text-white cursor-pointer" data-tops-sub="kanban">Kanban</button>
            <button type="button" class="tops-sub-btn px-3 py-1.5 rounded-lg font-semibold bg-muted text-foreground hover:bg-muted/80 cursor-pointer" data-tops-sub="sla">Fila SLA &amp; Suporte</button>
            <button type="button" class="tops-sub-btn px-3 py-1.5 rounded-lg font-semibold bg-muted text-foreground hover:bg-muted/80 cursor-pointer" data-tops-sub="workload">Por Responsável (WIP)</button>
            <button type="button" class="tops-sub-btn px-3 py-1.5 rounded-lg font-semibold bg-muted text-foreground hover:bg-muted/80 cursor-pointer" data-tops-sub="systems">Por Sistema</button>
            <button type="button" class="tops-sub-btn px-3 py-1.5 rounded-lg font-semibold bg-muted text-foreground hover:bg-muted/80 cursor-pointer" data-tops-sub="radar">Radar Coolify, IDEs &amp; Terminais</button>
            <button type="button" class="tops-sub-btn px-3 py-1.5 rounded-lg font-semibold bg-muted text-foreground hover:bg-muted/80 cursor-pointer" data-tops-sub="audit">Auditoria &amp; Entregas</button>
            <button type="button" class="tops-sub-btn px-3 py-1.5 rounded-lg font-semibold bg-muted text-foreground hover:bg-muted/80 cursor-pointer" data-tops-sub="git">Git &amp; Versões da Equipe</button>
          </div>
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <input id="tops-filter" type="text" placeholder="Filtrar tarefa ou responsável…" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground w-48">
            <select id="tops-sys-filter" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
              <option value="all">Todos os Sistemas</option>
              <option value="coolify-core">coolify-core</option>
              ${systemOptionsHtml}
            </select>
            <select id="tops-type-filter" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
              <option value="all">Todos os Tipos</option>
              <option value="dev">Dev</option>
              <option value="support">Suporte</option>
              <option value="bug">Bug</option>
              <option value="infra">Infra</option>
            </select>
          </div>
        </div>

        <div id="tops-view-kanban" class="tops-sub-pane"></div>
        <div id="tops-view-sla" class="tops-sub-pane hidden overflow-x-auto"></div>
        <div id="tops-view-workload" class="tops-sub-pane hidden space-y-4"></div>
        <div id="tops-view-systems" class="tops-sub-pane hidden space-y-4"></div>
        <div id="tops-view-radar" class="tops-sub-pane hidden space-y-4"></div>
        <div id="tops-view-audit" class="tops-sub-pane hidden space-y-4"></div>
        <div id="tops-view-git" class="tops-sub-pane hidden space-y-4"></div>
      </div>
    </section>

    <!-- ================= TAB: GOVERNANÇA SISTÊMICA 360° ================= -->
    <section id="tab-governance-360" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <div>
          <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-sliders text-clinical-500"></i> <span data-en="Systemic Governance 360° (CPU + Memory + Network QoS)">Governança Sistêmica 360° (CPU + Memória + Rede em Tempo Real)</span></h2>
          <p class="text-[11px] text-muted-foreground mt-0.5" data-en="Unified real-time consumption and live cgroup v2 + tc QoS controls across all ecosystems, services, and containers.">Consumo em tempo real e ajustes ao vivo de vCPU/Shares, RAM/Swap e QoS de Rede por ecossistema, serviço e container.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <div id="gov-status-badges" class="flex flex-wrap items-center gap-1.5 text-xs"></div>
          <button id="btn-gov-reload" type="button" data-en="Refresh Live" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-semibold cursor-pointer"><i class="fa-solid fa-rotate mr-1"></i> Atualizar Tempo Real</button>
        </div>
      </div>

      <div id="gov-kpis" class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5"></div>

      <div class="glass-card rounded-2xl p-4 space-y-3 border border-clinical-500/35">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-sitemap text-clinical-500"></i> <span data-en="Real-Time Footprint by Ecosystem (CPU · RAM · Swap · Network)">Consumo Consolidado por Ecossistema (CPU · RAM · Swap · Rede)</span></h3>
          <span class="text-[11px] font-mono text-muted-foreground" id="gov-updated-at">—</span>
        </div>
        <div id="gov-systems-table" class="overflow-x-auto max-h-80 overflow-y-auto scroll-slim"></div>
      </div>

      <div class="glass-card rounded-2xl p-4 space-y-4 border border-clinical-500/35">
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div class="flex flex-wrap items-center gap-2">
            <input id="gov-filter" type="text" placeholder="Filtrar container, sistema, rede ou rota…" data-en-placeholder="Filter container, system, network or route…" class="px-3 py-1.5 rounded-lg bg-background border border-border text-foreground w-64">
            <select id="gov-sys-filter" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
              <option value="all" data-en="All Ecosystems">Todos os Ecossistemas</option>
              ${systemOptionsHtml}
            </select>
            <select id="gov-mode-filter" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
              <option value="all" data-en="All Containers">Todos os Containers</option>
              <option value="cpu-high" data-en="CPU > 50%">CPU &gt; 50%</option>
              <option value="cpu-unlim" data-en="CPU Unlimited">CPU Sem Teto</option>
              <option value="mem-high" data-en="RAM > 70% of Limit">RAM &gt; 70% do Teto</option>
              <option value="mem-unlim" data-en="RAM Unlimited">RAM Sem Teto</option>
              <option value="throttled" data-en="Throttled / OOM">Com Throttle / OOM</option>
              <option value="net-active" data-en="Active Network (>10 KB/s)">Rede Ativa (&gt;10 KB/s)</option>
              <option value="net-capped" data-en="Network QoS Capped">Com Limite de Rede</option>
            </select>
          </div>
          <span id="gov-count-label" class="font-mono text-muted-foreground">0 containers</span>
        </div>

        <div id="gov-editor-slot"></div>
        <div id="gov-containers-table" class="overflow-x-auto max-h-[540px] overflow-y-auto scroll-slim" data-en="Loading unified CPU, RAM and Network telemetry…">Carregando telemetria unificada de CPU, RAM e Rede…</div>
        <pre id="gov-action-output" class="hidden ops-output p-3 rounded-lg bg-muted/40 border border-border text-[11px] text-foreground max-h-60 overflow-y-auto"></pre>
      </div>

      <!-- Shared Inline Network QoS Editor Card -->
      <div id="gov-net-editor-warehouse" class="hidden">
        <div id="gov-net-editor-card" class="rounded-xl bg-muted/45 border border-clinical-500/45 p-3.5 space-y-3 text-xs">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 id="gov-net-title" class="text-sm font-bold text-foreground font-mono">—</h4>
              <p id="gov-net-meta" class="text-[11px] text-muted-foreground">—</p>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <button id="btn-net-preset-unlim" type="button" class="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer">Ilimitado (0)</button>
              <button id="btn-net-preset-50" type="button" class="px-2 py-1 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[11px] font-semibold cursor-pointer">50 Mbps</button>
              <button id="btn-net-preset-200" type="button" class="px-2 py-1 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[11px] font-semibold cursor-pointer">200 Mbps</button>
              <button id="btn-net-preset-1000" type="button" class="px-2 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold cursor-pointer">1000 Mbps</button>
            </div>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <label class="space-y-1">
              <span class="block text-muted-foreground" data-en="Egress QoS Cap (Mbps, 0 = unlimited)">Teto Egress QoS (Mbps, 0 = ilimitado)</span>
              <input id="gov-net-tx-mbps" type="number" min="0" max="10000" step="10" value="0" class="w-full px-2.5 py-1.5 rounded bg-background border border-border text-foreground font-mono">
            </label>
            <div class="text-[11px] text-muted-foreground md:col-span-2" data-en="Applies Linux tc TBF rate shaping inside the container network namespace without restarting it.">Aplica Traffic Control (Linux tc TBF) ao vivo no namespace de rede do container, sem reiniciar o serviço.</div>
          </div>
          <div class="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border/80">
            <button id="btn-net-cancel" type="button" data-en="Close" class="px-3 py-1.5 rounded-lg bg-muted hover:bg-muted/80 text-foreground font-semibold cursor-pointer">Fechar</button>
            <button id="btn-net-apply" type="button" data-en="Apply Network QoS" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer">Aplicar QoS Ao Vivo</button>
          </div>
        </div>
      </div>
    </section>

    <!-- ================= TAB: SLOS, ERROR BUDGETS & INCIDENTS (P0) ================= -->
    <section id="tab-slo-incidents" class="tab-panel hidden space-y-5">
      <div class="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-heart-pulse text-rose-500"></i> <span data-en="SLOs, Error Budgets & Incident Lifecycle (MTTA / MTTR)">SLOs, Error Budgets &amp; Gestão de Incidentes (MTTA / MTTR)</span></h2>
          <p class="text-xs text-muted-foreground mt-0.5" data-en="Service Level Objectives with burn-rate tracking, stateful incident machine, On-Call rotation, and standard Runbooks.">Objetivos de nível de serviço com burn-rate, máquina de estados auditável de incidentes, escala On-Call e Runbooks.</p>
        </div>
        <div class="flex items-center gap-2">
          <button id="btn-p0-eval-slos" type="button" class="px-3.5 py-1.5 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"><i class="fa-solid fa-calculator"></i> <span data-en="Evaluate SLOs Now">Avaliar SLOs Agora</span></button>
          <button id="btn-p0-reload" type="button" class="px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"><i class="fa-solid fa-rotate"></i> <span data-en="Refresh">Atualizar</span></button>
        </div>
      </div>
      <div id="p0-kpis" class="grid grid-cols-2 md:grid-cols-5 gap-3.5"></div>
      <div class="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3 xl:col-span-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-bullseye text-clinical-500"></i> <span data-en="Service Level Objectives (SLOs) & Error Budgets">Objetivos de Nível de Serviço (SLOs) &amp; Error Budgets</span></h3>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs bg-muted/25 p-2.5 rounded-xl border border-border/70">
            <input id="p0-slo-sys" type="text" placeholder="system slug (ex: ars-factory)" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono">
            <input id="p0-slo-name" type="text" placeholder="Nome do SLO (ex: Latência API)" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
            <input id="p0-slo-target" type="number" step="0.01" min="50" max="100" value="99.9" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono">
            <button id="btn-p0-add-slo" type="button" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer" data-en="Add SLO">+ Criar SLO</button>
          </div>
          <div id="p0-slos-table" class="overflow-x-auto max-h-96 overflow-y-auto"></div>
        </div>
        <div class="space-y-4">
          <div class="glass-card rounded-2xl p-4 space-y-2">
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-headset text-amber-500"></i> <span data-en="On-Call Rotation">Escala On-Call</span></h3>
            <div id="p0-oncall-list" class="space-y-1.5 text-xs"></div>
          </div>
          <div class="glass-card rounded-2xl p-4 space-y-2">
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-book-medical text-clinical-500"></i> <span data-en="Standard Runbooks">Runbooks Padrão</span></h3>
            <div id="p0-runbooks-list" class="space-y-1.5 text-xs max-h-60 overflow-y-auto"></div>
          </div>
        </div>
      </div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-fire-extinguisher text-rose-500"></i> <span data-en="Incident Lifecycle & Timeline (MTTA / MTTR)">Ciclo de Vida de Incidentes &amp; Timeline (MTTA / MTTR)</span></h3>
          <p id="p0-inc-feedback" class="text-xs font-mono text-muted-foreground"></p>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs bg-muted/25 p-2.5 rounded-xl border border-border/70">
          <input id="p0-inc-title" type="text" placeholder="Título do incidente" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground sm:col-span-2">
          <input id="p0-inc-sys" type="text" placeholder="system slug (ex: insight-clinico)" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono">
          <select id="p0-inc-sev" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono">
            <option value="sev1">SEV1 (Crítico)</option>
            <option value="sev2">SEV2 (Alto)</option>
            <option value="sev3" selected>SEV3 (Médio)</option>
            <option value="sev4">SEV4 (Baixo)</option>
          </select>
          <button id="btn-p0-open-inc" type="button" class="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer" data-en="Open Incident">+ Abrir Incidente</button>
        </div>
        <div id="p0-incidents-list" class="space-y-2 max-h-[28rem] overflow-y-auto"></div>
      </div>
    </section>

    <!-- ================= TAB: P1 AIOPS RCA, DORA & CNAPP ================= -->
    <section id="tab-p1-intel" class="tab-panel hidden space-y-5">
      <div class="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-brain text-clinical-500"></i> <span data-en="AIOps Causal RCA, DORA Metrics & CNAPP Posture">AIOps Correlação Causal, Métricas DORA &amp; Postura CNAPP</span></h2>
          <p class="text-xs text-muted-foreground mt-0.5" data-en="Automated root-cause correlation, engineering delivery scorecard (DORA), and Docker CIS Benchmark posture.">Análise causal automática de incidentes, scorecard de engenharia DORA e conformidade Docker CIS Benchmark.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button id="btn-p1-rca" type="button" class="px-3.5 py-1.5 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"><i class="fa-solid fa-diagram-project"></i> <span data-en="Run Causal RCA">Executar RCA Causal</span></button>
          <button id="btn-p1-cnapp" type="button" class="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"><i class="fa-solid fa-shield-virus"></i> <span data-en="Scan CIS Posture">Escanear Postura CIS</span></button>
          <button id="btn-p1-reload" type="button" class="px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"><i class="fa-solid fa-rotate"></i> <span data-en="Refresh">Atualizar</span></button>
        </div>
      </div>
      <div id="p1-kpis" class="grid grid-cols-2 md:grid-cols-5 gap-3.5"></div>
      <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-chart-line text-emerald-500"></i> <span data-en="DORA Scorecard by System (30d)">Scorecard DORA por Sistema (30d)</span></h3>
          <div id="p1-dora-table" class="overflow-x-auto max-h-80 overflow-y-auto"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-wand-magic-sparkles text-clinical-500"></i> <span data-en="AIOps Causal Root-Cause Analyses">Análises Causais AIOps (RCA)</span></h3>
          <div id="p1-rca-list" class="space-y-2 max-h-80 overflow-y-auto"></div>
        </div>
      </div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-cubes-stacked text-amber-500"></i> <span data-en="CNAPP · Docker CIS Benchmark Findings">CNAPP · Achados Docker CIS Benchmark</span></h3>
          <p id="p1-cnapp-meta" class="text-[11px] font-mono text-muted-foreground">—</p>
        </div>
        <div id="p1-cnapp-table" class="overflow-x-auto max-h-96 overflow-y-auto"></div>
      </div>
    </section>
${renderP2SectionHtml()}
${renderOmniFinopsSectionHtml()}
${renderFaseBSectionHtml()}
${renderContainerInspectorModalHtml()}
${renderReportModalHtml(systemOptionsHtml)}

    <!-- ================= TAB: OVERVIEW 360 ================= -->
    <section id="tab-overview" class="tab-panel space-y-5">
      <!-- 6 Executive KPIs -->
      <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <div class="glass-card rounded-2xl p-4">
          <p class="text-[11px] text-muted-foreground font-medium flex items-center justify-between"><span data-en="Host CPU">CPU Host</span> <i class="fa-solid fa-microchip text-clinical-500"></i></p>
          <p id="ov-cpu" class="text-2xl font-bold text-foreground mt-1">--%</p>
          <p id="ov-cpu-sub" class="text-[11px] text-muted-foreground mt-1 font-mono">Load --</p>
        </div>
        <div class="glass-card rounded-2xl p-4">
          <p class="text-[11px] text-muted-foreground font-medium flex items-center justify-between"><span data-en="RAM Used">RAM Usada</span> <i class="fa-solid fa-memory text-clinical-500"></i></p>
          <p id="ov-ram" class="text-2xl font-bold text-foreground mt-1">--%</p>
          <p id="ov-ram-sub" class="text-[11px] text-muted-foreground mt-1 font-mono">-- / -- GB</p>
        </div>
        <div class="glass-card rounded-2xl p-4">
          <p class="text-[11px] text-muted-foreground font-medium flex items-center justify-between"><span data-en="Root Disk /">Disco Raiz /</span> <i class="fa-solid fa-hard-drive text-status-warning"></i></p>
          <p id="ov-disk" class="text-2xl font-bold text-foreground mt-1">--%</p>
          <p id="ov-disk-sub" class="text-[11px] text-muted-foreground mt-1 font-mono" data-en="-- free">-- livre</p>
        </div>
        <div class="glass-card rounded-2xl p-4">
          <p class="text-[11px] text-muted-foreground font-medium flex items-center justify-between"><span>Containers</span> <i class="fa-solid fa-cubes text-clinical-500"></i></p>
          <p id="ov-containers" class="text-2xl font-bold text-foreground mt-1">--</p>
          <p id="ov-uptime" class="text-[11px] text-muted-foreground mt-1 font-mono">Uptime --</p>
        </div>
        <div class="glass-card rounded-2xl p-4">
          <p class="text-[11px] text-muted-foreground font-medium flex items-center justify-between"><span>Backup PQC R2</span> <i class="fa-solid fa-cloud-arrow-up text-status-success"></i></p>
          <p id="ov-backup" class="text-2xl font-bold text-status-success mt-1">--</p>
          <p id="ov-backup-sub" class="text-[11px] text-muted-foreground mt-1 font-mono">-- snapshots</p>
        </div>
        <div class="glass-card rounded-2xl p-4">
          <p class="text-[11px] text-muted-foreground font-medium flex items-center justify-between"><span>Edge &amp; SOC</span> <i class="fa-solid fa-shield-halved text-status-danger"></i></p>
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
        <a href="/visoes/hermes-alerts" data-nav-tab="incidents" data-en="Open Incidents & Fixes →" class="px-3 py-1 rounded-lg bg-status-warning/20 hover:bg-status-warning/30 text-status-warning font-semibold">Abrir Incidentes &amp; Correções →</a>
      </div>

      <!-- Time Series Charts Row -->
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-wave-square text-clinical-500"></i> <span data-en="Real-Time Trends (Prometheus + Traefik Edge)">Tendências em Tempo Real (Prometheus + Traefik Edge)</span></h2>
          <div class="flex items-center gap-1.5">
            <button type="button" class="range-btn active" data-range="1h">1h</button>
            <button type="button" class="range-btn" data-range="6h">6h</button>
            <button type="button" class="range-btn" data-range="24h">24h</button>
          </div>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3">
          <div class="rounded-lg bg-muted/35 border border-border/80 p-3">
            <div class="flex justify-between text-[11px] mb-1"><span class="text-muted-foreground" data-en="Host CPU (%)">CPU Host (%)</span><span id="chart-cpu-val" class="text-clinical-600 dark:text-clinical-500 font-mono">--</span></div>
            <div id="chart-cpu" class="h-24"></div>
          </div>
          <div class="rounded-lg bg-muted/35 border border-border/80 p-3">
            <div class="flex justify-between text-[11px] mb-1"><span class="text-muted-foreground" data-en="RAM Memory (%)">Memória RAM (%)</span><span id="chart-ram-val" class="text-clinical-600 dark:text-clinical-500 font-mono">--</span></div>
            <div id="chart-ram" class="h-24"></div>
          </div>
          <div class="rounded-lg bg-muted/35 border border-border/80 p-3">
            <div class="flex justify-between text-[11px] mb-1"><span class="text-muted-foreground">Load Average (1m)</span><span id="chart-load-val" class="text-status-warning font-mono">--</span></div>
            <div id="chart-load" class="h-24"></div>
          </div>
          <div class="rounded-lg bg-muted/35 border border-border/80 p-3">
            <div class="flex justify-between text-[11px] mb-1"><span class="text-muted-foreground" data-en="Network RX (MB/s)">Rede RX (MB/s)</span><span id="chart-net_rx-val" class="text-status-success font-mono">--</span></div>
            <div id="chart-net_rx" class="h-24"></div>
          </div>
          <div class="rounded-lg bg-muted/35 border border-border/80 p-3">
            <div class="flex justify-between text-[11px] mb-1"><span class="text-muted-foreground">Traefik Edge (req/s)</span><span id="chart-traefik_rps-val" class="text-clinical-600 dark:text-clinical-500 font-mono">--</span></div>
            <div id="chart-traefik_rps" class="h-24"></div>
          </div>
          <div class="rounded-lg bg-muted/35 border border-border/80 p-3">
            <div class="flex justify-between text-[11px] mb-1"><span class="text-muted-foreground" data-en="Swap Used (%)">Swap Usada (%)</span><span id="chart-swap-val" class="text-clinical-600 dark:text-clinical-500 font-mono">--</span></div>
            <div id="chart-swap" class="h-24"></div>
          </div>
        </div>
      </div>

      <!-- Stack Health + Hermes + Targets + NVMe -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-plug-circle-check text-status-success"></i> <span data-en="Observability Backends">Backends de Observabilidade</span></h3>
            <span id="ov-services-count" class="text-[10px] font-mono text-muted-foreground"></span>
          </div>
          <div id="ov-services" class="space-y-2 max-h-[222px] overflow-y-auto pr-1 scroll-slim text-xs text-muted-foreground" data-en="Loading…">Carregando…</div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-bullseye text-clinical-500"></i> <span data-en="Prometheus Targets">Alvos Prometheus</span></h3>
            <span id="ov-targets-count" class="text-[10px] font-mono text-muted-foreground"></span>
          </div>
          <div id="ov-targets" class="space-y-2 max-h-[222px] overflow-y-auto pr-1 scroll-slim text-xs text-muted-foreground" data-en="Loading…">Carregando…</div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-hard-drive text-status-warning"></i> <span data-en="NVMe SMART & Hermes Guardians">NVMe SMART &amp; Guardiões Hermes</span></h3>
            <span id="ov-nh-count" class="text-[10px] font-mono text-muted-foreground"></span>
          </div>
          <div id="ov-nvme-hermes" class="space-y-2 max-h-[222px] overflow-y-auto pr-1 scroll-slim text-xs text-muted-foreground" data-en="Loading…">Carregando…</div>
        </div>
      </div>

      <!-- Systems Overview Strip -->
      <div class="glass-card rounded-2xl p-5 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-sitemap text-clinical-500"></i> <span data-en="Server Systems & Ecosystems (Click for dedicated page)">Sistemas &amp; Ecossistemas do Servidor (Clique para abrir página dedicada)</span></h2>
          <a href="/sistemas" data-nav-tab="systems" data-en="View all (${SYSTEM_DEFINITIONS.length}) →" class="text-xs text-clinical-600 dark:text-clinical-500 hover:text-clinical-500">Ver todos (${SYSTEM_DEFINITIONS.length}) →</a>
        </div>
        <div id="ov-systems-grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3"></div>
      </div>

      <!-- Quick Access Grid -->
      <div class="glass-card rounded-2xl p-5 space-y-4">
        <div>
          <h2 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-layer-group text-clinical-500"></i> <span data-en="Direct Access — All Grafana, Uptime Kuma & Coolify Panels">Acesso Direto — Todos os Painéis Grafana, Uptime Kuma &amp; Coolify</span></h2>
          <p class="text-[11px] text-muted-foreground mt-0.5" data-en="Panels embed live telemetry via Prometheus, Loki, Tempo, Uptime Kuma, and Ars Ops Agent.">Os painéis embutem telemetria ao vivo via Prometheus, Loki, Tempo, Uptime Kuma e Ars Ops Agent.</p>
        </div>
        <div id="ov-links-grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3"></div>
      </div>
    </section>

    <!-- ================= TAB: SYSTEMS DIRECTORY ================= -->
    <section id="tab-systems" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <div>
          <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-sitemap text-clinical-500"></i> <span data-en="All EVEO Server Systems & Ecosystems">Todos os Sistemas &amp; Ecossistemas do Servidor EVEO</span></h2>
          <p class="text-xs text-muted-foreground mt-0.5" data-en="Each system includes a dedicated page with cAdvisor metrics, real server disk usage, R2/S3 backups, live Loki logs, and container controls.">Cada sistema possui página dedicada com métricas cAdvisor, uso real de disco no servidor, backups R2/S3, logs ao vivo no Loki e controles de container.</p>
        </div>
      </div>
      <div id="systems-grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"></div>
    </section>

    <!-- ================= TAB: SINGLE SYSTEM DETAIL ================= -->
    <section id="tab-system" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-3">
        <div>
          <div class="flex items-center gap-2 text-xs text-muted-foreground mb-1">
            <a href="/sistemas" id="sys-back" class="hover:text-foreground"><i class="fa-solid fa-arrow-left mr-1"></i> <span data-en="All Systems">Todos os Sistemas</span></a>
            <span>/</span>
            <span id="sys-slug-crumb" class="font-mono text-clinical-600 dark:text-clinical-500">—</span>
          </div>
          <h2 id="sys-title" class="text-lg font-bold text-foreground" data-en="Loading system…">Carregando sistema…</h2>
          <p id="sys-desc" class="text-xs text-muted-foreground mt-0.5"></p>
        </div>
        <div class="flex items-center gap-2">
          <a id="sys-grafana-btn" href="${grafana}" target="_blank" rel="noopener noreferrer" class="hidden px-3 py-1.5 rounded-lg bg-status-warning/15 hover:bg-status-warning/25 text-status-warning border border-status-warning/35 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> <span data-en="Grafana Dashboard">Dashboard Grafana</span></a>
        </div>
      </div>
      <div id="sys-kpis" class="grid grid-cols-2 md:grid-cols-5 gap-4"></div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <h3 class="text-sm font-bold text-foreground" data-en="System Containers (cAdvisor · Click Logs / Restart)">Containers do Sistema (cAdvisor · Clique em Logs / Reiniciar)</h3>
        <div id="sys-containers" class="space-y-4 overflow-x-auto"></div>
        <div id="sys-ops-output-wrap" class="hidden rounded-xl border border-clinical-500/35 bg-muted/40 p-3 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span id="sys-ops-output-title" class="text-xs font-bold text-foreground font-mono" data-en="Container Logs / Action Output">Saída / Logs do Container</span>
            <div class="flex items-center gap-1.5">
              <button id="btn-export-sys-ops" type="button" class="px-2.5 py-1 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"><i class="fa-solid fa-download"></i> <span data-en="Export">Exportar</span></button>
              <button id="btn-close-sys-ops" type="button" class="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-muted text-foreground text-[11px] font-semibold cursor-pointer" data-en="Close">Fechar</button>
            </div>
          </div>
          <pre id="sys-ops-output" class="ops-output p-2.5 rounded-lg bg-background/80 border border-border text-[11px] text-foreground max-h-72 overflow-y-auto scroll-slim whitespace-pre-wrap break-words"></pre>
        </div>
      </div>

      <!-- Per-System Analytical RAM, Swap & cgroup v2 Governance -->
      <div id="sys-mem-panel" class="glass-card rounded-2xl p-4 space-y-3 border border-clinical-500/30">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <div>
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-memory text-clinical-500"></i> <span data-en="Analytical RAM, Swap & cgroup v2 Governance (System)">Governança Analítica de RAM, Swap &amp; Limites cgroup v2 (Sistema)</span></h3>
            <p class="text-[11px] text-muted-foreground mt-0.5" data-en="Inspect real cgroup v2 current/peak/swap usage, apply live container limits (no restart), and persist into Coolify.">Inspecione consumo real cgroup v2 (atual, pico e swap), ajuste limites ao vivo sem reiniciar e persista no Coolify.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <div id="sys-mem-badges" class="flex flex-wrap items-center gap-1.5 text-xs"></div>
            <button id="btn-sys-mem-reload" type="button" data-en="Refresh RAM/Swap" class="px-2.5 py-1 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-semibold">Atualizar RAM/Swap</button>
          </div>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/35 border border-border px-3 py-2 text-xs">
          <div class="flex flex-wrap items-center gap-3">
            <label class="inline-flex items-center gap-1.5 cursor-pointer text-foreground/90">
              <input id="sys-mem-dryrun" type="checkbox" checked class="rounded bg-background border-border">
              <span data-en="Preview (Dry-Run)">Preview (Dry-Run)</span>
            </label>
            <label class="inline-flex items-center gap-1.5 cursor-pointer text-foreground/90">
              <input id="sys-mem-persist" type="checkbox" checked class="rounded bg-background border-border">
              <span data-en="Persist in Coolify">Persistir no Coolify</span>
            </label>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button id="btn-sys-mem-cap-unlim" type="button" data-en="Cap Unlimited Containers" class="px-2.5 py-1 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold">Limitar Sem Teto</button>
            <button id="btn-sys-mem-rec" type="button" data-en="Apply Recommended Profile" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold">Aplicar Perfil Ideal</button>
            <button id="btn-sys-mem-tighten" type="button" data-en="Tighten Swap" class="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold">Enxugar Swap</button>
          </div>
        </div>
        <div id="sys-mem-editor-slot"></div>
        <div id="sys-memory-table" class="overflow-x-auto max-h-96 overflow-y-auto scroll-slim text-xs" data-en="Loading cgroup v2 limits…">Carregando limites cgroup v2…</div>
        <pre id="sys-mem-output" class="hidden ops-output p-3 rounded-lg bg-muted/40 border border-border text-[11px] text-foreground max-h-60 overflow-y-auto"></pre>
      </div>
${renderStackGuardianSectionHtml()}

      <!-- Per-System Analytical vCPU, Shares & cgroup v2 Governance -->
      <div id="sys-cpu-panel" class="glass-card rounded-2xl p-4 space-y-3 border border-clinical-500/30">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <div>
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-microchip text-clinical-500"></i> <span data-en="Analytical vCPU, Shares & cgroup v2 Governance (System)">Governança Analítica de vCPU, Shares &amp; Limites cgroup v2 (Sistema)</span></h3>
            <p class="text-[11px] text-muted-foreground mt-0.5" data-en="Balance 40 cores / 80 vCPUs across containers without restarts, preventing starvation and preserving host headroom.">Equilibre os 40 cores / 80 threads entre containers sem reiniciar, evitando gargalos e preservando folga do servidor.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <div id="sys-cpu-badges" class="flex flex-wrap items-center gap-1.5 text-xs"></div>
            <button id="btn-sys-cpu-reload" type="button" data-en="Refresh vCPU" class="px-2.5 py-1 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-semibold cursor-pointer">Atualizar vCPU</button>
          </div>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/35 border border-border px-3 py-2 text-xs">
          <div class="flex flex-wrap items-center gap-3">
            <label class="inline-flex items-center gap-1.5 cursor-pointer text-foreground/90">
              <input id="sys-cpu-dryrun" type="checkbox" checked class="rounded bg-background border-border">
              <span data-en="Preview (Dry-Run)">Preview (Dry-Run)</span>
            </label>
            <label class="inline-flex items-center gap-1.5 cursor-pointer text-foreground/90">
              <input id="sys-cpu-persist" type="checkbox" checked class="rounded bg-background border-border">
              <span data-en="Persist in Coolify">Persistir no Coolify</span>
            </label>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button id="btn-sys-cpu-cap-unlim" type="button" data-en="Cap Unlimited vCPUs" class="px-2.5 py-1 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold cursor-pointer">Limitar Sem Teto</button>
            <button id="btn-sys-cpu-rec" type="button" data-en="Apply Ideal vCPU Profile" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer">Aplicar Perfil Ideal</button>
            <button id="btn-sys-cpu-rebalance" type="button" data-en="Rebalance Staging" class="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer">Rebalancear Staging</button>
          </div>
        </div>
        <div id="sys-cpu-editor-slot"></div>
        <div id="sys-cpu-table" class="overflow-x-auto max-h-96 overflow-y-auto scroll-slim text-xs" data-en="Loading vCPU cgroup v2 limits…">Carregando limites vCPU cgroup v2…</div>
        <pre id="sys-cpu-output" class="hidden ops-output p-3 rounded-lg bg-muted/40 border border-border text-[11px] text-foreground max-h-60 overflow-y-auto"></pre>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground" data-en="Associated Restic & Coolify S3 Backups">Backups Restic &amp; Coolify S3 Associados</h3>
          <div id="sys-backups" class="overflow-x-auto space-y-3"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-sm font-bold text-foreground" data-en="Recent System Logs (Loki · 7d fallback)">Logs Recentes do Sistema (Loki · fallback até 7d)</h3>
            <button id="btn-export-sys-logs" type="button" class="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-muted text-foreground text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"><i class="fa-solid fa-download"></i> <span data-en="Export">Exportar</span></button>
          </div>
          <div id="sys-logs" class="space-y-1 max-h-80 overflow-y-auto scroll-slim font-mono text-[11px]"></div>
        </div>
      </div>
    </section>

    <!-- ================= TAB: INCIDENTS & REMEDIATION ================= -->
    <section id="tab-incidents" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <div>
          <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-triangle-exclamation text-status-warning"></i> <span data-en="Active Incidents, Hermes Guardians & Remediation Tools">Incidentes Ativos, Guardiões Hermes &amp; Ferramentas de Correção</span></h2>
          <p class="text-xs text-muted-foreground mt-0.5"><span data-en="All corrective actions pass strict validation on isolated micro-agent">Todas as ações corretivas passam por validação estrita no micro-agente isolado</span> <code>10.0.1.1:9455</code> <span data-en="and are logged in PostgreSQL audit trail.">e são gravadas na auditoria do PostgreSQL.</span></p>
        </div>
        <button id="btn-reload-ops" type="button" data-en="Refresh Live Diagnostics" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-semibold">Atualizar Diagnóstico Live</button>
      </div>

      <div id="ops-kpis" class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5"></div>

      <!-- Active Synthesized Alerts + Hermes Project Checks -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground" data-en="Alerts & Anomalies Detected Now">Alertas &amp; Anomalias Detectadas Agora</h3>
          <div id="ops-alerts-list" class="space-y-1.5 max-h-72 overflow-y-auto scroll-slim text-xs"></div>
          <h4 class="text-xs font-bold text-muted-foreground uppercase pt-2 border-t border-border/70" data-en="Auto-Verified / Resolved / False Positive History">Histórico de Auto-Verificação (Corrigida / Falso Positivo)</h4>
          <div id="ops-triage-history" class="space-y-1.5 max-h-56 overflow-y-auto scroll-slim text-xs"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground" data-en="Run Hermes Guardian On-Demand (checks.sh)">Executar Guardião Hermes On-Demand (checks.sh)</h3>
          <div class="flex flex-wrap gap-2">
            ${hermesProjects.map((p) => `<button type="button" class="ops-hermes-btn px-2.5 py-1.5 rounded-lg bg-muted/50 hover:bg-clinical-500/15 border border-border text-foreground text-[11px] font-mono" data-hermes-project="${p}">${p}</button>`).join("")}
          </div>
          <h4 class="text-xs font-semibold text-foreground/90 pt-2" data-en="Recent Signatures (guarda.json)">Assinaturas Recentes (guarda.json)</h4>
          <div id="ops-hermes-sigs" class="space-y-1 max-h-40 overflow-y-auto scroll-slim text-[11px]"></div>
        </div>
      </div>

      <!-- Anomalous Containers + Systemd Services & Safe Host Sanitation -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground" data-en="Anomalous Containers (Exited / Unhealthy / Restarting)">Containers Anômalos (Exited / Unhealthy / Restarting)</h3>
          <div id="ops-anomalies" class="space-y-2 max-h-72 overflow-y-auto scroll-slim text-xs" data-en="Loading…">Carregando…</div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground" data-en="Systemd Services & Safe Host Sanitation">Serviços Systemd &amp; Saneamento Seguro do Host</h3>
          <div id="ops-failed-services" class="space-y-1 text-xs"></div>
          <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
            <select id="ops-service-select" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-xs text-foreground">
              ${safeServices.map((s) => `<option value="${s}">${s}.service</option>`).join("")}
            </select>
            <button id="btn-ops-restart-svc" type="button" data-en="Restart Service" class="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold">Reiniciar Serviço</button>
          </div>
          <div class="flex flex-wrap gap-2 pt-2 border-t border-border text-xs">
            <button id="btn-ops-prune" type="button" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold"><i class="fa-solid fa-broom mr-1"></i> <span data-en="Safe Docker Prune (no volumes)">Docker Prune Seguro (sem volumes)</span></button>
            <button id="btn-ops-journal" type="button" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold"><i class="fa-solid fa-box-archive mr-1"></i> Journald Vacuum (500M)</button>
            <button id="btn-ops-unlock" type="button" class="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold"><i class="fa-solid fa-unlock-keyhole mr-1"></i> <span data-en="Safe Restic Unlock">Restic Unlock Seguro</span></button>
          </div>
          <p id="ops-watchdog-info" class="text-[11px] font-mono text-muted-foreground pt-1">Watchdog: —</p>
        </div>
      </div>

      <!-- Shared Inline Memory Limit Editor Card (relocated dynamically to active tab slot) -->
      <div id="mg-editor-warehouse" class="hidden">
        <div id="mg-editor-card" class="rounded-xl bg-muted/45 border border-clinical-500/45 p-3.5 space-y-3 text-xs">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 id="mg-edit-title" class="text-sm font-bold text-foreground font-mono">—</h4>
              <p id="mg-edit-meta" class="text-[11px] text-muted-foreground">—</p>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <button id="btn-mg-preset-rec" type="button" data-en="Recommended Ideal" class="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold">Ideal Recomendado</button>
              <button id="btn-mg-preset-db" type="button" data-en="Critical DB (Low Swap)" class="px-2 py-1 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[11px] font-semibold">Banco Crítico</button>
              <button id="btn-mg-preset-ml" type="button" data-en="ML Worker" class="px-2 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold">Worker ML</button>
              <button id="btn-mg-preset-api" type="button" data-en="Web / API" class="px-2 py-1 rounded bg-muted hover:bg-muted/80 border border-border text-foreground text-[11px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed">Web / API</button>
            </div>
          </div>
          <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
            <label class="space-y-1">
              <span class="block text-[11px] text-muted-foreground" data-en="Hard RAM Limit (MiB)">Teto Rígido RAM (MiB)</span>
              <input id="mg-edit-mem" type="number" min="64" max="131072" step="64" class="w-full px-2.5 py-1.5 rounded bg-background border border-border text-foreground font-mono">
            </label>
            <label class="space-y-1">
              <span class="block text-[11px] text-muted-foreground" data-en="Soft Reservation (MiB)">Reserva Soft (MiB)</span>
              <input id="mg-edit-res" type="number" min="0" max="131072" step="64" class="w-full px-2.5 py-1.5 rounded bg-background border border-border text-foreground font-mono">
            </label>
            <label class="space-y-1">
              <span class="block text-[11px] text-muted-foreground" data-en="RAM + Swap Total (MiB)">Teto RAM + Swap Total (MiB)</span>
              <input id="mg-edit-sw" type="number" min="64" max="393216" step="64" class="w-full px-2.5 py-1.5 rounded bg-background border border-border text-foreground font-mono">
            </label>
            <label class="space-y-1">
              <span class="block text-[11px] text-muted-foreground" data-en="Coolify Swappiness (0-60)">Swappiness Coolify (0-60)</span>
              <input id="mg-edit-swp" type="number" min="0" max="60" value="10" class="w-full px-2.5 py-1.5 rounded bg-background border border-border text-foreground font-mono">
            </label>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div class="flex flex-wrap items-center gap-4">
              <label class="inline-flex items-center gap-1.5 cursor-pointer">
                <input id="mg-edit-persist" type="checkbox" checked class="rounded bg-background border-border">
                <span data-en="Persist in Coolify DB (survives deploys)">Persistir no Coolify (mantém no deploy)</span>
              </label>
              <label class="inline-flex items-center gap-1.5 cursor-pointer text-status-warning">
                <input id="mg-edit-allow-dep" type="checkbox">
                <span data-en="Allow during active deploy">Permitir durante deploy ativo</span>
              </label>
              <span id="mg-edit-guard-hint" class="font-mono text-[11px] text-status-success">—</span>
            </div>
            <div class="flex items-center gap-2">
              <button id="btn-mg-cancel" type="button" data-en="Close" class="px-3 py-1.5 rounded-lg bg-muted hover:bg-muted/80 text-foreground font-semibold">Fechar</button>
              <button id="btn-mg-apply" type="button" data-en="Apply Live Limit" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-45 disabled:cursor-not-allowed">Aplicar Limite Ao Vivo</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Shared Inline vCPU Limit Editor Card -->
      <div id="cg-editor-warehouse" class="hidden">
        <div id="cg-editor-card" class="rounded-xl bg-muted/45 border border-clinical-500/45 p-3.5 space-y-3 text-xs">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 id="cg-edit-title" class="text-sm font-bold text-foreground font-mono">—</h4>
              <p id="cg-edit-meta" class="text-[11px] text-muted-foreground">—</p>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <button id="btn-cg-preset-rec" type="button" data-en="Recommended Ideal" class="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer">Ideal Recomendado</button>
              <button id="btn-cg-preset-db" type="button" data-en="Critical DB" class="px-2 py-1 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[11px] font-semibold cursor-pointer">Banco Crítico</button>
              <button id="btn-cg-preset-ml" type="button" data-en="ML Worker" class="px-2 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold cursor-pointer">Worker ML</button>
              <button id="btn-cg-preset-api" type="button" data-en="Web / API" class="px-2 py-1 rounded bg-muted hover:bg-muted/80 border border-border text-foreground text-[11px] font-semibold cursor-pointer">Web / API</button>
            </div>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label class="space-y-1">
              <span class="block text-[11px] text-muted-foreground" data-en="vCPU Limit (0.25 - 32.0)">Teto vCPU (0.25 - 32.0)</span>
              <input id="cg-edit-cpus" type="number" min="0.25" max="32" step="0.25" class="w-full px-2.5 py-1.5 rounded bg-background border border-border text-foreground font-mono">
            </label>
            <label class="space-y-1">
              <span class="block text-[11px] text-muted-foreground" data-en="CPU Shares (128 - 4096)">CPU Shares (128 - 4096)</span>
              <input id="cg-edit-shares" type="number" min="128" max="4096" step="128" class="w-full px-2.5 py-1.5 rounded bg-background border border-border text-foreground font-mono">
            </label>
            <label class="space-y-1">
              <span class="block text-[11px] text-muted-foreground" data-en="CPUset Pinning (optional, e.g. 0-19)">CPUset (opcional, ex.: 0-19)</span>
              <input id="cg-edit-cpuset" type="text" placeholder="ex.: 0-19 ou vazio" class="w-full px-2.5 py-1.5 rounded bg-background border border-border text-foreground font-mono">
            </label>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div class="flex flex-wrap items-center gap-4">
              <label class="inline-flex items-center gap-1.5 cursor-pointer">
                <input id="cg-edit-persist" type="checkbox" checked class="rounded bg-background border-border">
                <span data-en="Persist in Coolify DB (survives deploys)">Persistir no Coolify (mantém no deploy)</span>
              </label>
              <label class="inline-flex items-center gap-1.5 cursor-pointer text-status-warning">
                <input id="cg-edit-allow-dep" type="checkbox">
                <span data-en="Allow during active deploy">Permitir durante deploy ativo</span>
              </label>
              <span id="cg-edit-guard-hint" class="font-mono text-[11px] text-status-success">—</span>
            </div>
            <div class="flex items-center gap-2">
              <button id="btn-cg-cancel" type="button" data-en="Close" class="px-3 py-1.5 rounded-lg bg-muted hover:bg-muted/80 text-foreground font-semibold cursor-pointer">Fechar</button>
              <button id="btn-cg-apply" type="button" data-en="Apply Live vCPU" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer">Aplicar vCPU Ao Vivo</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Command Output & Immutable PostgreSQL Audit Log -->
      <div class="glass-card rounded-2xl p-4 space-y-2">
        <h3 class="text-sm font-bold text-foreground" data-en="Last Corrective Action Output">Saída da Última Ação Corretiva</h3>
        <pre id="ops-action-output" class="ops-output p-3 rounded-lg bg-muted/40 border border-border text-[11px] text-status-success max-h-64 overflow-y-auto" data-en="No action executed in this session.">Nenhuma ação executada nesta sessão.</pre>
      </div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <h3 class="text-sm font-bold text-foreground" data-en="Immutable Audit Trail (PostgreSQL · ops_audit_log)">Trilha Imutável de Auditoria (PostgreSQL · ops_audit_log)</h3>
        <div id="ops-audit-table" class="overflow-x-auto"></div>
      </div>
    </section>

    <!-- ================= TAB: SSD SERVER 1 ================= -->
    <section id="tab-ssd-server" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-hard-drive text-clinical-500"></i> <span>SSD Server 1 · Guardião de Armazenamento &amp; Docker Prune Seletivo</span></h2>
        <a href="/visoes/databases-storage" data-nav-tab="storage" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground"><i class="fa-solid fa-server mr-1"></i> <span data-en="Databases & NVMe →">Bancos &amp; NVMe →</span></a>
      </div>

      <!-- Armable Storage Guard & Selective Docker/File Prune -->
      <div class="glass-card rounded-2xl p-4 space-y-4 border border-clinical-500/35">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <div>
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-broom text-clinical-500"></i> <span data-en="Armable Storage Guard & Selective Docker Prune">Guardião de Armazenamento &amp; Docker Prune Seletivo (Armável)</span></h3>
            <p class="text-[11px] text-muted-foreground mt-0.5" data-en="Arm automatic cleanup when root disk reaches unsafe thresholds (respecting active deployments) or selectively check exact images, caches, containers, or files below.">Arme para limpeza automática quando o disco atingir nível inseguro (respeitando deploys ativos) ou selecione manualmente abaixo exatamente quais imagens, caches, containers ou arquivos remover.</p>
          </div>
          <div id="dg-status-badges" class="flex flex-wrap items-center gap-2 text-xs"></div>
        </div>

        <!-- Policy / Arming Bar -->
        <div class="rounded-lg bg-muted/35 border border-border p-3 space-y-3 text-xs">
          <div class="flex flex-wrap items-center gap-4">
            <label class="inline-flex items-center gap-2 text-foreground font-semibold cursor-pointer">
              <input id="dg-armed" type="checkbox" class="rounded bg-background border-border text-clinical-600">
              <span data-en="Arm Auto Guardian">Armar Guardião Automático</span>
            </label>
            <label class="inline-flex items-center gap-1.5 text-foreground/90"><span data-en="Warn (%)">Aviso (%)</span>
              <input id="dg-warn-pct" type="number" min="60" max="95" value="82" class="w-16 px-2 py-1 rounded bg-background border border-border text-foreground font-mono">
            </label>
            <label class="inline-flex items-center gap-1.5 text-foreground/90"><span data-en="Critical (%)">Crítico (%)</span>
              <input id="dg-crit-pct" type="number" min="65" max="98" value="88" class="w-16 px-2 py-1 rounded bg-background border border-border text-foreground font-mono">
            </label>
            <label class="inline-flex items-center gap-1.5 text-foreground/90"><span data-en="Min Free (GB)">Mín. Livre (GB)</span>
              <input id="dg-min-free-gb" type="number" min="20" max="1000" value="250" class="w-20 px-2 py-1 rounded bg-background border border-border text-foreground font-mono">
            </label>
            <label class="inline-flex items-center gap-1.5 text-foreground/90 cursor-pointer">
              <input id="dg-respect-deploys" type="checkbox" checked class="rounded bg-background border-border">
              <span data-en="Pause during active deploys">Pausar se houver deploy ativo</span>
            </label>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/80">
            <div class="flex flex-wrap items-center gap-3 text-[11px] text-foreground/90">
              <span class="text-muted-foreground" data-en="Auto scope:">Escopo automático:</span>
              <label class="inline-flex items-center gap-1 cursor-pointer"><input id="dg-auto-dangling" type="checkbox" checked> Dangling</label>
              <label class="inline-flex items-center gap-1 cursor-pointer"><input id="dg-auto-cache24h" type="checkbox" checked> Build Cache &gt;24h</label>
              <label class="inline-flex items-center gap-1 cursor-pointer"><input id="dg-auto-journal" type="checkbox" checked> Journald 500M</label>
              <label class="inline-flex items-center gap-1 cursor-pointer"><input id="dg-auto-gz" type="checkbox"> <span data-en="Old .gz logs">Logs .gz antigos</span></label>
            </div>
            <button id="btn-dg-save" type="button" data-en="Save / Apply Policy" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold">Salvar / Aplicar Estado</button>
          </div>
          <p id="dg-policy-msg" class="text-[11px] font-mono text-muted-foreground" data-en="Last status: loading…">Último status: carregando…</p>
        </div>

        <!-- Candidate Selector Toolbar -->
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div class="flex flex-wrap items-center gap-2">
            <input id="dg-filter" type="search" placeholder="Filtrar arquivo, imagem ou ID…" data-en-placeholder="Filter file, image, or ID…" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground placeholder-muted-foreground">
            <select id="dg-cat-filter" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
              <option value="all" data-en="All categories">Todas as categorias</option>
              <option value="dangling_image" data-en="Dangling Images (<none>)">Imagens Dangling (&lt;none&gt;)</option>
              <option value="build_cache" data-en="Docker Build Cache">Build Cache Docker</option>
              <option value="old_file" data-en="Old Files & Logs">Arquivos &amp; Logs antigos</option>
              <option value="unused_image" data-en="Unused Images">Imagens Sem Container</option>
              <option value="exited_container" data-en="Stopped Containers">Containers Parados</option>
            </select>
            <button id="btn-dg-sel-safe" type="button" data-en="Select Safe" class="px-2.5 py-1.5 rounded-lg glass-card hover:bg-muted text-foreground">Marcar Seguros</button>
            <button id="btn-dg-sel-all" type="button" data-en="Select Visible" class="px-2.5 py-1.5 rounded-lg glass-card hover:bg-muted text-foreground">Marcar Visíveis</button>
            <button id="btn-dg-sel-none" type="button" data-en="Deselect All" class="px-2.5 py-1.5 rounded-lg glass-card hover:bg-muted text-foreground">Desmarcar Todos</button>
            <button id="btn-dg-reload" type="button" class="px-2.5 py-1.5 rounded-lg glass-card hover:bg-muted text-clinical-600 dark:text-clinical-500"><i class="fa-solid fa-rotate mr-1"></i> <span data-en="Scan">Escanear</span></button>
          </div>
          <div class="flex flex-wrap items-center gap-3">
            <label class="inline-flex items-center gap-1.5 text-[11px] text-status-warning cursor-pointer">
              <input id="dg-allow-deploy" type="checkbox">
              <span data-en="Allow during active deploy">Permitir com deploy ativo</span>
            </label>
            <span id="dg-selected-summary" class="font-mono text-clinical-600 dark:text-clinical-500" data-en="0 selected · 0 B">0 selecionados · 0 B</span>
            <button id="btn-dg-execute" type="button" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"><i class="fa-solid fa-play mr-1"></i> <span data-en="Run Selected Cleanup">Executar Limpeza Selecionada</span></button>
          </div>
        </div>

        <div id="dg-candidates-table" class="overflow-x-auto max-h-96 overflow-y-auto scroll-slim" data-en="Click Scan or wait for candidate list…">Clique em Escanear ou aguarde o carregamento da lista…</div>
      </div>
    </section>

    <!-- ================= TAB: MEMORIA SERVER 1 ================= -->
    <section id="tab-memory-server" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-memory text-clinical-500"></i> <span>Memoria Server 1 · Governança Global de RAM, Swap &amp; PSI</span></h2>
        <a href="/visoes/cpu-server-1" data-nav-tab="cpu-server" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground"><i class="fa-solid fa-gauge-high mr-1"></i> <span>CPU Server 1 →</span></a>
      </div>

      <!-- Global RAM, Swap & Kernel PSI Governance (All Systems) -->
      <div id="mg-global-panel" class="glass-card rounded-2xl p-4 space-y-4 border border-clinical-500/35">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <div>
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-memory text-clinical-500"></i> <span data-en="Global RAM, Swap & Kernel PSI Governance (All Ecosystems)">Governança Global de RAM, Swap &amp; Pressão Kernel PSI (Todos os Sistemas)</span></h3>
            <p class="text-[11px] text-muted-foreground mt-0.5" data-en="Analytical memory headroom, overcommit budget, Top VmSwap processes, guarded swap drain, and live container tuning across all 12 systems.">Margem analítica de RAM, orçamento de overcommit, Top VmSwap, esvaziamento seguro de swap e ajuste ao vivo nos 12 ecossistemas.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <div id="mg-status-badges" class="flex flex-wrap items-center gap-1.5 text-xs"></div>
            <button id="btn-mg-reload" type="button" data-en="Refresh RAM & Swap" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-semibold">Atualizar RAM &amp; Swap</button>
          </div>
        </div>

        <div id="mg-kpis" class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5"></div>

        <!-- Guarded Swap Flush Bar -->
        <div id="mg-swap-bar" class="rounded-lg bg-muted/35 border border-border p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div class="space-y-1">
            <div id="mg-swap-checks" class="flex flex-wrap items-center gap-1.5"></div>
            <p id="mg-swap-gate-msg" class="font-mono text-[11px] text-muted-foreground" data-en="Checking analytical RAM headroom for swap drain…">Verificando folga analítica de RAM para drenagem do swap…</p>
          </div>
          <div class="flex flex-wrap items-center gap-3">
            <label class="inline-flex items-center gap-1.5 text-foreground/90"><span data-en="Min Free Reserve (GB)">Reserva Mín. RAM (GB)</span>
              <input id="mg-swap-min-res" type="number" min="24" max="160" value="48" class="w-16 px-2 py-1 rounded bg-background border border-border text-foreground font-mono">
            </label>
            <label class="inline-flex items-center gap-1.5 text-[11px] text-status-warning cursor-pointer">
              <input id="mg-swap-allow-deploy" type="checkbox">
              <span data-en="Allow during deploy">Permitir com deploy ativo</span>
            </label>
            <button id="btn-mg-swap-flush" type="button" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"><i class="fa-solid fa-broom mr-1"></i> <span data-en="Drain Swap (Analytical Gate)">Esvaziar Swap (Trava Analítica)</span></button>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="space-y-2">
            <h4 class="text-xs font-bold uppercase tracking-wider text-muted-foreground" data-en="Ecosystem RAM & Swap Budget">Orçamento de RAM &amp; Swap por Ecossistema</h4>
            <div id="mg-systems-table" class="overflow-x-auto max-h-72 overflow-y-auto scroll-slim"></div>
          </div>
          <div class="space-y-2">
            <h4 class="text-xs font-bold uppercase tracking-wider text-muted-foreground" data-en="Top Processes in Swap (VmSwap)">Top Processos no Swap (VmSwap)</h4>
            <div id="mg-top-swap" class="overflow-x-auto max-h-72 overflow-y-auto scroll-slim"></div>
          </div>
        </div>

        <!-- Global Batch Profile + Container Tuner -->
        <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border text-xs">
          <div class="flex flex-wrap items-center gap-2">
            <input id="mg-filter" type="text" placeholder="Filtrar container, papel ou imagem…" data-en-placeholder="Filter container, role or image…" class="px-3 py-1.5 rounded-lg bg-background border border-border text-foreground w-56">
            <select id="mg-sys-filter" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
              <option value="all" data-en="All Ecosystems">Todos os Ecossistemas</option>
              ${systemOptionsHtml}
            </select>
            <select id="mg-mode-filter" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
              <option value="all" data-en="All Containers">Todos os Containers</option>
              <option value="unlimited" data-en="Unlimited Only">Somente Sem Limite</option>
              <option value="high" data-en="Usage > 70% of Limit">Uso &gt; 70% do Teto</option>
              <option value="swapping" data-en="Using Swap">Com Swap Ativo</option>
              <option value="oom" data-en="OOM / Throttles">Com OOM / Throttle</option>
            </select>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <select id="mg-batch-sys" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
              <option value="all" data-en="Scope: Entire Server">Escopo: Todo o Servidor</option>
              ${systemOptionsHtml}
            </select>
            <label class="inline-flex items-center gap-1 cursor-pointer text-[11px]"><input id="mg-batch-dryrun" type="checkbox" checked> Dry-Run</label>
            <label class="inline-flex items-center gap-1 cursor-pointer text-[11px]"><input id="mg-batch-persist" type="checkbox" checked> Coolify</label>
            <button id="btn-mg-batch-cap" type="button" data-en="Cap Unlimited" class="px-2.5 py-1 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold">Limitar Sem Teto</button>
            <button id="btn-mg-batch-rec" type="button" data-en="Apply Ideal" class="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold">Perfil Ideal</button>
            <button id="btn-mg-batch-tighten" type="button" data-en="Tighten Swap" class="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold">Enxugar Swap</button>
          </div>
        </div>

        <div id="mg-editor-slot"></div>
        <div id="mg-containers-table" class="overflow-x-auto max-h-[420px] overflow-y-auto scroll-slim" data-en="Loading container memory inventory…">Carregando inventário de memória…</div>
        <pre id="mg-action-output" class="hidden ops-output p-3 rounded-lg bg-muted/40 border border-border text-[11px] text-foreground max-h-60 overflow-y-auto"></pre>
      </div>
    </section>

    <!-- ================= TAB: CPU SERVER 1 ================= -->
    <section id="tab-cpu-server" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-gauge-high text-clinical-500"></i> <span>CPU Server 1 · Governança Global de vCPU, Shares &amp; cgroup v2</span></h2>
        <a href="/visoes/memoria-server-1" data-nav-tab="memory-server" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground"><i class="fa-solid fa-memory mr-1"></i> <span>Memoria Server 1 →</span></a>
      </div>

      <div id="cg-global-panel" class="glass-card rounded-2xl p-4 space-y-4 border border-clinical-500/35">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <div>
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-microchip text-clinical-500"></i> <span data-en="Global vCPU, Shares & cgroup v2 Governance (40 Cores / 80 Threads)">Governança Global de vCPU, Shares &amp; cgroup v2 (40 Cores / 80 Threads)</span></h3>
            <p class="text-[11px] text-muted-foreground mt-0.5" data-en="Intelligent CPU quota capping, CFS/cgroup v2 shares prioritization, throttle & PSI monitoring across all 12 ecosystems.">Limitação inteligente de vCPU, priorização de shares cgroup v2, monitoramento de throttle &amp; PSI nos 12 ecossistemas.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <div id="cg-status-badges" class="flex flex-wrap items-center gap-1.5 text-xs"></div>
            <button id="btn-cg-reload" type="button" data-en="Refresh vCPU" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-semibold cursor-pointer">Atualizar vCPU</button>
          </div>
        </div>

        <div id="cg-kpis" class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5"></div>

        <div class="space-y-2">
          <h4 class="text-xs font-bold uppercase tracking-wider text-muted-foreground" data-en="Ecosystem vCPU & Throttle Budget">Orçamento de vCPU &amp; Throttle por Ecossistema</h4>
          <div id="cg-systems-table" class="overflow-x-auto max-h-72 overflow-y-auto scroll-slim"></div>
        </div>

        <!-- Global Batch Profile + Container Tuner -->
        <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border text-xs">
          <div class="flex flex-wrap items-center gap-2">
            <input id="cg-filter" type="text" placeholder="Filtrar container, papel ou ambiente…" data-en-placeholder="Filter container, role or environment…" class="px-3 py-1.5 rounded-lg bg-background border border-border text-foreground w-56">
            <select id="cg-sys-filter" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
              <option value="all" data-en="All Ecosystems">Todos os Ecossistemas</option>
              ${systemOptionsHtml}
            </select>
            <select id="cg-mode-filter" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
              <option value="all" data-en="All Containers">Todos os Containers</option>
              <option value="unlimited" data-en="Unlimited Only">Somente Sem Teto</option>
              <option value="throttled" data-en="Throttled (>= 5%)">Com Throttle (&gt;= 5%)</option>
              <option value="high" data-en="CPU > 100%">Uso CPU &gt; 100%</option>
            </select>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <select id="cg-batch-sys" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
              <option value="all" data-en="Scope: Entire Server">Escopo: Todo o Servidor</option>
              ${systemOptionsHtml}
            </select>
            <label class="inline-flex items-center gap-1 cursor-pointer text-[11px]"><input id="cg-batch-dryrun" type="checkbox" checked> Dry-Run</label>
            <label class="inline-flex items-center gap-1 cursor-pointer text-[11px]"><input id="cg-batch-persist" type="checkbox" checked> Coolify</label>
            <button id="btn-cg-batch-cap" type="button" data-en="Cap Unlimited" class="px-2.5 py-1 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold cursor-pointer">Limitar Sem Teto</button>
            <button id="btn-cg-batch-rec" type="button" data-en="Apply Ideal" class="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer">Perfil Ideal</button>
            <button id="btn-cg-batch-rebalance" type="button" data-en="Rebalance Staging" class="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer">Rebalancear Staging</button>
          </div>
        </div>

        <div id="cg-editor-slot"></div>
        <div id="cg-containers-table" class="overflow-x-auto max-h-[420px] overflow-y-auto scroll-slim" data-en="Loading container vCPU inventory…">Carregando inventário de vCPU…</div>
        <pre id="cg-action-output" class="hidden ops-output p-3 rounded-lg bg-muted/40 border border-border text-[11px] text-foreground max-h-60 overflow-y-auto"></pre>
      </div>
    </section>

    <!-- ================= TAB: SOC & SEGURANÇA ================= -->
    <section id="tab-security" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-shield-halved text-status-danger"></i> <span data-en="SOC & Cybersecurity (Zero-Trust / CrowdSec / Fail2ban / PQC)">SOC &amp; Cibersegurança (Zero-Trust / CrowdSec / Fail2ban / PQC)</span></h2>
        <div class="flex flex-wrap gap-2">
          <button id="btn-reload-sec" type="button" data-en="Refresh Live SOC" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-semibold">Atualizar SOC Live</button>
          <a href="${coolify}/server/7p5nfb1vwriy7toqq7usgiea/sentinel" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground"><i class="fa-solid fa-shield-halved mr-1"></i> Host Sentinel</a>
          <a href="${grafana}/d/cybersecurity-threat-soc/" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-status-warning/15 hover:bg-status-warning/25 text-status-warning border border-status-warning/35 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> <span data-en="Open SOC in Grafana">Abrir SOC no Grafana</span></a>
        </div>
      </div>
      <div id="sec-kpis" class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5"></div>
      <div id="sec-pqc-badges" class="flex flex-wrap items-center gap-1.5 text-xs"></div>

      <!-- Global System Filter + Focused Monitoring Sub-Tabs inside /visoes/soc-seguranca -->
      <div class="glass-card rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 border border-clinical-500/35 text-xs">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-bold text-foreground flex items-center gap-1.5"><i class="fa-solid fa-filter text-clinical-500"></i> <span data-en="Filter by System (All Sub-tabs):">Filtrar por Sistema (Todas as Abas):</span></span>
          <select id="sec-sys-filter" class="px-3 py-1.5 rounded-lg bg-background border border-border text-foreground font-semibold">
            <option value="all" data-en="All Systems (Global Server)">Todos os Sistemas (Servidor Global)</option>
            ${systemOptionsHtml}
          </select>
        </div>
        <span id="sec-sys-filter-badge" class="font-mono text-[11px] text-muted-foreground" data-en="Scope: Entire EVEO Server (12 systems)">Escopo: Servidor EVEO Global (12 sistemas)</span>
      </div>

      <div id="sec-sys-focus-card" class="hidden glass-card rounded-2xl p-4 space-y-3 border border-clinical-500/45"></div>

      <!-- Focused Monitoring Sub-Tabs inside /visoes/soc-seguranca -->
      <div class="flex flex-wrap items-center gap-2 border-b border-border pb-2.5">
        <button id="btn-sec-subtab-global" type="button" class="px-3.5 py-1.5 rounded-xl bg-clinical-btn text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
          <i class="fa-solid fa-compass"></i>
          <span data-en="Global Overview">Visão Global</span>
        </button>
        <button id="btn-sec-subtab-threats" type="button" class="px-3.5 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
          <i class="fa-solid fa-ban text-status-danger"></i>
          <span data-en="Threats, Bans & SOC Events">Ameaças, Bloqueios &amp; Eventos</span>
        </button>
        <button id="btn-sec-subtab-pqc" type="button" class="px-3.5 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
          <i class="fa-solid fa-key text-clinical-500"></i>
          <span data-en="PQC & Zero Trust (Server & Systems)">Criptografia PQC &amp; Sistemas</span>
        </button>
        <button id="btn-sec-subtab-vpn" type="button" class="px-3.5 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
          <i class="fa-solid fa-network-wired text-status-success"></i>
          <span data-en="WireGuard VPN & SSH Access">VPN WireGuard &amp; Acessos</span>
        </button>
        <button id="btn-sec-subtab-logs" type="button" class="px-3.5 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
          <i class="fa-solid fa-terminal text-clinical-500"></i>
          <span data-en="SOC Logs (Loki)">Logs SOC (Loki)</span>
        </button>
      </div>

      <pre id="sec-action-output" class="hidden ops-output p-3 rounded-lg bg-muted/40 border border-border text-[11px] text-status-success max-h-64 overflow-y-auto"></pre>

      <!-- SUBPANEL 1: VISÃO GLOBAL -->
      <div id="sec-subpanel-global" class="space-y-4">
        <div id="sec-pqc-kpis" class="grid grid-cols-2 md:grid-cols-4 gap-3.5"></div>
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div class="glass-card rounded-2xl p-4 space-y-2">
            <h3 class="text-sm font-bold text-foreground" data-en="Services & Hermes Guardians">Serviços &amp; Guardiões Hermes</h3>
            <div id="sec-services" class="space-y-1.5 text-xs"></div>
            <div id="sec-hermes" class="space-y-1.5 text-xs pt-2 border-t border-border"></div>
          </div>
          <div class="glass-card rounded-2xl p-4 space-y-3 lg:col-span-2">
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-layer-group text-clinical-500"></i> <span data-en="360° Global Security Posture Summary">Resumo Global de Postura de Segurança 360°</span></h3>
            <div id="sec-global-summary" class="overflow-x-auto"></div>
          </div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-bug-slash text-rose-500"></i> <span data-en="Real-Time CVE Tracker (OSV.dev · All Systems)">Rastreador de CVEs em Tempo Real (OSV.dev · Todos os Sistemas)</span></h3>
              <p id="sec-cve-meta" class="text-[11px] text-muted-foreground font-mono mt-0.5">—</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <select id="sec-cve-sev-filter" class="px-2.5 py-1.5 rounded-xl bg-muted/60 border border-border text-xs font-semibold text-foreground cursor-pointer">
                <option value="ALL" data-en="All Severities">Todas Severidades</option>
                <option value="CRITICAL" data-en="Critical">Crítica (CRITICAL)</option>
                <option value="HIGH" data-en="High">Alta (HIGH)</option>
                <option value="MEDIUM" data-en="Medium">Média (MEDIUM)</option>
                <option value="LOW" data-en="Low">Baixa (LOW)</option>
              </select>
              <button id="btn-sec-cve-scan" type="button" class="px-3 py-1.5 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"><i class="fa-solid fa-radar"></i> <span data-en="Rescan CVEs">Reescanear CVEs</span></button>
            </div>
          </div>
          <div id="sec-cve-kpis" class="grid grid-cols-2 md:grid-cols-5 gap-3"></div>
          <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div class="rounded-xl bg-muted/25 border border-border/80 p-3 space-y-2">
              <h4 class="text-xs font-bold text-foreground" data-en="CVEs by System">CVEs por Sistema</h4>
              <div id="sec-cve-systems" class="space-y-1.5 text-xs max-h-80 overflow-y-auto"></div>
            </div>
            <div class="rounded-xl bg-muted/25 border border-border/80 p-3 space-y-2 lg:col-span-2">
              <h4 class="text-xs font-bold text-foreground" data-en="Detected Vulnerabilities (Filtered)">Vulnerabilidades Detectadas (Filtradas)</h4>
              <div id="sec-cve-findings" class="overflow-x-auto max-h-80 overflow-y-auto"></div>
            </div>
          </div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-microchip text-amber-500"></i> <span data-en="Runtime Threat Detection (Falco eBPF · MITRE ATT&CK)">Detecção de Ameaças em Runtime (Falco eBPF · MITRE ATT&amp;CK)</span></h3>
              <p id="sec-ebpf-status" class="text-[11px] font-mono text-muted-foreground mt-0.5">—</p>
            </div>
          </div>
          <div id="sec-ebpf-events" class="overflow-x-auto max-h-72 overflow-y-auto"></div>
        </div>
      </div>

      <!-- SUBPANEL 2: AMEAÇAS, BLOQUEIOS & EVENTOS -->
      <div id="sec-subpanel-threats" class="hidden space-y-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-ban text-status-danger"></i> <span data-en="Active IP Blocking (CrowdSec + Fail2ban SSH)">Bloqueio Ativo de IP (CrowdSec + Fail2ban SSH)</span></h3>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <input id="sec-ip-input" type="text" placeholder="IPv4/IPv6 ou CIDR" data-en-placeholder="IPv4/IPv6 or CIDR" class="px-3 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono">
            <select id="sec-ban-duration" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
              <option value="1h" data-en="1 hour">1 hora</option>
              <option value="4h" selected data-en="4 hours">4 horas</option>
              <option value="24h" data-en="24 hours">24 horas</option>
              <option value="72h" data-en="72 hours">72 horas</option>
              <option value="168h" data-en="7 days">7 dias</option>
            </select>
            <input id="sec-ban-reason" type="text" value="painel-360-manual" maxlength="80" class="px-3 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono">
          </div>
          <div class="flex flex-wrap gap-2 text-xs">
            <button id="btn-sec-cs-ban" type="button" data-en="CrowdSec Ban" class="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold">Banir CrowdSec</button>
            <button id="btn-sec-cs-unban" type="button" data-en="CrowdSec Unban" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold">Desbanir CrowdSec</button>
            <button id="btn-sec-f2b-ban" type="button" data-en="Fail2ban SSH Ban" class="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold">Banir Fail2ban SSH</button>
            <button id="btn-sec-f2b-unban" type="button" data-en="Fail2ban SSH Unban" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold">Desbanir Fail2ban SSH</button>
          </div>
          <p id="sec-live-summary" class="text-[11px] font-mono text-muted-foreground" data-en="CrowdSec / Fail2ban: awaiting query…">CrowdSec / Fail2ban: aguardando consulta…</p>
        </div>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="glass-card rounded-2xl p-4 space-y-2">
            <h3 class="text-sm font-bold text-foreground" data-en="Detailed SOC Events (seguranca_evento)">Eventos SOC Detalhados (seguranca_evento)</h3>
            <div id="sec-events" class="space-y-1.5 text-xs max-h-80 overflow-y-auto scroll-slim"></div>
          </div>
          <div class="glass-card rounded-2xl p-4 space-y-2">
            <h3 class="text-sm font-bold text-foreground" data-en="CrowdSec Alerts & Local Decisions + DOCKER_EXT_GUARD Blocks">CrowdSec Alertas &amp; Decisões Locais + Bloqueios DOCKER_EXT_GUARD</h3>
            <div id="sec-crowdsec-live" class="space-y-1.5 max-h-80 overflow-y-auto scroll-slim text-xs"></div>
          </div>
        </div>
      </div>

      <!-- SUBPANEL 3: CRIPTOGRAFIA PQC & SISTEMAS -->
      <div id="sec-subpanel-pqc" class="hidden space-y-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-lock text-clinical-500"></i> <span data-en="PQC Audit, Cloudflare Edge & FIM Integrity">Auditoria PQC, Borda Cloudflare &amp; Integridade FIM</span></h3>
          <div class="flex flex-wrap gap-2 text-xs">
            <button id="btn-sec-pqc" type="button" data-en="Run audit-pqc.sh Now" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold">Executar audit-pqc.sh Agora</button>
            <button id="btn-sec-cf-sync" type="button" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold">Sync CIDRs Cloudflare</button>
            <button id="btn-sec-maint-30m" type="button" data-en="Maintenance 30m" class="px-2.5 py-1.5 rounded-lg glass-card hover:bg-muted text-foreground">Manutenção 30m</button>
            <button id="btn-sec-maint-2h" type="button" data-en="Maintenance 2h" class="px-2.5 py-1.5 rounded-lg glass-card hover:bg-muted text-foreground">Manutenção 2h</button>
            <button id="btn-sec-maint-end" type="button" data-en="End Maintenance" class="px-2.5 py-1.5 rounded-lg glass-card hover:bg-muted text-foreground">Encerrar Manutenção</button>
            <button id="btn-sec-accept" type="button" data-en="Accept Baseline (--aceitar)" class="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold">Aceitar Baseline (--aceitar)</button>
          </div>
          <p id="sec-maint-status" class="text-[11px] font-mono text-muted-foreground" data-en="FIM Maintenance: —">Manutenção FIM: —</p>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3 border border-clinical-500/30">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-key text-clinical-500"></i> <span data-en="Server & Edge Post-Quantum Cryptography (PQC) Matrix">Matriz Criptográfica PQC &amp; Zero Trust (Servidor &amp; Borda)</span></h3>
          <div id="sec-pqc-matrix" class="overflow-x-auto"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-diagram-project text-clinical-500"></i> <span data-en="PQC & Zero Trust Coverage by System (All Systems)">Cobertura PQC &amp; Zero Trust por Sistema (Todos os Sistemas)</span></h3>
          <div id="sec-pqc-systems" class="overflow-x-auto"></div>
        </div>
      </div>

      <!-- SUBPANEL 4: VPN WIREGUARD & ACESSOS -->
      <div id="sec-subpanel-vpn" class="hidden space-y-4">
        <div class="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div class="glass-card rounded-2xl p-4 space-y-3 xl:col-span-7 border border-clinical-500/30">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-network-wired text-status-success"></i> <span data-en="WireGuard VPN (wg0 · :51820/udp · PQC PSK)">VPN WireGuard (wg0 · :51820/udp · PSK 256-bit PQC)</span></h3>
              <button id="btn-wg-restart" type="button" data-en="Restart wg0" class="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-muted text-foreground text-[11px] font-semibold cursor-pointer">Reiniciar wg0</button>
            </div>
            <div id="sec-wg-peers" class="overflow-x-auto"></div>
            <div class="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <input id="wg-peer-name" type="text" maxlength="24" placeholder="nome-dispositivo (ex.: notebook)" data-en-placeholder="device-name (e.g. laptop)" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono flex-1 min-w-[160px]">
              <select id="wg-peer-mode" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
                <option value="split" data-en="Split-Tunnel (Admin EVEO)">Split-Tunnel (Admin EVEO)</option>
                <option value="full" data-en="Full-Tunnel (All Traffic)">Full-Tunnel (Todo Tráfego)</option>
              </select>
              <button id="btn-wg-add-peer" type="button" data-en="Generate Peer + PSK" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer">Gerar Peer + PSK</button>
            </div>
          </div>
          <div class="glass-card rounded-2xl p-4 space-y-3 xl:col-span-5">
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-terminal text-clinical-500"></i> <span data-en="Allowed SSH Rules (2247/tcp · Deny-by-Default)">Regras SSH Permitidas (2247/tcp · Deny-by-Default)</span></h3>
            <div id="sec-ssh-rules" class="space-y-1.5 text-xs font-mono"></div>
          </div>
        </div>
      </div>

      <!-- SUBPANEL 5: LOGS SOC (LOKI) -->
      <div id="sec-subpanel-logs" class="hidden space-y-4">
        <div class="glass-card rounded-2xl p-4 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-sm font-bold text-foreground" data-en="SOC Streams in Loki (SSH Auth / Fail2ban / HTTP 401-5xx)">Streams SOC no Loki (SSH Auth / Fail2ban / HTTP 401-5xx)</h3>
            <button id="btn-export-sec-loki" type="button" class="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-muted text-foreground text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"><i class="fa-solid fa-download"></i> <span data-en="Export">Exportar</span></button>
          </div>
          <div id="sec-loki-logs" class="space-y-1 max-h-[540px] overflow-y-auto scroll-slim font-mono text-[11px]"></div>
        </div>
      </div>
    </section>

    <!-- ================= TAB: UPTIME, TEMPO & TRAEFIK ================= -->
    <section id="tab-uptime" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-wave-square text-status-success"></i> <span data-en="Availability (Uptime Kuma), Tracing (Tempo) & Traefik Edge">Disponibilidade (Uptime Kuma), Tracing (Tempo) &amp; Traefik Edge</span></h2>
        <div class="flex gap-2">
          <button id="btn-reload-uptime" type="button" data-en="Refresh Kuma & Tempo" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-semibold">Atualizar Kuma &amp; Tempo</button>
          <a href="${uptime}" target="_blank" rel="noopener noreferrer" data-en="Open Uptime Kuma" class="px-3 py-1.5 rounded-lg bg-emerald-500/15 text-status-success border border-emerald-500/30 text-xs font-medium">Abrir Uptime Kuma</a>
        </div>
      </div>
      <div id="uptime-kpis" class="grid grid-cols-2 md:grid-cols-4 gap-4"></div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <h3 class="text-sm font-bold text-foreground" data-en="All Uptime Kuma Monitors (Live SQLite)">Todos os Monitores do Uptime Kuma (SQLite ao vivo)</h3>
        <div id="uptime-kuma-table" class="overflow-x-auto max-h-[420px] overflow-y-auto scroll-slim" data-en="Loading monitors…">Carregando monitores…</div>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground" data-en="Traefik Top Routers (live req/s)">Traefik Top Routers (req/s ao vivo)</h3>
          <div id="uptime-traefik-routers" class="overflow-x-auto"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground" data-en="Grafana Tempo — Recent Traces (OTel)">Grafana Tempo — Traces Recentes (OTel)</h3>
          <div id="uptime-tempo-traces" class="overflow-x-auto max-h-72 overflow-y-auto scroll-slim"></div>
        </div>
      </div>
    </section>

    <!-- ================= TAB: REDE, BORDA & PQC ================= -->
    <section id="tab-network" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-network-wired text-clinical-500"></i> <span data-en="Network, TCP Sockets, Cloudflare Edge & PQC Posture">Rede, Sockets TCP, Borda Cloudflare &amp; Postura PQC</span></h2>
        <a href="${coolify}/analytics" target="_blank" rel="noopener noreferrer" data-en="Coolify HTTP Analytics" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground">HTTP Analytics Coolify</a>
      </div>
      <div id="net-kpis" class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5"></div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground" data-en="HTTP Rate by Status & Top Traefik Routers">Taxa HTTP por Status &amp; Top Routers Traefik</h3>
          <div id="net-traefik" class="space-y-3 text-xs overflow-x-auto"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground" data-en="Cloudflare Tunnel, PQC TLS & DOCKER_EXT_GUARD Firewall">Túnel Cloudflare, TLS PQC &amp; Firewall DOCKER_EXT_GUARD</h3>
          <div id="net-firewall" class="space-y-2 text-xs overflow-x-auto"></div>
        </div>
      </div>
    </section>

    <!-- ================= TAB: BANCOS & STORAGE NVME ================= -->
    <section id="tab-storage" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-server text-clinical-500"></i> <span data-en="Databases, RAID/NVMe IOPS & Swap Pressure">Bancos de Dados, RAID/NVMe IOPS &amp; Pressão de Swap</span></h2>
        <a href="/visoes/ssd-server-1" data-nav-tab="ssd-server" class="px-3 py-1.5 rounded-lg bg-clinical-500/12 hover:bg-clinical-500/20 text-clinical-600 dark:text-clinical-500 border border-clinical-500/35 text-xs font-semibold"><i class="fa-solid fa-broom mr-1"></i> <span data-en="Arm / Select Disk Cleanup →">Armar / Selecionar Limpeza de Disco →</span></a>
      </div>
      <div id="storage-kpis" class="grid grid-cols-2 md:grid-cols-4 gap-4"></div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <h3 class="text-sm font-bold text-foreground" data-en="I/O & SMART per NVMe / RAID Device (md0)">I/O &amp; SMART por Dispositivo NVMe / RAID (md0)</h3>
        <div id="storage-disk-io" class="overflow-x-auto"></div>
      </div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <h3 class="text-sm font-bold text-foreground" data-en="Database, Cache & Object Storage Containers (PostgreSQL, TimescaleDB, Redis, Neo4j, MinIO, Qdrant)">Containers de Bancos, Caches &amp; Object Storage (PostgreSQL, TimescaleDB, Redis, Neo4j, MinIO, Qdrant)</h3>
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <select id="storage-db-sys-filter" aria-label="Filtrar por sistema" data-en-aria-label="Filter by system" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
              <option value="all" data-en="All systems">Todos os sistemas</option>
            </select>
            <select id="storage-db-svc-filter" aria-label="Filtrar por serviço" data-en-aria-label="Filter by service" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
              <option value="all" data-en="All services">Todos os serviços</option>
            </select>
            <input id="storage-db-search" type="search" placeholder="Filtrar container…" data-en-placeholder="Filter container…" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground placeholder-muted-foreground w-40">
            <span id="storage-db-count" class="text-[11px] font-mono text-muted-foreground"></span>
          </div>
        </div>
        <div id="storage-dbs" class="overflow-x-auto"></div>
      </div>
    </section>

    <!-- ================= TAB: HOST & NVME ================= -->
    <section id="tab-host" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-server text-clinical-500"></i> <span data-en="Host & Hardware (Node Exporter Full)">Host &amp; Hardware (Node Exporter Full)</span></h2>
        <a href="${grafana}/d/rYdddlPWk/node-exporter-full" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-status-warning/15 hover:bg-status-warning/25 text-status-warning border border-status-warning/35 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> <span data-en="Open Node Exporter in Grafana">Abrir Node Exporter no Grafana</span></a>
      </div>
      <div id="host-stats" class="grid grid-cols-2 md:grid-cols-4 gap-4"></div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <h3 class="text-sm font-bold text-foreground" data-en="Memory, Swap & Network Breakdown">Detalhamento de Memória, Swap e Rede</h3>
        <div id="host-breakdown" class="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs"></div>
      </div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <h3 class="text-sm font-bold text-foreground"><i class="fa-solid fa-hard-drive text-status-warning mr-1.5"></i> <span data-en="NVMe Disk Health (SMART)">Saúde dos Discos NVMe (SMART)</span></h3>
        <div id="host-nvme" class="overflow-x-auto"></div>
      </div>
    </section>

    <!-- ================= TAB: CONTAINERS ================= -->
    <section id="tab-containers" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-cubes text-clinical-500"></i> <span data-en="Docker Containers (cAdvisor Exporter)">Containers Docker (cAdvisor Exporter)</span></h2>
        <div class="flex flex-wrap items-center gap-2">
          <input id="container-filter" type="search" placeholder="Filtrar container ou projeto…" data-en-placeholder="Filter container or project…" class="px-3 py-1.5 rounded-lg bg-background border border-border text-xs text-foreground placeholder-muted-foreground focus:outline-none focus:border-clinical-500">
          <a href="${coolify}/terminal" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground"><i class="fa-solid fa-terminal mr-1"></i> <span data-en="Coolify Terminal">Terminal Coolify</span></a>
          <a href="${grafana}/d/pMEd7m0Mz/cadvisor-exporter" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-status-warning/15 hover:bg-status-warning/25 text-status-warning border border-status-warning/35 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> <span data-en="Open cAdvisor in Grafana">Abrir cAdvisor no Grafana</span></a>
        </div>
      </div>
      <div id="containers-projects" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3"></div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground" data-en="Top 15 Containers by Memory">Top 15 Containers por Memória</h3>
          <div id="containers-mem" class="space-y-2"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground" data-en="Top 15 Containers by CPU">Top 15 Containers por CPU</h3>
          <div id="containers-cpu" class="space-y-2"></div>
        </div>
      </div>
    </section>

    <!-- ================= TAB: BACKUPS R2 ================= -->
    <section id="tab-backups" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-database text-status-success"></i> <span data-en="Immutable Backups — All Restic (R2) & Coolify S3 Databases">Backups Imutáveis — Todos os Bancos Restic (R2) &amp; Coolify S3</span></h2>
        <div class="flex flex-wrap gap-2 text-xs">
          <button id="btn-bkp-factory" type="button" data-en="Trigger Ars Factory Restic" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold">Disparar Ars Factory Restic</button>
          <button id="btn-bkp-colibri" type="button" data-en="Trigger Colibri PG" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold">Disparar Colibri PG</button>
          <button id="btn-bkp-unlock" type="button" data-en="Safe Restic Unlock" class="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold">Restic Unlock Seguro</button>
          <a href="${grafana}/d/backups-pqc-r2/" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-status-warning/15 hover:bg-status-warning/25 text-status-warning border border-status-warning/35 font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> <span data-en="Open Backups in Grafana">Abrir Backups no Grafana</span></a>
        </div>
      </div>
      <pre id="backups-ops-output" class="hidden ops-output p-3 rounded-lg bg-muted/40 border border-border text-[11px] text-status-success max-h-48 overflow-y-auto"></pre>
      <div id="backups-kpis" class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5"></div>
      <div class="grid grid-cols-1 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground" data-en="All Uploaded Dumps / Databases (Latest Restic Run)">Todos os Dumps / Bancos Enviados (Última Execução Restic)</h3>
          <div id="backups-items" class="max-h-[520px] overflow-y-auto scroll-slim"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground" data-en="Coolify Backup Routines (S3 / R2)">Rotinas de Backup Coolify (S3 / R2)</h3>
          <div id="backups-coolify" class="max-h-[520px] overflow-y-auto scroll-slim"></div>
        </div>
      </div>
    </section>

    <!-- ================= TAB: LOGS (LOKI) ================= -->
    <section id="tab-logs" class="tab-panel hidden space-y-4">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-terminal text-clinical-500"></i> <span data-en="Real-Time Logs Explorer (Loki)">Central de Logs em Tempo Real (Loki)</span></h2>
        <a href="${grafana}/d/docker-logs-explorer/" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-status-warning/15 hover:bg-status-warning/25 text-status-warning border border-status-warning/35 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> <span data-en="Open Loki in Grafana">Abrir Loki no Grafana</span></a>
      </div>
      <div class="glass-card rounded-2xl p-4 flex flex-wrap items-end gap-3 text-xs">
        <label class="flex flex-col gap-1 text-muted-foreground"><span data-en="Source">Fonte</span>
          <select id="log-job" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
            <option value="all" data-en="All">Todas</option>
            <option value="docker">docker</option>
            <option value="backup">backup</option>
            <option value="security">security</option>
            <option value="system">system</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-muted-foreground"><span data-en="Severity">Severidade</span>
          <select id="log-level" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
            <option value="all" data-en="All">Todas</option>
            <option value="error">Error / Fail</option>
            <option value="warn">Warn</option>
            <option value="info">Info</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-muted-foreground"><span data-en="Window">Janela</span>
          <select id="log-since" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
            <option value="15m">15 min</option>
            <option value="1h" selected data-en="1 hour">1 hora</option>
            <option value="6h" data-en="6 hours">6 horas</option>
            <option value="24h" data-en="24 hours">24 horas</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-muted-foreground"><span data-en="Limit">Limite</span>
          <select id="log-limit" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
            <option value="50">50</option>
            <option value="100" selected>100</option>
            <option value="200">200</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-muted-foreground flex-1 min-w-[200px]"><span data-en="Literal search">Busca literal</span>
          <input id="log-query" type="search" maxlength="120" placeholder="ex.: postgres, timeout, 502, backup…" data-en-placeholder="e.g., postgres, timeout, 502, backup…" class="px-3 py-1.5 rounded-lg bg-background border border-border text-foreground placeholder-muted-foreground">
        </label>
        <button id="btn-fetch-logs" type="button" data-en="Query" class="px-4 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-semibold">Consultar</button>
      </div>
      <div class="glass-card rounded-2xl p-4 space-y-2">
        <div class="flex flex-wrap justify-between items-center gap-2 text-[11px] text-muted-foreground font-mono">
          <span id="log-selector" data-en="Selector: —">Seletor: —</span>
          <div class="flex items-center gap-2">
            <span id="log-count" data-en="0 lines">0 linhas</span>
            <button id="btn-export-logs" type="button" class="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-muted text-foreground font-sans text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"><i class="fa-solid fa-download"></i> <span data-en="Export">Exportar</span></button>
          </div>
        </div>
        <div id="logs-list" class="space-y-1 max-h-[540px] overflow-y-auto scroll-slim font-mono text-[11px]" data-en="Click Query or wait for logs to load…">Clique em Consultar ou aguarde o carregamento…</div>
      </div>
    </section>

    <!-- ================= TAB: PLATAFORMAS 360 ================= -->
    <section id="tab-platforms" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-diagram-project text-clinical-500"></i> <span data-en="360° Platforms — All 11 Systems + EVEO Infra">Plataformas 360° — Todos os 11 Sistemas + Infra EVEO</span></h2>
        <div class="flex flex-wrap gap-2">
          <a href="${grafana}/d/eveo-all-systems-360/" target="_blank" rel="noopener noreferrer" data-en="Global 360° Overview" class="px-3 py-1.5 rounded-lg bg-status-success/15 hover:bg-status-success/25 text-status-success border border-status-success/30 text-xs font-medium">Visão Global 360°</a>
          <a href="${grafana}/d/eveo-infra-platform-360/" target="_blank" rel="noopener noreferrer" data-en="EVEO Infra 360°" class="px-3 py-1.5 rounded-lg bg-clinical-500/12 hover:bg-clinical-500/20 text-clinical-600 dark:text-clinical-500 border border-clinical-500/35 text-xs font-medium">Infra EVEO 360°</a>
          <a href="${grafana}/d/docker-logs-explorer/" target="_blank" rel="noopener noreferrer" data-en="Loki Logs" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground">Logs Loki</a>
          <a href="${grafana}/d/cybersecurity-threat-soc/" target="_blank" rel="noopener noreferrer" data-en="Cybersecurity SOC" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground">SOC Cibersegurança</a>
          <a href="${coolify}/analytics" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground">HTTP Analytics</a>
          <a href="${uptime}" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground">Uptime Kuma</a>
        </div>
      </div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-layer-group text-clinical-500"></i> <span data-en="Grafana 360° &amp; Internal Console by Ecosystem (11 Systems + EVEO Infra)">Dashboards Grafana 360° &amp; Painel Interno por Ecossistema (11 Sistemas + Infra EVEO)</span></h3>
          <span class="text-[11px] font-mono text-muted-foreground" data-en="Live health + direct links">Saúde ao vivo + links diretos</span>
        </div>
        <div id="plat-grafana-grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 text-xs">
          <a href="${grafana}/d/eveo-all-systems-360/" target="_blank" rel="noopener noreferrer" class="link-tile rounded-xl bg-clinical-500/10 border border-clinical-500/35 p-3 block">
            <div class="flex items-center justify-between gap-2">
              <strong class="text-foreground" data-en="Global 360° (12 Ecosystems)">Visão Global 360° (12 Ecossistemas)</strong>
              <span class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-clinical-500/15 text-clinical-600 dark:text-clinical-500">Grafana</span>
            </div>
            <p class="text-[11px] text-muted-foreground mt-1" data-en="Consolidated fleet health, HTTP probes, containers and alerts across the entire server.">Matriz consolidada de saúde, sondas HTTP, containers e alertas de todo o servidor.</p>
          </a>
          ${SYSTEM_DEFINITIONS.map((s) => `<div class="rounded-xl bg-muted/35 border border-border p-3 flex flex-col justify-between gap-2">
            <div>
              <div class="flex items-center justify-between gap-2">
                <strong class="text-foreground" data-en="${escAttr(s.nameEn || s.name)}">${s.name}</strong>
                <span class="text-[10px] font-mono text-muted-foreground">${s.slug}</span>
              </div>
              <p class="text-[11px] text-muted-foreground mt-1" data-en="${escAttr(s.descriptionEn || s.description)}">${s.description}</p>
            </div>
            <div class="flex items-center gap-2 pt-1">
              <a href="${grafana}${s.grafanaPath}" target="_blank" rel="noopener noreferrer" class="px-2 py-1 rounded bg-clinical-500/12 hover:bg-clinical-500/20 text-clinical-600 dark:text-clinical-500 border border-clinical-500/30 text-[10px] font-mono">Grafana 360°</a>
              <a href="/sistemas/${s.slug}" class="px-2 py-1 rounded glass-card hover:bg-muted text-[10px] font-mono text-foreground" data-en="360° Detail">Detalhe 360°</a>
            </div>
          </div>`).join("")}
        </div>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground" data-en="HTTP Probes & SSL Validity (Blackbox)">Sondas HTTP &amp; Validade SSL (Blackbox)</h3>
          <div id="plat-probes" class="space-y-2 text-xs"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground" data-en="Data Freshness (Pipelines)">Frescor de Dados (Pipelines)</h3>
          <div id="plat-freshness" class="space-y-2 text-xs"></div>
        </div>
      </div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <h3 class="text-sm font-bold text-foreground" data-en="Running Containers by Ecosystem / Coolify Project">Containers Ativos por Ecossistema / Projeto Coolify</h3>
        <div id="plat-projects" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs"></div>
      </div>
    </section>

    <!-- ================= TAB: ARS FACTORY ================= -->
    <!-- ================= TAB: CATÁLOGO ================= -->
    <section id="tab-catalog" class="tab-panel hidden space-y-5">
      <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-grip text-clinical-500"></i> <span data-en="Full Monitoring & APIs Catalog">Catálogo Completo de Monitoramento &amp; APIs</span></h2>
      <div class="glass-card rounded-2xl p-5 space-y-3">
        <h3 class="text-sm font-bold text-foreground" data-en="Dedicated View Pages (/visoes/*)">Páginas de Visões Dedicadas (/visoes/*)</h3>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          ${VIEW_DEFINITIONS.map((v) => `<a href="/visoes/${v.slug}" class="link-tile rounded-lg bg-muted/35 border border-border p-3 block"><strong class="text-foreground" data-en="${escAttr(v.titleEn || v.title)}">${v.title}</strong><p class="text-[11px] text-muted-foreground mt-1" data-en="${escAttr(v.descriptionEn || v.description)}">${v.description}</p><span class="text-[10px] font-mono text-clinical-600 dark:text-clinical-500 mt-1 inline-block">/visoes/${v.slug}</span></a>`).join("")}
        </div>
      </div>
      <div class="glass-card rounded-2xl p-5 space-y-3">
        <h3 class="text-sm font-bold text-foreground" data-en="Dedicated System Pages (/sistemas/*)">Páginas Dedicadas por Sistema (/sistemas/*)</h3>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 text-xs">
          ${SYSTEM_DEFINITIONS.map((s) => `<a href="/sistemas/${s.slug}" class="link-tile rounded-lg bg-muted/35 border border-border p-3 block"><strong class="text-foreground" data-en="${escAttr(s.nameEn || s.name)}">${s.name}</strong><p class="text-[11px] text-muted-foreground mt-1" data-en="${escAttr(s.descriptionEn || s.description)}">${s.description}</p><span class="text-[10px] font-mono text-clinical-600 dark:text-clinical-500 mt-1 inline-block">/sistemas/${s.slug}</span></a>`).join("")}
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
        <a href="/api/v1/monitoring/services" target="_blank" rel="noopener noreferrer" data-en="JSON Catalog" class="hover:text-foreground">Catálogo JSON</a>
      </span>
    </footer>
    </div>
  </div>

  <script nonce="${nonce}">
    const PALETTES = ${palettesJson};
    const TAB_META = {
      overview: ['Visão 360°', 'Resumo executivo em tempo real da nuvem EVEO, containers, backups R2 e defesa SOC', '360° Overview', 'Real-time executive summary of EVEO Cloud, containers, R2 backups, and SOC defense'],
      'governance-360': ['Governança Sistêmica 360°', 'Controle unificado em tempo real de CPU, Memória/Swap e Rede QoS por sistema, serviço e container', 'Systemic Governance 360°', 'Unified real-time control plane for CPU, Memory/Swap, and Network QoS across all systems and containers'],
      'slo-incidents': ['SLOs, Error Budgets & Incidentes', 'Objetivos de nível de serviço (SLOs), burn-rate, incidentes (MTTA/MTTR), On-Call e Runbooks', 'SLOs, Error Budgets & Incidents', 'Service Level Objectives, burn-rate tracking, incident lifecycle (MTTA/MTTR), On-Call, and Runbooks'],
      'p1-intel': ['AIOps RCA, DORA & CNAPP', 'Correlação causal AIOps, scorecard DORA por sistema e postura Docker CIS Benchmark', 'AIOps RCA, DORA & CNAPP', 'AIOps causal root-cause correlation, per-system DORA scorecard, and Docker CIS Benchmark posture'],
      'p2-synthetics': ['Synthetics & Service Map', 'Jornadas sintéticas HTTP/JSON e topologia de dependências Tempo/OTel', 'Synthetics & Service Map', 'HTTP/JSON synthetic journeys and Tempo/OTel dependency topology'],
      'omni-finops': ['Omnichannel & FinOps 360°', 'Roteador omnichannel de alertas e rateio de custos FinOps por sistema', 'Omnichannel & FinOps 360°', 'Omnichannel alert router and per-system FinOps cost allocation'],
      'fase-b': ['Self-Healing, RUM & Filas', 'Auto-remediação fechada, Core Web Vitals (RUM), filas e Status Page', 'Self-Healing, RUM & Queues', 'Closed-loop self-healing, RUM Core Web Vitals, queues, and Status Page'],
      'team-ops': ['Tarefas & Radar 360°', 'Controle de tarefas Dev & Suporte (Kanban, SLA, WIP, Sistemas) + Radar Coolify, IDEs, terminais e agentes', 'Team Tasks & Activity Radar', 'Dev & Support task control (Kanban, SLA, WIP, Systems) + Coolify, IDE, terminal, and agent radar'],
      'users-rbac': ['Usuários & Acessos RBAC', 'Cadastro da equipe, papéis RBAC, permissões granulares, escopo por sistema e sessões', 'Users & RBAC Access', 'Team directory, RBAC roles, granular permissions, per-system scopes, and active sessions'],
      systems: ['Sistemas em Produção', 'Inventário unificado dos 12 projetos e stacks em operação na EVEO', 'Production Systems', 'Unified inventory of all 12 projects and active stacks running on EVEO'],
      system: ['Detalhe do Sistema', 'Containers, logs recentes, saúde HTTP e backups dedicados do sistema', 'System Detail', 'Containers, recent logs, HTTP health, and system-dedicated backups'],
      incidents: ['Incidentes & Correções', 'Guardião Hermes, containers anômalos, reinício seguro de serviços systemd e trilha de auditoria', 'Incidents & Remediation', 'Hermes Guardian, anomalous containers, safe systemd service restart, and audit trail'],
      'ssd-server': ['SSD Server 1 · Armazenamento', 'Guardião de Armazenamento armável, Docker Prune seletivo e limpeza controlada de disco', 'SSD Server 1 · Storage', 'Armable Storage Guard, selective Docker Prune, and controlled disk cleanup'],
      'memory-server': ['Memoria Server 1 · RAM & Swap', 'Governança global de RAM, Swap, Pressão Kernel PSI e tetos cgroup v2 nos 12 ecossistemas', 'Memory Server 1 · RAM & Swap', 'Global RAM, Swap, Kernel PSI pressure, and cgroup v2 limits across all 12 ecosystems'],
      'cpu-server': ['CPU Server 1 · vCPU & Shares', 'Governança global de vCPU, shares cgroup v2, throttle e balanceamento entre ecossistemas', 'CPU Server 1 · vCPU & Shares', 'Global vCPU, cgroup v2 shares, throttling, and ecosystem balancing'],
      security: ['SOC & Cibersegurança', 'CrowdSec, Fail2ban SSH, auditoria PQC Enterprise, integridade e manutenção controlada', 'SOC & Cybersecurity', 'CrowdSec, Fail2ban SSH, Enterprise PQC audit, integrity FIM, and controlled maintenance'],
      uptime: ['Uptime & Rastreamento Tempo', 'Monitores Uptime Kuma e traces distribuídos OpenTelemetry / Grafana Tempo', 'Uptime & Tempo Tracing', 'Uptime Kuma monitors and OpenTelemetry / Grafana Tempo distributed traces'],
      network: ['Rede, Borda & PQC', 'Cloudflared, Traefik Edge, TLS pós-quântico e regras nftables/ipset', 'Network, Edge & PQC', 'Cloudflared, Traefik Edge, post-quantum TLS, and nftables/ipset rules'],
      storage: ['Bancos & Storage NVMe', 'Saúde SMART NVMe, PostgreSQL/TimescaleDB, Redis e volumes persistentes', 'Databases & NVMe Storage', 'NVMe SMART health, PostgreSQL/TimescaleDB, Redis, and persistent volumes'],
      host: ['Host & Hardware NVMe', 'CPU, RAM, Swap, carga do kernel, discos montados e temperaturas SMART', 'Host & NVMe Hardware', 'CPU, RAM, Swap, kernel load average, mounted disks, and SMART temperatures'],
      containers: ['Containers Docker', 'Uso de CPU, memória e status dos containers em execução no servidor', 'Docker Containers', 'CPU, memory usage, and container status running across the server'],
      backups: ['Backups PQC R2', 'Snapshots Restic criptografados no Cloudflare R2 e disparos sob demanda', 'PQC R2 Backups', 'Encrypted Restic snapshots on Cloudflare R2 and on-demand backup triggers'],
      logs: ['Central de Logs (Loki)', 'Consulta e filtragem estruturada em tempo real nos logs agregados pelo Loki', 'Logs Explorer (Loki)', 'Real-time structured query and filtering across aggregated Loki log streams'],
      platforms: ['Plataformas 360°', 'Painéis Grafana, Uptime Kuma e consoles operacionais dedicados', '360° Platforms', 'Grafana dashboards, Uptime Kuma, and dedicated operational consoles'],
      catalog: ['Catálogo de Visões & APIs', 'Mapa completo das rotas /visoes/*, /sistemas/* e endpoints de observabilidade', 'Views & APIs Catalog', 'Complete directory of /visoes/*, /sistemas/* routes, and observability endpoints']
    };
    const STATUS_LABELS = {
      queued: ['Na fila', 'Queued'],
      simulated: ['Simulado', 'Simulated'],
      cancelled: ['Cancelado', 'Cancelled']
    };
    const SHARED_PALETTE_KEYS = {
      'palette.buttonAria': ['Paleta de cores', 'Color palette'],
      'palette.buttonTitle': ['Alterar paleta de cores', 'Change color palette'],
      'palette.dialogAria': ['Seletor de paleta de cores', 'Color palette selector'],
      'palette.heading': ['Paleta do Workspace', 'Workspace Palette']
    };
    const byId = (id) => document.getElementById(id);
    const hasDomLists = typeof document.querySelectorAll === 'function';
    const hasSvg = typeof document.createElementNS === 'function';

    function getLang() {
      if (typeof document !== 'undefined' && document.documentElement) {
        const ds = document.documentElement.dataset && document.documentElement.dataset.lang;
        if (ds === 'en' || ds === 'pt') return ds;
        if (document.documentElement.lang === 'en') return 'en';
      }
      return 'pt';
    }
    function t(pt, en) { return getLang() === 'en' ? en : pt; }
    function localeCode() { return getLang() === 'en' ? 'en-US' : 'pt-BR'; }
    function getTabMeta(tab) {
      const m = TAB_META[tab] || TAB_META.overview;
      const en = getLang() === 'en';
      return [en ? m[2] : m[0], en ? m[3] : m[1]];
    }

    let currentTab = 'overview';
    let currentSystemSlug = '';
    let currentRange = '1h';
    let autoEnabled = true;
    let lastOverview = null;
    let lastMetrics = null;
    let lastJobs = { tasks: null, builds: null };
    let lastKumaTempo = null;
    let lastSecLive = null;
    let lastOpsLive = null;
    let lastSystemDetail = null;
    let lastLogs = null;
    let lastSeriesData = {};
    let refreshTimer = null;
    let lastRefreshAt = 0;
    let lastOverviewFetchedAt = 0;
    let lastSeriesFetchedAt = 0;
    let lastJobsFetchedAt = 0;
    const STATIC_POLL_TABS = new Set(['backups', 'host', 'containers', 'network', 'storage', 'systems', 'platforms', 'catalog', 'factory']);
    function nextRefreshIntervalMs() {
      return STATIC_POLL_TABS.has(currentTab) ? 60000 : 30000;
    }
    function autoIntervalLabel() {
      return autoEnabled ? ('Auto ' + Math.round(nextRefreshIntervalMs() / 1000) + 's') : t('Pausado', 'Paused');
    }
    function updateAutoLabel() {
      const autoLbl = byId('auto-label');
      if (autoLbl) autoLbl.textContent = autoIntervalLabel();
    }
    function scheduleNextRefresh(delayMs) {
      if (refreshTimer) {
        clearTimeout(refreshTimer);
        refreshTimer = null;
      }
      if (!autoEnabled) return;
      if (hasDomLists && typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      refreshTimer = setTimeout(() => void refresh(false), Math.max(1000, delayMs ?? nextRefreshIntervalMs()));
    }
    let dgState = { disk: null, config: null, activeDeploys: null, candidates: [], selected: new Set() };
    let mgState = { global: null, system: null, editing: null, slotId: null, outId: null };

    function getCurrentPalette() {
      const p = (typeof document !== 'undefined' && document.documentElement && document.documentElement.dataset && document.documentElement.dataset.palette) || 'slate-blue';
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
        sideBtn.title = right
          ? t('Mover barra lateral para a esquerda', 'Move sidebar to the left')
          : t('Mover barra lateral para a direita', 'Move sidebar to the right');
      }
    }

    function shouldSkipDynamicEl(el) {
      if (!el || !el.id) return false;
      if (el.id === 'ops-action-output') return el.dataset.touched === '1';
      if (el.id === 'readiness') return lastMetrics !== null;
      if (['ov-disk-sub', 'ov-services', 'ov-targets', 'ov-nvme-hermes'].includes(el.id)) return lastOverview !== null;
      if (el.id === 'sys-title') return currentSystemSlug !== '';
      if (el.id === 'ops-anomalies') return lastOpsLive !== null;
      if (['dg-policy-msg', 'dg-selected-summary', 'dg-candidates-table'].includes(el.id)) return dgState.disk !== null;
      if (['mg-swap-gate-msg', 'mg-containers-table', 'sys-memory-table'].includes(el.id)) return mgState.global !== null || mgState.system !== null;
      if (['sec-live-summary', 'sec-maint-status'].includes(el.id)) return lastSecLive !== null;
      if (el.id === 'uptime-kuma-table') return lastKumaTempo !== null;
      if (['log-selector', 'log-count', 'logs-list'].includes(el.id)) return lastLogs !== null;
      return false;
    }

    function applyStaticI18n() {
      if (!hasDomLists) return;
      const lang = getLang();
      const en = lang === 'en';
      const idx = en ? 1 : 0;
      if (document.documentElement) {
        document.documentElement.lang = en ? 'en' : 'pt-BR';
        document.documentElement.dataset.lang = lang;
      }
      document.title = en
        ? 'Ars Factory | 360° Mission Control & Observability'
        : 'Ars Factory | Painel 360° Mission Control & Observability';

      document.querySelectorAll('[data-en]').forEach((el) => {
        if (shouldSkipDynamicEl(el)) return;
        if (el.dataset.pt === undefined) el.dataset.pt = el.textContent || '';
        el.textContent = en ? el.dataset.en : el.dataset.pt;
      });
      document.querySelectorAll('[data-en-placeholder]').forEach((el) => {
        if (el.dataset.ptPlaceholder === undefined) el.dataset.ptPlaceholder = el.getAttribute('placeholder') || '';
        el.setAttribute('placeholder', en ? el.dataset.enPlaceholder : el.dataset.ptPlaceholder);
      });
      document.querySelectorAll('[data-en-title]').forEach((el) => {
        if (el.dataset.ptTitle === undefined) el.dataset.ptTitle = el.getAttribute('title') || '';
        el.setAttribute('title', en ? el.dataset.enTitle : el.dataset.ptTitle);
      });
      document.querySelectorAll('[data-en-aria-label]').forEach((el) => {
        if (el.dataset.ptAriaLabel === undefined) el.dataset.ptAriaLabel = el.getAttribute('aria-label') || '';
        el.setAttribute('aria-label', en ? el.dataset.enAriaLabel : el.dataset.ptAriaLabel);
      });
      document.querySelectorAll('[data-i18n]').forEach((el) => {
        const pair = SHARED_PALETTE_KEYS[el.dataset.i18n];
        if (pair) el.textContent = pair[idx];
      });
      document.querySelectorAll('[data-i18n-title]').forEach((el) => {
        const pair = SHARED_PALETTE_KEYS[el.dataset.i18nTitle];
        if (pair) el.setAttribute('title', pair[idx]);
      });
      document.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
        const pair = SHARED_PALETTE_KEYS[el.dataset.i18nAriaLabel];
        if (pair) el.setAttribute('aria-label', pair[idx]);
      });

      const langLbl = byId('lang-code-label');
      if (langLbl) langLbl.textContent = en ? 'EN' : 'PT';
      const langBtn = byId('btn-lang-toggle');
      if (langBtn) {
        langBtn.setAttribute('aria-label', en ? 'Switch language to Portuguese (PT-BR)' : 'Mudar idioma para Inglês (EN-US)');
        langBtn.setAttribute('title', en ? 'Switch to Português' : 'Mudar para English');
      }
      updateAutoLabel();

      const meta = getTabMeta(currentTab);
      const pt = byId('page-title');
      const ps = byId('page-subtitle');
      if (pt) pt.textContent = meta[0];
      if (ps) {
        const demo = document.body?.dataset?.demoMode === '1';
        ps.textContent = currentTab === 'overview'
          ? (en
            ? 'EVEO Cloud · Observability & Cybersecurity · ' + (demo ? 'Demo mode' : 'Operations & Control')
            : 'EVEO Cloud · Observabilidade & Cibersegurança · ' + (demo ? 'Modo demonstrativo' : 'Operação & Controle'))
          : meta[1];
      }
      try {
        applySidebarSide(localStorage.getItem('ars-factory-sidebar-side') || 'left');
      } catch {}
    }

    function renderPaletteChrome() {
      if (!hasDomLists) return;
      const current = getCurrentPalette();
      const dark = isDarkMode();
      const en = getLang() === 'en';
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
          el('span', 'block text-xs font-bold leading-snug', en ? (p.labelEn || p.label) : p.label),
          el('span', 'block text-[11px] text-muted-foreground leading-snug mt-0.5', en ? (p.descriptionEn || p.description) : p.description)
        );
        btn.append(dots, copy);
        if (active) btn.append(el('i', 'fa-solid fa-check text-clinical-500 text-xs shrink-0 mt-0.5'));

        btn.addEventListener('click', () => {
          document.documentElement.dataset.palette = p.id;
          try {
            localStorage.setItem('ars-ui-palette', p.id);
            localStorage.setItem('ars-factory-palette', p.id);
          } catch {}
          byId('palette-popover')?.classList.add('hidden');
          byId('btn-palette-toggle')?.setAttribute('aria-expanded', 'false');
          byId('palette-chevron')?.classList.remove('rotate-180');
          renderPaletteChrome();
          redrawCachedSparklines();
          persistWorkspacePrefs();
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
      return new Date(ts * 1000).toLocaleString(localeCode(), { dateStyle: 'short', timeStyle: 'short' });
    }

    function fmtDuration(secs) {
      if (secs === null || secs === undefined) return '—';
      const m = Math.floor(secs / 60), s = Math.round(secs % 60);
      return m > 0 ? m + 'm ' + s + 's' : s + 's';
    }

    function badge(ok, okText, failText) {
      const span = el('span', 'inline-block whitespace-nowrap px-2 py-0.5 rounded-full text-[10px] font-semibold border ');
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
        host.textContent = t('Sem dados no intervalo', 'No data in range');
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
        const td = el('td', 'py-4 px-2.5 text-muted-foreground text-center', t('Sem registros no momento.', 'No records at the moment.'));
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
      if (!items.length) return [el('p', 'text-xs text-muted-foreground py-3', t('Nenhum container correspondente.', 'No matching containers.'))];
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
      const en = getLang() === 'en';
      const a = linkEl(item.url, 'link-tile rounded-xl bg-muted/35 border border-border p-3.5 flex flex-col justify-between gap-2');
      const top = el('div', 'flex items-center justify-between gap-2');
      top.append(
        el('strong', 'text-xs font-bold text-foreground', en ? (item.nameEn || item.name) : item.name),
        el('i', 'fa-solid fa-arrow-up-right-from-square text-[11px] text-clinical-500')
      );
      const desc = el('p', 'text-[11px] text-muted-foreground leading-snug', en ? (item.descriptionEn || item.description) : item.description);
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
      const head = '[' + new Date().toLocaleTimeString(localeCode()) + '] ' + label + ' -> HTTP ' + res.status + (res.ok ? ' (OK)' : t(' (FALHA)', ' (FAILED)'));
      const parts = [head, res.data?.stdout, res.data?.stderr, res.data?.error].filter(Boolean);
      return parts.join('\\n');
    }

    function downloadTextFile(filename, content) {
      if (typeof document === 'undefined' || typeof Blob === 'undefined') return;
      const blob = new Blob([String(content || '')], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    async function runOpsAction(payload, label, outputId) {
      const targetId = outputId || 'ops-action-output';
      const out = byId(targetId);
      const wrap = targetId === 'sys-ops-output' ? byId('sys-ops-output-wrap') : null;
      const titleEl = targetId === 'sys-ops-output' ? byId('sys-ops-output-title') : null;
      if (wrap) wrap.classList.remove('hidden');
      if (titleEl) titleEl.textContent = label;
      if (out) {
        out.dataset.touched = '1';
        out.classList.remove('hidden');
        out.textContent = t('Executando ', 'Executing ') + label + '…';
        try { (wrap || out).scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
      }
      const res = await postJson('/api/v1/ops/actions', payload);
      if (out) {
        out.textContent = formatActionResult(label, res);
        try { (wrap || out).scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
      }
      if (currentTab === 'incidents') await loadOpsLive();
      if (currentTab === 'overview' || currentTab === 'backups') await loadOverview();
      return res;
    }

    async function runSecurityAction(payload, label, outputId) {
      const out = byId(outputId || 'sec-action-output');
      if (out) {
        out.classList.remove('hidden');
        out.textContent = t('Executando ', 'Executing ') + label + '…';
        try { out.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
      }
      const res = await postJson('/api/v1/security/actions', payload);
      if (out) {
        out.textContent = formatActionResult(label, res);
        try { out.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
      }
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
      const en = getLang() === 'en';
      byId('ov-disk').textContent = h.diskRoot.usedPercent !== null ? h.diskRoot.usedPercent + '%' : '—';
      byId('ov-disk-sub').textContent = fmtBytes(h.diskRoot.availableBytes) + t(' livre', ' free');
      byId('ov-containers').textContent = c.active !== null ? c.active : '—';
      byId('ov-uptime').textContent = 'Uptime ' + fmtUptime(h.uptimeSeconds);
      const bStatus = b.running ? t('Rodando', 'Running') : b.lastSuccess ? 'OK (' + (b.itemsOk ?? '—') + ')' : t('Falha', 'Failed');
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
          byId('ov-alerts-text').textContent = critWarn.length + t(' alerta(s) ativo(s): ', ' active alert(s): ') + critWarn.slice(0, 3).map((x) => x.title).join(' · ');
        }
      }

      const svcList = [...(d.services || [])].sort((a, b) => Number(a.status === 'up') - Number(b.status === 'up'));
      const svcRows = svcList.map((svc) => {
        const row = el('div', 'flex items-center justify-between px-3 py-2 rounded-lg bg-muted/35 border border-border/80');
        row.append(el('span', 'text-foreground font-medium truncate', svc.name));
        const right = el('div', 'flex items-center gap-2 font-mono text-[11px] shrink-0');
        right.append(el('span', 'text-muted-foreground', svc.latencyMs + 'ms'), badge(svc.status === 'up', 'UP', 'DOWN'));
        row.append(right);
        return row;
      });
      if (byId('ov-services-count')) byId('ov-services-count').textContent = svcRows.length > 5 ? ('5 / ' + svcRows.length) : String(svcRows.length || '');
      byId('ov-services').replaceChildren(...svcRows);

      const tgtList = [...(d.prometheusTargets || [])].sort((a, b) => Number(Boolean(a.up)) - Number(Boolean(b.up)));
      const tgtRows = tgtList.map((tItem) => {
        const row = el('div', 'flex items-center justify-between px-3 py-2 rounded-lg bg-muted/35 border border-border/80');
        row.append(el('span', 'text-foreground truncate font-mono text-[11px]', tItem.job), badge(tItem.up, 'UP', 'DOWN'));
        return row;
      });
      if (byId('ov-targets-count')) byId('ov-targets-count').textContent = tgtRows.length > 5 ? ('5 / ' + tgtRows.length) : String(tgtRows.length || '');
      byId('ov-targets').replaceChildren(...(tgtRows.length ? tgtRows : [el('p', 'text-muted-foreground', t('Sem targets.', 'No targets.'))]));

      const nhItems = [];
      for (const n of h.nvme || []) {
        const ok = n.smartOk !== false && (n.mediaErrors ?? 0) === 0;
        const row = el('div', 'flex items-center justify-between px-3 py-2 rounded-lg bg-muted/35 border border-border/80');
        row.append(
          el('span', 'text-foreground font-mono text-[11px]', n.device.replace('/dev/', '')),
          el('span', 'text-muted-foreground font-mono text-[11px]', (n.temperatureC ?? '—') + '°C · ' + t('uso ', 'wear ') + (n.percentageUsed ?? '—') + '%'),
          badge(ok, 'SMART OK', t('ALERTA', 'ALERT'))
        );
        nhItems.push({ ok, node: row });
      }
      for (const g of s.hermesGates || []) {
        const ok = Boolean(g.ok);
        const row = el('div', 'flex items-center justify-between px-3 py-2 rounded-lg bg-muted/35 border border-border/80');
        row.append(el('span', 'text-foreground text-[11px] truncate', 'Hermes gate: ' + g.unit), badge(ok, 'OK', t('FALHA', 'FAILED')));
        nhItems.push({ ok, node: row });
      }
      const nhNodes = nhItems.sort((a, b) => Number(a.ok) - Number(b.ok)).map((x) => x.node);
      if (byId('ov-nh-count')) byId('ov-nh-count').textContent = nhNodes.length > 5 ? ('5 / ' + nhNodes.length) : String(nhNodes.length || '');
      byId('ov-nvme-hermes').replaceChildren(...(nhNodes.length ? nhNodes : [el('p', 'text-muted-foreground', t('Sem telemetria SMART/Hermes.', 'No SMART/Hermes telemetry.'))]));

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
          el('strong', 'text-xs font-bold text-foreground truncate', en ? (sys.nameEn || sys.name) : sys.name),
          el('span', 'px-1.5 py-0.5 rounded text-[10px] font-mono bg-clinical-500/12 text-clinical-600 dark:text-clinical-500 border border-clinical-500/35', sys.containers + ' cnt')
        );
        const mid = el('p', 'text-[11px] text-muted-foreground leading-snug', en ? (sys.descriptionEn || sys.description) : sys.description);
        const bot = el('div', 'flex justify-between text-[10px] font-mono text-muted-foreground pt-1 border-t border-border/70');
        bot.append(
          el('span', '', 'RAM: ' + fmtBytes(sys.memoryBytes)),
          el('span', '', 'CPU: ' + (sys.cpuPercent ?? 0) + '% · Bkp: ' + (sys.backupsCount ?? 0))
        );
        const diskParts = [];
        if ((sys.diskVolumesBytes || 0) > 0) diskParts.push('Vols ' + fmtBytes(sys.diskVolumesBytes));
        if ((sys.diskBindsBytes || 0) > 0) diskParts.push('Dirs ' + fmtBytes(sys.diskBindsBytes));
        if ((sys.diskImagesBytes || 0) > 0) diskParts.push('Imgs ' + fmtBytes(sys.diskImagesBytes));
        const diskRow = el('div', 'flex justify-between items-center gap-2 text-[10px] font-mono pt-1 border-t border-border/50');
        diskRow.append(
          el('span', 'text-foreground font-semibold shrink-0', t('Disco: ', 'Disk: ') + (sys.diskBytes != null ? fmtBytes(sys.diskBytes) : '—')),
          el('span', 'text-muted-foreground truncate', diskParts.join(' · ') || t('Aguardando leitura', 'Awaiting reading'))
        );
        a.append(top, mid, bot, diskRow);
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
        kpiCard(t('CPU Host (', 'Host CPU (') + (h.cpuCores ?? '?') + ' vCPUs)', (h.cpuPercent ?? '—') + '%', 'Load 1m/5m/15m: ' + [h.load.m1, h.load.m5, h.load.m15].join(' / '), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Memória RAM', 'RAM Memory'), (h.memory.usedPercent ?? '—') + '%', fmtBytes(h.memory.usedBytes) + t(' de ', ' of ') + fmtBytes(h.memory.totalBytes), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Swap (cryptswap_lvm)', (h.swap.usedPercent ?? '—') + '%', fmtBytes(h.swap.usedBytes) + t(' de ', ' of ') + fmtBytes(h.swap.totalBytes), 'text-status-warning'),
        kpiCard(t('Uptime do Servidor', 'Server Uptime'), fmtUptime(h.uptimeSeconds), t('Disco /: ', 'Disk /: ') + (h.diskRoot.usedPercent ?? '—') + t('% usado', '% used'), 'text-status-success')
      );
      const memBox = el('div', 'space-y-1.5');
      memBox.append(
        el('p', 'text-foreground/90 font-semibold', t('Memória', 'Memory')),
        el('p', 'font-mono text-muted-foreground', t('Disponível: ', 'Available: ') + fmtBytes(h.memory.availableBytes)),
        el('p', 'font-mono text-muted-foreground', 'Shared (Shmem): ' + fmtBytes(h.memory.sharedBytes)),
        el('p', 'font-mono text-muted-foreground', 'Buffers / Cache: ' + fmtBytes(h.memory.buffersBytes) + ' / ' + fmtBytes(h.memory.cachedBytes))
      );
      const diskBox = el('div', 'space-y-1.5');
      diskBox.append(
        el('p', 'text-foreground/90 font-semibold', t('Armazenamento (/)', 'Storage (/)')),
        el('p', 'font-mono text-muted-foreground', 'Total: ' + fmtBytes(h.diskRoot.totalBytes)),
        el('p', 'font-mono text-muted-foreground', t('Usado: ', 'Used: ') + fmtBytes(h.diskRoot.usedBytes)),
        el('p', 'font-mono text-muted-foreground', t('Livre: ', 'Free: ') + fmtBytes(h.diskRoot.availableBytes))
      );
      const netBox = el('div', 'space-y-1.5');
      netBox.append(
        el('p', 'text-foreground/90 font-semibold', t('Rede Externa', 'External Network')),
        el('p', 'font-mono text-muted-foreground', 'RX: ' + fmtBytes(h.network.rxBytesPerSec) + '/s'),
        el('p', 'font-mono text-muted-foreground', 'TX: ' + fmtBytes(h.network.txBytesPerSec) + '/s'),
        el('p', 'font-mono text-muted-foreground', t('TCP ativos: ', 'Active TCP: ') + (h.network.tcpCurrEstab ?? '—'))
      );
      byId('host-breakdown').replaceChildren(memBox, diskBox, netBox);
      byId('host-nvme').replaceChildren(simpleTable(
        [t('Dispositivo', 'Device'), 'Temp.', t('Desgaste', 'Wear'), 'Spare', t('Erros Mídia', 'Media Errors'), 'I/O Busy', 'Status'],
        (h.nvme || []).map((n) => [
          n.device,
          (n.temperatureC ?? '—') + ' °C',
          (n.percentageUsed ?? '—') + ' %',
          (n.availableSpare ?? '—') + ' %',
          n.mediaErrors ?? '—',
          n.ioUtilPercent !== null && n.ioUtilPercent !== undefined ? n.ioUtilPercent + '%' : '—',
          badge(n.smartOk !== false && (n.mediaErrors ?? 0) === 0, 'OK', t('ALERTA', 'ALERT'))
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
      const loc = localeCode();
      const stateText = b.running ? t('Em andamento', 'Running') : b.lastSuccess ? t('Sucesso', 'Success') : t('Falha', 'Failed');
      const stateColor = b.running ? 'text-clinical-600 dark:text-clinical-500' : b.lastSuccess ? 'text-status-success' : 'text-status-danger';
      byId('backups-kpis').replaceChildren(
        kpiCard(t('Status PQC Restic', 'PQC Restic Status'), stateText, t('Falhas: ', 'Failures: ') + (b.lastFailures ?? '—'), stateColor),
        kpiCard(t('Bancos Enviados', 'Databases Backed Up'), b.itemsOk ?? '—', t('Duração: ', 'Duration: ') + fmtDuration(b.lastDurationSeconds), 'text-foreground'),
        kpiCard('Snapshots R2', b.snapshots ?? '—', t('Deduplicação: ', 'Deduplication: ') + (b.dedupRatio ?? '—') + 'x', 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Tamanho no R2', 'R2 Storage Size'), fmtBytes(b.repoBytes), t('Bruto: ', 'Raw: ') + fmtBytes(b.repoUncompressedBytes), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Última Execução', 'Last Run'), b.lastEndTimestamp ? new Date(b.lastEndTimestamp * 1000).toLocaleDateString(loc) : '—', fmtEpoch(b.lastEndTimestamp), 'text-foreground'),
        kpiCard(t('Último Sucesso', 'Last Success'), b.lastSuccessTimestamp ? new Date(b.lastSuccessTimestamp * 1000).toLocaleDateString(loc) : '—', fmtEpoch(b.lastSuccessTimestamp), 'text-status-success')
      );
      const en = getLang() === 'en';
      byId('backups-items').replaceChildren(simpleTable(
        [
          t('Banco / Dump (', 'Database / Dump (') + (b.topItems || []).length + ')',
          t('Sistema', 'System'),
          t('Criado em', 'Created At'),
          t('Lido', 'Read'),
          t('Novo no R2', 'New on R2'),
          t('Duração', 'Duration')
        ],
        (b.topItems || []).map((i) => [
          el('span', 'break-all', i.item),
          el('span', 'px-1.5 py-0.5 rounded bg-clinical-500/12 text-clinical-600 dark:text-clinical-500 border border-clinical-500/25 text-[10px] whitespace-nowrap', en ? (i.systemNameEn || i.systemName || i.systemSlug || '—') : (i.systemName || i.systemSlug || '—')),
          el('span', 'whitespace-nowrap', fmtEpoch(i.createdAtTimestamp ?? b.lastEndTimestamp)),
          el('span', 'whitespace-nowrap', fmtBytes(i.readBytes)),
          el('span', 'whitespace-nowrap', fmtBytes(i.newBytes)),
          el('span', 'whitespace-nowrap', fmtDuration(i.durationSeconds))
        ])
      ));
      byId('backups-coolify').replaceChildren(simpleTable(
        [t('Banco Coolify', 'Coolify Database'), t('Sistema', 'System'), 'S3/R2', t('Último Sucesso', 'Last Success'), 'Status'],
        (b.coolifyS3 || []).map((cb) => [
          el('span', 'break-all', cb.database),
          el('span', 'px-1.5 py-0.5 rounded bg-clinical-500/12 text-clinical-600 dark:text-clinical-500 border border-clinical-500/25 text-[10px] whitespace-nowrap', en ? (cb.systemNameEn || cb.systemName || cb.systemSlug || '—') : (cb.systemName || cb.systemSlug || '—')),
          el('span', 'whitespace-nowrap', cb.s3 ? t('Sim', 'Yes') : t('Não', 'No')),
          el('span', 'whitespace-nowrap', fmtEpoch(cb.lastSuccessTimestamp)),
          badge(!cb.lastFailed, 'OK', t('FALHA', 'FAILED'))
        ])
      ));
    }

    function renderSecurity(d) {
      if (!d || !d.security) return;
      const s = d.security;
      byId('sec-kpis').replaceChildren(
        kpiCard(t('Decisões CrowdSec', 'CrowdSec Decisions'), s.crowdsecActiveDecisions ?? '—', s.crowdsecOk === false ? t('Consulta falhou', 'Query failed') : t('IPS ativo', 'Active IPS'), s.crowdsecOk === false ? 'text-status-danger' : 'text-status-success'),
        kpiCard(t('Falhas SSH (10m)', 'SSH Failures (10m)'), s.sshFailures10m ?? '—', t('Logins OK: ', 'Successful logins: ') + (s.sshLogins10m ?? '—'), (s.sshFailures10m ?? 0) > 20 ? 'text-status-warning' : 'text-foreground'),
        kpiCard('Logins SSH (10m)', s.sshLogins10m ?? '—', t('Apenas chave pública', 'Public key only'), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('UID 0 Extras', 'Extra UID 0 Accounts'), s.extraUid0Accounts ?? '—', t('Esperado: 0', 'Expected: 0'), (s.extraUid0Accounts ?? 0) > 0 ? 'text-status-danger' : 'text-status-success'),
        kpiCard(t('Arquivos Vigiados', 'Watched Files (FIM)'), s.watchedFiles ?? '—', t('Integridade FIM', 'FIM integrity'), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Uso Disco (SOC)', 'Disk Usage (SOC)'), (s.securityDiskPercent ?? '—') + '%', t('Threshold alerta: 85%', 'Alert threshold: 85%'), (s.securityDiskPercent ?? 0) >= 85 ? 'text-status-danger' : 'text-status-success')
      );
      const svcNodes = (s.services || []).map((x) => {
        const r = el('div', 'flex justify-between items-center px-3 py-1.5 rounded-lg bg-muted/35 border border-border/80');
        r.append(el('span', 'text-foreground font-mono text-[11px]', x.name), badge(x.active, t('ATIVO', 'ACTIVE'), t('INATIVO', 'INACTIVE')));
        return r;
      });
      byId('sec-services').replaceChildren(...(svcNodes.length ? svcNodes : [el('p', 'text-muted-foreground', t('Sem métricas de serviços.', 'No service metrics.'))]));

      const hNodes = (s.hermesGates || []).map((g) => {
        const r = el('div', 'flex justify-between items-center px-3 py-1.5 rounded-lg bg-muted/35 border border-border/80');
        r.append(el('span', 'text-foreground font-mono text-[11px]', g.unit), badge(g.ok, 'OK', t('FALHA', 'FAILED')));
        return r;
      });
      byId('sec-hermes').replaceChildren(...(hNodes.length ? hNodes : [el('p', 'text-muted-foreground', t('Sem métricas Hermes.', 'No Hermes metrics.'))]));

      renderSecSystemFocusCard();
      renderSecurityEvents();
    }

    function parseCollectorStateEvents(rawState) {
      if (!rawState || typeof rawState !== 'string') return [];
      const lines = rawState.split(/\\r?\\n/).map((l) => l.trim()).filter(Boolean).reverse();
      const parsed = [];
      for (const line of lines) {
        if (/^manutencao:/i.test(line)) continue;
        const m = /^(\\d{2}\\/\\d{2}\\s+\\d{2}:\\d{2})\\s+(\\S+)\\s+([^|]+?)(?:\\s+\\|\\s+(.*))?$/.exec(line);
        if (m) {
          const sev = m[2].trim();
          const title = m[3].trim();
          const detail = (m[4] || '').trim();
          parsed.push({
            when: m[1],
            severity: sev,
            label: '[' + sev + '] ' + title,
            detail,
            value: 1
          });
        } else {
          parsed.push({
            when: '',
            severity: 'info',
            label: t('Histórico Coletor', 'Collector History'),
            detail: line,
            value: 1
          });
        }
      }
      return parsed;
    }

    function getSecSystemFilter() {
      return byId('sec-sys-filter')?.value || 'all';
    }

    function secMatchSystem(text, sys) {
      if (!sys || sys === 'all') return true;
      const hay = String(text || '').toLowerCase();
      const sysObj = (lastOverview?.systems || []).find((x) => x.slug === sys);
      const tokens = [sys, ...(sysObj?.projects || []), sysObj?.name || '']
        .map((t) => String(t || '').toLowerCase().trim())
        .filter((t) => t.length >= 3);
      return tokens.some((tok) => hay.includes(tok));
    }

    function renderSecSystemFocusCard() {
      const card = byId('sec-sys-focus-card');
      const badgeEl = byId('sec-sys-filter-badge');
      if (!card) return;
      const sys = getSecSystemFilter();
      if (sys === 'all') {
        card.classList.add('hidden');
        if (badgeEl) badgeEl.textContent = t('Escopo: Servidor EVEO Global (12 sistemas)', 'Scope: Entire EVEO Server (12 systems)');
        return;
      }
      const s = (lastOverview?.systems || []).find((x) => x.slug === sys);
      if (!s) {
        card.classList.add('hidden');
        return;
      }
      const en = getLang() === 'en';
      const sysName = en ? (s.nameEn || s.name) : s.name;
      if (badgeEl) badgeEl.textContent = t('Escopo filtrado: ', 'Filtered scope: ') + sysName + ' (' + sys + ')';
      card.classList.remove('hidden');

      const hdr = el('div', 'flex flex-wrap items-center justify-between gap-2');
      hdr.append(
        el('div', 'text-sm font-bold text-foreground flex items-center gap-2', sysName + ' · ' + t('Postura Individual de Segurança & Zero Trust', 'Individual Security & Zero Trust Posture')),
        actionButton(t('Abrir Página do Sistema →', 'Open System Page →'), 'px-2.5 py-1 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-semibold cursor-pointer', () => openSystem(sys, true))
      );
      const kpiRow = el('div', 'grid grid-cols-2 md:grid-cols-4 gap-3');
      const pqc = lastSecLive?.pqcStatus || {};
      const edge = pqc.edge || {};
      const zt = pqc.zeroTrust || {};
      const isAios = sys === 'aios-ars-matraix';
      const allProbes = lastOverview?.platforms?.probes || [];
      const sysProbes = allProbes.filter((pr) => secMatchSystem((pr.target || '') + ' ' + (pr.system || '') + ' ' + (pr.name || ''), sys));
      const probesUp = sysProbes.filter((pr) => pr.up).length;
      const projLabel = (s.projects && s.projects.length) ? s.projects.join(', ') : sys;
      kpiRow.append(
        kpiCard(t('Containers Ativos', 'Active Containers'), String(s.containers ?? 0), projLabel + ' · ' + fmtBytes(s.memoryBytes), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Túnel & TLS PQC', 'Tunnel & TLS PQC'), edge.cloudflaredPqc ? 'ML-KEM-768 (' + (edge.pqcPercent ?? 0) + '%)' : 'OFF', edge.traefikTls13 ? 'Traefik TLS 1.3' : 'TLS 1.2', edge.cloudflaredPqc ? 'text-status-success' : 'text-status-warning'),
        kpiCard(t('Rate Limit & Headers', 'Rate Limit & Headers'), (zt.traefikHeaders && zt.traefikRateLimit) ? 'HSTS · 120/s' : 'PARCIAL', t('InFlight 100 · SAMEORIGIN · nosniff', 'InFlight 100 · SAMEORIGIN · nosniff'), (zt.traefikHeaders && zt.traefikRateLimit) ? 'text-status-success' : 'text-status-warning'),
        kpiCard(t('Isolamento & Sondas', 'Isolation & Probes'), isAios ? (zt.sandboxIsolated ? 'Sandboxes + Qdrant 403' : 'Parcial') : ('Redes: ' + (zt.isolatedNetworksCount ?? 0) + ' · R2 (' + (s.backupsCount ?? 0) + ')'), sysProbes.length ? ('Sondas: ' + probesUp + ' / ' + sysProbes.length) : t('Sem sonda HTTP', 'No HTTP probe'), (!sysProbes.length || probesUp === sysProbes.length) ? 'text-status-success' : 'text-status-warning')
      );
      card.replaceChildren(hdr, kpiRow);
    }

    function renderSecurityEvents() {
      const box = byId('sec-events');
      if (!box) return;
      const loc = localeCode();
      const sysFilter = getSecSystemFilter();
      const s = lastOverview?.security || {};
      const promEvents = [
        ...(s.summary || []).map((x) => ({ label: t('Resumo: ', 'Summary: ') + x.label, detail: x.detail || '', when: '', value: x.value })),
        ...(s.events || [])
      ];
      const historyEvents = parseCollectorStateEvents(lastSecLive?.live?.collectorState);
      const dbEvents = (lastSecLive?.persistedEvents || []).map((pe) => {
        const d = pe.details || {};
        const when = d.when || new Date(pe.timestamp).toLocaleString(loc);
        const title = d.title || pe.eventType;
        const det = d.detail || (pe.sourceIp && pe.sourceIp !== '127.0.0.1' ? ('IP: ' + pe.sourceIp + (pe.targetService ? ' · ' + pe.targetService : '') + ' · ' + pe.actionTaken) : (pe.targetService || pe.actionTaken || ''));
        return {
          when,
          severity: pe.severity,
          label: '[DB · ' + pe.severity + '] ' + title,
          detail: det,
          value: 1
        };
      });
      const combined = [];
      const seen = new Set();
      for (const ev of [...promEvents, ...historyEvents, ...dbEvents]) {
        const sig = (ev.when || '') + '|' + (ev.detail || ev.label || '');
        if (seen.has(sig)) continue;
        seen.add(sig);
        if (sysFilter !== 'all' && !secMatchSystem((ev.label || '') + ' ' + (ev.detail || ''), sysFilter)) continue;
        combined.push(ev);
      }
      const evNodes = combined.slice(0, 45).map((e) => {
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
      box.replaceChildren(...(evNodes.length ? evNodes : [el('p', 'text-muted-foreground', t('Sem eventos SOC recentes ou guardados.', 'No recent or archived SOC events.'))]));
    }

    function detectDbServiceKind(name) {
      const n = String(name || '').toLowerCase();
      if (n.includes('pgbouncer')) return ['pgbouncer', 'PgBouncer Pooler'];
      if (n.includes('timescale')) return ['timescaledb', 'TimescaleDB'];
      if (n.includes('postgres')) return ['postgresql', 'PostgreSQL'];
      if (n.includes('redis') || n.includes('valkey')) return ['redis', 'Redis / Valkey'];
      if (n.includes('neo4j')) return ['neo4j', 'Neo4j Graph'];
      if (n.includes('qdrant')) return ['qdrant', 'Qdrant Vector'];
      if (n.includes('minio') || n.includes('silo')) return ['minio', 'MinIO / Silo S3'];
      if (n.includes('emqx')) return ['emqx', 'EMQX MQTT'];
      return ['other', t('Outros', 'Other')];
    }

    function renderStorageDatabases(d) {
      if (!hasDomLists || !d) return;
      const en = getLang() === 'en';
      const dbs = d.containers?.databases || [];
      const sysSel = byId('storage-db-sys-filter');
      const svcSel = byId('storage-db-svc-filter');
      const searchEl = byId('storage-db-search');
      const countEl = byId('storage-db-count');

      const sysEntries = new Map();
      for (const db of dbs) {
        const slug = db.systemSlug || 'coolify-core';
        if (!sysEntries.has(slug)) {
          sysEntries.set(slug, en ? (db.systemNameEn || db.systemName || slug) : (db.systemName || slug));
        }
      }
      if (sysSel) {
        const prevSys = sysSel.value || 'all';
        const sysOpts = [el('option', '', t('Todos os sistemas', 'All systems'))];
        sysOpts[0].value = 'all';
        for (const [slug, label] of sysEntries.entries()) {
          const opt = el('option', '', label);
          opt.value = slug;
          sysOpts.push(opt);
        }
        sysSel.replaceChildren(...sysOpts);
        sysSel.value = sysEntries.has(prevSys) ? prevSys : 'all';
      }

      const selectedSys = sysSel?.value || 'all';
      const scopedBySys = selectedSys === 'all' ? dbs : dbs.filter((db) => (db.systemSlug || 'coolify-core') === selectedSys);

      const svcEntries = new Map();
      for (const db of scopedBySys) {
        const [k, label] = detectDbServiceKind(db.name);
        if (!svcEntries.has(k)) svcEntries.set(k, label);
      }
      if (svcSel) {
        const prevSvc = svcSel.value || 'all';
        const svcOpts = [el('option', '', t('Todos os serviços', 'All services'))];
        svcOpts[0].value = 'all';
        for (const [k, label] of svcEntries.entries()) {
          const opt = el('option', '', label);
          opt.value = k;
          svcOpts.push(opt);
        }
        svcSel.replaceChildren(...svcOpts);
        svcSel.value = svcEntries.has(prevSvc) ? prevSvc : 'all';
      }

      const selectedSvc = svcSel?.value || 'all';
      const q = (searchEl?.value || '').trim().toLowerCase();
      const filtered = scopedBySys.filter((db) => {
        if (selectedSvc !== 'all' && detectDbServiceKind(db.name)[0] !== selectedSvc) return false;
        if (q && !(db.name + ' ' + (db.environment || '') + ' ' + (db.systemName || '')).toLowerCase().includes(q)) return false;
        return true;
      });
      if (countEl) countEl.textContent = filtered.length + ' / ' + dbs.length;

      if (!filtered.length) {
        byId('storage-dbs').replaceChildren(el('p', 'text-muted-foreground text-xs py-2', t('Nenhum container de banco/serviço corresponde ao filtro selecionado.', 'No database/service containers match the selected filter.')));
        return;
      }

      const dbGroups = new Map();
      for (const db of filtered) {
        const slug = db.systemSlug || 'coolify-core';
        let g = dbGroups.get(slug);
        if (!g) {
          g = {
            slug,
            name: en ? (db.systemNameEn || db.systemName || slug) : (db.systemName || slug),
            items: [],
            ram: 0,
            disk: 0,
            hasDisk: false
          };
          dbGroups.set(slug, g);
        }
        g.items.push(db);
        g.ram += db.memoryBytes || 0;
        if (db.diskBytes != null) {
          g.disk += db.diskBytes;
          g.hasDisk = true;
        }
      }
      const groupNodes = [];
      for (const g of dbGroups.values()) {
        const card = el('div', 'rounded-xl border border-border/80 bg-muted/20 p-3 space-y-2');
        const hdr = el('div', 'flex flex-wrap justify-between items-center gap-2 pb-2 border-b border-border/60');
        const link = el('a', 'text-xs font-bold text-foreground hover:text-clinical-500 flex items-center gap-2', g.name);
        link.href = '/sistemas/' + g.slug;
        link.addEventListener('click', (e) => {
          e.preventDefault();
          openSystem(g.slug, true);
        });
        const meta = el('div', 'flex flex-wrap items-center gap-3 font-mono text-[11px] text-muted-foreground');
        meta.append(
          el('span', '', g.items.length + ' ' + t(g.items.length === 1 ? 'banco/serviço' : 'bancos/serviços', g.items.length === 1 ? 'db/store' : 'dbs/stores')),
          el('span', '', 'RAM: ' + fmtBytes(g.ram)),
          el('span', 'text-foreground font-semibold', t('Disco: ', 'Disk: ') + (g.hasDisk ? fmtBytes(g.disk) : '—'))
        );
        hdr.append(link, meta);
        const tbl = simpleTable(
          [t('Container (Banco / Cache / Object Store)', 'Container (DB / Cache / Object Store)'), t('Serviço', 'Service'), 'RAM Working Set', 'CPU %', t('Disco no Servidor', 'Server Disk'), t('Detalhe Disco', 'Disk Breakdown')],
          g.items.map((db) => {
            const dp = [];
            if ((db.diskVolumesBytes || 0) > 0) dp.push('Vols ' + fmtBytes(db.diskVolumesBytes));
            if ((db.diskBindsBytes || 0) > 0) dp.push('Dirs ' + fmtBytes(db.diskBindsBytes));
            if ((db.diskContainersBytes || 0) > 0) dp.push('RW ' + fmtBytes(db.diskContainersBytes));
            const svcLabel = detectDbServiceKind(db.name)[1];
            return [
              db.name + (db.environment ? ' (' + db.environment + ')' : ''),
              el('span', 'px-1.5 py-0.5 rounded bg-muted text-[10px] text-foreground whitespace-nowrap', svcLabel),
              fmtBytes(db.memoryBytes),
              (db.cpuPercent ?? 0) + '%',
              el('span', 'font-mono font-semibold text-foreground', db.diskBytes != null ? fmtBytes(db.diskBytes) : '—'),
              dp.join(' · ') || '—'
            ];
          })
        );
        card.append(hdr, tbl);
        groupNodes.push(card);
      }
      const wrap = el('div', 'space-y-3');
      wrap.append(...groupNodes);
      byId('storage-dbs').replaceChildren(wrap);
    }

    function renderNetworkAndStorage(d) {
      if (!d || !d.host) return;
      const net = d.host.network || {};
      const tr = d.traefik || {};
      const sc = tr.statusRps || {};
      byId('net-kpis').replaceChildren(
        kpiCard('Throughput RX', fmtBytes(net.rxBytesPerSec) + '/s', t('Interface externa host', 'External host NIC'), 'text-status-success'),
        kpiCard('Throughput TX', fmtBytes(net.txBytesPerSec) + '/s', t('Saída host EVEO', 'EVEO host egress'), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Traefik Edge', (tr.rps ?? '—') + ' req/s', t('Latência p95: ', 'p95 latency: ') + (tr.p95Ms ?? '—') + ' ms', 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('TCP Sockets InUse', net.tcpInuse ?? '—', 'CurrEstab: ' + (net.tcpCurrEstab ?? '—'), 'text-foreground'),
        kpiCard('HTTP 4xx / 5xx Edge', (sc.c4xx ?? 0) + ' / ' + (sc.c5xx ?? 0), '2xx/s: ' + (sc.c2xx ?? 0) + ' · 3xx/s: ' + (sc.c3xx ?? 0), (sc.c5xx ?? 0) > 1 ? 'text-status-danger' : 'text-status-warning'),
        kpiCard(t('Retransmissões TCP', 'TCP Retransmits'), net.tcpRetransPerSec ?? '—', 'ListenOverflows/s: ' + (net.listenOverflowsPerSec ?? '—'), 'text-clinical-600 dark:text-clinical-500')
      );

      byId('net-traefik').replaceChildren(simpleTable(
        [t('Router Traefik', 'Traefik Router'), t('Taxa (req/s)', 'Rate (req/s)')],
        (tr.topRouters || []).map((r) => [el('span', 'break-all', r.router), el('span', 'whitespace-nowrap', r.rps ?? '—')])
      ));

      byId('net-firewall').replaceChildren(simpleTable(
        [t('Camada / Controle', 'Layer / Control'), t('Configuração / Regra', 'Configuration / Rule'), 'Status'],
        [
          [
            t('Túnel Cloudflare PQC', 'Cloudflare PQC Tunnel'),
            el('span', 'break-words', 'cloudflared.service -> localhost:443 (X25519MLKEM768)'),
            badge(true, 'PQC TLS 1.3', 'PQC TLS 1.3')
          ],
          [
            'SSH Admin Hardened',
            el('span', 'break-words', t('2247/tcp · PasswordAuth=no · sntrup761x25519 · UFW 10.0.1.0/24', '2247/tcp · PasswordAuth=no · sntrup761x25519 · UFW 10.0.1.0/24')),
            badge(true, 'HARDENED', 'HARDENED')
          ],
          [
            t('Borda Docker (DOCKER-USER)', 'Docker Edge (DOCKER-USER)'),
            el('span', 'break-words', 'DOCKER_EXT_GUARD + CROWDSEC_CHAIN'),
            badge(true, t('ATIVO', 'ACTIVE'), t('ATIVO', 'ACTIVE'))
          ],
          [
            'Traefik Proxy (:8080)',
            el('span', 'break-words', t('Fechada externamente · coleta interna coolify', 'Closed externally · internal coolify scrape only')),
            badge(true, t('ISOLADO', 'ISOLATED'), t('ISOLADO', 'ISOLATED'))
          ],
          [
            t('Rotas Qdrant (*.sslip.io)', 'Qdrant Routes (*.sslip.io)'),
            el('span', 'break-words', t('Bloqueio HTTP/HTTPS 403 (priority 10000)', 'HTTP/HTTPS 403 block (priority 10000)')),
            badge(true, t('403 BLOQ.', '403 BLOCKED'), t('403 BLOQ.', '403 BLOCKED'))
          ]
        ]
      ));

      const h = d.host;
      byId('storage-kpis').replaceChildren(
        kpiCard(t('Disco Raiz / Usado', 'Root Disk / Used'), (h.diskRoot.usedPercent ?? '—') + '%', fmtBytes(h.diskRoot.usedBytes) + ' / ' + fmtBytes(h.diskRoot.totalBytes), 'text-status-warning'),
        kpiCard(t('Memória Disponível', 'Available Memory'), fmtBytes(h.memory.availableBytes), 'Shared: ' + fmtBytes(h.memory.sharedBytes), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Swap (cryptswap_lvm)', (h.swap.usedPercent ?? '—') + '%', fmtBytes(h.swap.usedBytes) + t(' de ', ' of ') + fmtBytes(h.swap.totalBytes), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Bancos Monitorados', 'Monitored Databases'), (d.containers?.databases || []).length, 'Dumps Restic OK: ' + (d.backups?.itemsOk ?? '—'), 'text-status-success')
      );

      const nvmeByShort = new Map((h.nvme || []).map((n) => [n.device.replace('/dev/', ''), n]));
      byId('storage-disk-io').replaceChildren(simpleTable(
        [t('Dispositivo', 'Device'), 'Reads/s', 'Writes/s', 'I/O Busy %', 'Temp.', t('Desgaste %', 'Wear %'), 'SMART'],
        (h.diskIo || []).map((io) => {
          const sm = nvmeByShort.get(io.device);
          return [
            io.device,
            io.readsPerSec ?? '—',
            io.writesPerSec ?? '—',
            (io.utilPercent ?? '—') + '%',
            sm ? (sm.temperatureC ?? '—') + ' °C' : '—',
            sm ? (sm.percentageUsed ?? '—') + ' %' : '—',
            sm ? badge(sm.smartOk !== false, 'OK', t('ALERTA', 'ALERT')) : 'RAID'
          ];
        })
      ));

      renderStorageDatabases(d);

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
      byId('ops-alerts-list')?.replaceChildren(...(aNodes.length ? aNodes : [el('p', 'text-status-success text-xs', t('Nenhum alerta ativo nas fontes Prometheus/Blackbox/Dados/SOC.', 'No active alerts across Prometheus/Blackbox/Data/SOC sources.'))]));

      const triageHost = byId('ops-triage-history');
      if (triageHost) {
        const recs = (d.triageRecords || []).slice(0, 20);
        const stMeta = {
          auto_corrected: ['CORRIGIDA', 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'],
          false_positive: ['FALSO POSITIVO', 'bg-sky-500/15 text-sky-400 border-sky-500/35'],
          suppressed: ['SUPRIMIDA', 'bg-muted text-muted-foreground border-border'],
          confirmed: ['CONFIRMADA', 'bg-rose-500/15 text-rose-400 border-rose-500/35'],
          open: ['ABERTA', 'bg-amber-500/15 text-amber-400 border-amber-500/35']
        };
        const tNodes = recs.map((r) => {
          const [lbl, cls] = stMeta[r.status] || stMeta.open;
          const row = el('div', 'px-2.5 py-2 rounded-lg bg-muted/30 border border-border/70 flex flex-wrap items-center justify-between gap-2');
          const left = el('div', 'min-w-0 flex-1');
          left.append(
            el('p', 'font-semibold text-foreground truncate', '[' + r.source + '] ' + r.title),
            el('p', 'text-[10px] font-mono text-muted-foreground truncate', (r.verificationNote || r.detail || '—'))
          );
          const right = el('div', 'flex items-center gap-1.5 shrink-0');
          right.append(el('span', 'px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold ' + cls, lbl));
          if (r.status === 'open' || r.status === 'confirmed') {
            right.append(actionButton('Falso Positivo', 'px-2 py-0.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-[10px] font-semibold', async () => {
              await postJson('/api/v1/ops/anomalies/' + r.id + '/triage', { status: 'false_positive', note: 'Marcado manualmente pelo operador' });
              await loadMetrics();
            }));
          }
          row.append(left, right);
          return row;
        });
        triageHost.replaceChildren(...(tNodes.length ? tNodes : [el('p', 'text-muted-foreground text-[11px]', '—')]));
      }
    }

    function renderPlatforms(d) {
      if (!d || !d.platforms) return;
      const en = getLang() === 'en';
      const grafanaBase = ((d.catalog && d.catalog.principal) || []).find((x) => String(x.url || '').includes('grafana'))?.url || 'https://grafana.arsdatascience.com';
      const probes = d.platforms.probes || [];
      const gridHost = byId('plat-grafana-grid');
      if (gridHost && Array.isArray(d.systems) && d.systems.length) {
        const gTiles = [];
        const globalCard = el('a', 'link-tile rounded-xl bg-clinical-500/10 border border-clinical-500/35 p-3 block');
        globalCard.href = grafanaBase + '/d/eveo-all-systems-360/';
        globalCard.target = '_blank';
        globalCard.rel = 'noopener noreferrer';
        const gTop = el('div', 'flex items-center justify-between gap-2');
        gTop.append(
          el('strong', 'text-foreground', t('Visão Global 360° (12 Ecossistemas)', 'Global 360° (12 Ecosystems)')),
          badge(probes.every((p) => p.up), probes.length + ' PROBES', 'ALERTA')
        );
        globalCard.append(gTop, el('p', 'text-[11px] text-muted-foreground mt-1', t('Matriz consolidada de saúde, sondas HTTP, containers e alertas de todo o servidor.', 'Consolidated fleet health, HTTP probes, containers and alerts across the entire server.')));
        gTiles.push(globalCard);

        for (const sys of d.systems) {
          const cnt = sys.containers ?? 0;
          const sysProbes = probes.filter((p) => p.system === sys.slug);
          const probesOk = sysProbes.length ? sysProbes.every((p) => p.up) : true;
          const card = el('div', 'rounded-xl bg-muted/35 border border-border p-3 flex flex-col justify-between gap-2');
          const top = el('div', '');
          const hdr = el('div', 'flex items-center justify-between gap-2');
          hdr.append(
            el('strong', 'text-foreground truncate', en ? (sys.nameEn || sys.name) : sys.name),
            badge(cnt > 0 && probesOk, cnt + ' UP', cnt === 0 ? 'DOWN' : 'DEGRADED')
          );
          const sub = el('p', 'text-[11px] text-muted-foreground mt-1',
            cnt + ' ' + t('containers', 'containers') + ' · ' +
            (sys.cpuPercent ?? 0) + '% CPU · ' +
            fmtBytes(sys.memoryBytes || 0) + ' · ' +
            sysProbes.length + ' ' + t('sondas', 'probes')
          );
          top.append(hdr, sub);
          const acts = el('div', 'flex flex-wrap items-center gap-2 pt-1');
          const ga = el('a', 'px-2 py-1 rounded bg-clinical-500/12 hover:bg-clinical-500/20 text-clinical-600 dark:text-clinical-500 border border-clinical-500/30 text-[10px] font-mono', 'Grafana 360°');
          ga.href = sys.grafanaUrl || (grafanaBase + '/d/eveo-all-systems-360/');
          ga.target = '_blank';
          ga.rel = 'noopener noreferrer';
          const sa = el('a', 'px-2 py-1 rounded glass-card hover:bg-muted text-[10px] font-mono text-foreground', t('Detalhe 360°', '360° Detail'));
          sa.href = '/sistemas/' + sys.slug;
          acts.append(ga, sa);
          card.append(top, acts);
          gTiles.push(card);
        }
        gridHost.replaceChildren(...gTiles);
      }

      const pNodes = probes.map((p) => {
        const r = el('div', 'flex flex-wrap justify-between items-center gap-2 px-3 py-2 rounded-lg bg-muted/35 border border-border/80');
        const left = el('div', 'flex items-center gap-2 min-w-0 flex-1');
        if (p.system) left.append(el('span', 'px-1.5 py-0.5 rounded bg-clinical-500/12 text-clinical-600 dark:text-clinical-500 border border-clinical-500/25 font-mono text-[10px] shrink-0', p.system));
        left.append(el('span', 'text-foreground font-mono text-[11px] truncate', p.instance));
        const right = el('div', 'flex items-center gap-2 font-mono text-[10px] shrink-0');
        right.append(
          el('span', 'text-muted-foreground', 'HTTP ' + (p.httpStatus ?? '—')),
          el('span', 'text-muted-foreground', (p.latencyMs ?? '—') + 'ms'),
          el('span', 'text-muted-foreground', 'SSL ' + (p.sslDaysRemaining ?? '—') + 'd'),
          badge(p.up, 'ONLINE', 'OFFLINE')
        );
        r.append(left, right);
        return r;
      });
      byId('plat-probes').replaceChildren(...(pNodes.length ? pNodes : [el('p', 'text-muted-foreground', t('Sem sondas configuradas.', 'No probes configured.'))]));

      const fNodes = (d.platforms.dataFreshness || []).map((f) => {
        const r = el('div', 'flex justify-between items-center gap-2 px-3 py-2 rounded-lg bg-muted/35 border border-border/80');
        r.append(
          el('span', 'text-foreground font-mono text-[11px] truncate', f.name),
          el('span', 'text-muted-foreground font-mono text-[11px]', (f.ageHours ?? '—') + 'h / lim ' + (f.limitHours ?? '—') + 'h'),
          badge(!f.delayed, t('EM DIA', 'FRESH'), t('ATRASADO', 'DELAYED'))
        );
        return r;
      });
      byId('plat-freshness').replaceChildren(...(fNodes.length ? fNodes : [el('p', 'text-muted-foreground', t('Sem métricas de frescor.', 'No freshness metrics.'))]));

      const prjNodes = (d.containers?.byProject || []).map((p) => {
        const c = el('div', 'rounded-xl bg-muted/35 border border-border/80 p-3');
        c.append(el('p', 'text-[11px] text-muted-foreground truncate', p.project), el('p', 'text-xl font-bold text-foreground mt-0.5', p.count));
        return c;
      });
      byId('plat-projects').replaceChildren(...prjNodes);
    }

    function renderCatalog(d) {
      if (!d || !d.catalog) return;
      const en = getLang() === 'en';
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
        el('h3', 'text-sm font-bold text-foreground', t('Pilha Interna de Observabilidade', 'Internal Observability Stack')),
        simpleTable(
          [t('Serviço', 'Service'), 'Container', t('Função', 'Role'), 'Endpoint'],
          (d.catalog.observabilityStack || []).map((s) => [s.name, s.container, en ? (s.roleEn || s.role) : s.role, s.scrapeEndpoint || t('interno', 'internal')])
        )
      );
      const gDash = d.catalog.grafanaDashboards || [];
      const cNative = d.catalog.coolifyNative || [];
      host.replaceChildren(
        section(t('Principais', 'Primary Consoles'), d.catalog.principal || []),
        section(t('Dashboards do Grafana', 'Grafana Dashboards') + ' (' + gDash.length + ')', gDash),
        section(t('Painéis Nativos do Coolify', 'Coolify Native Panels') + ' (' + cNative.length + ')', cNative),
        stackWrap
      );
    }

    async function getJson(path) {
      const response = await fetch(path);
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.json();
    }

    function renderMetrics(data) {
      if (!data) {
        for (const id of ['kpi-completed', 'kpi-active', 'kpi-builds', 'kpi-memory']) byId(id).textContent = '—';
        byId('readiness').textContent = t('Dados indisponíveis', 'Data unavailable');
        return;
      }
      byId('kpi-completed').textContent = data.tasks.simulated;
      byId('kpi-active').textContent = data.tasks.queued;
      byId('kpi-builds').textContent = data.builds.simulated;
      byId('kpi-memory').textContent = data.system.memory.rssMb + ' MB';
      byId('readiness').textContent = t('Painel 360° ativo', '360° Dashboard active');
    }

    async function loadMetrics() {
      try {
        const data = await getJson('/api/v1/metrics');
        lastMetrics = data;
        renderMetrics(data);
      } catch {
        lastMetrics = null;
        renderMetrics(null);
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
      const stPair = STATUS_LABELS[job.status];
      const stText = stPair ? stPair[getLang() === 'en' ? 1 : 0] : job.status;
      details.textContent = [stText, target, job.id].join(' · ');
      card.append(title, details);
      return card;
    }

    function renderJobs(kind, targetField, data) {
      const container = byId(kind + '-container');
      if (!container) return;
      if (!data) {
        container.textContent = t('Histórico indisponível.', 'History unavailable.');
        return;
      }
      const cards = data[kind].map(job => jobCard(job, job[targetField]));
      container.replaceChildren(...cards);
      if (cards.length === 0) container.textContent = t('Nenhum registro.', 'No records.');
    }

    async function loadJobs(kind, targetField) {
      try {
        const data = await getJson('/api/v1/' + kind);
        lastJobs[kind] = data;
        renderJobs(kind, targetField, data);
      } catch {
        lastJobs[kind] = null;
        renderJobs(kind, targetField, null);
      }
    }

    let overviewInFlight = null;
    async function loadOverview() {
      if (overviewInFlight) return overviewInFlight;
      lastOverviewFetchedAt = Date.now();
      overviewInFlight = (async () => {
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
          if (lu) lu.textContent = new Date().toLocaleTimeString(localeCode());
        } catch {
          // Keep previous UI state
        } finally {
          overviewInFlight = null;
        }
      })();
      return overviewInFlight;
    }

    async function loadSeries() {
      lastSeriesFetchedAt = Date.now();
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

    function renderUptimeAndTempo(kuma, tempo) {
      if (!hasDomLists || !kuma || !tempo) return;
      const tr = lastOverview?.traefik || {};
      byId('uptime-kpis').replaceChildren(
        kpiCard(t('Monitores Kuma UP', 'Kuma Monitors UP'), kuma.available ? kuma.up + ' / ' + kuma.total : t('Indisponível', 'Unavailable'), 'Offline: ' + (kuma.down ?? '—'), kuma.down > 0 ? 'text-status-danger' : 'text-status-success'),
        kpiCard('Traefik Edge RPS', tr.rps ?? '—', '2xx/s: ' + (tr.statusRps?.c2xx ?? '—') + ' · 5xx/s: ' + (tr.statusRps?.c5xx ?? '—'), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Latência p95 Edge', 'Edge p95 Latency'), (tr.p95Ms ?? '—') + ' ms', t('Janela 5m Traefik', 'Traefik 5m window'), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Grafana Tempo Traces', tempo.available ? (tempo.traces?.length ?? 0) : t('Indisponível', 'Unavailable'), 'OTel Collector -> Tempo:3200', 'text-status-warning')
      );
      byId('uptime-kuma-table').replaceChildren(simpleTable(
        ['Monitor', t('Tipo', 'Type'), t('Alvo', 'Target'), 'Ping', 'Uptime 24h', 'Status', t('Mensagem', 'Message')],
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
        [t('Router Traefik', 'Traefik Router'), 'req/s'],
        (tr.topRouters || []).map((r) => [r.router, r.rps ?? '—'])
      ));
      const traceRows = (tempo.traces || []).map((trItem) => {
        let tm = '—';
        if (trItem.timestamp) {
          try {
            tm = new Date(trItem.timestamp).toLocaleTimeString(localeCode(), { hour12: false });
          } catch {
            tm = String(trItem.timestamp).slice(11, 19);
          }
        }
        return [
          trItem.traceId.slice(0, 12),
          trItem.service,
          trItem.operation,
          (trItem.durationMs ?? '—') + 'ms',
          trItem.spans ?? '—',
          tm
        ];
      });
      if (!tempo.available) {
        byId('uptime-tempo-traces').replaceChildren(el('p', 'text-xs text-status-warning py-3', t('Grafana Tempo indisponível no endpoint interno (:3200).', 'Grafana Tempo unavailable on internal endpoint (:3200).')));
      } else if (!traceRows.length) {
        byId('uptime-tempo-traces').replaceChildren(el('p', 'text-xs text-muted-foreground py-3', t('Aguardando primeiros spans OTLP em otel-collector:4318/v1/traces.', 'Waiting for first OTLP spans on otel-collector:4318/v1/traces.')));
      } else {
        byId('uptime-tempo-traces').replaceChildren(simpleTable(
          ['Trace ID', t('Serviço', 'Service'), t('Operação', 'Operation'), t('Duração', 'Duration'), 'Spans', t('Hora', 'Time')],
          traceRows
        ));
      }
    }

    async function loadUptimeAndTempo() {
      if (!hasDomLists) return;
      try {
        const [kuma, tempo] = await Promise.all([
          getJson('/api/v1/observability/kuma').catch(() => ({ available: false, total: 0, up: 0, down: 0, monitors: [] })),
          getJson('/api/v1/observability/tempo').catch(() => ({ available: false, traces: [] }))
        ]);
        lastKumaTempo = { kuma, tempo };
        renderUptimeAndTempo(kuma, tempo);
      } catch {
        // ignore
      }
    }

    function renderPqcAndWireGuard(p) {
      if (!hasDomLists || !p) return;
      const ssh = p.ssh || {};
      const edge = p.edge || {};
      const wg = p.wireguard || {};
      const zt = p.zeroTrust || {};
      const peers = wg.peers || [];

      byId('sec-pqc-kpis')?.replaceChildren(
        kpiCard(t('Borda ML-KEM-768', 'Edge ML-KEM-768'), (edge.pqcPercent ?? 0) + '%', (edge.pqcSampleHits ?? 0) + '/' + (edge.pqcSampleTotal ?? 0) + ' ' + t('sessões PQC', 'PQC sessions'), edge.cloudflaredPqc ? 'text-status-success' : 'text-status-danger'),
        kpiCard('SSH PQC KEX', ssh.pqc ? 'sntrup761' : 'OFF', (ssh.allowRules || []).length + ' ' + t('regras UFW (sem Anywhere)', 'UFW rules (no Anywhere)'), (ssh.pqc && ssh.denyAnywhere) ? 'text-status-success' : 'text-status-warning'),
        kpiCard('Traefik Edge TLS', edge.traefikTls13 ? 'TLS 1.3' : 'TLS 1.2', edge.traefikPqcCurve ? 'X25519MLKEM768 ativo' : 'Sem curva ML-KEM', (edge.traefikTls13 && edge.traefikPqcCurve) ? 'text-clinical-600 dark:text-clinical-500' : 'text-status-warning'),
        kpiCard('WireGuard wg0', wg.up ? 'UP :' + (wg.port || 51820) : 'DOWN', peers.length + ' peer(s) · PSK 256-bit', wg.up ? 'text-status-success' : 'text-status-warning')
      );

      byId('sec-pqc-badges')?.replaceChildren(
        badge(Boolean(ssh.pqc), 'SSH PQC: sntrup761', 'SSH PQC: OFF'),
        badge(Boolean(edge.cloudflaredPqc), 'Cloudflared PQC: ON', 'Cloudflared PQC: OFF'),
        badge(Boolean(edge.traefikTls13 && edge.traefikPqcCurve), 'Traefik TLS 1.3 + ML-KEM', 'Traefik TLS 1.2'),
        badge(Boolean(ssh.denyAnywhere), 'SSH Deny-by-Default', 'SSH Anywhere'),
        badge(Boolean(wg.up), 'WireGuard wg0: UP', 'WireGuard: DOWN'),
        badge(Boolean(zt.traefikHeaders && zt.traefikRateLimit), 'Traefik HSTS + RateLimit', 'Traefik: Sem Headers'),
        badge(Boolean(zt.qdrantRoutesBlocked && zt.sandboxIsolated && zt.previewIsolated), 'Zero Trust Docker: OK', 'Docker: Parcial')
      );

      byId('sec-pqc-matrix')?.replaceChildren(simpleTable(
        [t('Camada / Controle', 'Layer / Control'), t('Configuração Ativa', 'Active Configuration'), 'Status'],
        [
          [
            t('Túnel Cloudflare PQC', 'Cloudflare PQC Tunnel'),
            el('span', 'break-words', 'TUNNEL_POST_QUANTUM=true · X25519MLKEM768'),
            badge(Boolean(edge.cloudflaredPqc), 'PQC ATIVO', 'INATIVO')
          ],
          [
            'Traefik Edge TLS',
            el('span', 'break-words', 'minVersion: VersionTLS13 · X25519MLKEM768 (' + (edge.pqcPercent ?? 0) + '% amostra)'),
            badge(Boolean(edge.traefikTls13 && edge.traefikPqcCurve), 'TLS 1.3 PQC', 'VERIFICAR')
          ],
          [
            t('Traefik Rate Limit & InFlight', 'Traefik Rate Limit & InFlight'),
            el('span', 'break-words', 'enterprise-ratelimit (120 req/s · burst 240) + enterprise-inflight (100)'),
            badge(Boolean(zt.traefikRateLimit), 'GLOBAL ATIVO', 'INATIVO')
          ],
          [
            t('Security Headers Globais', 'Global Security Headers'),
            el('span', 'break-words', 'HSTS 1 ano · X-Content-Type-Options: nosniff · Referrer-Policy · SAMEORIGIN'),
            badge(Boolean(zt.traefikHeaders), 'APLICADO', 'AUSENTE')
          ],
          [
            'SSH Admin (2247/tcp)',
            el('span', 'break-words', (ssh.kex || '—').split(',')[0] + ' · ' + (ssh.allowRules || []).length + ' regra(s) UFW'),
            badge(Boolean(ssh.pqc && ssh.denyAnywhere), 'PQC + RESTRITO', 'REVISAR')
          ],
          [
            t('Segmentação Docker & Sandboxes', 'Docker Segmentation & Sandboxes'),
            el('span', 'break-words', (zt.isolatedNetworksCount ?? 0) + ' redes no proxy · aios-sandbox-net + aios-preview-net isoladas'),
            badge(Boolean(zt.sandboxIsolated && zt.previewIsolated), 'ISOLADO', 'COMPARTILHADO')
          ],
          [
            'Qdrant *.sslip.io',
            el('span', 'break-words', t('Bloqueio HTTP/HTTPS 403 no proxy', 'HTTP/HTTPS 403 proxy block')),
            badge(Boolean(zt.qdrantRoutesBlocked), '403 BLOQ.', 'EXPOSTO')
          ]
        ]
      ));

      byId('sec-wg-peers')?.replaceChildren(simpleTable(
        ['Peer (PublicKey)', 'PSK PQC', 'AllowedIPs', 'Endpoint', 'RX / TX'],
        peers.map((pr) => [
          el('span', 'font-mono text-[11px]', pr.publicKey),
          badge(Boolean(pr.presharedKey), 'PSK 256b', 'NO PSK'),
          pr.allowedIps,
          pr.endpoint || '—',
          fmtBytes(pr.rxBytes) + ' / ' + fmtBytes(pr.txBytes)
        ])
      ));

      byId('sec-global-summary')?.replaceChildren(simpleTable(
        [t('Domínio de Segurança', 'Security Domain'), t('Resumo Ao Vivo', 'Live Summary'), 'Status'],
        [
          [
            t('Borda Cloudflare & Traefik', 'Cloudflare Edge & Traefik'),
            'TUNNEL_POST_QUANTUM=true · TLS 1.3 ML-KEM (' + (edge.pqcPercent ?? 0) + '%) · HSTS + RateLimit 120/s',
            badge(Boolean(edge.cloudflaredPqc && edge.traefikTls13 && zt.traefikHeaders && zt.traefikRateLimit), 'PQC + HARDENED', 'VERIFICAR')
          ],
          [
            'OpenSSH Admin (2247/tcp)',
            (ssh.kex || '—').split(',')[0] + ' · ' + (ssh.allowRules || []).length + ' ' + t('IPs permitidos', 'allowed IPs'),
            badge(Boolean(ssh.pqc && ssh.denyAnywhere), 'PQC + RESTRITO', 'REVISAR')
          ],
          [
            'WireGuard VPN (wg0)',
            (wg.up ? 'wg0 UP :' + (wg.port || 51820) : 'wg0 DOWN') + ' · ' + peers.length + ' peer(s) PSK 256b',
            badge(Boolean(wg.up), 'ATIVO', 'INATIVO')
          ],
          [
            t('Zero Trust Docker & Qdrant', 'Docker Zero Trust & Qdrant'),
            t('Sandboxes isolados + Qdrant 403 proxy block', 'Isolated sandboxes + Qdrant 403 proxy block'),
            badge(Boolean(zt.sandboxIsolated && zt.previewIsolated && zt.qdrantRoutesBlocked), 'PROTEGIDO', 'PARCIAL')
          ]
        ]
      ));

      byId('sec-ssh-rules')?.replaceChildren(...((ssh.allowRules || []).length
        ? (ssh.allowRules || []).map((r) => el('div', 'px-3 py-1.5 rounded-lg bg-muted/40 border border-border text-foreground', r))
        : [el('p', 'text-muted-foreground', t('Nenhuma regra encontrada.', 'No rules found.'))]
      ));

      const sysFilter = getSecSystemFilter();
      const sysList = (lastOverview?.systems || []).filter((s) => sysFilter === 'all' || s.slug === sysFilter);
      const en = getLang() === 'en';
      byId('sec-pqc-systems')?.replaceChildren(simpleTable(
        [t('Sistema', 'System'), 'Containers', t('Borda Túnel PQC', 'PQC Tunnel Edge'), 'Traefik TLS 1.3', 'RateLimit & Headers', t('Isolamento / Rede', 'Isolation / Network'), 'Status'],
        sysList.map((s) => {
          const isAios = s.slug === 'aios-ars-matraix';
          const isoTxt = isAios
            ? (zt.sandboxIsolated && zt.previewIsolated ? t('Sandboxes + Qdrant 403', 'Sandboxes + Qdrant 403') : t('Parcial', 'Partial'))
            : t('Rede Projeto + DOCKER_EXT_GUARD', 'Project Net + DOCKER_EXT_GUARD');
          const rlTxt = (zt.traefikHeaders && zt.traefikRateLimit) ? '120/s · HSTS · SAMEORIGIN' : 'PARCIAL';
          return [
            el('span', 'font-semibold text-foreground', en ? (s.nameEn || s.name) : s.name),
            String(s.containers ?? 0),
            edge.cloudflaredPqc ? 'X25519MLKEM768' : 'OFF',
            edge.traefikTls13 ? 'VersionTLS13' : 'TLS 1.2',
            rlTxt,
            isoTxt,
            badge(Boolean(edge.cloudflaredPqc && edge.traefikTls13 && zt.traefikHeaders && zt.traefikRateLimit), 'HARDENED', 'VERIFICAR')
          ];
        })
      ));
      renderSecSystemFocusCard();
    }

    function renderEbpfRuntime(ebpfData) {
      if (!hasDomLists) return;
      const stEl = byId('sec-ebpf-status');
      const evEl = byId('sec-ebpf-events');
      if (!stEl || !evEl) return;
      if (!ebpfData || !ebpfData.available) {
        stEl.textContent = t('Sensor Falco eBPF indisponível no momento.', 'Falco eBPF sensor currently unavailable.');
        evEl.replaceChildren(el('p', 'text-xs text-muted-foreground', '—'));
        return;
      }
      const sysFilter = getSecSystemFilter();
      const all = Array.isArray(ebpfData.events) ? ebpfData.events : [];
      const filtered = sysFilter === 'all' ? all : all.filter((e) => e.systemSlug === sysFilter);
      stEl.textContent = 'Engine: ' + (ebpfData.engine || 'modern_ebpf') + ' · Sensor: ' + (ebpfData.active ? 'ATIVO (kernel syscalls)' : 'INATIVO') + ' · ' + filtered.length + t(' evento(s) recentes', ' recent event(s)');

      if (!filtered.length) {
        evEl.replaceChildren(el('p', 'text-xs text-status-success py-3 text-center', t('Nenhuma anomalia de syscall/container detectada pelo Falco eBPF para o filtro atual.', 'No syscall/container anomalies detected by Falco eBPF for current filter.')));
        return;
      }
      const tbl = el('table', 'w-full text-left border-collapse text-[11px]');
      const thead = el('thead', 'sticky top-0 bg-card border-b border-border text-muted-foreground uppercase text-[10px]');
      const hr = el('tr', '');
      for (const h of [t('Prioridade', 'Priority'), 'MITRE ATT&CK', t('Regra / Processo', 'Rule / Process'), t('Sistema / Container', 'System / Container'), t('Ação', 'Action')]) hr.append(el('th', 'py-1.5 px-2 font-semibold', h));
      thead.append(hr);
      const tbody = el('tbody', 'divide-y divide-border/60');
      for (const ev of filtered.slice(0, 60)) {
        const tr = el('tr', 'hover:bg-muted/35');
        const prioCls = /critical|alert|emergency|error/i.test(ev.priority) ? 'bg-rose-500/20 text-rose-400 border-rose-500/40' : 'bg-amber-500/20 text-amber-400 border-amber-500/40';
        const tdP = el('td', 'py-1.5 px-2 whitespace-nowrap');
        tdP.append(el('span', 'px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold ' + prioCls, ev.priority));
        const tdM = el('td', 'py-1.5 px-2 font-mono text-[10px] text-muted-foreground', [ev.mitreTechnique, ev.mitreTactic].filter(Boolean).join(' · ') || 'Runtime Syscall');
        const tdR = el('td', 'py-1.5 px-2');
        tdR.append(el('div', 'font-semibold text-foreground', ev.ruleName), el('div', 'text-[10px] font-mono text-muted-foreground truncate max-w-[300px]', ev.output));
        const tdS = el('td', 'py-1.5 px-2 font-mono');
        tdS.append(el('div', 'text-foreground', ev.systemSlug), el('div', 'text-[10px] text-muted-foreground', ev.containerName + (ev.processName ? ' (' + ev.processName + ')' : '')));
        const tdA = el('td', 'py-1.5 px-2 whitespace-nowrap');
        if (ev.acknowledged) {
          tdA.append(badge(true, 'ACK', 'ACK'));
        } else {
          tdA.append(actionButton('Ack', 'px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] font-bold', async () => {
            await postJson('/api/v1/p0/ebpf/' + encodeURIComponent(ev.eventHash) + '/ack', {});
            loadSecurityLive();
          }));
        }
        tr.append(tdP, tdM, tdR, tdS, tdA);
        tbody.append(tr);
      }
      tbl.append(thead, tbody);
      evEl.replaceChildren(tbl);
    }

    function renderCveTracker(cveData) {
      if (!hasDomLists) return;
      const kpisEl = byId('sec-cve-kpis');
      const sysEl = byId('sec-cve-systems');
      const findEl = byId('sec-cve-findings');
      const metaEl = byId('sec-cve-meta');
      if (!kpisEl || !sysEl || !findEl || !metaEl) return;

      if (!cveData || !cveData.available) {
        metaEl.textContent = t('Scanner OSV.dev indisponível ou aguardando primeira coleta.', 'OSV.dev scanner unavailable or awaiting initial scan.');
        kpisEl.replaceChildren();
        sysEl.replaceChildren(el('p', 'text-muted-foreground', '—'));
        findEl.replaceChildren(el('p', 'text-xs text-muted-foreground', t('Nenhum dado de CVE disponível no momento.', 'No CVE data available yet.')));
        return;
      }

      const loc = localeCode();
      const sysFilter = getSecSystemFilter();
      const sevFilter = byId('sec-cve-sev-filter')?.value || 'ALL';
      const allFindings = Array.isArray(cveData.findings) ? cveData.findings : [];
      const sysFiltered = sysFilter === 'all' ? allFindings : allFindings.filter((f) => f.systemSlug === sysFilter);
      const filtered = sevFilter === 'ALL' ? sysFiltered : sysFiltered.filter((f) => String(f.severity || '').toUpperCase() === sevFilter);

      let crit = 0, high = 0, med = 0, low = 0;
      if (sysFilter === 'all' && cveData.summary) {
        crit = Number(cveData.summary.critical || 0);
        high = Number(cveData.summary.high || 0);
        med = Number(cveData.summary.medium || 0);
        low = Number(cveData.summary.low || 0);
      } else {
        for (const f of sysFiltered) {
          const s = String(f.severity || '').toUpperCase();
          if (s === 'CRITICAL') crit++;
          else if (s === 'HIGH') high++;
          else if (s === 'MEDIUM') med++;
          else low++;
        }
      }
      const totalCount = sysFilter === 'all' && cveData.summary ? Number(cveData.summary.total || (crit + high + med + low)) : sysFiltered.length;
      const scannedStr = cveData.scannedAt ? new Date(cveData.scannedAt).toLocaleString(loc) : '—';
      metaEl.textContent = t('Última varredura: ', 'Last scan: ') + scannedStr +
        ' · ' + (cveData.containersScanned ?? 0) + ' containers · ' +
        (cveData.uniquePackagesScanned ?? 0) + t(' pacotes únicos · ', ' unique packages · ') +
        Math.round((cveData.durationMs ?? 0) / 1000) + 's';

      kpisEl.replaceChildren(
        kpiCard(t('Total CVEs', 'Total CVEs'), totalCount, sysFilter === 'all' ? ((cveData.summary?.affectedSystems ?? 0) + t(' sistemas afetados', ' affected systems')) : sysFilter, totalCount > 0 ? 'text-foreground' : 'text-status-success'),
        kpiCard(t('Críticas (CRITICAL)', 'Critical'), crit, 'CVSS >= 9.0', crit > 0 ? 'text-rose-500' : 'text-status-success'),
        kpiCard(t('Altas (HIGH)', 'High'), high, 'CVSS 7.0 - 8.9', high > 0 ? 'text-amber-500' : 'text-status-success'),
        kpiCard(t('Médias (MEDIUM)', 'Medium'), med, 'CVSS 4.0 - 6.9', med > 0 ? 'text-yellow-500' : 'text-muted-foreground'),
        kpiCard(t('Baixas (LOW)', 'Low'), low, 'CVSS < 4.0', 'text-muted-foreground')
      );

      const bySystem = Array.isArray(cveData.bySystem) ? cveData.bySystem : [];
      const sysNodes = bySystem.map((s) => {
        const active = sysFilter === s.systemSlug;
        const row = el('button', 'w-full text-left flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ' + (active ? 'bg-clinical-500/15 border-clinical-500 text-foreground' : 'bg-card/60 border-border/70 hover:bg-muted/60 text-foreground'));
        row.type = 'button';
        row.addEventListener('click', () => {
          const sel = byId('sec-sys-filter');
          if (sel) {
            sel.value = active ? 'all' : s.systemSlug;
            sel.dispatchEvent(new Event('change'));
          }
        });
        const left = el('span', 'font-mono font-semibold truncate', s.systemSlug);
        const right = el('span', 'flex items-center gap-1 shrink-0 font-mono text-[10px]');
        if (s.critical > 0) right.append(el('span', 'px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-400 font-bold', s.critical + 'C'));
        if (s.high > 0) right.append(el('span', 'px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 font-bold', s.high + 'H'));
        right.append(el('span', 'text-muted-foreground', String(s.total)));
        row.append(left, right);
        return row;
      });
      sysEl.replaceChildren(...(sysNodes.length ? sysNodes : [el('p', 'text-muted-foreground', t('Nenhum sistema com CVEs detectadas.', 'No systems with CVEs detected.'))]));

      const sevBadgeCls = (sev) => {
        const u = String(sev || '').toUpperCase();
        if (u === 'CRITICAL') return 'bg-rose-500/20 text-rose-400 border-rose-500/40';
        if (u === 'HIGH') return 'bg-amber-500/20 text-amber-400 border-amber-500/40';
        if (u === 'MEDIUM') return 'bg-yellow-500/20 text-yellow-400 border-yellow-500/40';
        return 'bg-muted text-muted-foreground border-border';
      };

      const shown = filtered.slice(0, 120);
      if (!shown.length) {
        findEl.replaceChildren(el('p', 'text-xs text-status-success py-4 text-center', t('Nenhuma CVE encontrada para o filtro selecionado.', 'No CVEs found for the selected filter.')));
        return;
      }

      const tbl = el('table', 'w-full text-left border-collapse text-[11px]');
      const thead = el('thead', 'sticky top-0 bg-card border-b border-border text-muted-foreground uppercase text-[10px]');
      const hdrRow = el('tr', '');
      for (const h of [t('Severidade', 'Severity'), 'CVE / OSV', t('Sistema / Container', 'System / Container'), t('Pacote (Instalado → Fix)', 'Package (Installed → Fix)'), t('Resumo', 'Summary')]) {
        hdrRow.append(el('th', 'py-1.5 px-2 font-semibold', h));
      }
      thead.append(hdrRow);
      const tbody = el('tbody', 'divide-y divide-border/60');
      for (const f of shown) {
        const tr = el('tr', 'hover:bg-muted/35');
        const tdSev = el('td', 'py-1.5 px-2 whitespace-nowrap');
        const sevLabel = String(f.severity || 'LOW').toUpperCase() + (f.cvssScore ? ' (' + Number(f.cvssScore).toFixed(1) + ')' : '');
        tdSev.append(el('span', 'px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold ' + sevBadgeCls(f.severity), sevLabel));

        const tdId = el('td', 'py-1.5 px-2 whitespace-nowrap font-mono');
        const cveTxt = f.cveId || f.osvId || '—';
        if (f.referenceUrl) {
          const a = el('a', 'text-clinical-500 hover:underline font-semibold', cveTxt);
          a.href = f.referenceUrl;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          tdId.append(a);
        } else {
          tdId.textContent = cveTxt;
        }

        const tdSys = el('td', 'py-1.5 px-2 font-mono');
        tdSys.append(el('div', 'font-semibold text-foreground', f.systemSlug || '—'), el('div', 'text-[10px] text-muted-foreground truncate max-w-[170px]', f.containerName || '—'));

        const tdPkg = el('td', 'py-1.5 px-2 font-mono');
        const pkgLine = (f.packageName || '—') + '@' + (f.installedVersion || '?');
        const fixLine = f.fixedVersion ? ('→ ' + f.fixedVersion) : t('sem fix upstream', 'no upstream fix');
        tdPkg.append(el('div', 'text-foreground', pkgLine), el('div', 'text-[10px] ' + (f.fixedVersion ? 'text-status-success' : 'text-muted-foreground'), '[' + (f.ecosystem || '?') + '] ' + fixLine));

        const tdSum = el('td', 'py-1.5 px-2 text-muted-foreground max-w-[260px] truncate', f.summary || '—');
        tdSum.title = f.summary || '';

        tr.append(tdSev, tdId, tdSys, tdPkg, tdSum);
        tbody.append(tr);
      }
      tbl.append(thead, tbody);
      const wrap = el('div', 'space-y-1.5');
      wrap.append(tbl);
      if (filtered.length > shown.length) {
        wrap.append(el('p', 'text-[10px] text-muted-foreground text-right font-mono', t('Exibindo ', 'Showing ') + shown.length + ' / ' + filtered.length + t(' CVEs (filtre por sistema ou severidade para refinar).', ' CVEs (filter by system or severity to refine).')));
      }
      findEl.replaceChildren(wrap);
    }

    function renderSecurityLive(res) {
      if (!hasDomLists || !res) return;
      if (res.pqcStatus) renderPqcAndWireGuard(res.pqcStatus);
      const loc = localeCode();
      if (!res.available || !res.live) {
        byId('sec-live-summary').textContent = t('Ops-agent indisponível: ', 'Ops-agent unavailable: ') + (res.error || t('verifique OPS_AGENT_TOKEN', 'check OPS_AGENT_TOKEN'));
      } else {
        const live = res.live;
        const cs = live.crowdsec || {};
        const f2b = live.fail2ban || {};
        const fw = live.firewall || {};
        const dbBlacklist = res.blacklistedIps || [];
        const dbActiveCount = dbBlacklist.filter((b) => b.isActive).length;
        byId('sec-live-summary').textContent =
          t('CrowdSec decisões: ', 'CrowdSec decisions: ') + (cs.activeDecisionsCount ?? 0) +
          ' (bouncers: ' + (cs.bouncers?.length ?? 0) + ', chain drops: ' + (cs.chainBlockedPackets ?? 0) + ')' +
          t(' | Fail2ban sshd: ', ' | Fail2ban sshd: ') + (f2b.currentlyBanned ?? 0) + t(' ban(s), falhas totais: ', ' ban(s), total failures: ') + (f2b.totalFailed ?? 0) +
          ' | DOCKER_EXT_GUARD drops: ' + (fw.dockerExtGuardDrops ?? 0) +
          t(' | Blacklist DB: ', ' | DB Blacklist: ') + dbActiveCount + t(' ativo(s)', ' active');

        const maint = live.maintenance || {};
        byId('sec-maint-status').textContent = maint.ate
          ? t('Manutenção ativa até ', 'Maintenance active until ') + new Date(maint.ate * 1000).toLocaleString(loc)
          : t('Modo vigilância normal (sem janela de manutenção ativa)', 'Normal surveillance mode (no active maintenance window)');

        const csNodes = [];
        for (const dec of (cs.decisions || []).slice(0, 20)) {
          const row = el('div', 'flex justify-between items-center gap-2 px-3 py-1.5 rounded-lg bg-muted/35 border border-border/80');
          row.append(
            el('span', 'font-mono text-status-danger', dec.value + ' (' + dec.duration + ')'),
            el('span', 'text-muted-foreground truncate', dec.scenario || dec.origin),
            actionButton(t('Desbanir', 'Unban'), 'px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px]', () => {
              runSecurityAction({ action: 'crowdsec_unban', ip: String(dec.value) }, t('Desbanir ', 'Unban ') + dec.value);
            })
          );
          csNodes.push(row);
        }
        for (const ip of (f2b.bannedIps || [])) {
          const row = el('div', 'flex justify-between items-center gap-2 px-3 py-1.5 rounded-lg bg-muted/35 border border-status-warning/35');
          row.append(
            el('span', 'font-mono text-status-warning', 'Fail2ban SSH: ' + ip),
            actionButton(t('Desbanir SSH', 'Unban SSH'), 'px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px]', () => {
              runSecurityAction({ action: 'fail2ban_unban', ip }, t('Desbanir Fail2ban ', 'Unban Fail2ban ') + ip);
            })
          );
          csNodes.push(row);
        }
        for (const bl of dbBlacklist.slice(0, 15)) {
          const row = el('div', 'flex justify-between items-center gap-2 px-3 py-1.5 rounded-lg bg-muted/35 border border-border/80 text-[11px]');
          row.append(
            el('span', 'font-mono ' + (bl.isActive ? 'text-status-danger' : 'text-muted-foreground'), '[DB Blacklist] ' + bl.ipAddress + ' (' + bl.offenseCount + 'x)'),
            el('span', 'text-muted-foreground truncate', bl.reason || '—'),
            badge(bl.isActive, t('ATIVO', 'ACTIVE'), t('HISTÓRICO', 'EXPIRED'))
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
        byId('sec-crowdsec-live').replaceChildren(...(csNodes.length ? csNodes : [el('p', 'text-muted-foreground', t('Nenhum banimento local ou bloqueio recente.', 'No local bans or recent firewall blocks.'))]));
      }

      const sysFilter = getSecSystemFilter();
      const secLogNodes = (res.logs || [])
        .filter((entry) => sysFilter === 'all' || secMatchSystem((entry.container || '') + ' ' + (entry.line || ''), sysFilter))
        .map((entry) => {
        const row = el('div', 'px-2.5 py-1.5 rounded log-row-' + (entry.level === 'error' ? 'error' : entry.level === 'warn' ? 'warn' : 'info'));
        const meta = el('div', 'flex gap-2 text-[10px] text-muted-foreground');
        meta.append(el('span', 'text-muted-foreground', entry.ts.replace('T', ' ').slice(0, 19)), el('span', 'text-status-danger', entry.container));
        row.append(meta, el('div', 'text-foreground break-all', entry.line));
        return row;
      });
      byId('sec-loki-logs').replaceChildren(...(secLogNodes.length ? secLogNodes : [el('p', 'text-muted-foreground', t('Sem eventos SSH/HTTP de ameaça recentes no Loki.', 'No recent SSH/HTTP threat events in Loki.'))]));
      renderCveTracker(res.cveTracker);
      renderEbpfRuntime(res.ebpfRuntime);
      renderSecurityEvents();
    }

    async function loadSecurityLive() {
      if (!hasDomLists) return;
      try {
        const res = await getJson('/api/v1/security/live');
        lastSecLive = res;
        renderSecurityLive(res);
      } catch {
        // ignore
      }
    }

    function renderOpsLive(res) {
      if (!hasDomLists || !res) return;
      const loc = localeCode();
      const live = res.live;
      if (res.available && live) {
        const mem = live.memory || {};
        byId('ops-kpis').replaceChildren(
          kpiCard('Containers Running', live.containersRunning + ' / ' + live.containersTotal, t('Anomalias: ', 'Anomalies: ') + (live.anomalies?.length ?? 0), live.anomalies?.length ? 'text-status-warning' : 'text-status-success'),
          kpiCard('Systemd Failed', (live.failedServices?.length ?? 0), t('Unidades com falha', 'Failed units'), (live.failedServices?.length ?? 0) > 0 ? 'text-status-danger' : 'text-status-success'),
          kpiCard(t('Alertas Ativos', 'Active Alerts'), (lastOverview?.alerts || []).filter((x) => x.severity !== 'info').length, t('Prometheus + Blackbox + Dados', 'Prometheus + Blackbox + Data'), 'text-status-warning'),
          kpiCard(t('RAM Disponível Host', 'Host Available RAM'), fmtBytes(mem.available), t('Swap usada: ', 'Swap used: ') + fmtBytes(mem.swapUsed), 'text-clinical-600 dark:text-clinical-500'),
          kpiCard('Watchdog IPMI', String(live.watchdog || '').includes('Started/Running') ? t('ARMADO', 'ARMED') : t('VERIFICAR', 'CHECK'), t('Reset hardware 120s', 'Hardware reset 120s'), 'text-status-success'),
          kpiCard(t('Registros Auditoria', 'Audit Records'), (res.audit?.length ?? 0), t('Tabela ops_audit_log', 'Table ops_audit_log'), 'text-clinical-600 dark:text-clinical-500')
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
            actionButton(t('Reiniciar', 'Restart'), 'px-2 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-semibold', () => {
              const needsConfirm = /(postgres|timescale|redis|neo4j|db|minio|silo|qdrant|emqx|pgbouncer|prometheus|loki|tempo|grafana|uptime-kuma|zljexo7)/i.test(c.name);
              const isStatefulDb = /(postgres|timescale|redis|neo4j|db|minio|silo|qdrant|emqx|pgbouncer)/i.test(c.name);
              const promptTxt = isStatefulDb
                ? t('Container stateful/DB: executa CHECKPOINT prévio + SIGTERM gracioso (60s) e bloqueia se houver backup ativo. Confirmar reinício de "', 'Stateful/DB container: runs pre-CHECKPOINT + 60s graceful SIGTERM and blocks if backup is active. Confirm restart of "') + c.name + '"?'
                : t('Confirmar reinício do container "', 'Confirm restart of container "') + c.name + '"?';
              if (!confirmDangerous(promptTxt)) return;
              runOpsAction({ action: 'container_restart', container: c.name, ...(needsConfirm ? { confirm: 'CONFIRMAR' } : {}) }, t('Reiniciar ', 'Restart ') + c.name);
            })
          );
          box.append(left, btns);
          return box;
        });
        byId('ops-anomalies').replaceChildren(...(anomNodes.length ? anomNodes : [el('p', 'text-status-success', t('Todos os containers essenciais em execução normal.', 'All essential containers running normally.'))]));

        const failNodes = (live.failedServices || []).map((s) => el('p', 'font-mono text-status-danger text-[11px] bg-rose-500/10 px-2.5 py-1 rounded border border-rose-500/25', s));
        byId('ops-failed-services').replaceChildren(...(failNodes.length ? failNodes : [el('p', 'text-status-success text-[11px]', t('Nenhuma unidade systemd com falha reportada.', 'No failed systemd units reported.'))]));

        const sigNodes = (live.hermesSignatures || []).slice(0, 10).map((sg) => {
          const d = el('div', 'px-2.5 py-1.5 rounded bg-muted/35 border border-border/80 font-mono text-foreground/90 flex justify-between gap-2');
          d.append(el('span', 'truncate', sg.signature), el('span', 'text-muted-foreground shrink-0', (sg.count ?? 1) + 'x'));
          return d;
        });
        byId('ops-hermes-sigs').replaceChildren(...(sigNodes.length ? sigNodes : [el('p', 'text-muted-foreground', t('Sem assinaturas recentes.', 'No recent signatures.'))]));
      } else {
        byId('ops-anomalies').textContent = t('Ops-agent indisponível: ', 'Ops-agent unavailable: ') + (res.error || t('verifique OPS_AGENT_TOKEN', 'check OPS_AGENT_TOKEN'));
      }

      byId('ops-audit-table').replaceChildren(simpleTable(
        [t('Data/Hora', 'Timestamp'), t('Categoria', 'Category'), t('Ação', 'Action'), t('Alvo', 'Target'), 'IP', 'Status', t('Duração', 'Duration'), t('Resumo', 'Summary')],
        (res.audit || []).map((row) => [
          new Date(row.createdAt).toLocaleString(loc),
          row.category,
          row.action,
          row.target,
          row.actorIp,
          badge(row.ok, 'OK', t('FALHA (', 'FAILED (') + row.statusCode + ')'),
          (row.durationMs ?? 0) + 'ms',
          String(row.outputExcerpt || '').replace(/\\s+/g, ' ').slice(0, 90)
        ])
      ));
    }

    async function loadOpsLive() {
      if (!hasDomLists) return;
      try {
        const res = await getJson('/api/v1/ops/live');
        lastOpsLive = res;
        renderOpsLive(res);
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
      if (elSum) elSum.textContent = count + t(' selecionado(s) · ', ' selected · ') + fmtBytes(bytes) + t(' est.', ' est.');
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
        old_file: t('Arquivo/Log', 'File/Log'),
        unused_image: t('Imagem s/ uso', 'Unused image'),
        exited_container: t('Container Exited', 'Exited container')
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
      host.replaceChildren(simpleTable([t('Sel.', 'Sel.'), t('Categoria', 'Category'), t('Item / Arquivo', 'Item / File'), t('Segurança / Motivo', 'Safety / Reason'), t('Tamanho', 'Size')], rows));
      updateDgSelectionSummary();
    }

    function renderDiskGuardChrome() {
      if (!dgState.disk) return;
      const cfg = dgState.config || {};
      const busy = Boolean(dgState.activeDeploys?.busy);
      const depBadge = badge(!busy, t('Deploys livres', 'Deploys idle'), t('Deploy ativo (', 'Active deploy (') + (dgState.activeDeploys?.count ?? 0) + ')');
      const armBadge = badge(Boolean(cfg.armed), t('ARMADO (', 'ARMED (') + (cfg.warnPct ?? 82) + '%)', t('DESARMADO', 'DISARMED'));
      const diskBadge = el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-background border border-border text-clinical-600 dark:text-clinical-500',
        t('Disco /: ', 'Disk /: ') + dgState.disk.usedPct + '% (' + dgState.disk.availGb + t(' GB livres)', ' GB free)'));
      byId('dg-status-badges')?.replaceChildren(diskBadge, armBadge, depBadge);
      const pMsg = byId('dg-policy-msg');
      if (pMsg) {
        const depNames = (dgState.activeDeploys?.deploys || []).map((x) => x.app + ' (' + x.status + ')').join(', ');
        pMsg.textContent = (cfg.lastMessage || t('Pronto', 'Ready')) + (depNames ? t(' · Em fila: ', ' · Queued: ') + depNames : '');
      }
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

        renderDiskGuardChrome();
        renderDgCandidates();
      } catch {
        const host = byId('dg-candidates-table');
        if (host) host.textContent = t('Não foi possível carregar o inventário do Disk Guard.', 'Could not load Disk Guard inventory.');
      }
    }

    function fmtMbVal(mb) {
      if (!mb) return '—';
      return mb >= 1024 && mb % 1024 === 0 ? (mb / 1024) + ' GiB' : (mb >= 1024 ? (mb / 1024).toFixed(1) + ' GiB' : mb + ' MiB');
    }

    function round64(val) {
      return Math.max(64, Math.ceil(Number(val || 64) / 64) * 64);
    }

    function fmtShortCount(n) {
      const v = Number(n || 0);
      if (v >= 1000000) return (v / 1000000).toFixed(1) + 'M';
      if (v >= 1000) return (v / 1000).toFixed(1) + 'k';
      return String(v);
    }

    function updateMemoryGuardHint() {
      const hint = byId('mg-edit-guard-hint');
      const applyBtn = byId('btn-mg-apply');
      const c = mgState.editing;
      if (!hint || !c) return;
      const mem = Number(byId('mg-edit-mem')?.value || 0);
      const res = Number(byId('mg-edit-res')?.value || 0);
      const sw = Number(byId('mg-edit-sw')?.value || 0);
      const swp = Number(byId('mg-edit-swp')?.value ?? 10);
      const curMb = (c.currentBytes || 0) / 1048576;
      const swCurMb = (c.swapUsedBytes || 0) / 1048576;
      const minSafe = c.minSafeMb || 64;
      const swExtra = Math.max(0, sw - mem);
      const needDrainMb = (swCurMb > 10 && swExtra < swCurMb) ? round64((curMb + swCurMb) * 1.25) : 0;
      let blocked = false;
      if (mem < minSafe) {
        blocked = true;
        hint.className = 'font-mono text-[11px] text-status-danger';
        hint.textContent = t('BLOQUEADO: mínimo anti-OOMKill = ', 'BLOCKED: anti-OOMKill min = ') + minSafe + ' MiB (1,35× atual)';
      } else if (needDrainMb > 0 && mem < needDrainMb) {
        blocked = true;
        hint.className = 'font-mono text-[11px] text-status-danger';
        hint.textContent = t('BLOQUEADO: drenar swap exige RAM ≥ ', 'BLOCKED: swap drain needs RAM >= ') + needDrainMb + ' MiB';
      } else if (res < 0 || res > mem) {
        blocked = true;
        hint.className = 'font-mono text-[11px] text-status-danger';
        hint.textContent = t('BLOQUEADO: reserva soft > limite rígido', 'BLOCKED: soft reservation > hard limit');
      } else if (sw < mem || sw > mem * 3) {
        blocked = true;
        hint.className = 'font-mono text-[11px] text-status-danger';
        hint.textContent = t('BLOQUEADO: Swap+RAM deve estar entre 1× e 3× RAM', 'BLOCKED: RAM+Swap must be 1x..3x RAM');
      } else if (isNaN(swp) || swp < 0 || swp > 60) {
        blocked = true;
        hint.className = 'font-mono text-[11px] text-status-danger';
        hint.textContent = t('BLOQUEADO: Swappiness deve estar entre 0 e 60', 'BLOCKED: Swappiness must be 0..60');
      } else {
        hint.className = 'font-mono text-[11px] text-status-success';
        hint.textContent = t('OK: trava 1,35× (', 'OK: 1.35x floor (') + minSafe + 'M) · Swap extra: ' + fmtMbVal(swExtra);
      }
      if (applyBtn) applyBtn.disabled = blocked;
    }

    function closeMemoryEditor() {
      const card = byId('mg-editor-card');
      const wh = byId('mg-editor-warehouse');
      if (card && wh) wh.appendChild(card);
      mgState.editing = null;
    }

    function openMemoryEditor(c, slotId, outId) {
      if (!hasDomLists || !c) return;
      const card = byId('mg-editor-card');
      const slot = byId(slotId);
      if (!card || !slot) return;
      mgState.editing = c;
      mgState.slotId = slotId;
      mgState.outId = outId;
      slot.replaceChildren(card);

      const curLimMb = c.memoryLimitBytes > 0 ? round64(c.memoryLimitBytes / 1048576) : round64(c.recommended.memoryMb);
      const curResMb = c.reservationBytes > 0 ? round64(c.reservationBytes / 1048576) : round64(c.recommended.reservationMb);
      const curSwMb = c.swapLimitBytes > 0 ? round64(c.swapLimitBytes / 1048576) : round64(c.recommended.swapTotalMb);

      byId('mg-edit-title').textContent = c.name + ' (' + c.systemSlug + ')';
      byId('mg-edit-meta').textContent =
        t('Papel: ', 'Role: ') + c.role + ' · ' + c.environment +
        t(' · Atual: ', ' · Current: ') + fmtBytes(c.currentBytes) +
        t(' · Pico: ', ' · Peak: ') + fmtBytes(c.peakBytes) +
        t(' · Swap: ', ' · Swap: ') + fmtBytes(c.swapUsedBytes) +
        ' · Coolify: ' + c.coolifyKind;

      byId('mg-edit-mem').value = curLimMb;
      byId('mg-edit-res').value = Math.min(curResMb, curLimMb);
      byId('mg-edit-sw').value = Math.max(curLimMb, curSwMb);
      byId('mg-edit-swp').value = c.coolifySwappiness !== null && c.coolifySwappiness !== undefined ? c.coolifySwappiness : c.recommended.swappiness;

      const canPersist = ['application', 'standalone_pg', 'standalone_redis'].includes(c.coolifyKind);
      const pChk = byId('mg-edit-persist');
      if (pChk) {
        pChk.disabled = !canPersist;
        pChk.checked = canPersist;
      }
      const apiBtn = byId('btn-mg-preset-api');
      if (apiBtn) {
        const isDb = c.role === 'db';
        apiBtn.disabled = isDb;
        apiBtn.title = isDb ? t('Web / API não é recomendado para bancos de dados', 'Web / API preset is disabled for databases') : '';
      }
      updateMemoryGuardHint();
    }

    function applyMemoryPreset(kind) {
      const c = mgState.editing;
      if (!c) return;
      if (kind === 'api' && c.role === 'db') return;
      const rec = c.recommended;
      const swCurMb = (c.swapUsedBytes || 0) / 1048576;
      const curMb = (c.currentBytes || 0) / 1048576;
      const swSafetyFloor = swCurMb > 10 ? round64((curMb + swCurMb) * 1.25) : 64;
      const floor = Math.max(64, round64(c.minSafeMb || 64), swCurMb > 10 ? Math.max(round64(c.minSafeMb || 64), 64) : 64);

      let mem = Math.max(floor, round64(rec.memoryMb));
      let res = Math.min(mem, round64(rec.reservationMb));
      let sw = Math.max(mem, round64(rec.swapTotalMb));
      let swp = rec.swappiness;
      if (kind === 'db') {
        mem = Math.max(floor, round64(rec.memoryMb));
        res = Math.min(mem, round64(mem * 0.45));
        sw = Math.max(mem, mem + Math.min(1024, round64(Math.max(swCurMb * 1.25, mem * 0.25))));
        swp = 1;
      } else if (kind === 'ml') {
        mem = Math.max(floor, round64(rec.memoryMb), 2048);
        res = Math.min(mem, round64(mem * 0.28));
        sw = Math.max(mem, mem + Math.min(2048, round64(Math.max(swCurMb * 1.25, mem * 0.4))));
        swp = 10;
      } else if (kind === 'api') {
        mem = Math.max(floor, round64(Math.min(rec.memoryMb, 1536)));
        res = Math.min(mem, round64(mem * 0.25));
        sw = Math.max(mem, mem + Math.min(512, round64(Math.max(swCurMb * 1.25, mem * 0.4))));
        swp = 10;
      }
      if ((sw - mem) < swCurMb && swCurMb > 10) {
        mem = Math.max(mem, swSafetyFloor);
        res = Math.min(res, mem);
        sw = Math.max(sw, mem);
      }
      byId('mg-edit-mem').value = mem;
      byId('mg-edit-res').value = Math.min(res, mem);
      byId('mg-edit-sw').value = Math.max(mem, sw);
      byId('mg-edit-swp').value = swp;
      updateMemoryGuardHint();
    }

    async function runMemoryAction(endpoint, payload, label, outId) {
      const out = byId(outId || 'mg-action-output');
      if (out) {
        out.classList.remove('hidden');
        out.textContent = t('Executando ', 'Executing ') + label + '…';
      }
      const res = await postJson(endpoint, payload);
      if (out) out.textContent = formatActionResult(label, res);
      if (currentTab === 'incidents') await loadMemoryGuard(null);
      if (currentTab === 'system' && currentSystemSlug) await loadMemoryGuard(currentSystemSlug);
      if (currentTab === 'memory-server') await loadMemoryGuard(null);
      if (currentTab === 'governance-360') await loadSystemicGovernance();
      if (currentTab === 'incidents') await loadOpsLive();
      await loadOverview();
      return res;
    }

    function renderMemoryContainersTable(hostId, containers, slotId, outId) {
      const host = byId(hostId);
      if (!host) return;
      const rows = (containers || []).map((c) => {
        const unlim = c.memoryLimitBytes === 0;
        const swCur = c.swapUsedBytes || 0;
        const swExtraLim = c.swapLimitBytes > c.memoryLimitBytes ? c.swapLimitBytes - c.memoryLimitBytes : 0;

        const nameCol = el('div', 'space-y-0.5');
        nameCol.append(el('div', 'font-mono text-foreground font-semibold text-[11px] break-all', c.name));
        nameCol.append(el('div', 'text-[10px] text-muted-foreground', c.role + ' · ' + c.environment + ' · ' + c.coolifyKind));

        const limEl = unlim
          ? badge(false, '', t('SEM LIMITE', 'UNLIMITED'))
          : el('span', 'font-mono ' + ((c.usagePercentOfLimit || 0) >= 85 ? 'text-status-danger font-bold' : 'text-foreground'), fmtBytes(c.memoryLimitBytes) + ' (' + (c.usagePercentOfLimit ?? 0) + '%)');

        const maxTh = c.maxThrottles || 0;
        const oomClass = c.oomEvents > 0 || c.oomKilled
          ? 'text-status-danger font-bold'
          : (maxTh > 0 || (c.highThrottles || 0) > 0 ? 'text-status-warning font-semibold' : 'text-muted-foreground');
        const oomEl = el('span', 'font-mono text-[11px] ' + oomClass, 'OOM:' + (c.oomEvents || 0) + ' · M:' + fmtShortCount(maxTh));
        oomEl.title = 'cgroup v2 memory.events -> oom=' + (c.oomEvents || 0) + ', max_throttle=' + maxTh + ', high=' + (c.highThrottles || 0) + ', psi10=' + (c.psiSomeAvg10 ?? 0) + '%';

        const rec = c.recommended || {};
        const recTxt = c.transient ? t('Efêmero', 'Transient') : ('L:' + fmtMbVal(rec.memoryMb) + ' / R:' + fmtMbVal(rec.reservationMb));

        const acts = el('div', 'flex gap-1.5');
        if (!c.transient) {
          acts.append(
            actionButton(t('Ajustar', 'Tune'), 'px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] font-semibold', () => {
              openMemoryEditor(c, slotId, outId);
            }),
            actionButton('Ideal', 'px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold', () => {
              if (!confirmDangerous(t('Aplicar perfil ideal em "', 'Apply ideal profile on "') + c.name + '": RAM=' + rec.memoryMb + 'M, Res=' + rec.reservationMb + 'M, SwapTotal=' + rec.swapTotalMb + 'M?')) return;
              runMemoryAction('/api/v1/ops/memory-guard/update', {
                container: c.name,
                memoryMb: Math.max(rec.memoryMb, c.minSafeMb || 64),
                reservationMb: Math.min(rec.reservationMb, Math.max(rec.memoryMb, c.minSafeMb || 64)),
                swapTotalMb: Math.max(rec.swapTotalMb, Math.max(rec.memoryMb, c.minSafeMb || 64)),
                swappiness: rec.swappiness,
                persistCoolify: true,
                confirm: 'CONFIRMAR'
              }, 'Ideal ' + c.name, outId);
            })
          );
        }

        return [
          nameCol,
          el('div', 'font-mono text-[11px]', fmtBytes(c.currentBytes) + ' / ' + fmtBytes(c.peakBytes)),
          el('span', 'font-mono text-muted-foreground', c.reservationBytes > 0 ? fmtBytes(c.reservationBytes) : '—'),
          limEl,
          el('div', 'font-mono text-[11px] ' + (swCur > 10485760 ? 'text-status-warning' : 'text-muted-foreground'), fmtBytes(swCur) + ' / +' + (unlim ? '∞' : fmtBytes(swExtraLim))),
          oomEl,
          el('span', 'font-mono text-[10px] text-clinical-600 dark:text-clinical-500', recTxt),
          acts
        ];
      });
      host.replaceChildren(simpleTable(
        ['Container', t('RAM Atual / Pico', 'RAM Cur / Peak'), t('Reserva Soft', 'Soft Reserve'), t('Teto Hard (%)', 'Hard Limit (%)'), t('Swap Usado / Cota', 'Swap Used / Cap'), 'OOM / PSI', t('Perfil Ideal', 'Ideal Profile'), t('Ação', 'Action')],
        rows
      ));
    }

    function renderSystemMemoryPanel(d) {
      if (!hasDomLists || !d || !d.containers) return;
      const slug = currentSystemSlug;
      const sa = (d.bySystem || []).find((x) => x.systemSlug === slug) || {
        containersCount: d.containers.length,
        limitedCount: d.containers.filter((c) => c.memoryLimitBytes > 0).length,
        unlimitedCount: d.containers.filter((c) => c.memoryLimitBytes === 0 && !c.transient).length,
        currentBytes: d.containers.reduce((a, b) => a + (b.currentBytes || 0), 0),
        reservationBytes: d.containers.reduce((a, b) => a + (b.reservationBytes || 0), 0),
        limitBytes: d.containers.reduce((a, b) => a + (b.memoryLimitBytes || 0), 0),
        swapUsedBytes: d.containers.reduce((a, b) => a + (b.swapUsedBytes || 0), 0),
        oomEvents: d.containers.reduce((a, b) => a + (b.oomEvents || 0), 0),
        maxThrottles: d.containers.reduce((a, b) => a + (b.maxThrottles || 0), 0)
      };
      byId('sys-mem-badges')?.replaceChildren(
        badge(sa.unlimitedCount === 0, t('Todos protegidos (', 'All capped (') + sa.limitedCount + ')', t('Sem teto: ', 'Unlimited: ') + sa.unlimitedCount),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border text-foreground', t('Atual: ', 'Cur: ') + fmtBytes(sa.currentBytes)),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border text-foreground', t('Res: ', 'Res: ') + fmtBytes(sa.reservationBytes)),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border text-foreground', t('Teto: ', 'Lim: ') + fmtBytes(sa.limitBytes)),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border ' + (sa.oomEvents > 0 ? 'text-status-danger' : ((sa.maxThrottles || 0) > 0 ? 'text-status-warning' : 'text-muted-foreground')), 'Swap: ' + fmtBytes(sa.swapUsedBytes) + ' · OOM:' + sa.oomEvents + ' · M:' + fmtShortCount(sa.maxThrottles || 0))
      );
      renderMemoryContainersTable('sys-memory-table', d.containers, 'sys-mem-editor-slot', 'sys-mem-output');
    }

    function filteredGlobalMemoryContainers(list) {
      const q = (byId('mg-filter')?.value || '').trim().toLowerCase();
      const sys = byId('mg-sys-filter')?.value || 'all';
      const mode = byId('mg-mode-filter')?.value || 'all';
      return (list || []).filter((c) => {
        if (sys !== 'all' && c.systemSlug !== sys) return false;
        if (mode === 'unlimited' && (c.memoryLimitBytes > 0 || c.transient)) return false;
        if (mode === 'high' && ((c.usagePercentOfLimit || 0) < 70)) return false;
        if (mode === 'swapping' && (c.swapUsedBytes || 0) < 1048576) return false;
        if (mode === 'oom' && !(c.oomEvents > 0 || c.oomKilled || c.maxThrottles > 0 || c.highThrottles > 0)) return false;
        if (q && !(c.name + ' ' + c.role + ' ' + c.systemSlug + ' ' + c.image).toLowerCase().includes(q)) return false;
        return true;
      });
    }

    function renderGlobalMemoryPanel(d) {
      if (!hasDomLists || !d || !d.host) return;
      const h = d.host;
      const b = d.budget || {};
      const g = d.swapFlushGate || {};
      const psi = h.psi || {};
      const some10 = Number(psi.some?.avg10 || 0).toFixed(2);
      const full10 = Number(psi.full?.avg10 || 0).toFixed(2);
      const some60 = Number(psi.some?.avg60 || 0).toFixed(2);
      const some300 = Number(psi.some?.avg300 || 0).toFixed(2);
      const someTotSec = Number(psi.some?.totalSeconds ?? ((psi.some?.total || 0) / 1000000)).toFixed(1);
      const maxHits = Number(b.maxThrottlesTotal || 0);
      const throttledCnt = Number(b.throttledContainers || 0);

      byId('mg-status-badges')?.replaceChildren(
        badge(Boolean(h.earlyoomActive), 'EarlyOOM: ON', 'EarlyOOM: OFF'),
        badge(b.unlimitedContainers === 0, b.limitedContainers + ' / ' + b.totalContainers + t(' com limite', ' capped'), b.unlimitedContainers + t(' sem limite', ' unlimited')),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border text-clinical-600 dark:text-clinical-500', 'swappiness=' + (h.swappiness ?? '—'))
      );

      byId('mg-kpis').replaceChildren(
        kpiCard(t('RAM Física Disponível', 'Available Host RAM'), fmtBytes(h.availableBytes), fmtBytes(h.usedBytes) + ' / ' + fmtBytes(h.totalBytes) + ' (' + h.usedPercent + '%)', 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Swap Host (cryptswap)', 'Host Swap'), fmtBytes(h.swapUsedBytes), t('Total: ', 'Total: ') + fmtBytes(h.swapTotalBytes) + ' (' + h.swapPercent + '%)', h.swapUsedBytes > 4294967296 ? 'text-status-warning' : 'text-status-success'),
        kpiCard('PSI Memory (10s)', some10 + '% / ' + full10 + '%', '60s: ' + some60 + '% · 300s: ' + some300 + '% · acum: ' + someTotSec + 's', (Number(full10) >= 1 || Number(some10) >= 5) ? 'text-status-danger' : 'text-status-success'),
        kpiCard(t('Overcommit Tetos', 'Limit Overcommit'), (b.limitOvercommitRatio ?? 0) + '×', t('Soma limites: ', 'Sum limits: ') + fmtBytes(b.sumHardLimitBytes), (b.limitOvercommitRatio ?? 0) > 3.5 ? 'text-status-warning' : 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Reservas Soft', 'Soft Reservations'), (b.reservationCommitPercent ?? 0) + '%', fmtBytes(b.sumReservationBytes) + t(' garantidos', ' reserved'), (b.reservationCommitPercent ?? 0) > 80 ? 'text-status-danger' : 'text-status-success'),
        kpiCard(
          t('OOM / Teto cgroup', 'cgroup OOM / MaxHit'),
          'OOM:' + (b.oomEventsTotal ?? 0) + (throttledCnt > 0 ? ' · M:' + throttledCnt + ' cnt' : ''),
          (maxHits > 0 ? (fmtShortCount(maxHits) + t(' hits teto · ', ' max hits · ')) : '') +
            ((b.unlimitedContainers ?? 0) === 0
              ? ((b.limitedContainers ?? 0) + t(' prot. (0 s/ teto)', ' capped (0 unlim.)'))
              : (t('Sem limite: ', 'Unlimited: ') + b.unlimitedContainers)),
          ((b.oomEventsTotal ?? 0) > 0 || (b.unlimitedContainers ?? 0) > 0) ? 'text-status-danger' : (throttledCnt > 0 ? 'text-status-warning' : 'text-status-success')
        )
      );

      const chk = g.checks || {};
      byId('mg-swap-checks')?.replaceChildren(
        badge(Boolean(chk.deploysIdle), t('Deploys livres', 'Deploys idle'), t('Deploy ativo', 'Active deploy')),
        badge(Boolean(chk.lowPsi), t('PSI baixo', 'Low PSI'), t('PSI elevado', 'High PSI')),
        badge(Boolean(chk.enoughHeadroom), t('Folga após drain: ', 'Post-drain avail: ') + (g.projectedAvailableGb ?? '—') + ' GiB', t('Folga insuficiente: ', 'Low headroom: ') + (g.projectedAvailableGb ?? '—') + ' GiB')
      );
      if (byId('mg-swap-gate-msg')) byId('mg-swap-gate-msg').textContent = g.reason || '—';

      byId('mg-systems-table').replaceChildren(simpleTable(
        [t('Ecossistema', 'Ecosystem'), t('Lim / Sem Teto', 'Cap / Unlim'), t('RAM Atual / Pico', 'RAM Cur / Peak'), t('Reserva Soft', 'Soft Res.'), t('Teto Hard', 'Hard Cap'), 'Swap', t('Ação', 'Action')],
        (d.bySystem || []).map((s) => {
          const btn = actionButton(t('Filtrar', 'Filter'), 'whitespace-nowrap px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px]', () => {
            if (byId('mg-sys-filter')) byId('mg-sys-filter').value = s.systemSlug;
            if (byId('mg-batch-sys')) byId('mg-batch-sys').value = s.systemSlug;
            renderMemoryContainersTable('mg-containers-table', filteredGlobalMemoryContainers(d.containers), 'mg-editor-slot', 'mg-action-output');
          });
          const openBtn = actionButton(t('Página →', 'Page →'), 'whitespace-nowrap px-2 py-0.5 rounded bg-muted hover:bg-muted/80 border border-border text-foreground text-[10px]', () => {
            openSystem(s.systemSlug, true);
          });
          const wrap = el('div', 'flex items-center gap-1 whitespace-nowrap');
          wrap.append(btn, openBtn);
          return [
            s.systemSlug,
            s.limitedCount + ' / ' + (s.unlimitedCount > 0 ? s.unlimitedCount : 0),
            fmtBytes(s.currentBytes) + ' / ' + fmtBytes(s.peakBytes),
            fmtBytes(s.reservationBytes),
            fmtBytes(s.limitBytes),
            fmtBytes(s.swapUsedBytes),
            wrap
          ];
        })
      ));

      byId('mg-top-swap').replaceChildren(simpleTable(
        ['PID', t('Processo', 'Process'), 'Container', 'RSS', 'VmSwap'],
        (d.topSwapProcesses || []).map((p) => [p.pid, p.process, p.container, fmtBytes(p.rssBytes), fmtBytes(p.swapBytes)])
      ));

      renderMemoryContainersTable('mg-containers-table', filteredGlobalMemoryContainers(d.containers), 'mg-editor-slot', 'mg-action-output');
    }

    const cgState = { system: null, editing: null, slotId: 'sys-cpu-editor-slot', outId: 'sys-cpu-output' };

    function updateCpuGuardHint() {
      const c = cgState.editing;
      const hint = byId('cg-edit-guard-hint');
      const applyBtn = byId('btn-cg-apply');
      if (!c || !hint) return;
      const cpus = Number(byId('cg-edit-cpus')?.value || 0);
      const shares = Number(byId('cg-edit-shares')?.value || 1024);
      const minSafe = Number(c.minSafeCpus || 0.25);
      let blocked = false;
      if (!Number.isFinite(cpus) || cpus < 0.25 || cpus > 32) {
        hint.className = 'font-mono text-[11px] text-status-danger font-bold';
        hint.textContent = t('Bloqueado: vCPU deve ficar entre 0.25 e 32', 'Blocked: vCPU must be between 0.25 and 32');
        blocked = true;
      } else if (cpus < minSafe) {
        hint.className = 'font-mono text-[11px] text-status-danger font-bold';
        hint.textContent = t('Bloqueado: abaixo do piso seguro (', 'Blocked: below safe floor (') + minSafe + ' vCPU)';
        blocked = true;
      } else if (!Number.isFinite(shares) || shares < 128 || shares > 4096) {
        hint.className = 'font-mono text-[11px] text-status-danger font-bold';
        hint.textContent = t('Bloqueado: Shares entre 128 e 4096', 'Blocked: Shares must be 128..4096');
        blocked = true;
      } else {
        hint.className = 'font-mono text-[11px] text-status-success';
        hint.textContent = t('OK: piso seguro ', 'OK: safe floor ') + minSafe + ' vCPU · Shares=' + shares;
      }
      if (applyBtn) applyBtn.disabled = blocked;
    }

    function closeCpuEditor() {
      const card = byId('cg-editor-card');
      const wh = byId('cg-editor-warehouse');
      if (card && wh) wh.appendChild(card);
      cgState.editing = null;
    }

    function openCpuEditor(c, slotId, outId) {
      if (!hasDomLists || !c) return;
      const card = byId('cg-editor-card');
      const slot = byId(slotId);
      if (!card || !slot) return;
      cgState.editing = c;
      cgState.slotId = slotId;
      cgState.outId = outId;
      slot.replaceChildren(card);

      const curCpus = c.cpuLimitCpus > 0 ? c.cpuLimitCpus : (c.recommended?.cpus || 2);
      byId('cg-edit-title').textContent = c.name + ' (' + c.systemSlug + ')';
      byId('cg-edit-meta').textContent =
        t('Papel: ', 'Role: ') + c.role + ' · ' + c.environment +
        t(' · Uso atual: ', ' · Current usage: ') + (c.currentCpuPercent ?? 0) + '%' +
        t(' · Throttle: ', ' · Throttle: ') + (c.throttledPercent ?? 0) + '%' +
        ' · Coolify: ' + c.coolifyKind;
      byId('cg-edit-cpus').value = curCpus;
      byId('cg-edit-shares').value = c.cpuShares || 1024;
      byId('cg-edit-cpuset').value = c.cpusetCpus || '';

      const canPersist = ['application', 'standalone_pg', 'standalone_redis'].includes(c.coolifyKind);
      const pChk = byId('cg-edit-persist');
      if (pChk) {
        pChk.disabled = !canPersist;
        pChk.checked = canPersist;
      }
      updateCpuGuardHint();
    }

    function applyCpuPreset(kind) {
      const c = cgState.editing;
      if (!c) return;
      const rec = c.recommended || { cpus: 2, cpuShares: 1024 };
      const floor = Number(c.minSafeCpus || 0.25);
      let cpus = Math.max(floor, rec.cpus);
      let shares = rec.cpuShares;
      if (kind === 'db') {
        cpus = Math.max(floor, 6);
        shares = 2048;
      } else if (kind === 'ml') {
        cpus = Math.max(floor, 4);
        shares = 768;
      } else if (kind === 'api') {
        cpus = Math.max(floor, 2);
        shares = 1280;
      }
      byId('cg-edit-cpus').value = cpus;
      byId('cg-edit-shares').value = shares;
      updateCpuGuardHint();
    }

    async function runCpuAction(endpoint, payload, label, outId) {
      const out = byId(outId || 'sys-cpu-output');
      if (out) {
        out.classList.remove('hidden');
        out.textContent = t('Executando ', 'Executing ') + label + '…';
        try { out.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
      }
      const res = await postJson(endpoint, payload);
      if (out) out.textContent = formatActionResult(label, res);
      if (currentTab === 'system' && currentSystemSlug) await loadCpuGuard(currentSystemSlug);
      else if (currentTab === 'cpu-server') await loadCpuGuard(null);
      else if (currentTab === 'governance-360') await loadSystemicGovernance();
      return res;
    }

    function renderSystemCpuPanel(d) {
      if (!hasDomLists || !d || !d.containers) return;
      const slug = currentSystemSlug;
      const sa = (d.bySystem || []).find((x) => x.systemSlug === slug) || {
        containersCount: d.containers.length,
        limitedCount: d.containers.filter((c) => c.cpuLimitCpus > 0).length,
        unlimitedCount: d.containers.filter((c) => c.cpuLimitCpus === 0 && !c.transient).length,
        currentCpuPercent: d.containers.reduce((a, b) => a + (b.currentCpuPercent || 0), 0),
        sumLimitCpus: d.containers.reduce((a, b) => a + (b.cpuLimitCpus || 0), 0),
        throttledCount: d.containers.filter((c) => (c.throttledPercent || 0) >= 5).length
      };
      const hostVcpus = d.host?.logicalVcpus || 80;
      byId('sys-cpu-badges')?.replaceChildren(
        badge(sa.unlimitedCount === 0, t('Todos com teto (', 'All capped (') + sa.limitedCount + ')', t('Sem teto: ', 'Unlimited: ') + sa.unlimitedCount),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border text-foreground', 'Uso: ' + Number(sa.currentCpuPercent || 0).toFixed(1) + '%'),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border text-foreground', t('Teto: ', 'Cap: ') + Number(sa.sumLimitCpus || 0).toFixed(2) + ' / ' + hostVcpus + ' vCPU'),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border ' + (sa.throttledCount > 0 ? 'text-status-warning' : 'text-muted-foreground'), 'Throttled: ' + sa.throttledCount)
      );
      const host = byId('sys-cpu-table');
      if (!host) return;
      const rows = (d.containers || []).map((c) => {
        const unlim = !c.cpuLimitCpus || c.cpuLimitCpus === 0;
        const nameCol = el('div', 'space-y-0.5');
        nameCol.append(el('div', 'font-mono text-foreground font-semibold text-[11px] break-all', c.name));
        nameCol.append(el('div', 'text-[10px] text-muted-foreground', c.role + ' · ' + c.environment + ' · ' + c.coolifyKind));
        const limEl = unlim
          ? badge(false, '', t('SEM LIMITE', 'UNLIMITED'))
          : el('span', 'font-mono ' + ((c.usagePercentOfLimit || 0) >= 85 ? 'text-status-danger font-bold' : 'text-foreground'), c.cpuLimitCpus + ' vCPU (' + (c.usagePercentOfLimit ?? 0) + '%)');
        const thCls = (c.throttledPercent || 0) >= 10 ? 'text-status-danger font-bold' : ((c.throttledPercent || 0) >= 3 ? 'text-status-warning' : 'text-muted-foreground');
        const thEl = el('span', 'font-mono text-[11px] ' + thCls, (c.throttledPercent ?? 0) + '% · PSI:' + (c.psiSomeAvg10 ?? 0) + '%');
        const rec = c.recommended || {};
        const recTxt = c.transient ? t('Efêmero', 'Transient') : (rec.cpus + ' vCPU · S:' + rec.cpuShares);
        const acts = el('div', 'flex gap-1.5');
        if (!c.transient) {
          acts.append(
            actionButton(t('Ajustar', 'Tune'), 'px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] font-semibold cursor-pointer', () => {
              openCpuEditor(c, 'sys-cpu-editor-slot', 'sys-cpu-output');
            }),
            actionButton('Ideal', 'px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold cursor-pointer', () => {
              if (!confirmDangerous(t('Aplicar perfil vCPU ideal em "', 'Apply ideal vCPU profile on "') + c.name + '": ' + rec.cpus + ' vCPU, shares=' + rec.cpuShares + '?')) return;
              runCpuAction('/api/v1/ops/cpu-guard/update', {
                container: c.name,
                cpus: Math.max(rec.cpus, c.minSafeCpus || 0.25),
                cpuShares: rec.cpuShares,
                persistCoolify: true,
                confirm: 'CONFIRMAR'
              }, 'Ideal vCPU ' + c.name, 'sys-cpu-output');
            })
          );
        }
        return [
          nameCol,
          el('span', 'font-mono text-[11px] ' + ((c.currentCpuPercent || 0) >= 100 ? 'text-status-warning font-bold' : 'text-foreground'), (c.currentCpuPercent ?? 0) + '%'),
          limEl,
          el('span', 'font-mono text-muted-foreground', String(c.cpuShares || 1024)),
          thEl,
          el('span', 'font-mono text-[10px] text-muted-foreground', c.cpusetCpus || c.cpusetEffective || 'all'),
          el('span', 'font-mono text-[10px] text-clinical-600 dark:text-clinical-500', recTxt),
          acts
        ];
      });
      host.replaceChildren(simpleTable(
        ['Container', 'CPU %', t('Teto vCPU', 'vCPU Limit'), 'Shares', 'Throttle / PSI', 'CPUset', t('Perfil Ideal', 'Ideal Profile'), t('Ação', 'Action')],
        rows
      ));
    }

    function filteredGlobalCpuContainers(list) {
      const q = (byId('cg-filter')?.value || '').trim().toLowerCase();
      const sys = byId('cg-sys-filter')?.value || 'all';
      const mode = byId('cg-mode-filter')?.value || 'all';
      return (list || []).filter((c) => {
        if (sys !== 'all' && c.systemSlug !== sys) return false;
        if (mode === 'unlimited' && (c.cpuLimitCpus > 0 || c.transient)) return false;
        if (mode === 'throttled' && (c.throttledPercent || 0) < 5) return false;
        if (mode === 'high' && (c.currentCpuPercent || 0) < 100) return false;
        if (q && !(c.name + ' ' + c.role + ' ' + c.systemSlug + ' ' + c.environment).toLowerCase().includes(q)) return false;
        return true;
      });
    }

    function renderCpuContainersTable(targetId, containers, slotId, outId, showSystem) {
      const host = byId(targetId);
      if (!host) return;
      const rows = (containers || []).map((c) => {
        const unlim = !c.cpuLimitCpus || c.cpuLimitCpus === 0;
        const nameCol = el('div', 'space-y-0.5');
        nameCol.append(el('div', 'font-mono text-foreground font-semibold text-[11px] break-all', c.name));
        nameCol.append(el('div', 'text-[10px] text-muted-foreground', (showSystem ? (c.systemSlug + ' · ') : '') + c.role + ' · ' + c.environment + ' · ' + c.coolifyKind));
        const limEl = unlim
          ? badge(false, '', t('SEM LIMITE', 'UNLIMITED'))
          : el('span', 'font-mono ' + ((c.usagePercentOfLimit || 0) >= 85 ? 'text-status-danger font-bold' : 'text-foreground'), c.cpuLimitCpus + ' vCPU (' + (c.usagePercentOfLimit ?? 0) + '%)');
        const thCls = (c.throttledPercent || 0) >= 10 ? 'text-status-danger font-bold' : ((c.throttledPercent || 0) >= 3 ? 'text-status-warning' : 'text-muted-foreground');
        const thEl = el('span', 'font-mono text-[11px] ' + thCls, (c.throttledPercent ?? 0) + '% · PSI:' + (c.psiSomeAvg10 ?? 0) + '%');
        const rec = c.recommended || {};
        const recTxt = c.transient ? t('Efêmero', 'Transient') : (rec.cpus + ' vCPU · S:' + rec.cpuShares);
        const acts = el('div', 'flex gap-1.5');
        if (!c.transient) {
          acts.append(
            actionButton(t('Ajustar', 'Tune'), 'px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] font-semibold cursor-pointer', () => {
              openCpuEditor(c, slotId, outId);
            }),
            actionButton('Ideal', 'px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold cursor-pointer', () => {
              if (!confirmDangerous(t('Aplicar perfil vCPU ideal em "', 'Apply ideal vCPU profile on "') + c.name + '": ' + rec.cpus + ' vCPU, shares=' + rec.cpuShares + '?')) return;
              runCpuAction('/api/v1/ops/cpu-guard/update', {
                container: c.name,
                cpus: Math.max(rec.cpus, c.minSafeCpus || 0.25),
                cpuShares: rec.cpuShares,
                persistCoolify: true,
                confirm: 'CONFIRMAR'
              }, 'Ideal vCPU ' + c.name, outId);
            })
          );
        }
        return [
          nameCol,
          el('span', 'font-mono text-[11px] ' + ((c.currentCpuPercent || 0) >= 100 ? 'text-status-warning font-bold' : 'text-foreground'), (c.currentCpuPercent ?? 0) + '%'),
          limEl,
          el('span', 'font-mono text-muted-foreground', String(c.cpuShares || 1024)),
          thEl,
          el('span', 'font-mono text-[10px] text-muted-foreground', c.cpusetCpus || c.cpusetEffective || 'all'),
          el('span', 'font-mono text-[10px] text-clinical-600 dark:text-clinical-500', recTxt),
          acts
        ];
      });
      host.replaceChildren(simpleTable(
        ['Container', 'CPU %', t('Teto vCPU', 'vCPU Limit'), 'Shares', 'Throttle / PSI', 'CPUset', t('Perfil Ideal', 'Ideal Profile'), t('Ação', 'Action')],
        rows
      ));
    }

    function renderGlobalCpuPanel(d) {
      if (!hasDomLists || !d || !d.containers) return;
      const hostVcpus = d.host?.logicalVcpus || 80;
      const containers = d.containers || [];
      const limited = containers.filter((c) => c.cpuLimitCpus > 0).length;
      const unlimited = containers.filter((c) => (!c.cpuLimitCpus || c.cpuLimitCpus === 0) && !c.transient).length;
      const totalCpuPct = containers.reduce((a, b) => a + (b.currentCpuPercent || 0), 0);
      const sumLimitCpus = containers.reduce((a, b) => a + (b.cpuLimitCpus || 0), 0);
      const throttledCnt = containers.filter((c) => (c.throttledPercent || 0) >= 5).length;
      const avgPsi = containers.length ? (containers.reduce((a, b) => a + (b.psiSomeAvg10 || 0), 0) / containers.length) : 0;

      byId('cg-status-badges')?.replaceChildren(
        badge(unlimited === 0, limited + ' / ' + containers.length + t(' com teto', ' capped'), unlimited + t(' sem teto', ' unlimited')),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border text-foreground', hostVcpus + ' vCPUs (40c/80t)'),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border ' + (throttledCnt > 0 ? 'text-status-warning' : 'text-status-success'), 'Throttled: ' + throttledCnt)
      );

      byId('cg-kpis')?.replaceChildren(
        kpiCard(t('Capacidade Host', 'Host Capacity'), hostVcpus + ' vCPU', t('40 Cores / 80 Threads', '40 Cores / 80 Threads'), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Uso Total Containers', 'Total Container CPU'), totalCpuPct.toFixed(1) + '%', (totalCpuPct / 100).toFixed(2) + ' / ' + hostVcpus + ' vCPU', totalCpuPct > hostVcpus * 70 ? 'text-status-warning' : 'text-status-success'),
        kpiCard(t('Soma Tetos vCPU', 'Sum vCPU Caps'), sumLimitCpus.toFixed(2) + ' vCPU', (sumLimitCpus / hostVcpus).toFixed(2) + '× ' + t('overcommit', 'overcommit'), (sumLimitCpus / hostVcpus) > 4 ? 'text-status-warning' : 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Containers com Teto', 'Capped Containers'), limited + ' / ' + containers.length, unlimited === 0 ? t('0 sem teto', '0 unlimited') : (t('Sem teto: ', 'Unlimited: ') + unlimited), unlimited === 0 ? 'text-status-success' : 'text-status-danger'),
        kpiCard(t('Throttle >= 5%', 'Throttled >= 5%'), String(throttledCnt), t('Containers limitados por CFS', 'CFS quota throttled'), throttledCnt > 0 ? 'text-status-warning' : 'text-status-success'),
        kpiCard(t('PSI CPU Médio (10s)', 'Avg CPU PSI (10s)'), avgPsi.toFixed(2) + '%', t('Pressão de fila de CPU', 'CPU runqueue pressure'), avgPsi >= 5 ? 'text-status-danger' : 'text-status-success')
      );

      byId('cg-systems-table')?.replaceChildren(simpleTable(
        [t('Ecossistema', 'Ecosystem'), t('Lim / Sem Teto', 'Cap / Unlim'), 'CPU %', t('Soma Tetos', 'Sum Caps'), 'Throttled', t('Ação', 'Action')],
        (d.bySystem || []).map((s) => {
          const btn = actionButton(t('Filtrar', 'Filter'), 'whitespace-nowrap px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] cursor-pointer', () => {
            if (byId('cg-sys-filter')) byId('cg-sys-filter').value = s.systemSlug;
            if (byId('cg-batch-sys')) byId('cg-batch-sys').value = s.systemSlug;
            renderCpuContainersTable('cg-containers-table', filteredGlobalCpuContainers(d.containers), 'cg-editor-slot', 'cg-action-output', true);
          });
          const openBtn = actionButton(t('Página →', 'Page →'), 'whitespace-nowrap px-2 py-0.5 rounded bg-muted hover:bg-muted/80 border border-border text-foreground text-[10px] cursor-pointer', () => {
            openSystem(s.systemSlug, true);
          });
          const wrap = el('div', 'flex items-center gap-1 whitespace-nowrap');
          wrap.append(btn, openBtn);
          return [
            s.systemSlug,
            s.limitedCount + ' / ' + (s.unlimitedCount > 0 ? s.unlimitedCount : 0),
            Number(s.currentCpuPercent || 0).toFixed(1) + '%',
            Number(s.sumLimitCpus || 0).toFixed(2) + ' vCPU',
            String(s.throttledCount || 0),
            wrap
          ];
        })
      ));

      renderCpuContainersTable('cg-containers-table', filteredGlobalCpuContainers(d.containers), 'cg-editor-slot', 'cg-action-output', true);
    }

    const topsState = { tasks: [], summary: {}, radar: null, sub: 'kanban' };
    const TOPS_STATUSES = [
      { id: 'triage', label: 'Triagem' },
      { id: 'ready', label: 'Priorizado' },
      { id: 'in_progress', label: 'Em Execução' },
      { id: 'qa', label: 'QA / Revisão' },
      { id: 'blocked', label: 'Bloqueado' },
      { id: 'done', label: 'Concluído' }
    ];

    function setTopsSubTab(sub) {
      topsState.sub = sub;
      document.querySelectorAll('.tops-sub-btn').forEach((btn) => {
        const active = btn.dataset.topsSub === sub;
        btn.className = 'tops-sub-btn px-3 py-1.5 rounded-lg font-semibold cursor-pointer ' + (active ? 'bg-clinical-btn text-white' : 'bg-muted text-foreground hover:bg-muted/80');
      });
      ['kanban', 'sla', 'workload', 'systems', 'radar', 'audit', 'git'].forEach((k) => {
        const pane = byId('tops-view-' + k);
        if (pane) pane.classList.toggle('hidden', k !== sub);
      });
    }

    function filteredTeamTasks() {
      const q = (byId('tops-filter')?.value || '').trim().toLowerCase();
      const sys = byId('tops-sys-filter')?.value || 'all';
      const typ = byId('tops-type-filter')?.value || 'all';
      return (topsState.tasks || []).filter((item) => {
        if (sys !== 'all' && item.systemSlug !== sys) return false;
        if (typ !== 'all' && item.taskType !== typ) return false;
        if (q && !(item.title + ' ' + item.assignee + ' ' + item.systemSlug + ' ' + (item.description || '')).toLowerCase().includes(q)) return false;
        return true;
      });
    }

    function slaStatusBadge(item) {
      if (item.status === 'done') return badge(true, 'CONCLUÍDA', '');
      const remMs = Date.parse(item.dueAt) - Date.now();
      const remH = Math.round(remMs / 3600000);
      if (remMs < 0) return el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-status-danger/15 text-status-danger font-bold', 'SLA VENCIDO (' + Math.abs(remH) + 'h)');
      if (remMs <= 4 * 3600000) return el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-status-warning/15 text-status-warning font-bold', 'SLA ' + remH + 'h');
      return el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border text-muted-foreground', 'SLA ' + remH + 'h');
    }

    async function patchTeamTask(id, patch) {
      await fetch('/api/v1/ops/team-tasks/' + id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      await loadTeamOps();
    }

    async function removeTeamTask(id) {
      if (!confirmDangerous('Excluir tarefa #' + id + '?')) return;
      await fetch('/api/v1/ops/team-tasks/' + id, { method: 'DELETE' });
      await loadTeamOps();
    }

    function renderTeamOpsAll() {
      if (!hasDomLists) return;
      const tasks = filteredTeamTasks();
      const sum = topsState.summary || {};
      const r = topsState.radar || {};

      byId('tops-kpis')?.replaceChildren(
        kpiCard('Em Execução', String(sum.inProgress ?? 0), 'Abertas: ' + (sum.open ?? 0), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Bloqueadas', String(sum.blocked ?? 0), 'Requer desbloqueio', (sum.blocked ?? 0) > 0 ? 'text-status-danger' : 'text-status-success'),
        kpiCard('SLA em Risco / Venc.', String(sum.slaRisk ?? 0), 'Prazo <= 4h ou vencido', (sum.slaRisk ?? 0) > 0 ? 'text-status-warning' : 'text-status-success'),
        kpiCard('Sessões Coolify', String((r.coolifySessions || []).length), 'Tokens API: ' + (r.coolifyTokens || []).length, 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('SSH / IDEs / Agentes', String((r.activeSessions || []).length), 'Logins SSH recentes: ' + (r.sshLogins || []).length, 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Concluídas / Deploys', String(sum.done ?? 0), 'Deploys recentes: ' + (r.coolifyDeploys || []).length, 'text-status-success')
      );

      // 1. Kanban
      const kanbanHost = byId('tops-view-kanban');
      if (kanbanHost) {
        const grid = el('div', 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3');
        TOPS_STATUSES.forEach((col, colIdx) => {
          const colTasks = tasks.filter((x) => x.status === col.id);
          const box = el('div', 'rounded-xl bg-muted/30 border border-border p-2.5 space-y-2 min-h-[220px]');
          const hdr = el('div', 'flex items-center justify-between text-xs font-bold text-foreground pb-1 border-b border-border/70');
          hdr.append(el('span', '', col.label), el('span', 'px-1.5 py-0.5 rounded bg-background border border-border font-mono text-[10px]', String(colTasks.length)));
          box.append(hdr);
          colTasks.forEach((item) => {
            const card = el('div', 'rounded-lg bg-card border border-border p-2.5 space-y-1.5 text-xs');
            const topRow = el('div', 'flex items-center justify-between gap-1');
            topRow.append(el('span', 'px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ' + (item.priority === 'P0' ? 'bg-status-danger/15 text-status-danger' : 'bg-muted text-foreground'), item.priority + ' · ' + item.taskType), slaStatusBadge(item));
            card.append(topRow, el('div', 'font-semibold text-foreground leading-snug', '#' + item.id + ' ' + item.title));
            if (item.description) card.append(el('div', 'text-[10px] text-muted-foreground line-clamp-2', item.description));
            card.append(el('div', 'text-[10px] font-mono text-clinical-600 dark:text-clinical-500', item.systemSlug + ' · ' + item.assignee));
            const acts = el('div', 'flex flex-wrap gap-1 pt-1');
            if (colIdx > 0) acts.append(actionButton('←', 'px-1.5 py-0.5 rounded bg-muted hover:bg-muted/80 text-[10px] cursor-pointer', () => patchTeamTask(item.id, { status: TOPS_STATUSES[colIdx - 1].id })));
            if (colIdx < TOPS_STATUSES.length - 1) acts.append(actionButton('→', 'px-1.5 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] cursor-pointer', () => patchTeamTask(item.id, { status: TOPS_STATUSES[colIdx + 1].id })));
            if (item.status !== 'blocked' && item.status !== 'done') acts.append(actionButton('Bloq.', 'px-1.5 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] cursor-pointer', () => patchTeamTask(item.id, { status: 'blocked' })));
            acts.append(actionButton('×', 'ml-auto px-1.5 py-0.5 rounded bg-rose-600/20 hover:bg-rose-600 hover:text-white text-status-danger text-[10px] cursor-pointer', () => removeTeamTask(item.id)));
            card.append(acts);
            box.append(card);
          });
          grid.append(box);
        });
        kanbanHost.replaceChildren(grid);
      }

      // 2. Fila SLA & Suporte
      byId('tops-view-sla')?.replaceChildren(simpleTable(
        ['ID', 'Prioridade / Tipo', 'Título', 'Sistema', 'Responsável', 'Status', 'SLA', 'Ação'],
        tasks.map((item) => {
          const acts = el('div', 'flex gap-1');
          if (item.status !== 'in_progress') acts.append(actionButton('Executar', 'px-2 py-0.5 rounded bg-clinical-btn text-white text-[10px] cursor-pointer', () => patchTeamTask(item.id, { status: 'in_progress' })));
          if (item.status !== 'done') acts.append(actionButton('Concluir', 'px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] cursor-pointer', () => patchTeamTask(item.id, { status: 'done' })));
          return ['#' + item.id, item.priority + ' · ' + item.taskType, item.title, item.systemSlug, item.assignee, item.status, slaStatusBadge(item), acts];
        })
      ));

      // 3. Workload por Responsavel
      const byOwner = new Map();
      tasks.forEach((item) => {
        const k = item.assignee || 'Não atribuído';
        if (!byOwner.has(k)) byOwner.set(k, { owner: k, active: 0, blocked: 0, done: 0, total: 0 });
        const st = byOwner.get(k);
        st.total++;
        if (item.status === 'in_progress') st.active++;
        else if (item.status === 'blocked') st.blocked++;
        else if (item.status === 'done') st.done++;
      });
      byId('tops-view-workload')?.replaceChildren(simpleTable(
        ['Responsável', 'Em Execução (WIP)', 'Bloqueadas', 'Concluídas', 'Total'],
        Array.from(byOwner.values()).map((o) => [o.owner, String(o.active), String(o.blocked), String(o.done), String(o.total)])
      ));

      // 4. Por Sistema (Tarefas + Deploys)
      const bySys = new Map();
      tasks.forEach((item) => {
        if (!bySys.has(item.systemSlug)) bySys.set(item.systemSlug, { sys: item.systemSlug, open: 0, blocked: 0, p01: 0, done: 0 });
        const s = bySys.get(item.systemSlug);
        if (item.status === 'done') s.done++;
        else { s.open++; if (item.status === 'blocked') s.blocked++; if (item.priority === 'P0' || item.priority === 'P1') s.p01++; }
      });
      byId('tops-view-systems')?.replaceChildren(simpleTable(
        ['Sistema', 'Abertas', 'P0 / P1', 'Bloqueadas', 'Concluídas'],
        Array.from(bySys.values()).map((s) => [s.sys, String(s.open), String(s.p01), String(s.blocked), String(s.done)])
      ));

      // 5. Radar Coolify, IDEs, Terminais & Agentes
      const radarHost = byId('tops-view-radar');
      if (radarHost) {
        const secWrap = el('div', 'space-y-4');
        const grid1 = el('div', 'grid grid-cols-1 lg:grid-cols-2 gap-4');
        const c1 = el('div', 'space-y-2 overflow-x-auto');
        c1.append(el('h4', 'text-xs font-bold uppercase tracking-wider text-muted-foreground', 'Sessões Web Coolify & Tokens de Agentes'));
        c1.append(simpleTable(
          ['Usuário / Token', 'Origem / IP', 'Cliente / Navegador', 'Última Atividade'],
          [
            ...(r.coolifyTokens || []).map((tk) => ['Token: ' + tk.name, 'API/Agente', tk.user_name, tk.last_used_at || '—']),
            ...(r.coolifySessions || []).slice(0, 10).map((s) => [s.user_name, s.ip, (s.user_agent || '—').slice(0, 48), s.last_activity])
          ]
        ));
        const c2 = el('div', 'space-y-2 overflow-x-auto');
        c2.append(el('h4', 'text-xs font-bold uppercase tracking-wider text-muted-foreground', 'Alterações no Coolify (activity_log)'));
        c2.append(simpleTable(
          ['Quando', 'Ator', 'Ação', 'Alvo / Onde'],
          (r.coolifyActivity || []).slice(0, 15).map((a) => {
            const desc = String(a.description || '');
            const shortDesc = desc.length > 72 ? desc.slice(0, 72) + '…' : desc;
            return [a.created_at, a.actor, shortDesc, (a.subject_type || '').split(String.fromCharCode(92)).pop() + ' #' + a.subject_id];
          })
        ));
        grid1.append(c1, c2);

        const grid2 = el('div', 'grid grid-cols-1 lg:grid-cols-2 gap-4');
        const c3 = el('div', 'space-y-2 overflow-x-auto');
        c3.append(el('h4', 'text-xs font-bold uppercase tracking-wider text-muted-foreground', 'Sessões Ativas SSH / IDEs / Terminais / Agentes'));
        c3.append(simpleTable(
          ['Tipo', 'Usuário', 'TTY / Tempo', 'Processo / Comando'],
          (r.activeSessions || []).map((s) => [s.kind, s.user, s.tty + ' · ' + s.elapsed, s.command])
        ));
        const c4 = el('div', 'space-y-2 overflow-x-auto');
        c4.append(el('h4', 'text-xs font-bold uppercase tracking-wider text-muted-foreground', 'Deploys Coolify & Comandos Sudo Recentes'));
        c4.append(simpleTable(
          ['Origem', 'App / Evento', 'Status / Canal', 'Quando'],
          [
            ...(r.coolifyDeploys || []).slice(0, 10).map((d) => ['Deploy', d.application_name + ' (' + (d.commit || '—') + ')', d.status + (d.is_api ? ' · API' : (d.is_webhook ? ' · Webhook' : ' · UI')), d.created_at]),
            ...(r.sudoCommands || []).slice(0, 8).map((sc) => ['Sudo', sc.detail, 'root', sc.ts])
          ]
        ));
        grid2.append(c3, c4);
        secWrap.append(grid1, grid2);
        radarHost.replaceChildren(secWrap);
      }

      // 6. Auditoria & Entregas (Tarefas Concluídas + Histórico Persistido de Usuários/Agentes)
      const auditHost = byId('tops-view-audit');
      if (auditHost) {
        const wrap = el('div', 'space-y-4');
        const doneItems = tasks.filter((x) => x.status === 'done');
        const dBox = el('div', 'space-y-2');
        dBox.append(el('h4', 'text-xs font-bold uppercase tracking-wider text-muted-foreground', 'Entregas & Tarefas Concluídas'));
        dBox.append(simpleTable(
          ['ID', 'Título', 'Sistema', 'Responsável', 'Concluída em'],
          doneItems.map((d) => ['#' + d.id, d.title, d.systemSlug, d.assignee, d.completedAt || d.updatedAt])
        ));
        const hBox = el('div', 'space-y-2');
        hBox.append(el('h4', 'text-xs font-bold uppercase tracking-wider text-muted-foreground', 'Trilha Persistida no PostgreSQL (user_activity_events · Coolify / SSH / IDEs / Sudo)'));
        hBox.append(simpleTable(
          ['Quando', 'Canal / Origem', 'Ator / IP', 'Alvo', 'Resumo'],
          (r.persistedHistory || []).slice(0, 60).map((ev) => [ev.occurredAt, ev.channel + ' (' + ev.source + ')', ev.actor + (ev.originIp ? ' · ' + ev.originIp : ''), ev.target, ev.summary])
        ));
        wrap.append(dBox, hBox);
        auditHost.replaceChildren(wrap);
      }
    }

    const usersState = { users: [], roles: [], permissions: [], sessions: [] };

    function renderUsersRbac() {
      if (!hasDomLists) return;
      const users = usersState.users || [];
      const roles = usersState.roles || [];
      const perms = usersState.permissions || [];
      const sessions = usersState.sessions || [];
      const activeUsers = users.filter((u) => u.status === 'active').length;
      const activeSessions = sessions.filter((s) => !s.revokedAt).length;

      byId('users-kpis')?.replaceChildren(
        kpiCard('Usuários Cadastrados', String(users.length), 'Ativos: ' + activeUsers, 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Papéis RBAC', String(roles.length), 'super_admin · cto_ops · cpo_product · dev · support', 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Permissões Granulares', String(perms.length), 'tasks · infra · disk · security · users · audit', 'text-status-success'),
        kpiCard('Sessões Individuais', String(activeSessions), 'Total registradas: ' + sessions.length, 'text-clinical-600 dark:text-clinical-500')
      );

      byId('users-table')?.replaceChildren(simpleTable(
        ['ID', 'Nome / Cargo', 'E-mail', 'Papel RBAC', 'Escopo Sistemas', 'Senha / Status', 'Último Login', 'Ações'],
        users.map((u) => {
          const roleTxt = (u.roles || []).join(', ') || '—';
          const scopeTxt = (u.scopes || []).map((s) => s.systemSlug + ' (' + s.accessLevel + ')').join(', ') || '—';
          const acts = el('div', 'flex flex-wrap gap-1');
          acts.append(
            actionButton(u.status === 'active' ? 'Suspender' : 'Ativar', 'px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] cursor-pointer', async () => {
              const nextSt = u.status === 'active' ? 'suspended' : 'active';
              await fetch('/api/v1/ops/users/' + u.id, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: nextSt })
              });
              await loadUsersRbac();
            }),
            actionButton('Definir Senha', 'px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] cursor-pointer', async () => {
              const pw = prompt('Nova senha para ' + u.email + ' (mín. 8 caracteres):');
              if (!pw || pw.length < 8) return;
              const r = await postJson('/api/v1/ops/users/' + u.id + '/password', { password: pw });
              if (r && r.ok) await loadUsersRbac();
              else alert(r?.error || 'Erro ao definir senha');
            })
          );
          return [
            '#' + u.id,
            u.name + ' · ' + (u.jobTitle || '—'),
            u.email,
            el('span', 'font-mono text-[11px] text-clinical-600 dark:text-clinical-500 font-semibold', roleTxt),
            el('span', 'font-mono text-[11px]', scopeTxt),
            badge(u.status === 'active', (u.hasPassword ? 'ATIVO (Senha OK)' : 'ATIVO (Sem senha)'), u.status.toUpperCase()),
            u.lastLoginAt || 'Nunca',
            acts
          ];
        })
      ));

      byId('users-roles-table')?.replaceChildren(simpleTable(
        ['Slug', 'Nome', 'Permissões'],
        roles.map((r) => [
          el('span', 'font-mono text-[11px] font-bold text-clinical-600 dark:text-clinical-500', r.slug),
          r.name,
          el('span', 'font-mono text-[10px]', (r.permissions || []).join(', '))
        ])
      ));

      byId('users-sessions-table')?.replaceChildren(simpleTable(
        ['Usuário', 'IP', 'Criada em', 'Status', 'Ação'],
        sessions.map((s) => {
          const btn = !s.revokedAt
            ? actionButton('Revogar', 'px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] cursor-pointer', async () => {
                await postJson('/api/v1/ops/users/sessions/' + s.id + '/revoke', {});
                await loadUsersRbac();
              })
            : el('span', 'text-[10px] text-muted-foreground', 'Revogada');
          return [s.userName + ' (' + s.userEmail + ')', s.ipAddress || '—', s.createdAt, badge(!s.revokedAt, 'ATIVA', 'REVOGADA'), btn];
        })
      ));
    }

    function fmtSecDuration(sec) {
      if (sec === null || sec === undefined) return '—';
      if (sec < 60) return sec + 's';
      if (sec < 3600) return Math.round(sec / 60) + 'm';
      return (sec / 3600).toFixed(1) + 'h';
    }

    function renderSloIncidents(data) {
      if (!hasDomLists || !data) return;
      const slos = data.slos?.items || [];
      const incs = data.incidents?.items || [];
      const incM = data.incidents?.metrics || {};
      const schedules = data.schedules || [];
      const runbooks = data.runbooks || [];

      const healthySlos = slos.filter((s) => !s.latestEval || s.latestEval.status === 'healthy').length;
      const riskSlos = slos.filter((s) => s.latestEval && s.latestEval.status !== 'healthy').length;
      const primaryOnCall = schedules[0]?.primaryName || '—';

      byId('p0-kpis').replaceChildren(
        kpiCard(t('SLOs Ativos', 'Active SLOs'), slos.length, healthySlos + t(' saudáveis · ', ' healthy · ') + riskSlos + t(' em risco', ' at risk'), riskSlos > 0 ? 'text-amber-500' : 'text-status-success'),
        kpiCard(t('Incidentes Abertos', 'Open Incidents'), incM.openCount ?? 0, 'SEV1: ' + (incM.sev1Count ?? 0), (incM.openCount ?? 0) > 0 ? 'text-rose-500' : 'text-status-success'),
        kpiCard(t('MTTA Médio', 'Avg MTTA'), fmtSecDuration(incM.avgMttaSec), t('Tempo até reconhecimento', 'Mean Time to Acknowledge'), 'text-clinical-500'),
        kpiCard(t('MTTR Médio', 'Avg MTTR'), fmtSecDuration(incM.avgMttrSec), t('Tempo até resolução', 'Mean Time to Resolve'), 'text-clinical-500'),
        kpiCard(t('Plantão On-Call', 'On-Call Primary'), primaryOnCall, schedules[0]?.teamScope || 'global', 'text-foreground')
      );

      if (!slos.length) {
        byId('p0-slos-table').replaceChildren(el('p', 'text-xs text-muted-foreground', t('Nenhum SLO cadastrado.', 'No SLOs configured.')));
      } else {
        const tbl = el('table', 'w-full text-left border-collapse text-[11px]');
        const thead = el('thead', 'sticky top-0 bg-card border-b border-border text-muted-foreground uppercase text-[10px]');
        const hr = el('tr', '');
        for (const h of [t('Sistema', 'System'), 'SLO', t('Meta', 'Target'), t('Atual (SLI)', 'Current SLI'), 'Error Budget', 'Burn 1h', 'Status']) hr.append(el('th', 'py-1.5 px-2 font-semibold', h));
        thead.append(hr);
        const tbody = el('tbody', 'divide-y divide-border/60');
        for (const s of slos) {
          const ev = s.latestEval;
          const st = ev?.status || 'healthy';
          const stCls = st === 'healthy' ? 'text-status-success' : st === 'warning' ? 'text-amber-500' : 'text-rose-500';
          const tr = el('tr', 'hover:bg-muted/35');
          tr.append(
            el('td', 'py-1.5 px-2 font-mono font-semibold text-foreground', s.systemSlug),
            el('td', 'py-1.5 px-2 text-foreground', s.name),
            el('td', 'py-1.5 px-2 font-mono text-muted-foreground', s.targetPercent.toFixed(2) + '%'),
            el('td', 'py-1.5 px-2 font-mono font-bold text-foreground', ev ? ev.sliCurrentPercent.toFixed(2) + '%' : '—'),
            el('td', 'py-1.5 px-2 font-mono ' + stCls, ev ? ev.errorBudgetRemainingPercent.toFixed(1) + '%' : '—'),
            el('td', 'py-1.5 px-2 font-mono text-muted-foreground', ev ? ev.burnRate1h.toFixed(2) + 'x' : '—'),
            el('td', 'py-1.5 px-2 font-mono font-bold uppercase ' + stCls, ev ? st : 'PENDING')
          );
          tbody.append(tr);
        }
        tbl.append(thead, tbody);
        byId('p0-slos-table').replaceChildren(tbl);
      }

      byId('p0-oncall-list').replaceChildren(...(schedules.length
        ? schedules.map((sc) => {
            const box = el('div', 'px-2.5 py-2 rounded-lg bg-muted/35 border border-border/80 flex justify-between items-center gap-2');
            const left = el('div', '');
            left.append(el('p', 'font-semibold text-foreground', sc.primaryName + ' (' + sc.teamScope + ')'), el('p', 'text-[10px] font-mono text-muted-foreground', sc.primaryEmail + ' · Escalonamento ' + sc.escalationMinutes + 'm'));
            box.append(left, badge(sc.active, 'ATIVO', 'INATIVO'));
            return box;
          })
        : [el('p', 'text-muted-foreground', t('Nenhuma escala configurada.', 'No on-call schedule configured.'))]));

      byId('p0-runbooks-list').replaceChildren(...(runbooks.length
        ? runbooks.map((rb) => {
            const box = el('div', 'px-2.5 py-2 rounded-lg bg-muted/35 border border-border/80 space-y-1');
            box.append(el('p', 'font-semibold text-foreground', rb.title), el('p', 'text-[10px] text-muted-foreground whitespace-pre-line', rb.stepsMarkdown));
            return box;
          })
        : [el('p', 'text-muted-foreground', '—')]));

      byId('p0-incidents-list').replaceChildren(...(incs.length
        ? incs.map((inc) => {
            const card = el('div', 'p-3 rounded-xl bg-muted/30 border border-border/80 flex flex-wrap items-center justify-between gap-3');
            const left = el('div', 'min-w-0 flex-1 space-y-1');
            const sevCls = inc.severity === 'sev1' ? 'bg-rose-500/20 text-rose-400' : inc.severity === 'sev2' ? 'bg-amber-500/20 text-amber-400' : 'bg-muted text-muted-foreground';
            const hdr = el('div', 'flex flex-wrap items-center gap-2 text-xs');
            hdr.append(
              el('span', 'px-1.5 py-0.5 rounded font-mono text-[10px] font-bold uppercase ' + sevCls, inc.severity),
              el('span', 'font-mono text-[10px] text-muted-foreground', inc.incidentKey + ' · ' + inc.systemSlug),
              el('span', 'font-bold text-foreground', inc.title)
            );
            const meta = el('p', 'text-[10px] font-mono text-muted-foreground', 'Status: ' + inc.status.toUpperCase() + ' · Commander: ' + (inc.commanderName || '—') + ' · MTTA: ' + fmtSecDuration(inc.mttaSeconds) + ' · MTTR: ' + fmtSecDuration(inc.mttrSeconds));
            left.append(hdr, meta);
            const btns = el('div', 'flex flex-wrap gap-1.5 shrink-0');
            const doTrans = async (nextStatus, extra = {}) => {
              const fb = byId('p0-inc-feedback');
              try {
                await postJson('/api/v1/p0/incidents/' + inc.id + '/transition', { nextStatus, ...extra });
                if (fb) fb.textContent = 'Incidente ' + inc.incidentKey + ' -> ' + nextStatus;
                await loadSloIncidents();
              } catch (err) {
                if (fb) fb.textContent = err?.message || 'Erro na transição';
              }
            };
            if (inc.status === 'open') btns.append(actionButton('Reconhecer', 'px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-bold', () => doTrans('acknowledged')));
            if (inc.status === 'open' || inc.status === 'acknowledged') btns.append(actionButton('Mitigar', 'px-2.5 py-1 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] font-bold', () => doTrans('mitigated')));
            if (inc.status !== 'resolved') btns.append(actionButton('Resolver', 'px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold', () => {
              const note = (inc.severity === 'sev1' || inc.severity === 'sev2') ? (window.prompt('Resumo pós-mortem obrigatório (mín. 10 chars):', '') || '') : 'Resolvido via Painel 360';
              if ((inc.severity === 'sev1' || inc.severity === 'sev2') && note.trim().length < 10) return;
              doTrans('resolved', { postmortemSummary: note });
            }));
            card.append(left, btns);
            return card;
          })
        : [el('p', 'text-xs text-status-success py-3 text-center', t('Nenhum incidente registrado.', 'No incidents recorded.'))]));
    }

    async function loadSloIncidents() {
      if (!hasDomLists) return;
      try {
        const res = await getJson('/api/v1/p0/overview');
        renderSloIncidents(res);
      } catch {
        // ignore
      }
    }

    function renderP1Intel(data) {
      if (!hasDomLists || !data) return;
      const dora = data.dora || {};
      const ov = dora.overall || {};
      const bySys = dora.bySystem || [];
      const rcas = data.rca || [];
      const cnapp = data.cnapp || {};

      byId('p1-kpis').replaceChildren(
        kpiCard('DORA Tier', ov.tier || '—', (ov.deploysPerWeek ?? 0) + ' deploys/sem (30d)', ov.tier === 'Elite' || ov.tier === 'High' ? 'text-status-success' : 'text-amber-500'),
        kpiCard(t('Lead Time Médio', 'Avg Lead Time'), fmtSecDuration(ov.avgLeadTimeSec), t('Build + Deploy Coolify', 'Coolify Build + Deploy'), 'text-clinical-500'),
        kpiCard('Change Failure Rate', (ov.changeFailureRatePct ?? 0) + '%', (ov.failedDeployments30d ?? 0) + ' / ' + (ov.deployments30d ?? 0) + ' falhas', (ov.changeFailureRatePct ?? 0) <= 5 ? 'text-status-success' : 'text-amber-500'),
        kpiCard(t('Score CNAPP CIS', 'CNAPP CIS Score'), (cnapp.overallScore ?? 0) + '%', (cnapp.containersChecked ?? 0) + ' containers auditados', (cnapp.overallScore ?? 0) >= 75 ? 'text-status-success' : 'text-amber-500'),
        kpiCard(t('Análises RCA', 'RCA Analyses'), rcas.length, t('Incidentes correlacionados', 'Correlated incidents'), 'text-clinical-500')
      );

      if (!bySys.length) {
        byId('p1-dora-table').replaceChildren(el('p', 'text-xs text-muted-foreground', t('Sem deploys registrados nos últimos 30 dias.', 'No deployments recorded in the last 30 days.')));
      } else {
        const tbl = el('table', 'w-full text-left border-collapse text-[11px]');
        const thead = el('thead', 'sticky top-0 bg-card border-b border-border text-muted-foreground uppercase text-[10px]');
        const hr = el('tr', '');
        for (const h of [t('Sistema', 'System'), 'Deploys (30d)', 'Freq/sem', 'Lead Time', 'CFR %', 'MTTR', 'Tier']) hr.append(el('th', 'py-1.5 px-2 font-semibold', h));
        thead.append(hr);
        const tbody = el('tbody', 'divide-y divide-border/60');
        for (const s of bySys) {
          const tr = el('tr', 'hover:bg-muted/35');
          const tierCls = s.tier === 'Elite' ? 'text-emerald-400' : s.tier === 'High' ? 'text-clinical-500' : s.tier === 'Medium' ? 'text-amber-400' : 'text-rose-400';
          tr.append(
            el('td', 'py-1.5 px-2 font-mono font-semibold text-foreground', s.systemSlug),
            el('td', 'py-1.5 px-2 font-mono', String(s.deployments30d)),
            el('td', 'py-1.5 px-2 font-mono', String(s.deploysPerWeek)),
            el('td', 'py-1.5 px-2 font-mono', fmtSecDuration(s.avgLeadTimeSec)),
            el('td', 'py-1.5 px-2 font-mono', s.changeFailureRatePct + '%'),
            el('td', 'py-1.5 px-2 font-mono', fmtSecDuration(s.avgMttrSec)),
            el('td', 'py-1.5 px-2 font-mono font-bold ' + tierCls, s.tier)
          );
          tbody.append(tr);
        }
        tbl.append(thead, tbody);
        byId('p1-dora-table').replaceChildren(tbl);
      }

      byId('p1-rca-list').replaceChildren(...(rcas.length
        ? rcas.map((r) => {
            const box = el('div', 'p-2.5 rounded-xl bg-muted/35 border border-border/80 space-y-1 text-xs');
            const top = el('div', 'flex items-center justify-between gap-2');
            top.append(el('span', 'font-mono font-bold text-foreground', r.systemSlug + (r.incidentId ? ' (INC #' + r.incidentId + ')' : '')), el('span', 'px-1.5 py-0.5 rounded bg-clinical-500/15 text-clinical-500 font-mono text-[10px] font-bold', r.confidenceScore + '% confiança'));
            box.append(top, el('p', 'font-semibold text-foreground', r.probableCause), el('p', 'text-[11px] text-muted-foreground', r.recommendation));
            return box;
          })
        : [el('p', 'text-xs text-muted-foreground py-3 text-center', t('Clique em "Executar RCA Causal" para correlacionar incidentes ativos.', 'Click "Run Causal RCA" to correlate active incidents.'))]));

      byId('p1-cnapp-meta').textContent = (cnapp.passedChecks ?? 0) + ' checks OK · ' + (cnapp.failedChecks ?? 0) + ' falhas · Score ' + (cnapp.overallScore ?? 0) + '%';
      const findings = Array.isArray(cnapp.findings) ? cnapp.findings : [];
      if (!findings.length) {
        byId('p1-cnapp-table').replaceChildren(el('p', 'text-xs text-status-success py-3 text-center', t('Nenhuma falha CIS Benchmark detectada.', 'No CIS Benchmark failures detected.')));
      } else {
        const tbl = el('table', 'w-full text-left border-collapse text-[11px]');
        const thead = el('thead', 'sticky top-0 bg-card border-b border-border text-muted-foreground uppercase text-[10px]');
        const hr = el('tr', '');
        for (const h of [t('Severidade', 'Severity'), 'CIS Control', t('Sistema / Container', 'System / Container'), t('Achado', 'Finding'), t('Remediação', 'Remediation')]) hr.append(el('th', 'py-1.5 px-2 font-semibold', h));
        thead.append(hr);
        const tbody = el('tbody', 'divide-y divide-border/60');
        for (const f of findings.slice(0, 120)) {
          const tr = el('tr', 'hover:bg-muted/35');
          const sevCls = f.severity === 'CRITICAL' ? 'text-rose-400' : f.severity === 'HIGH' ? 'text-amber-400' : 'text-muted-foreground';
          tr.append(
            el('td', 'py-1.5 px-2 font-mono font-bold ' + sevCls, f.severity),
            el('td', 'py-1.5 px-2 font-mono text-foreground', f.controlId),
            el('td', 'py-1.5 px-2 font-mono', f.systemSlug + ' · ' + f.containerName),
            el('td', 'py-1.5 px-2 text-foreground', f.title),
            el('td', 'py-1.5 px-2 text-muted-foreground', f.remediation)
          );
          tbody.append(tr);
        }
        tbl.append(thead, tbody);
        byId('p1-cnapp-table').replaceChildren(tbl);
      }
    }

    async function loadP1Intel() {
      if (!hasDomLists) return;
      try {
        const res = await getJson('/api/v1/p1/overview');
        renderP1Intel(res);
      } catch {
        // ignore
      }
    }
${P2_CLIENT_SCRIPT}
${STACK_GUARDIAN_CLIENT_SCRIPT}
${GIT_TEAM_CLIENT_SCRIPT}
${CONTAINER_INSPECTOR_CLIENT_SCRIPT}
${REPORT_MODAL_CLIENT_SCRIPT}
${OMNI_FINOPS_CLIENT_SCRIPT}
${FASE_B_CLIENT_SCRIPT}

    async function loadUsersRbac() {
      if (!hasDomLists) return;
      try {
        const res = await getJson('/api/v1/ops/users');
        if (!res) return;
        usersState.users = res.users || [];
        usersState.roles = res.roles || [];
        usersState.permissions = res.permissions || [];
        usersState.sessions = res.sessions || [];
        renderUsersRbac();
      } catch {
        // ignore
      }
    }

    async function loadTeamOps() {
      if (!hasDomLists) return;
      try {
        const [tasksRes, radarRes, gitRes] = await Promise.all([
          getJson('/api/v1/ops/team-tasks'),
          getJson('/api/v1/ops/activity-radar').catch(() => null),
          getJson('/api/v1/ops/git-team').catch(() => null)
        ]);
        if (tasksRes) {
          topsState.tasks = tasksRes.items || [];
          topsState.summary = tasksRes.summary || {};
        }
        if (radarRes) topsState.radar = radarRes;
        if (byId('tops-updated-at')) byId('tops-updated-at').textContent = 'Atualizado: ' + new Date().toLocaleTimeString(localeCode());
        renderTeamOpsAll();
        if (gitRes) renderGitTeamView(gitRes);
      } catch {
        // ignore
      }
    }

    const govState = { data: null, editingNet: null };

    function fmtRate(bps) {
      const n = Number(bps || 0);
      if (n < 1024) return n + ' B/s';
      if (n < 1048576) return (n / 1024).toFixed(1) + ' KB/s';
      return (n / 1048576).toFixed(2) + ' MB/s';
    }

    function closeNetEditor() {
      const card = byId('gov-net-editor-card');
      const wh = byId('gov-net-editor-warehouse');
      if (card && wh) wh.appendChild(card);
      govState.editingNet = null;
    }

    function openNetEditor(c) {
      if (!hasDomLists || !c) return;
      const card = byId('gov-net-editor-card');
      const slot = byId('gov-editor-slot');
      if (!card || !slot) return;
      govState.editingNet = c;
      slot.replaceChildren(card);
      byId('gov-net-title').textContent = c.name + ' (' + c.systemSlug + ')';
      byId('gov-net-meta').textContent =
        'RX: ' + fmtRate(c.rxBytesPerSec) + ' · TX: ' + fmtRate(c.txBytesPerSec) +
        ' · Redes: ' + ((c.networks && c.networks.length) ? c.networks.join(', ') : '—') +
        ((c.traefikHosts && c.traefikHosts.length) ? (' · Rotas: ' + c.traefikHosts.join(', ')) : '');
      byId('gov-net-tx-mbps').value = Number(c.txMbps || 0);
    }

    async function runNetAction(payload, label) {
      const out = byId('gov-action-output');
      if (out) {
        out.classList.remove('hidden');
        out.textContent = t('Executando ', 'Executing ') + label + '…';
        try { out.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
      }
      const res = await postJson('/api/v1/ops/network-guard/update', payload);
      if (out) out.textContent = formatActionResult(label, res);
      await loadSystemicGovernance();
      return res;
    }

    function filteredGovernanceContainers(list) {
      const q = (byId('gov-filter')?.value || '').trim().toLowerCase();
      const sys = byId('gov-sys-filter')?.value || 'all';
      const mode = byId('gov-mode-filter')?.value || 'all';
      return (list || []).filter((c) => {
        if (sys !== 'all' && c.systemSlug !== sys) return false;
        if (mode === 'cpu-high' && (c.currentCpuPercent || 0) < 50) return false;
        if (mode === 'cpu-unlim' && (c.cpuLimitCpus > 0 || c.transient)) return false;
        if (mode === 'mem-high' && (c.usagePercentOfLimit || 0) < 70) return false;
        if (mode === 'mem-unlim' && (c.memoryLimitBytes > 0 || c.transient)) return false;
        if (mode === 'throttled' && !((c.throttledPercent || 0) >= 5 || c.oomEvents > 0 || c.oomKilled || (c.maxThrottles || 0) > 0)) return false;
        if (mode === 'net-active' && ((c.rxBytesPerSec || 0) + (c.txBytesPerSec || 0)) < 10240) return false;
        if (mode === 'net-capped' && !(c.txMbps > 0)) return false;
        if (q) {
          const hay = [c.name, c.systemSlug, c.role, c.environment, (c.networks || []).join(' '), (c.traefikHosts || []).join(' ')].join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }

    function renderGovernanceContainers(containers) {
      const host = byId('gov-containers-table');
      if (!host) return;
      const filtered = filteredGovernanceContainers(containers);
      if (byId('gov-count-label')) byId('gov-count-label').textContent = filtered.length + ' / ' + (containers || []).length + ' containers';

      const rows = filtered.map((c) => {
        const nameCol = el('div', 'space-y-0.5 cursor-pointer group');
        const nameTitle = el('div', 'font-mono text-foreground group-hover:text-clinical-500 font-semibold text-[11px] break-all underline-offset-2 group-hover:underline', c.name);
        nameCol.append(nameTitle);
        nameCol.append(el('div', 'text-[10px] text-muted-foreground', c.systemSlug + ' · ' + c.role + ' · ' + c.environment));
        nameCol.addEventListener('click', () => openContainerInspector(c.name));

        const cpuUnlim = !c.cpuLimitCpus || c.cpuLimitCpus === 0;
        const cpuCell = el('div', 'space-y-0.5 font-mono text-[11px]');
        cpuCell.append(el('div', (c.currentCpuPercent || 0) >= 100 ? 'text-status-warning font-bold' : 'text-foreground', (c.currentCpuPercent ?? 0) + '% · ' + (cpuUnlim ? 'Sem teto' : (c.cpuLimitCpus + ' vCPU'))));
        cpuCell.append(el('div', 'text-[10px] ' + ((c.throttledPercent || 0) >= 5 ? 'text-status-warning' : 'text-muted-foreground'), 'S:' + (c.cpuShares || 1024) + ' · Thr:' + (c.throttledPercent ?? 0) + '%'));

        const memUnlim = !c.memoryLimitBytes || c.memoryLimitBytes === 0;
        const memCell = el('div', 'space-y-0.5 font-mono text-[11px]');
        memCell.append(el('div', 'text-foreground', fmtBytes(c.currentBytes) + ' / ' + (memUnlim ? 'Sem teto' : fmtBytes(c.memoryLimitBytes))));
        memCell.append(el('div', 'text-[10px] ' + ((c.swapUsedBytes || 0) > 1048576 ? 'text-status-warning' : 'text-muted-foreground'), 'Pico:' + fmtBytes(c.peakBytes) + ' · Sw:' + fmtBytes(c.swapUsedBytes)));

        const netCell = el('div', 'space-y-0.5 font-mono text-[11px]');
        netCell.append(el('div', 'text-foreground', '↓ ' + fmtRate(c.rxBytesPerSec) + ' · ↑ ' + fmtRate(c.txBytesPerSec)));
        const qosTxt = c.txMbps > 0 ? ('QoS: ' + c.txMbps + ' Mbps') : 'QoS: Ilimitado';
        netCell.append(el('div', 'text-[10px] ' + (c.txMbps > 0 ? 'text-clinical-600 dark:text-clinical-500 font-semibold' : 'text-muted-foreground'), qosTxt + ((c.dropPerSec || 0) > 0 ? (' · drops:' + c.dropPerSec + '/s') : '')));

        const topoCell = el('div', 'space-y-0.5 text-[10px] max-w-[200px]');
        topoCell.append(el('div', 'font-mono text-foreground truncate', (c.networks && c.networks.length) ? c.networks.join(', ') : '—'));
        if (c.traefikHosts && c.traefikHosts.length) {
          topoCell.append(el('div', 'font-mono text-clinical-600 dark:text-clinical-500 truncate', c.traefikHosts.join(', ')));
        } else if (c.publishedPorts && c.publishedPorts.length) {
          topoCell.append(el('div', 'font-mono text-status-warning truncate', c.publishedPorts.join(', ')));
        }

        const acts = el('div', 'flex flex-wrap gap-1');
        acts.append(
          actionButton(t('Inspecionar', 'Inspect'), 'px-2 py-0.5 rounded bg-muted hover:bg-muted/80 border border-border text-foreground text-[10px] font-semibold cursor-pointer', () => {
            openContainerInspector(c.name);
          })
        );
        if (!c.transient) {
          acts.append(
            actionButton('CPU', 'px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] font-semibold cursor-pointer', () => {
              openCpuEditor(c, 'gov-editor-slot', 'gov-action-output');
            }),
            actionButton('RAM', 'px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold cursor-pointer', () => {
              openMemoryEditor(c, 'gov-editor-slot', 'gov-action-output');
            }),
            actionButton('Rede', 'px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-semibold cursor-pointer', () => {
              openNetEditor(c);
            })
          );
        }
        return [nameCol, cpuCell, memCell, netCell, topoCell, acts];
      });

      host.replaceChildren(simpleTable(
        ['Container / Sistema', 'CPU / Shares / Throttle', 'RAM / Teto / Swap', 'Rede RX · TX / QoS', 'Redes & Rotas', t('Ajustar', 'Tune')],
        rows
      ));
    }

    function renderGovernancePanel(d) {
      if (!hasDomLists || !d) return;
      const mh = d.memHost || {};
      const mb = d.memBudget || {};
      const ch = d.cpuHost || {};
      const containers = d.containers || [];
      const hostVcpus = ch.logicalVcpus || 80;
      const totalCpuPct = containers.reduce((a, b) => a + (b.currentCpuPercent || 0), 0);
      const totalRx = containers.reduce((a, b) => a + (b.rxBytesPerSec || 0), 0);
      const totalTx = containers.reduce((a, b) => a + (b.txBytesPerSec || 0), 0);
      const netCapped = containers.filter((c) => (c.txMbps || 0) > 0).length;
      const cpuCapped = containers.filter((c) => (c.cpuLimitCpus || 0) > 0).length;
      const throttledCnt = containers.filter((c) => (c.throttledPercent || 0) >= 5).length;

      if (byId('gov-updated-at') && d.generatedAt) {
        byId('gov-updated-at').textContent = t('Atualizado: ', 'Updated: ') + new Date(d.generatedAt).toLocaleTimeString(localeCode());
      }

      byId('gov-status-badges')?.replaceChildren(
        badge(true, containers.length + ' containers', ''),
        badge(mb.unlimitedContainers === 0, 'RAM: 100% capped', 'RAM s/ teto: ' + (mb.unlimitedContainers ?? 0)),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border text-foreground', 'CPU capped: ' + cpuCapped + ' · Net QoS: ' + netCapped)
      );

      byId('gov-kpis')?.replaceChildren(
        kpiCard(t('CPU Total Containers', 'Total Container CPU'), totalCpuPct.toFixed(1) + '%', (totalCpuPct / 100).toFixed(2) + ' / ' + hostVcpus + ' vCPU', totalCpuPct > hostVcpus * 70 ? 'text-status-warning' : 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('RAM Host Disponível', 'Available Host RAM'), fmtBytes(mh.availableBytes), fmtBytes(mh.usedBytes) + ' / ' + fmtBytes(mh.totalBytes) + ' (' + (mh.usedPercent ?? 0) + '%)', 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Swap Host', 'Host Swap'), fmtBytes(mh.swapUsedBytes), t('Total: ', 'Total: ') + fmtBytes(mh.swapTotalBytes) + ' (' + (mh.swapPercent ?? 0) + '%)', (mh.swapUsedBytes || 0) > 4294967296 ? 'text-status-warning' : 'text-status-success'),
        kpiCard(t('Tráfego Rede Live', 'Live Network I/O'), '↓' + fmtRate(totalRx), '↑ ' + fmtRate(totalTx) + ' · QoS: ' + netCapped, 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Governança Tetos', 'Capped Resources'), 'RAM ' + (mb.limitedContainers ?? 0) + '/' + (mb.totalContainers ?? 0), 'CPU ' + cpuCapped + ' · Net QoS ' + netCapped, 'text-status-success'),
        kpiCard(t('OOM & CPU Throttle', 'OOM & CPU Throttle'), 'OOM:' + (mb.oomEventsTotal ?? 0) + ' · Thr:' + throttledCnt, t('Containers sob pressão', 'Containers under pressure'), ((mb.oomEventsTotal ?? 0) > 0 || throttledCnt > 0) ? 'text-status-warning' : 'text-status-success')
      );

      byId('gov-systems-table')?.replaceChildren(simpleTable(
        [t('Ecossistema', 'Ecosystem'), 'CPU % / Teto', 'RAM Atual / Teto', 'Swap', 'Rede RX / TX', t('Ação', 'Action')],
        (d.bySystem || []).map((s) => {
          const btn = actionButton(t('Filtrar', 'Filter'), 'whitespace-nowrap px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] cursor-pointer', () => {
            if (byId('gov-sys-filter')) byId('gov-sys-filter').value = s.systemSlug;
            renderGovernanceContainers(containers);
          });
          const openBtn = actionButton(t('Página →', 'Page →'), 'whitespace-nowrap px-2 py-0.5 rounded bg-muted hover:bg-muted/80 border border-border text-foreground text-[10px] cursor-pointer', () => {
            openSystem(s.systemSlug, true);
          });
          const wrap = el('div', 'flex items-center gap-1 whitespace-nowrap');
          wrap.append(btn, openBtn);
          return [
            s.systemSlug,
            Number(s.currentCpuPercent || 0).toFixed(1) + '% / ' + Number(s.sumLimitCpus || 0).toFixed(1) + ' vCPU',
            fmtBytes(s.currentBytes) + ' / ' + fmtBytes(s.limitBytes),
            fmtBytes(s.swapUsedBytes),
            '↓' + fmtRate(s.rxBytesPerSec) + ' · ↑' + fmtRate(s.txBytesPerSec),
            wrap
          ];
        })
      ));

      renderGovernanceContainers(containers);
    }

    async function loadSystemicGovernance(force) {
      if (!hasDomLists) return;
      const tbl = byId('gov-containers-table');
      try {
        const res = await getJson('/api/v1/ops/systemic-governance' + (force ? '?refresh=1' : ''));
        if (!res || !res.available) {
          if (tbl) tbl.textContent = t('Telemetria temporariamente indisponível. Clique em Atualizar Tempo Real.', 'Telemetry temporarily unavailable. Click Refresh Live.');
          return;
        }
        govState.data = res;
        renderGovernancePanel(res);
      } catch (err) {
        if (tbl && !govState.data) {
          tbl.textContent = t('Falha ao carregar telemetria: ', 'Failed to load telemetry: ') + (err?.message || 'timeout');
        }
      }
    }

    async function loadCpuGuard(systemSlug) {
      if (!hasDomLists) return;
      try {
        const qs = systemSlug ? ('?system=' + encodeURIComponent(systemSlug)) : '';
        const res = await getJson('/api/v1/ops/cpu-guard' + qs);
        if (!res || !res.available) return;
        if (systemSlug) {
          cgState.system = res;
          renderSystemCpuPanel(res);
        } else {
          cgState.global = res;
          renderGlobalCpuPanel(res);
        }
      } catch {
        // ignore
      }
    }

    async function loadMemoryGuard(systemSlug) {
      if (!hasDomLists) return;
      try {
        const qs = systemSlug ? ('?system=' + encodeURIComponent(systemSlug)) : '';
        const res = await getJson('/api/v1/ops/memory-guard' + qs);
        if (!res || !res.available) return;
        if (systemSlug) {
          mgState.system = res;
          renderSystemMemoryPanel(res);
        } else {
          mgState.global = res;
          renderGlobalMemoryPanel(res);
        }
      } catch {
        // ignore
      }
    }

    function renderLogsResult(data) {
      if (!hasDomLists || !data) return;
      const list = byId('logs-list');
      byId('log-selector').textContent = 'LogQL: ' + (data.selector || '—');
      byId('log-count').textContent = (data.entries?.length || 0) + t(' linhas', ' lines');
      if (!data.entries || data.entries.length === 0) {
        list.textContent = t('Nenhuma linha encontrada para os filtros selecionados.', 'No log lines found for selected filters.');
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
    }

    async function loadLogs() {
      if (!hasDomLists) return;
      const job = byId('log-job').value;
      const level = byId('log-level').value;
      const since = byId('log-since').value;
      const limit = byId('log-limit').value;
      const q = byId('log-query').value || '';
      const list = byId('logs-list');
      list.textContent = t('Consultando Loki…', 'Querying Loki…');
      try {
        const params = 'job=' + encodeURIComponent(job) + '&level=' + encodeURIComponent(level) +
          '&since=' + encodeURIComponent(since) + '&limit=' + encodeURIComponent(limit) +
          '&q=' + encodeURIComponent(q);
        const data = await getJson('/api/v1/observability/logs?' + params);
        lastLogs = data;
        renderLogsResult(data);
      } catch {
        list.textContent = t('Falha ao consultar o Loki.', 'Failed to query Loki.');
      }
    }

    function renderSystemDetail(d) {
      if (!hasDomLists || !d || !d.system) return;
      const en = getLang() === 'en';
      byId('sys-title').textContent = en ? (d.system.nameEn || d.system.name) : d.system.name;
      byId('sys-desc').textContent = en ? (d.system.descriptionEn || d.system.description) : d.system.description;
      const gBtn = byId('sys-grafana-btn');
      if (d.system.grafanaUrl) {
        gBtn.href = d.system.grafanaUrl;
        gBtn.classList.remove('hidden');
      } else {
        gBtn.classList.add('hidden');
      }
      const totalBkp = (d.backups?.length || 0) + (d.coolifyBackups?.length || 0);
      const dParts = [];
      if ((d.summary.diskVolumesBytes || 0) > 0) dParts.push('Vols ' + fmtBytes(d.summary.diskVolumesBytes));
      if ((d.summary.diskBindsBytes || 0) > 0) dParts.push('Dirs ' + fmtBytes(d.summary.diskBindsBytes));
      if ((d.summary.diskImagesBytes || 0) > 0) dParts.push('Imgs ' + fmtBytes(d.summary.diskImagesBytes));
      byId('sys-kpis').replaceChildren(
        kpiCard(t('Containers Ativos', 'Active Containers'), d.summary.containersCount, t('Categoria: ', 'Category: ') + d.system.category, 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('RAM Total (Working Set)', fmtBytes(d.summary.totalMemoryBytes), t('Soma cAdvisor ao vivo', 'Live cAdvisor sum'), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('CPU Total', 'Total CPU'), (d.summary.totalCpuPercent ?? 0) + '%', t('Taxa 2m (vCPUs)', '2m rate (vCPUs)'), 'text-status-warning'),
        kpiCard(t('Disco no Servidor', 'Server Disk'), d.summary.diskBytes != null ? fmtBytes(d.summary.diskBytes) : '—', dParts.join(' · ') || 'Docker + Mounts', 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Backups Associados', 'Associated Backups'), totalBkp, 'Restic R2 + Coolify S3', 'text-status-success')
      );
      const allContainers = d.containers || [];
      const envBuckets = [
        { key: 'production', label: 'Production', badgeCls: 'bg-status-success/15 text-status-success border-status-success/30', items: [] },
        { key: 'staging', label: 'Staging', badgeCls: 'bg-status-warning/15 text-status-warning border-status-warning/35', items: [] },
        { key: 'other', label: t('Outros', 'Other'), badgeCls: 'bg-muted text-muted-foreground border-border', items: [] }
      ];
      for (const c of allContainers) {
        const envStr = String(c.environment || '').toLowerCase();
        if (envStr.includes('prod')) envBuckets[0].items.push(c);
        else if (envStr.includes('stag')) envBuckets[1].items.push(c);
        else envBuckets[2].items.push(c);
      }
      const buildContainerRow = (c) => {
        const targetContainer = c.dockerName || c.name;
        const act = el('div', 'flex gap-1.5');
        act.append(
          actionButton('Logs', 'px-2 py-0.5 rounded bg-muted hover:bg-muted/70 text-foreground text-[10px] cursor-pointer', () => {
            runOpsAction({ action: 'container_logs', container: targetContainer, tail: 80 }, 'Logs ' + c.name, 'sys-ops-output');
          }),
          actionButton(t('Reiniciar', 'Restart'), 'px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] cursor-pointer', () => {
            const needsConfirm = /(postgres|timescale|redis|neo4j|db|minio|silo|qdrant|emqx|pgbouncer|prometheus|loki|tempo|grafana|uptime-kuma|zljexo7)/i.test(c.name + ' ' + targetContainer);
            const isStatefulDb = /(postgres|timescale|redis|neo4j|db|minio|silo|qdrant|emqx|pgbouncer)/i.test(c.name + ' ' + targetContainer);
            const promptTxt = isStatefulDb
              ? t('Container stateful/DB: executa CHECKPOINT prévio + SIGTERM gracioso (60s) e bloqueia se houver backup ativo. Confirmar reinício de "', 'Stateful/DB container: runs pre-CHECKPOINT + 60s graceful SIGTERM and blocks if backup is active. Confirm restart of "') + c.name + '"?'
              : t('Confirmar reinício de "', 'Confirm restart of "') + c.name + '"?';
            if (!confirmDangerous(promptTxt)) return;
            runOpsAction({ action: 'container_restart', container: targetContainer, ...(needsConfirm ? { confirm: 'CONFIRMAR' } : {}) }, t('Reiniciar ', 'Restart ') + c.name, 'sys-ops-output');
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
      };
      const containerSections = [];
      for (const bucket of envBuckets) {
        if (!bucket.items.length) continue;
        bucket.items.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR', { sensitivity: 'base' }));
        const sec = el('div', 'space-y-1.5');
        const hdr = el('div', 'flex items-center gap-2');
        hdr.append(
          el('span', 'px-2 py-0.5 rounded-full text-[11px] font-bold border ' + bucket.badgeCls, bucket.label),
          el('span', 'text-[11px] text-muted-foreground font-mono', bucket.items.length + (bucket.items.length === 1 ? ' container' : ' containers'))
        );
        sec.append(hdr, simpleTable(
          ['Container', t('Ambiente', 'Environment'), 'RAM', 'CPU %', 'RX/s', 'TX/s', t('Ações', 'Actions')],
          bucket.items.map(buildContainerRow)
        ));
        containerSections.push(sec);
      }
      if (!containerSections.length) {
        containerSections.push(simpleTable(['Container', t('Ambiente', 'Environment'), 'RAM', 'CPU %', 'RX/s', 'TX/s', t('Ações', 'Actions')], []));
      }
      byId('sys-containers').replaceChildren(...containerSections);
      const bNodes = [
        simpleTable(
          [t('Dump / Banco Restic R2', 'Restic R2 Dump / Database'), t('Lido', 'Read'), t('Novo no R2', 'New on R2'), t('Duração', 'Duration')],
          (d.backups || []).map((b) => [b.item, fmtBytes(b.readBytes), fmtBytes(b.newBytes), fmtDuration(b.durationSeconds)])
        )
      ];
      if ((d.coolifyBackups || []).length) {
        bNodes.push(simpleTable(
          [t('Rotina Coolify S3', 'Coolify S3 Routine'), t('Último Sucesso', 'Last Success'), 'Status'],
          d.coolifyBackups.map((cb) => [cb.database, fmtEpoch(cb.lastSuccessTimestamp), badge(!cb.lastFailed, 'OK', t('FALHA', 'FAILED'))])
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
      byId('sys-logs').replaceChildren(...(logNodes.length ? logNodes : [el('p', 'text-muted-foreground', t('Sem logs no Loki nos últimos 7 dias para este sistema.', 'No Loki logs found in the last 7 days for this system.'))]));
    }

    async function loadSystemDetail(slug) {
      if (!hasDomLists || !slug) return;
      currentSystemSlug = slug;
      byId('sys-slug-crumb').textContent = slug;
      byId('sys-title').textContent = t('Carregando ', 'Loading ') + slug + '…';
      byId('sys-ops-output-wrap')?.classList.add('hidden');
      byId('sys-ops-output')?.classList.add('hidden');
      try {
        const [d] = await Promise.all([
          getJson('/api/v1/observability/systems/' + encodeURIComponent(slug)),
          loadMemoryGuard(slug),
          loadCpuGuard(slug),
          loadStackGuardian(slug)
        ]);
        lastSystemDetail = d;
        renderSystemDetail(d);
      } catch {
        byId('sys-title').textContent = t('Erro ao carregar sistema ', 'Error loading system ') + slug;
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
      const meta = getTabMeta(tab);
      const pt = byId('page-title');
      const ps = byId('page-subtitle');
      if (pt) pt.textContent = meta[0];
      if (ps) {
        const demo = document.body?.dataset?.demoMode === '1';
        ps.textContent = tab === 'overview'
          ? t('EVEO Cloud · Observabilidade & Cibersegurança · ' + (demo ? 'Modo demonstrativo' : 'Operação & Controle'), 'EVEO Cloud · Observability & Cybersecurity · ' + (demo ? 'Demo mode' : 'Operations & Control'))
          : meta[1];
      }
      if (pushPath && typeof history !== 'undefined' && history.pushState) {
        history.pushState({ tab }, '', pushPath);
      }
      if (tab === 'logs') loadLogs();
      else if (tab === 'uptime') loadUptimeAndTempo();
      else if (tab === 'security') loadSecurityLive();
      else if (tab === 'incidents') loadOpsLive();
      else if (tab === 'ssd-server') loadDiskGuard(false);
      else if (tab === 'memory-server') loadMemoryGuard(null);
      else if (tab === 'cpu-server') loadCpuGuard(null);
      else if (tab === 'governance-360') loadSystemicGovernance();
      else if (tab === 'slo-incidents') loadSloIncidents();
      else if (tab === 'p1-intel') loadP1Intel();
      else if (tab === 'p2-synthetics') loadP2Synthetics();
      else if (tab === 'omni-finops') loadOmniFinops();
      else if (tab === 'fase-b') loadFaseB();
      else if (tab === 'team-ops') loadTeamOps();
      else if (tab === 'users-rbac') loadUsersRbac();
      else if (tab === 'overview') {
        const tasks = [];
        if (!lastMetrics || Date.now() - lastJobsFetchedAt > 30000) {
          lastJobsFetchedAt = Date.now();
          tasks.push(loadMetrics(), loadJobs('tasks', 'type'), loadJobs('builds', 'targetPlatform'));
        }
        if (!lastOverview || Date.now() - lastOverviewFetchedAt > 30000) tasks.push(loadOverview());
        if (!lastSeriesFetchedAt || Date.now() - lastSeriesFetchedAt > 30000) tasks.push(loadSeries());
        if (tasks.length) void Promise.all(tasks);
      } else if (tab === 'factory') {
        if (!lastJobsFetchedAt || Date.now() - lastJobsFetchedAt > 30000) {
          lastJobsFetchedAt = Date.now();
          void Promise.all([loadMetrics(), loadJobs('tasks', 'type'), loadJobs('builds', 'targetPlatform')]);
        }
      } else if (tab !== 'system' && (!lastOverview || Date.now() - lastOverviewFetchedAt > 30000)) {
        void loadOverview();
      }
      updateAutoLabel();
      scheduleNextRefresh();
    }

    function rerenderOnLangChange() {
      if (!hasDomLists) return;
      applyStaticI18n();
      renderPaletteChrome();
      redrawCachedSparklines();
      if (lastMetrics !== null) renderMetrics(lastMetrics);
      if (lastJobs.tasks) renderJobs('tasks', 'type', lastJobs.tasks);
      if (lastJobs.builds) renderJobs('builds', 'targetPlatform', lastJobs.builds);
      if (lastOverview) {
        renderOverview(lastOverview);
        renderHost(lastOverview);
        renderContainers(lastOverview);
        renderBackups(lastOverview);
        renderSecurity(lastOverview);
        renderNetworkAndStorage(lastOverview);
        renderPlatforms(lastOverview);
        renderCatalog(lastOverview);
        const lu = byId('last-updated');
        if (lu && lu.textContent && lu.textContent !== '--:--:--') lu.textContent = new Date().toLocaleTimeString(localeCode());
      }
      if (lastKumaTempo) renderUptimeAndTempo(lastKumaTempo.kuma, lastKumaTempo.tempo);
      if (lastSecLive) renderSecurityLive(lastSecLive);
      if (lastOpsLive) renderOpsLive(lastOpsLive);
      if (dgState.disk) {
        renderDiskGuardChrome();
        renderDgCandidates();
      }
      if (mgState.global) renderGlobalMemoryPanel(mgState.global);
      if (mgState.system && currentSystemSlug) renderSystemMemoryPanel(mgState.system);
      if (lastLogs) renderLogsResult(lastLogs);
      if (lastSystemDetail && currentSystemSlug) renderSystemDetail(lastSystemDetail);
    }

    function currentWorkspacePrefs() {
      let theme = 'dark', side = 'left';
      try {
        theme = localStorage.getItem('ars-ui-theme') || (isDarkMode() ? 'dark' : 'light');
        side = localStorage.getItem('ars-factory-sidebar-side') || 'left';
      } catch {}
      if (theme !== 'light' && theme !== 'dark' && theme !== 'system') theme = isDarkMode() ? 'dark' : 'light';
      return {
        palette: getCurrentPalette().id,
        theme,
        language: getLang(),
        sidebarSide: side === 'right' ? 'right' : 'left'
      };
    }

    let prefsSaveTimer = null;
    function persistWorkspacePrefs() {
      if (!hasDomLists) return;
      if (prefsSaveTimer) clearTimeout(prefsSaveTimer);
      prefsSaveTimer = setTimeout(() => {
        fetch('/api/v1/preferences', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(currentWorkspacePrefs())
        }).catch(() => {});
      }, 150);
    }

    async function hydrateWorkspacePrefs() {
      if (!hasDomLists) return;
      try {
        const p = await getJson('/api/v1/preferences');
        if (!p || !p.persisted) return;
        if (p.palette && PALETTES.some((x) => x.id === p.palette)) {
          document.documentElement.dataset.palette = p.palette;
          try {
            localStorage.setItem('ars-ui-palette', p.palette);
            localStorage.setItem('ars-factory-palette', p.palette);
          } catch {}
        }
        if (p.theme === 'light' || p.theme === 'dark') {
          document.documentElement.classList.remove('light', 'dark');
          document.documentElement.classList.add(p.theme);
          document.documentElement.style.colorScheme = p.theme;
          try {
            localStorage.setItem('ars-ui-theme', p.theme);
            localStorage.setItem('ars-factory-theme', p.theme);
            localStorage.setItem('theme', p.theme);
          } catch {}
        }
        if (p.sidebarSide === 'left' || p.sidebarSide === 'right') {
          try { localStorage.setItem('ars-factory-sidebar-side', p.sidebarSide); } catch {}
          applySidebarSide(p.sidebarSide);
        }
        if ((p.language === 'en' || p.language === 'pt') && p.language !== getLang()) {
          setLanguage(p.language, true);
          return;
        }
        renderPaletteChrome();
        redrawCachedSparklines();
      } catch {
        // fallback cleanly to localStorage
      }
    }

    function setLanguage(next, skipPersist) {
      if (!hasDomLists) return;
      const clean = next === 'en' ? 'en' : 'pt';
      if (document.documentElement) {
        document.documentElement.dataset.lang = clean;
        document.documentElement.lang = clean === 'en' ? 'en' : 'pt-BR';
      }
      try {
        localStorage.setItem('ars-ui-language', clean);
        localStorage.setItem('ars-factory-language', clean);
        localStorage.setItem('arsvita-genomics-language', clean);
      } catch {}
      rerenderOnLangChange();
      if (!skipPersist) persistWorkspacePrefs();
      try {
        if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
          window.dispatchEvent(new CustomEvent('ars-ui-language-changed', { detail: { language: clean } }));
        }
      } catch {}
    }

    async function refresh(force) {
      const hidden = hasDomLists && typeof document !== 'undefined' && document.visibilityState === 'hidden';
      if (!force && hidden) {
        if (refreshTimer) {
          clearTimeout(refreshTimer);
          refreshTimer = null;
        }
        return;
      }
      lastRefreshAt = Date.now();
      const tasks = [];
      if (!hasDomLists) {
        tasks.push(loadMetrics(), loadJobs('tasks', 'type'), loadJobs('builds', 'targetPlatform'));
      } else {
        const needJobs = Boolean(force) || currentTab === 'overview' || currentTab === 'factory';
        const needMetrics = needJobs || !lastMetrics || (Date.now() - lastJobsFetchedAt >= 60000);
        if (needMetrics) tasks.push(loadMetrics());
        if (needJobs) {
          lastJobsFetchedAt = Date.now();
          tasks.push(loadJobs('tasks', 'type'), loadJobs('builds', 'targetPlatform'));
        }
        if (Boolean(force) || !lastOverview || ['overview', 'host', 'containers', 'backups', 'security', 'network', 'storage', 'platforms', 'systems', 'catalog', 'uptime', 'incidents', 'ssd-server', 'memory-server', 'cpu-server'].includes(currentTab)) {
          tasks.push(loadOverview());
        }
        if (currentTab === 'overview') tasks.push(loadSeries());
        if (currentTab === 'logs') tasks.push(loadLogs());
        else if (currentTab === 'uptime') tasks.push(loadUptimeAndTempo());
        else if (currentTab === 'security') tasks.push(loadSecurityLive());
        else if (currentTab === 'incidents') tasks.push(loadOpsLive());
        else if (currentTab === 'ssd-server') tasks.push(loadDiskGuard(true));
        else if (currentTab === 'memory-server') tasks.push(loadMemoryGuard(null));
        else if (currentTab === 'cpu-server') tasks.push(loadCpuGuard(null));
        else if (currentTab === 'governance-360') tasks.push(loadSystemicGovernance());
        else if (currentTab === 'slo-incidents') tasks.push(loadSloIncidents());
        else if (currentTab === 'p1-intel') tasks.push(loadP1Intel());
        else if (currentTab === 'p2-synthetics') tasks.push(loadP2Synthetics());
        else if (currentTab === 'omni-finops') tasks.push(loadOmniFinops());
        else if (currentTab === 'fase-b') tasks.push(loadFaseB());
        else if (currentTab === 'team-ops') tasks.push(loadTeamOps());
        else if (currentTab === 'users-rbac') tasks.push(loadUsersRbac());
        else if (currentTab === 'system' && currentSystemSlug) tasks.push(loadSystemDetail(currentSystemSlug));
      }
      await Promise.all(tasks);
      scheduleNextRefresh();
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
        status.textContent = t('Simulação enfileirada.', 'Simulation queued.');
      } catch (error) {
        status.textContent = t('Falha ao enfileirar a simulação. ', 'Failed to enqueue simulation. ') + error.message;
      }
    }

    if (hasDomLists) {
      applyStaticI18n();
      renderPaletteChrome();
      try {
        applySidebarSide(localStorage.getItem('ars-factory-sidebar-side') || 'left');
      } catch {}

      byId('btn-lang-toggle')?.addEventListener('click', () => {
        setLanguage(getLang() === 'en' ? 'pt' : 'en');
      });

      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('storage', (e) => {
          if (e.key === 'ars-ui-language' || e.key === 'ars-factory-language' || e.key === 'arsvita-genomics-language') {
            const clean = e.newValue === 'en' ? 'en' : 'pt';
            if (document.documentElement) document.documentElement.dataset.lang = clean;
            rerenderOnLangChange();
          }
        });
      }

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
          localStorage.setItem('ars-ui-theme', next);
          localStorage.setItem('ars-factory-theme', next);
          localStorage.setItem('theme', next);
        } catch {}
        renderPaletteChrome();
        redrawCachedSparklines();
        persistWorkspacePrefs();
      });

      byId('btn-sidebar-side')?.addEventListener('click', () => {
        let next = 'right';
        try {
          next = localStorage.getItem('ars-factory-sidebar-side') === 'right' ? 'left' : 'right';
          localStorage.setItem('ars-factory-sidebar-side', next);
        } catch {}
        applySidebarSide(next);
        persistWorkspacePrefs();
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
          runOpsAction({ action: 'hermes_check', project: p }, t('Guardião Hermes: ', 'Hermes Guardian: ') + p);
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
      byId('btn-refresh')?.addEventListener('click', () => void refresh(true));
      byId('btn-toggle-auto')?.addEventListener('click', () => {
        autoEnabled = !autoEnabled;
        updateAutoLabel();
        if (autoEnabled) void refresh(true);
        else if (refreshTimer) {
          clearTimeout(refreshTimer);
          refreshTimer = null;
        }
      });
      if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') {
            if (refreshTimer) {
              clearTimeout(refreshTimer);
              refreshTimer = null;
            }
          } else if (autoEnabled) {
            const elapsed = Date.now() - lastRefreshAt;
            const interval = nextRefreshIntervalMs();
            if (elapsed >= interval) void refresh(false);
            else scheduleNextRefresh(interval - elapsed);
          }
        });
      }
      byId('btn-fetch-logs')?.addEventListener('click', loadLogs);
      byId('btn-export-logs')?.addEventListener('click', () => {
        const items = lastLogs?.items || [];
        const text = items.length
          ? items.map((e) => '[' + (e.ts || '') + '] [' + (e.level || 'info') + '] [' + (e.job || '') + '/' + (e.container || '') + '] ' + (e.line || '')).join('\\n')
          : (byId('logs-list')?.textContent || '');
        downloadTextFile('loki-logs-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.log', text);
      });
      byId('btn-export-sys-logs')?.addEventListener('click', () => {
        const items = lastSystemDetail?.logs || [];
        const text = items.length
          ? items.map((e) => '[' + (e.ts || '') + '] [' + (e.level || 'info') + '] [' + (e.container || '') + '] ' + (e.line || '')).join('\\n')
          : (byId('sys-logs')?.textContent || '');
        downloadTextFile('system-logs-' + (currentSystemSlug || 'sistema') + '-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.log', text);
      });
      byId('btn-export-sys-ops')?.addEventListener('click', () => {
        const text = byId('sys-ops-output')?.textContent || '';
        downloadTextFile('container-logs-' + (currentSystemSlug || 'sistema') + '-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.log', text);
      });
      byId('btn-close-sys-ops')?.addEventListener('click', () => {
        byId('sys-ops-output-wrap')?.classList.add('hidden');
      });
      byId('log-query')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') loadLogs(); });
      byId('container-filter')?.addEventListener('input', () => { if (lastOverview) renderContainers(lastOverview); });
      byId('storage-db-sys-filter')?.addEventListener('change', () => { if (lastOverview) renderStorageDatabases(lastOverview); });
      byId('storage-db-svc-filter')?.addEventListener('change', () => { if (lastOverview) renderStorageDatabases(lastOverview); });
      byId('storage-db-search')?.addEventListener('input', () => { if (lastOverview) renderStorageDatabases(lastOverview); });

      byId('btn-reload-uptime')?.addEventListener('click', loadUptimeAndTempo);
      byId('btn-reload-sec')?.addEventListener('click', loadSecurityLive);
      byId('btn-reload-ops')?.addEventListener('click', loadOpsLive);
      byId('btn-p0-reload')?.addEventListener('click', loadSloIncidents);
      byId('btn-p1-reload')?.addEventListener('click', loadP1Intel);
      byId('btn-p2-reload')?.addEventListener('click', loadP2Synthetics);
      byId('btn-ci-close')?.addEventListener('click', closeContainerInspector);
      byId('btn-ci-refresh')?.addEventListener('click', () => { if (ciState.name) loadContainerInspector(ciState.name); });
      byId('container-inspect-modal')?.addEventListener('click', (e) => { if (e.target && e.target.id === 'container-inspect-modal') closeContainerInspector(); });
      byId('btn-open-report')?.addEventListener('click', openReportModal);
      byId('btn-rep-close')?.addEventListener('click', () => byId('report-builder-modal')?.classList.add('hidden'));
      byId('report-builder-modal')?.addEventListener('click', (e) => { if (e.target && e.target.id === 'report-builder-modal') byId('report-builder-modal')?.classList.add('hidden'); });
      byId('btn-rep-all')?.addEventListener('click', () => document.querySelectorAll('.rep-ds-chk').forEach((c) => { c.checked = true; }));
      byId('btn-rep-none')?.addEventListener('click', () => document.querySelectorAll('.rep-ds-chk').forEach((c) => { c.checked = false; }));
      byId('btn-rep-download')?.addEventListener('click', downloadCustomReport);
      byId('btn-omni-reload')?.addEventListener('click', loadOmniFinops);
      byId('btn-fb-reload')?.addEventListener('click', loadFaseB);
      byId('btn-fb-sh-dry')?.addEventListener('click', async () => {
        await postJson('/api/v1/fase-b/self-healing/run', { dryRun: true });
        await loadFaseB();
      });
      byId('btn-omni-test')?.addEventListener('click', async () => {
        await postJson('/api/v1/omnichannel/test-dispatch', { eventCategory: 'all', dryRun: true });
        await loadOmniFinops();
      });
      byId('btn-omni-add-ch')?.addEventListener('click', async () => {
        const name = (byId('omni-ch-name')?.value || '').trim();
        const channelType = byId('omni-ch-type')?.value || 'webhook';
        const endpointTarget = (byId('omni-ch-url')?.value || '').trim();
        if (!name) return;
        const chRes = await postJson('/api/v1/omnichannel/channels', { name, channelType, endpointTarget });
        if (chRes?.id) {
          await postJson('/api/v1/omnichannel/rules', { name: 'Rota ' + name, eventCategory: 'all', minSeverity: 'warn', channelId: chRes.id, allowBidirectionalAck: true });
        }
        if (byId('omni-ch-name')) byId('omni-ch-name').value = '';
        await loadOmniFinops();
      });
      byId('btn-omni-add-rep')?.addEventListener('click', async () => {
        const name = (byId('omni-rep-name')?.value || '').trim();
        const format = byId('omni-rep-fmt')?.value || 'pdf';
        const cadence = byId('omni-rep-cad')?.value || 'daily';
        if (!name) return;
        await postJson('/api/v1/omnichannel/scheduled-reports', { name, format, cadence, datasets: ['overview_host', 'systems', 'slos', 'dora'] });
        if (byId('omni-rep-name')) byId('omni-rep-name').value = '';
        await loadOmniFinops();
      });
      byId('btn-finops-save-budget')?.addEventListener('click', async () => {
        const systemSlug = (byId('finops-b-sys')?.value || '').trim();
        const monthlyBudgetAmount = Number(byId('finops-b-val')?.value || 0);
        if (!systemSlug || monthlyBudgetAmount < 0) return;
        await postJson('/api/v1/finops/budgets', { systemSlug, monthlyBudgetAmount });
        if (byId('finops-b-val')) byId('finops-b-val').value = '';
        await loadOmniFinops();
      });
      byId('btn-sys-stack-refresh')?.addEventListener('click', () => { if (currentSystemSlug) loadStackGuardian(currentSystemSlug); });
      byId('btn-sys-rel-preflight')?.addEventListener('click', async () => {
        if (!currentSystemSlug) return;
        const targetComponent = (byId('sys-rel-comp')?.value || '').trim();
        const fromVersion = (byId('sys-rel-from')?.value || '').trim();
        const toVersion = (byId('sys-rel-to')?.value || '').trim();
        const changeType = byId('sys-rel-type')?.value || 'deploy';
        if (!targetComponent || !toVersion) return;
        await postJson('/api/v1/systems/' + encodeURIComponent(currentSystemSlug) + '/release-preflight', { targetComponent, fromVersion, toVersion, changeType });
        if (byId('sys-rel-to')) byId('sys-rel-to').value = '';
        await loadStackGuardian(currentSystemSlug);
      });
      byId('btn-p2-run')?.addEventListener('click', async () => {
        const btn = byId('btn-p2-run');
        if (btn) btn.disabled = true;
        try { await postJson('/api/v1/p2/synthetics/run', {}); await loadP2Synthetics(); } finally { if (btn) btn.disabled = false; }
      });
      byId('btn-p2-add')?.addEventListener('click', async () => {
        const systemSlug = (byId('p2-syn-sys')?.value || '').trim();
        const name = (byId('p2-syn-name')?.value || '').trim();
        const url = (byId('p2-syn-url')?.value || '').trim();
        if (!systemSlug || !name || !url) return;
        await postJson('/api/v1/p2/synthetics', { systemSlug, name, method: 'GET', url, expectedStatus: 200, maxLatencyMs: 3000 });
        if (byId('p2-syn-name')) byId('p2-syn-name').value = '';
        await loadP2Synthetics();
      });
      byId('btn-p1-rca')?.addEventListener('click', async () => {
        const btn = byId('btn-p1-rca');
        if (btn) btn.disabled = true;
        try { await postJson('/api/v1/p1/rca/run', {}); await loadP1Intel(); } finally { if (btn) btn.disabled = false; }
      });
      byId('btn-p1-cnapp')?.addEventListener('click', async () => {
        const btn = byId('btn-p1-cnapp');
        if (btn) btn.disabled = true;
        try { await postJson('/api/v1/p1/cnapp/scan', {}); await loadP1Intel(); } finally { if (btn) btn.disabled = false; }
      });
      byId('btn-p0-eval-slos')?.addEventListener('click', async () => {
        const btn = byId('btn-p0-eval-slos');
        if (btn) btn.disabled = true;
        try {
          await postJson('/api/v1/p0/slos/evaluate', {});
          await loadSloIncidents();
        } finally {
          if (btn) btn.disabled = false;
        }
      });
      byId('btn-p0-add-slo')?.addEventListener('click', async () => {
        const systemSlug = (byId('p0-slo-sys')?.value || '').trim();
        const name = (byId('p0-slo-name')?.value || '').trim();
        const targetPercent = Number(byId('p0-slo-target')?.value || 99.9);
        if (!systemSlug || !name) return;
        await postJson('/api/v1/p0/slos', { systemSlug, name, sliType: 'availability', targetPercent, windowDays: 30 });
        if (byId('p0-slo-name')) byId('p0-slo-name').value = '';
        await loadSloIncidents();
      });
      byId('btn-p0-open-inc')?.addEventListener('click', async () => {
        const title = (byId('p0-inc-title')?.value || '').trim();
        const systemSlug = (byId('p0-inc-sys')?.value || '').trim();
        const severity = byId('p0-inc-sev')?.value || 'sev3';
        if (!title || !systemSlug) return;
        await postJson('/api/v1/p0/incidents', { title, systemSlug, severity });
        if (byId('p0-inc-title')) byId('p0-inc-title').value = '';
        await loadSloIncidents();
      });

      // Cybersecurity controls
      byId('btn-sec-cs-ban')?.addEventListener('click', () => {
        const ip = (byId('sec-ip-input')?.value || '').trim();
        const duration = byId('sec-ban-duration')?.value || '4h';
        const reason = (byId('sec-ban-reason')?.value || 'painel-360-manual').trim();
        if (!ip || !confirmDangerous(t('Confirmar banimento no CrowdSec do IP/CIDR "', 'Confirm CrowdSec ban for IP/CIDR "') + ip + t('" por ', '" for ') + duration + '?')) return;
        runSecurityAction({ action: 'crowdsec_ban', ip, duration, reason }, 'CrowdSec Ban ' + ip);
      });
      byId('btn-sec-cs-unban')?.addEventListener('click', () => {
        const ip = (byId('sec-ip-input')?.value || '').trim();
        if (!ip) return;
        runSecurityAction({ action: 'crowdsec_unban', ip }, 'CrowdSec Unban ' + ip);
      });
      byId('btn-sec-f2b-ban')?.addEventListener('click', () => {
        const ip = (byId('sec-ip-input')?.value || '').trim();
        if (!ip || !confirmDangerous(t('Confirmar banimento Fail2ban SSH do IP "', 'Confirm Fail2ban SSH ban for IP "') + ip + '"?')) return;
        runSecurityAction({ action: 'fail2ban_ban', ip }, 'Fail2ban Ban ' + ip);
      });
      byId('btn-sec-f2b-unban')?.addEventListener('click', () => {
        const ip = (byId('sec-ip-input')?.value || '').trim();
        if (!ip) return;
        runSecurityAction({ action: 'fail2ban_unban', ip }, 'Fail2ban Unban ' + ip);
      });
      byId('btn-sec-pqc')?.addEventListener('click', () => runSecurityAction({ action: 'pqc_audit' }, t('Auditoria PQC Enterprise', 'Enterprise PQC Audit')));
      byId('btn-sec-cf-sync')?.addEventListener('click', () => runSecurityAction({ action: 'cloudflare_sync' }, t('Sync CIDRs Cloudflare', 'Cloudflare CIDR Sync')));
      byId('btn-sec-maint-30m')?.addEventListener('click', () => runSecurityAction({ action: 'sec_maintenance', window: '30m' }, t('Manutenção 30m', 'Maintenance 30m')));
      byId('btn-sec-maint-2h')?.addEventListener('click', () => runSecurityAction({ action: 'sec_maintenance', window: '2h' }, t('Manutenção 2h', 'Maintenance 2h')));
      byId('btn-sec-maint-end')?.addEventListener('click', () => runSecurityAction({ action: 'sec_maintenance', window: 'fim' }, t('Encerrar Manutenção', 'End Maintenance')));
      byId('btn-sec-accept')?.addEventListener('click', () => {
        if (!confirmDangerous(t('Aceitar a nova linha de base de arquivos/portas/containers (--aceitar)?', 'Accept new files/ports/containers baseline (--aceitar)?'))) return;
        runSecurityAction({ action: 'sec_accept_baseline', confirm: 'CONFIRMAR' }, t('Aceitar Baseline SOC', 'Accept SOC Baseline'));
      });
      function setSecSubtab(which) {
        const tabs = ['global', 'threats', 'pqc', 'vpn', 'logs'];
        for (const id of tabs) {
          const active = id === which;
          byId('sec-subpanel-' + id)?.classList.toggle('hidden', !active);
          const btn = byId('btn-sec-subtab-' + id);
          if (btn) {
            btn.className = 'px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ' + (active ? 'bg-clinical-btn text-white' : 'border border-border bg-card hover:bg-muted text-foreground');
          }
        }
      }
      byId('btn-sec-subtab-global')?.addEventListener('click', () => setSecSubtab('global'));
      byId('sec-sys-filter')?.addEventListener('change', () => {
        renderSecSystemFocusCard();
        if (lastSecLive) renderSecurityLive(lastSecLive);
        else renderSecurityEvents();
      });
      byId('sec-cve-sev-filter')?.addEventListener('change', () => {
        renderCveTracker(lastSecLive?.cveTracker);
      });
      byId('btn-sec-cve-scan')?.addEventListener('click', async () => {
        const btn = byId('btn-sec-cve-scan');
        const metaEl = byId('sec-cve-meta');
        if (btn) btn.disabled = true;
        if (metaEl) metaEl.textContent = t('Executando varredura OSV.dev ao vivo em todos os containers...', 'Running live OSV.dev scan across all containers...');
        try {
          const scanRes = await postJson('/api/v1/security/cve-scan', {});
          if (scanRes?.cveTracker) {
            if (!lastSecLive) lastSecLive = {};
            lastSecLive.cveTracker = scanRes.cveTracker;
            renderCveTracker(scanRes.cveTracker);
          }
        } catch (err) {
          if (metaEl) metaEl.textContent = t('Erro ao reescanear CVEs: ', 'CVE rescan error: ') + (err?.message || 'failed');
        } finally {
          if (btn) btn.disabled = false;
        }
      });
      byId('btn-sec-subtab-threats')?.addEventListener('click', () => setSecSubtab('threats'));
      byId('btn-sec-subtab-pqc')?.addEventListener('click', () => setSecSubtab('pqc'));
      byId('btn-sec-subtab-vpn')?.addEventListener('click', () => setSecSubtab('vpn'));
      byId('btn-sec-subtab-logs')?.addEventListener('click', () => setSecSubtab('logs'));
      byId('btn-wg-restart')?.addEventListener('click', () => {
        if (!confirmDangerous(t('Reiniciar interface WireGuard wg0?', 'Restart WireGuard interface wg0?'))) return;
        runSecurityAction({ action: 'wg_restart' }, t('Reiniciar WireGuard wg0', 'Restart WireGuard wg0'));
      });
      byId('btn-wg-add-peer')?.addEventListener('click', () => {
        const peerName = (byId('wg-peer-name')?.value || '').trim();
        const mode = byId('wg-peer-mode')?.value === 'full' ? 'full' : 'split';
        if (!/^[A-Za-z0-9_-]{2,24}$/.test(peerName)) {
          const out = byId('sec-action-output');
          if (out) { out.classList.remove('hidden'); out.textContent = t('Informe um nome válido (2-24 chars: letras, números, - ou _).', 'Enter a valid peer name (2-24 chars: letters, digits, - or _).'); }
          return;
        }
        if (!confirmDangerous(t('Gerar novo peer WireGuard "', 'Generate new WireGuard peer "') + peerName + '" (' + mode + ') com PresharedKey 256-bit?')) return;
        runSecurityAction({ action: 'wg_add_peer', peerName, mode, confirm: 'CONFIRMAR' }, 'WireGuard Add Peer ' + peerName);
      });
      byId('btn-export-sec-loki')?.addEventListener('click', () => {
        const items = lastSecLive?.logs || [];
        const text = items.length
          ? items.map((e) => '[' + (e.ts || '') + '] [' + (e.level || 'info') + '] [' + (e.container || '') + '] ' + (e.line || '')).join('\\n')
          : (byId('sec-loki-logs')?.textContent || '');
        downloadTextFile('soc-loki-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.log', text);
      });

      // Remediation & backup controls
      byId('btn-ops-restart-svc')?.addEventListener('click', () => {
        const svc = byId('ops-service-select')?.value;
        if (!svc || !confirmDangerous(t('Confirmar reinício do serviço "', 'Confirm restart of service "') + svc + '.service"?')) return;
        runOpsAction({ action: 'service_restart', service: svc, confirm: 'CONFIRMAR' }, t('Reiniciar ', 'Restart ') + svc + '.service');
      });
      byId('btn-ops-prune')?.addEventListener('click', () => {
        if (!confirmDangerous(t('Executar Docker Prune Seguro (imagens dangling e cache >24h, SEM volumes)?', 'Run Safe Docker Prune (dangling images and >24h build cache, NO volumes)?'))) return;
        runOpsAction({ action: 'docker_prune_safe', confirm: 'CONFIRMAR' }, t('Docker Prune Seguro', 'Safe Docker Prune'));
      });
      byId('btn-ops-journal')?.addEventListener('click', () => {
        if (!confirmDangerous(t('Reduzir logs antigos do journald para 500M?', 'Vacuum old journald logs down to 500M?'))) return;
        runOpsAction({ action: 'journal_vacuum', confirm: 'CONFIRMAR' }, 'Journald Vacuum 500M');
      });
      byId('btn-ops-unlock')?.addEventListener('click', () => {
        if (!confirmDangerous(t('Desbloquear locks órfãos do Restic (abortado se houver processo ativo)?', 'Remove stale Restic locks (aborts if active backup process exists)?'))) return;
        runOpsAction({ action: 'restic_unlock', confirm: 'CONFIRMAR' }, t('Restic Unlock Seguro', 'Safe Restic Unlock'));
      });
      byId('btn-bkp-factory')?.addEventListener('click', () => runOpsAction({ action: 'backup_trigger', target: 'ars-factory-restic' }, 'Backup Ars Factory Restic', 'backups-ops-output'));
      byId('btn-bkp-colibri')?.addEventListener('click', () => runOpsAction({ action: 'backup_trigger', target: 'backup-colibri-pg' }, 'Backup Colibri PG', 'backups-ops-output'));
      byId('btn-bkp-unlock')?.addEventListener('click', () => {
        if (!confirmDangerous(t('Executar Restic Unlock Seguro?', 'Run Safe Restic Unlock?'))) return;
        runOpsAction({ action: 'restic_unlock', confirm: 'CONFIRMAR' }, t('Restic Unlock Seguro', 'Safe Restic Unlock'), 'backups-ops-output');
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
        if (out) { out.dataset.touched = '1'; out.classList.remove('hidden'); out.textContent = t('Salvando política Disk Guard…', 'Saving Disk Guard policy…'); }
        const res = await postJson('/api/v1/ops/disk-guard/config', payload);
        if (out) out.textContent = formatActionResult(t('Configurar Disk Guard', 'Configure Disk Guard'), res);
        await loadDiskGuard(true);
        await loadOpsLive();
      });
      byId('btn-dg-execute')?.addEventListener('click', async () => {
        const ids = [...dgState.selected];
        if (!ids.length) {
          const out = byId('ops-action-output');
          if (out) { out.dataset.touched = '1'; out.classList.remove('hidden'); out.textContent = t('Selecione pelo menos 1 item para limpar.', 'Select at least 1 item to remove.'); }
          return;
        }
        let bytes = 0;
        for (const c of dgState.candidates || []) if (dgState.selected.has(c.id)) bytes += Number(c.sizeBytes || 0);
        if (!confirmDangerous(t('Confirmar limpeza seletiva de ', 'Confirm selective cleanup of ') + ids.length + t(' item(ns) (~', ' item(s) (~') + fmtBytes(bytes) + t(')? Volumes nunca são removidos.', ')? Volumes are never deleted.'))) return;
        const allowDuringDeploy = Boolean(byId('dg-allow-deploy')?.checked);
        const out = byId('ops-action-output');
        if (out) { out.dataset.touched = '1'; out.classList.remove('hidden'); out.textContent = t('Executando limpeza seletiva…', 'Running selective cleanup…'); }
        const res = await postJson('/api/v1/ops/disk-guard/execute', { confirm: 'CONFIRMAR', allowDuringDeploy, itemIds: ids });
        if (out) out.textContent = formatActionResult(t('Limpeza Seletiva (', 'Selective Cleanup (') + ids.length + t(' itens)', ' items)'), res);
        await loadDiskGuard(false);
        await loadOpsLive();
        await loadOverview();
      });

      // Analytical RAM, Swap & cgroup v2 Governance controls
      byId('btn-sys-mem-reload')?.addEventListener('click', () => { if (currentSystemSlug) loadMemoryGuard(currentSystemSlug); });
      byId('btn-mg-reload')?.addEventListener('click', () => loadMemoryGuard(null));
      byId('mg-filter')?.addEventListener('input', () => { if (mgState.global) renderMemoryContainersTable('mg-containers-table', filteredGlobalMemoryContainers(mgState.global.containers), 'mg-editor-slot', 'mg-action-output'); });
      byId('mg-sys-filter')?.addEventListener('change', () => { if (mgState.global) renderMemoryContainersTable('mg-containers-table', filteredGlobalMemoryContainers(mgState.global.containers), 'mg-editor-slot', 'mg-action-output'); });
      byId('mg-mode-filter')?.addEventListener('change', () => { if (mgState.global) renderMemoryContainersTable('mg-containers-table', filteredGlobalMemoryContainers(mgState.global.containers), 'mg-editor-slot', 'mg-action-output'); });

      byId('btn-mg-preset-rec')?.addEventListener('click', () => applyMemoryPreset('rec'));
      byId('btn-mg-preset-db')?.addEventListener('click', () => applyMemoryPreset('db'));
      byId('btn-mg-preset-ml')?.addEventListener('click', () => applyMemoryPreset('ml'));
      byId('btn-mg-preset-api')?.addEventListener('click', () => applyMemoryPreset('api'));
      byId('mg-edit-mem')?.addEventListener('input', updateMemoryGuardHint);
      byId('mg-edit-res')?.addEventListener('input', updateMemoryGuardHint);
      byId('mg-edit-sw')?.addEventListener('input', updateMemoryGuardHint);
      byId('mg-edit-swp')?.addEventListener('input', updateMemoryGuardHint);
      byId('btn-mg-cancel')?.addEventListener('click', closeMemoryEditor);
      byId('btn-mg-apply')?.addEventListener('click', () => {
        const c = mgState.editing;
        if (!c) return;
        const mem = Number(byId('mg-edit-mem')?.value || 0);
        const res = Number(byId('mg-edit-res')?.value || 0);
        const sw = Number(byId('mg-edit-sw')?.value || 0);
        const swp = Number(byId('mg-edit-swp')?.value || 10);
        const persist = Boolean(byId('mg-edit-persist')?.checked);
        const allowDep = Boolean(byId('mg-edit-allow-dep')?.checked);
        if (!confirmDangerous(t('Aplicar ajuste ao vivo em "', 'Apply live limit to "') + c.name + '": RAM=' + mem + 'MiB, Res=' + res + 'MiB, Swap+RAM=' + sw + 'MiB?')) return;
        runMemoryAction('/api/v1/ops/memory-guard/update', {
          container: c.name,
          memoryMb: mem,
          reservationMb: res,
          swapTotalMb: sw,
          swappiness: swp,
          persistCoolify: persist,
          allowDuringDeploy: allowDep,
          confirm: 'CONFIRMAR'
        }, t('Ajustar RAM/Swap ', 'Tune RAM/Swap ') + c.name, mgState.outId);
      });

      function bindBatchProfile(btnId, mode, slugFn, dryFn, persistFn, outId) {
        byId(btnId)?.addEventListener('click', () => {
          const slug = slugFn();
          const dryRun = Boolean(dryFn());
          const persistCoolify = Boolean(persistFn());
          if (!slug) return;
          if (!dryRun && !confirmDangerous(t('Confirmar ajuste em lote [', 'Confirm batch profile [') + mode + t('] em "', '] on "') + slug + '"?')) return;
          runMemoryAction('/api/v1/ops/memory-guard/system-profile', {
            systemSlug: slug,
            mode,
            dryRun,
            persistCoolify,
            ...(dryRun ? {} : { confirm: 'CONFIRMAR' })
          }, (dryRun ? 'Preview ' : 'Aplicar ') + mode + ' (' + slug + ')', outId);
        });
      }
      bindBatchProfile('btn-sys-mem-cap-unlim', 'cap_unlimited', () => currentSystemSlug, () => byId('sys-mem-dryrun')?.checked, () => byId('sys-mem-persist')?.checked, 'sys-mem-output');
      bindBatchProfile('btn-sys-mem-rec', 'recommended', () => currentSystemSlug, () => byId('sys-mem-dryrun')?.checked, () => byId('sys-mem-persist')?.checked, 'sys-mem-output');
      bindBatchProfile('btn-sys-mem-tighten', 'tighten_swap', () => currentSystemSlug, () => byId('sys-mem-dryrun')?.checked, () => byId('sys-mem-persist')?.checked, 'sys-mem-output');
      bindBatchProfile('btn-mg-batch-cap', 'cap_unlimited', () => byId('mg-batch-sys')?.value || 'all', () => byId('mg-batch-dryrun')?.checked, () => byId('mg-batch-persist')?.checked, 'mg-action-output');
      bindBatchProfile('btn-mg-batch-rec', 'recommended', () => byId('mg-batch-sys')?.value || 'all', () => byId('mg-batch-dryrun')?.checked, () => byId('mg-batch-persist')?.checked, 'mg-action-output');
      bindBatchProfile('btn-mg-batch-tighten', 'tighten_swap', () => byId('mg-batch-sys')?.value || 'all', () => byId('mg-batch-dryrun')?.checked, () => byId('mg-batch-persist')?.checked, 'mg-action-output');

      byId('btn-mg-swap-flush')?.addEventListener('click', () => {
        const minReserveGb = Number(byId('mg-swap-min-res')?.value || 48);
        const allowDuringDeploy = Boolean(byId('mg-swap-allow-deploy')?.checked);
        if (!confirmDangerous(t('Executar drenagem analítica do Swap (trava exige >= ', 'Run analytical Swap drain (gate requires >= ') + minReserveGb + t(' GiB livres)?', ' GiB headroom)?'))) return;
        runMemoryAction('/api/v1/ops/memory-guard/swap-flush', {
          confirm: 'CONFIRMAR',
          minReserveGb,
          allowDuringDeploy
        }, t('Esvaziar Swap Analítico', 'Analytical Swap Drain'), 'mg-action-output');
      });

      // Analytical vCPU Governance controls
      byId('btn-sys-cpu-reload')?.addEventListener('click', () => { if (currentSystemSlug) loadCpuGuard(currentSystemSlug); });
      byId('btn-cg-reload')?.addEventListener('click', () => loadCpuGuard(null));
      byId('cg-filter')?.addEventListener('input', () => { if (cgState.global) renderCpuContainersTable('cg-containers-table', filteredGlobalCpuContainers(cgState.global.containers), 'cg-editor-slot', 'cg-action-output', true); });
      byId('cg-sys-filter')?.addEventListener('change', () => { if (cgState.global) renderCpuContainersTable('cg-containers-table', filteredGlobalCpuContainers(cgState.global.containers), 'cg-editor-slot', 'cg-action-output', true); });
      byId('cg-mode-filter')?.addEventListener('change', () => { if (cgState.global) renderCpuContainersTable('cg-containers-table', filteredGlobalCpuContainers(cgState.global.containers), 'cg-editor-slot', 'cg-action-output', true); });
      byId('btn-cg-preset-rec')?.addEventListener('click', () => applyCpuPreset('rec'));
      byId('btn-cg-preset-db')?.addEventListener('click', () => applyCpuPreset('db'));
      byId('btn-cg-preset-ml')?.addEventListener('click', () => applyCpuPreset('ml'));
      byId('btn-cg-preset-api')?.addEventListener('click', () => applyCpuPreset('api'));
      byId('cg-edit-cpus')?.addEventListener('input', updateCpuGuardHint);
      byId('cg-edit-shares')?.addEventListener('input', updateCpuGuardHint);
      byId('btn-cg-cancel')?.addEventListener('click', closeCpuEditor);
      byId('btn-cg-apply')?.addEventListener('click', () => {
        const c = cgState.editing;
        if (!c) return;
        const cpus = Number(byId('cg-edit-cpus')?.value || 0);
        const cpuShares = Number(byId('cg-edit-shares')?.value || 1024);
        const cpusetCpus = (byId('cg-edit-cpuset')?.value || '').trim();
        const persistCoolify = Boolean(byId('cg-edit-persist')?.checked);
        const allowDuringDeploy = Boolean(byId('cg-edit-allow-dep')?.checked);
        if (!confirmDangerous(t('Aplicar limite vCPU ao vivo em "', 'Apply live vCPU limit to "') + c.name + '": ' + cpus + ' vCPU, shares=' + cpuShares + '?')) return;
        runCpuAction('/api/v1/ops/cpu-guard/update', {
          container: c.name,
          cpus,
          cpuShares,
          cpusetCpus,
          persistCoolify,
          allowDuringDeploy,
          confirm: 'CONFIRMAR'
        }, t('Ajustar vCPU ', 'Tune vCPU ') + c.name, cgState.outId);
      });
      function bindCpuBatch(btnId, mode, slugFn, dryFn, persistFn, outId) {
        byId(btnId)?.addEventListener('click', () => {
          const slug = slugFn();
          const dryRun = Boolean(dryFn());
          const persistCoolify = Boolean(persistFn());
          if (!slug) return;
          if (!dryRun && !confirmDangerous(t('Confirmar ajuste vCPU em lote [', 'Confirm batch vCPU profile [') + mode + t('] em "', '] on "') + slug + '"?')) return;
          runCpuAction('/api/v1/ops/cpu-guard/system-profile', {
            systemSlug: slug,
            mode,
            dryRun,
            persistCoolify,
            ...(dryRun ? {} : { confirm: 'CONFIRMAR' })
          }, (dryRun ? 'Preview vCPU ' : 'Aplicar vCPU ') + mode + ' (' + slug + ')', outId);
        });
      }
      bindCpuBatch('btn-sys-cpu-cap-unlim', 'cap_unlimited', () => currentSystemSlug, () => byId('sys-cpu-dryrun')?.checked, () => byId('sys-cpu-persist')?.checked, 'sys-cpu-output');
      bindCpuBatch('btn-sys-cpu-rec', 'recommended', () => currentSystemSlug, () => byId('sys-cpu-dryrun')?.checked, () => byId('sys-cpu-persist')?.checked, 'sys-cpu-output');
      bindCpuBatch('btn-sys-cpu-rebalance', 'rebalance_staging', () => currentSystemSlug, () => byId('sys-cpu-dryrun')?.checked, () => byId('sys-cpu-persist')?.checked, 'sys-cpu-output');
      bindCpuBatch('btn-cg-batch-cap', 'cap_unlimited', () => byId('cg-batch-sys')?.value || 'all', () => byId('cg-batch-dryrun')?.checked, () => byId('cg-batch-persist')?.checked, 'cg-action-output');
      bindCpuBatch('btn-cg-batch-rec', 'recommended', () => byId('cg-batch-sys')?.value || 'all', () => byId('cg-batch-dryrun')?.checked, () => byId('cg-batch-persist')?.checked, 'cg-action-output');
      bindCpuBatch('btn-cg-batch-rebalance', 'rebalance_staging', () => byId('cg-batch-sys')?.value || 'all', () => byId('cg-batch-dryrun')?.checked, () => byId('cg-batch-persist')?.checked, 'cg-action-output');

      // Unified Systemic Governance 360 controls
      byId('btn-gov-reload')?.addEventListener('click', () => loadSystemicGovernance(true));
      byId('gov-filter')?.addEventListener('input', () => { if (govState.data) renderGovernanceContainers(govState.data.containers); });
      byId('gov-sys-filter')?.addEventListener('change', () => { if (govState.data) renderGovernanceContainers(govState.data.containers); });
      byId('gov-mode-filter')?.addEventListener('change', () => { if (govState.data) renderGovernanceContainers(govState.data.containers); });
      byId('btn-net-preset-unlim')?.addEventListener('click', () => { if (byId('gov-net-tx-mbps')) byId('gov-net-tx-mbps').value = 0; });
      byId('btn-net-preset-50')?.addEventListener('click', () => { if (byId('gov-net-tx-mbps')) byId('gov-net-tx-mbps').value = 50; });
      byId('btn-net-preset-200')?.addEventListener('click', () => { if (byId('gov-net-tx-mbps')) byId('gov-net-tx-mbps').value = 200; });
      byId('btn-net-preset-1000')?.addEventListener('click', () => { if (byId('gov-net-tx-mbps')) byId('gov-net-tx-mbps').value = 1000; });
      byId('btn-net-cancel')?.addEventListener('click', closeNetEditor);
      byId('btn-net-apply')?.addEventListener('click', () => {
        const c = govState.editingNet;
        if (!c) return;
        const txMbps = Number(byId('gov-net-tx-mbps')?.value || 0);
        if (!confirmDangerous(t('Aplicar QoS de rede em "', 'Apply network QoS on "') + c.name + '": ' + (txMbps === 0 ? 'Ilimitado' : (txMbps + ' Mbps')) + '?')) return;
        runNetAction({ container: c.name, txMbps, confirm: 'CONFIRMAR' }, 'QoS Rede ' + c.name);
      });

      // Team Tasks & Activity Radar controls
      byId('btn-tops-reload')?.addEventListener('click', loadTeamOps);
      document.querySelectorAll('.tops-sub-btn').forEach((btn) => {
        btn.addEventListener('click', () => setTopsSubTab(btn.dataset.topsSub || 'kanban'));
      });
      byId('tops-filter')?.addEventListener('input', renderTeamOpsAll);
      byId('tops-sys-filter')?.addEventListener('change', renderTeamOpsAll);
      byId('tops-type-filter')?.addEventListener('change', renderTeamOpsAll);
      byId('btn-tops-create')?.addEventListener('click', async () => {
        const title = (byId('tops-new-title')?.value || '').trim();
        if (title.length < 2) return;
        const st = byId('tops-form-status');
        if (st) st.textContent = 'Salvando…';
        const res = await postJson('/api/v1/ops/team-tasks', {
          title,
          description: (byId('tops-new-desc')?.value || '').trim(),
          systemSlug: byId('tops-new-system')?.value || 'coolify-core',
          taskType: byId('tops-new-type')?.value || 'dev',
          priority: byId('tops-new-prio')?.value || 'P2',
          assignee: (byId('tops-new-assignee')?.value || 'Não atribuído').trim(),
          slaHours: Number(byId('tops-new-sla')?.value || 24)
        });
        if (res && res.ok) {
          if (byId('tops-new-title')) byId('tops-new-title').value = '';
          if (byId('tops-new-desc')) byId('tops-new-desc').value = '';
          if (st) st.textContent = 'Tarefa #' + res.task?.id + ' criada.';
          await loadTeamOps();
        } else if (st) {
          st.textContent = res?.error || 'Erro ao criar tarefa.';
        }
      });

      // Users & RBAC controls
      byId('btn-users-reload')?.addEventListener('click', loadUsersRbac);
      byId('btn-usr-create')?.addEventListener('click', async () => {
        const name = (byId('usr-new-name')?.value || '').trim();
        const email = (byId('usr-new-email')?.value || '').trim();
        if (name.length < 2 || !email.includes('@')) return;
        const st = byId('users-form-status');
        if (st) st.textContent = 'Cadastrando…';
        const pw = (byId('usr-new-password')?.value || '');
        const payload = {
          name,
          email,
          jobTitle: (byId('usr-new-title')?.value || 'Dev').trim(),
          roleSlug: byId('usr-new-role')?.value || 'dev',
          systemSlug: byId('usr-new-scope')?.value || '*',
          accessLevel: byId('usr-new-level')?.value || 'operator',
          ...(pw.length >= 8 ? { password: pw } : {})
        };
        const res = await postJson('/api/v1/ops/users', payload);
        if (res && res.ok) {
          if (byId('usr-new-name')) byId('usr-new-name').value = '';
          if (byId('usr-new-email')) byId('usr-new-email').value = '';
          if (byId('usr-new-password')) byId('usr-new-password').value = '';
          if (st) st.textContent = 'Usuário ' + res.user?.email + ' cadastrado.';
          await loadUsersRbac();
        } else if (st) {
          st.textContent = res?.error || 'Erro ao cadastrar usuário.';
        }
      });
    }

    byId('new-task')?.addEventListener('click', () => submitDemo('tasks', t('Nome da tarefa de demonstração', 'Demo task name')));
    byId('new-build')?.addEventListener('click', () => submitDemo('builds', t('Nome do build de demonstração', 'Demo build name')));
    if (hasDomLists) void hydrateWorkspacePrefs();
    refresh();
  </script>
</body>
</html>`;
}

