import { SYSTEM_DEFINITIONS } from "../services/observability.js";
import { renderStackGuardianSectionHtml } from "./stack-guardian-panel.js";

export interface LegacyInfraPanelsOptions {
  systemOptionsHtml: string;
  grafana: string;
  hermesProjects: string[];
  safeServices: string[];
}

/**
 * Renderiza os paineis legados de visao geral e infraestrutura (#tab-overview, #tab-systems, #tab-system, #tab-incidents, #tab-ssd-server, #tab-memory-server, #tab-cpu-server).
 */
export function renderLegacyInfraPanelsHtml(opts: LegacyInfraPanelsOptions): string {
  return `    <!-- ================= TAB: OVERVIEW 360 ================= -->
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
          <a id="sys-grafana-btn" href="${opts.grafana}" target="_blank" rel="noopener noreferrer" class="hidden px-3 py-1.5 rounded-lg bg-status-warning/15 hover:bg-status-warning/25 text-status-warning border border-status-warning/35 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> <span data-en="Grafana Dashboard">Dashboard Grafana</span></a>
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
            ${opts.hermesProjects.map((p) => `<button type="button" class="ops-hermes-btn px-2.5 py-1.5 rounded-lg bg-muted/50 hover:bg-clinical-500/15 border border-border text-foreground text-[11px] font-mono" data-hermes-project="${p}">${p}</button>`).join("")}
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
              ${opts.safeServices.map((s) => `<option value="${s}">${s}.service</option>`).join("")}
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
              ${opts.systemOptionsHtml}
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
              ${opts.systemOptionsHtml}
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
              ${opts.systemOptionsHtml}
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
              ${opts.systemOptionsHtml}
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
    </section>`;
}
