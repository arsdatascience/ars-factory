export function renderP0SloSectionHtml(): string {
  return `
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
          <input id="p0-inc-sys" type="text" placeholder="system slug (ex: sistema-insight)" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono">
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
    </section>`;
}

export const P0_SLO_CLIENT_SCRIPT = `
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
`;
