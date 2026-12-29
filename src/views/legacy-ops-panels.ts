import { SYSTEM_DEFINITIONS, VIEW_DEFINITIONS } from "../services/observability.js";

export interface LegacyOpsPanelsOptions {
  systemOptionsHtml: string;
  grafana: string;
  uptime: string;
  coolify: string;
  escAttr: (value: string) => string;
}

/**
 * Renderiza os paineis legados de seguranca, rede, armazenamento, host, containers, backups, logs, plataformas e catalogo.
 */
export function renderLegacyOpsPanelsHtml(opts: LegacyOpsPanelsOptions): string {
  return `    <!-- ================= TAB: SOC & SEGURANÇA ================= -->
    <section id="tab-security" class="tab-panel hidden space-y-5">
      <div class="flex flex-wrap justify-between items-center gap-2">
        <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-shield-halved text-status-danger"></i> <span data-en="SOC & Cybersecurity (Zero-Trust / CrowdSec / Fail2ban / PQC)">SOC &amp; Cibersegurança (Zero-Trust / CrowdSec / Fail2ban / PQC)</span></h2>
        <div class="flex flex-wrap gap-2">
          <button id="btn-reload-sec" type="button" data-en="Refresh Live SOC" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-semibold">Atualizar SOC Live</button>
          <a href="${opts.coolify}/server/7p5nfb1vwriy7toqq7usgiea/sentinel" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground"><i class="fa-solid fa-shield-halved mr-1"></i> Host Sentinel</a>
          <a href="${opts.grafana}/d/cybersecurity-threat-soc/" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-status-warning/15 hover:bg-status-warning/25 text-status-warning border border-status-warning/35 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> <span data-en="Open SOC in Grafana">Abrir SOC no Grafana</span></a>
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
            ${opts.systemOptionsHtml}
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
          <a href="${opts.uptime}" target="_blank" rel="noopener noreferrer" data-en="Open Uptime Kuma" class="px-3 py-1.5 rounded-lg bg-emerald-500/15 text-status-success border border-emerald-500/30 text-xs font-medium">Abrir Uptime Kuma</a>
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
        <a href="${opts.coolify}/analytics" target="_blank" rel="noopener noreferrer" data-en="Coolify HTTP Analytics" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground">HTTP Analytics Coolify</a>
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
        <a href="${opts.grafana}/d/rYdddlPWk/node-exporter-full" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-status-warning/15 hover:bg-status-warning/25 text-status-warning border border-status-warning/35 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> <span data-en="Open Node Exporter in Grafana">Abrir Node Exporter no Grafana</span></a>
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
          <a href="${opts.coolify}/terminal" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground"><i class="fa-solid fa-terminal mr-1"></i> <span data-en="Coolify Terminal">Terminal Coolify</span></a>
          <a href="${opts.grafana}/d/pMEd7m0Mz/cadvisor-exporter" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-status-warning/15 hover:bg-status-warning/25 text-status-warning border border-status-warning/35 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> <span data-en="Open cAdvisor in Grafana">Abrir cAdvisor no Grafana</span></a>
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
          <a href="${opts.grafana}/d/backups-pqc-r2/" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-status-warning/15 hover:bg-status-warning/25 text-status-warning border border-status-warning/35 font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> <span data-en="Open Backups in Grafana">Abrir Backups no Grafana</span></a>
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
        <a href="${opts.grafana}/d/docker-logs-explorer/" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-status-warning/15 hover:bg-status-warning/25 text-status-warning border border-status-warning/35 text-xs font-medium"><i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> <span data-en="Open Loki in Grafana">Abrir Loki no Grafana</span></a>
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
          <a href="${opts.grafana}/d/eveo-all-systems-360/" target="_blank" rel="noopener noreferrer" data-en="Global 360° Overview" class="px-3 py-1.5 rounded-lg bg-status-success/15 hover:bg-status-success/25 text-status-success border border-status-success/30 text-xs font-medium">Visão Global 360°</a>
          <a href="${opts.grafana}/d/eveo-infra-platform-360/" target="_blank" rel="noopener noreferrer" data-en="EVEO Infra 360°" class="px-3 py-1.5 rounded-lg bg-clinical-500/12 hover:bg-clinical-500/20 text-clinical-600 dark:text-clinical-500 border border-clinical-500/35 text-xs font-medium">Infra EVEO 360°</a>
          <a href="${opts.grafana}/d/docker-logs-explorer/" target="_blank" rel="noopener noreferrer" data-en="Loki Logs" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground">Logs Loki</a>
          <a href="${opts.grafana}/d/cybersecurity-threat-soc/" target="_blank" rel="noopener noreferrer" data-en="Cybersecurity SOC" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground">SOC Cibersegurança</a>
          <a href="${opts.coolify}/analytics" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground">HTTP Analytics</a>
          <a href="${opts.uptime}" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg glass-card hover:bg-muted text-xs text-foreground">Uptime Kuma</a>
        </div>
      </div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-layer-group text-clinical-500"></i> <span data-en="Grafana 360° &amp; Internal Console by Ecosystem (11 Systems + EVEO Infra)">Dashboards Grafana 360° &amp; Painel Interno por Ecossistema (11 Sistemas + Infra EVEO)</span></h3>
          <span class="text-[11px] font-mono text-muted-foreground" data-en="Live health + direct links">Saúde ao vivo + links diretos</span>
        </div>
        <div id="plat-grafana-grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 text-xs">
          <a href="${opts.grafana}/d/eveo-all-systems-360/" target="_blank" rel="noopener noreferrer" class="link-tile rounded-xl bg-clinical-500/10 border border-clinical-500/35 p-3 block">
            <div class="flex items-center justify-between gap-2">
              <strong class="text-foreground" data-en="Global 360° (12 Ecosystems)">Visão Global 360° (12 Ecossistemas)</strong>
              <span class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-clinical-500/15 text-clinical-600 dark:text-clinical-500">Grafana</span>
            </div>
            <p class="text-[11px] text-muted-foreground mt-1" data-en="Consolidated fleet health, HTTP probes, containers and alerts across the entire server.">Matriz consolidada de saúde, sondas HTTP, containers e alertas de todo o servidor.</p>
          </a>
          ${SYSTEM_DEFINITIONS.map((s) => `<div class="rounded-xl bg-muted/35 border border-border p-3 flex flex-col justify-between gap-2">
            <div>
              <div class="flex items-center justify-between gap-2">
                <strong class="text-foreground" data-en="${opts.escAttr(s.nameEn || s.name)}">${s.name}</strong>
                <span class="text-[10px] font-mono text-muted-foreground">${s.slug}</span>
              </div>
              <p class="text-[11px] text-muted-foreground mt-1" data-en="${opts.escAttr(s.descriptionEn || s.description)}">${s.description}</p>
            </div>
            <div class="flex items-center gap-2 pt-1">
              <a href="${opts.grafana}${s.grafanaPath}" target="_blank" rel="noopener noreferrer" class="px-2 py-1 rounded bg-clinical-500/12 hover:bg-clinical-500/20 text-clinical-600 dark:text-clinical-500 border border-clinical-500/30 text-[10px] font-mono">Grafana 360°</a>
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
          ${VIEW_DEFINITIONS.map((v) => `<a href="/visoes/${v.slug}" class="link-tile rounded-lg bg-muted/35 border border-border p-3 block"><strong class="text-foreground" data-en="${opts.escAttr(v.titleEn || v.title)}">${v.title}</strong><p class="text-[11px] text-muted-foreground mt-1" data-en="${opts.escAttr(v.descriptionEn || v.description)}">${v.description}</p><span class="text-[10px] font-mono text-clinical-600 dark:text-clinical-500 mt-1 inline-block">/visoes/${v.slug}</span></a>`).join("")}
        </div>
      </div>
      <div class="glass-card rounded-2xl p-5 space-y-3">
        <h3 class="text-sm font-bold text-foreground" data-en="Dedicated System Pages (/sistemas/*)">Páginas Dedicadas por Sistema (/sistemas/*)</h3>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 text-xs">
          ${SYSTEM_DEFINITIONS.map((s) => `<a href="/sistemas/${s.slug}" class="link-tile rounded-lg bg-muted/35 border border-border p-3 block"><strong class="text-foreground" data-en="${opts.escAttr(s.nameEn || s.name)}">${s.name}</strong><p class="text-[11px] text-muted-foreground mt-1" data-en="${opts.escAttr(s.descriptionEn || s.description)}">${s.description}</p><span class="text-[10px] font-mono text-clinical-600 dark:text-clinical-500 mt-1 inline-block">/sistemas/${s.slug}</span></a>`).join("")}
        </div>
      </div>
      <div id="catalog-sections" class="space-y-5"></div>
    </section>`;
}
