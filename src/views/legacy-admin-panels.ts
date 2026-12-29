/**
 * Renderiza os paineis legados de administracao, RBAC, equipe e governanca (#tab-users-rbac, #tab-team-ops, #tab-governance-360).
 */
export function renderLegacyAdminPanelsHtml(systemOptionsHtml: string): string {
  return `    <!-- ================= TAB: USUÁRIOS & ACESSOS RBAC ================= -->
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
    </section>`;
}
