export function renderFaseBSectionHtml(): string {
  return `
    <!-- ================= TAB: SELF-HEALING, RUM & STATUS PAGE ================= -->
    <section id="tab-fase-b" class="tab-panel hidden space-y-5">
      <div class="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-wand-magic-sparkles text-clinical-500"></i> <span data-en="Self-Healing, RUM Web Vitals, Queues & Status Page">Self-Healing Autônomo, RUM Web Vitals, Filas &amp; Status Page</span></h2>
          <p class="text-xs text-muted-foreground mt-0.5" data-en="Closed-loop remediation playbooks, real user experience (Core Web Vitals), message queues, and public status page.">Playbooks de auto-remediação com trava de segurança, telemetria RUM de clientes, saúde de filas e Status Page pública.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <a href="/status" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-400 text-xs font-bold inline-flex items-center gap-1.5"><i class="fa-solid fa-globe"></i> <span>Abrir /status Pública →</span></a>
          <button id="btn-fb-sh-dry" type="button" class="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"><i class="fa-solid fa-flask"></i> <span>Simular Self-Healing</span></button>
          <button id="btn-fb-reload" type="button" class="px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"><i class="fa-solid fa-rotate"></i> <span>Atualizar</span></button>
        </div>
      </div>

      <div id="fb-kpis" class="grid grid-cols-2 md:grid-cols-4 gap-3.5"></div>

      <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-robot text-emerald-500"></i> <span>Políticas &amp; Execuções de Self-Healing</span></h3>
          <div id="fb-policies-list" class="space-y-1.5 text-xs"></div>
          <h4 class="text-xs font-bold text-muted-foreground uppercase pt-2 border-t border-border/70">Histórico de Auto-Remediação</h4>
          <div id="fb-execs-list" class="space-y-1.5 max-h-56 overflow-y-auto text-xs"></div>
        </div>

        <div class="space-y-4">
          <div class="glass-card rounded-2xl p-4 space-y-2">
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-gauge text-clinical-500"></i> <span>RUM · Core Web Vitals (7d)</span></h3>
            <div id="fb-rum-table" class="overflow-x-auto max-h-48 overflow-y-auto text-xs"></div>
          </div>
          <div class="glass-card rounded-2xl p-4 space-y-2">
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-bars-staggered text-amber-500"></i> <span>Filas &amp; Brokers (Redis / Celery / ARQ / EMQX)</span></h3>
            <div id="fb-queues-table" class="overflow-x-auto max-h-56 overflow-y-auto text-xs"></div>
          </div>
        </div>
      </div>
    </section>`;
}

export const FASE_B_CLIENT_SCRIPT = `
    function renderFaseB(data) {
      if (!hasDomLists || !data) return;
      const pols = data.policies || [];
      const execs = data.executions || [];
      const rum = data.rumSummary || [];
      const queues = data.queues || [];

      byId('fb-kpis').replaceChildren(
        kpiCard('Playbooks Self-Healing', pols.length, pols.filter((p) => p.autonomousEnabled).length + ' autônomos', 'text-clinical-500'),
        kpiCard('Execuções / Simulações', execs.length, 'Histórico auditável', 'text-foreground'),
        kpiCard('Sistemas com RUM', rum.length, 'POST /api/v1/rum/beacon', 'text-status-success'),
        kpiCard('Filas & Brokers Monitorados', queues.length, 'Redis · ARQ · Celery · EMQX', 'text-clinical-500')
      );

      byId('fb-policies-list').replaceChildren(...pols.map((p) => {
        const box = el('div', 'px-2.5 py-2 rounded-lg bg-muted/35 border border-border/80 flex items-center justify-between gap-2');
        const left = el('div', 'min-w-0 flex-1');
        left.append(el('p', 'font-semibold text-foreground truncate', p.title), el('p', 'text-[10px] font-mono text-muted-foreground', p.triggerCondition + ' → ' + p.actionType + ' (cooldown ' + p.cooldownMinutes + 'm)'));
        const right = el('div', 'flex items-center gap-1.5 shrink-0');
        right.append(
          badge(p.autonomousEnabled, 'AUTÔNOMO', 'DRY-RUN'),
          actionButton(p.autonomousEnabled ? 'Pausar' : 'Ativar', 'px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] font-bold', async () => {
            await fetch('/api/v1/fase-b/self-healing/policies/' + p.id, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ autonomousEnabled: !p.autonomousEnabled })
            });
            await loadFaseB();
          })
        );
        box.append(left, right);
        return box;
      }));

      byId('fb-execs-list').replaceChildren(...(execs.length
        ? execs.map((e) => {
            const box = el('div', 'px-2.5 py-1.5 rounded-lg bg-muted/30 border border-border/70 flex items-center justify-between gap-2');
            const left = el('div', 'min-w-0 flex-1');
            left.append(el('p', 'font-mono font-semibold text-foreground truncate', e.targetName + ' [' + e.mode + ']'), el('p', 'text-[10px] text-muted-foreground truncate', e.detail));
            box.append(left, el('span', 'text-[10px] font-mono font-bold uppercase text-clinical-500', e.outcome));
            return box;
          })
        : [el('p', 'text-muted-foreground', 'Nenhuma execução registrada ainda.')]));

      byId('fb-rum-table').replaceChildren(rum.length
        ? simpleTable(['Sistema', 'Amostras', 'LCP Médio', 'INP Médio', 'CLS', 'Erros JS'], rum.map((r) => [
            el('span', 'font-mono font-semibold text-foreground', r.systemSlug),
            el('span', 'font-mono', String(r.samples)),
            el('span', 'font-mono', r.avgLcpMs + 'ms'),
            el('span', 'font-mono', r.avgInpMs + 'ms'),
            el('span', 'font-mono', String(r.avgCls)),
            el('span', 'font-mono ' + (r.jsErrors > 0 ? 'text-rose-400 font-bold' : 'text-status-success'), String(r.jsErrors))
          ]))
        : el('p', 'text-muted-foreground', 'Aguardando beacons RUM em POST /api/v1/rum/beacon.'));

      byId('fb-queues-table').replaceChildren(queues.length
        ? simpleTable(['Container / Broker', 'Sistema', 'CPU %', 'RAM MB', 'Status'], queues.map((q) => [
            el('span', 'font-mono font-semibold text-foreground', q.name),
            el('span', 'font-mono text-muted-foreground', q.system),
            el('span', 'font-mono', q.cpuPercent.toFixed(1) + '%'),
            el('span', 'font-mono', String(q.memoryMb) + ' MB'),
            badge(q.status === 'running', 'UP', q.status.toUpperCase())
          ]))
        : el('p', 'text-muted-foreground', '—'));
    }

    async function loadFaseB() {
      if (!hasDomLists) return;
      try {
        const res = await getJson('/api/v1/fase-b/overview');
        renderFaseB(res);
      } catch {
        // ignore
      }
    }
`;
