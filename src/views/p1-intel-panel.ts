export function renderP1IntelSectionHtml(): string {
  return `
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
    </section>`;
}

export const P1_INTEL_CLIENT_SCRIPT = `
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
`;
