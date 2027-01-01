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
          <button id="btn-p1-fleet-audit" type="button" class="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"><i class="fa-solid fa-layer-group"></i> <span data-en="Audit 360° Fleet (A-H)">Auditar Frota 360° (A–H)</span></button>
          <button id="btn-p1-rca" type="button" class="px-3.5 py-1.5 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"><i class="fa-solid fa-diagram-project"></i> <span data-en="Run Causal RCA">Executar RCA Causal</span></button>
          <button id="btn-p1-cnapp" type="button" class="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"><i class="fa-solid fa-shield-virus"></i> <span data-en="Scan CIS Posture">Escanear Postura CIS</span></button>
          <button id="btn-p1-reload" type="button" class="px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"><i class="fa-solid fa-rotate"></i> <span data-en="Refresh">Atualizar</span></button>
        </div>
      </div>
      <div id="p1-kpis" class="grid grid-cols-2 md:grid-cols-5 gap-3.5"></div>
      <div class="glass-card rounded-2xl p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-award text-emerald-500"></i> <span data-en="Unified 360° Scorecard — ArchGate v4 (A-G) + Runtime & DR (H) · 11 Systems">Scorecard Unificado 360° — ArchGate v4 (Pilares A–G) + Runtime &amp; DR (Pilar H) · 11 Sistemas</span></h3>
            <p id="p1-fleet-meta" class="text-[11px] font-mono text-muted-foreground mt-0.5">—</p>
          </div>
          <a href="https://aifactory.arsdatascience.com.br/archgate" target="_blank" rel="noopener noreferrer" class="px-2.5 py-1 rounded-lg border border-clinical-500/40 bg-clinical-500/10 text-clinical-600 dark:text-clinical-500 text-[11px] font-bold inline-flex items-center gap-1.5 hover:bg-clinical-btn hover:text-white transition-colors"><i class="fa-solid fa-arrow-up-right-from-square text-[10px]"></i> <span data-en="Open ArchGate v4">Abrir ArchGate v4</span></a>
        </div>
        <div id="p1-fleet-kpis" class="grid grid-cols-2 md:grid-cols-4 gap-3"></div>
        <div id="p1-fleet-table" class="overflow-x-auto max-h-96 overflow-y-auto"></div>
      </div>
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
      <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-coins text-emerald-500"></i> <span data-en="LLM Token Budget Ledger (Egress + Scrubber Active)">Ledger de Orçamento LLM (Egress + Scrubber Ativo)</span></h3>
          <div id="p1-llm-budgets" class="overflow-x-auto max-h-72 overflow-y-auto"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-vector-square text-clinical-500"></i> <span data-en="GenAI Quality & Qdrant Semantic Drift">Qualidade GenAI &amp; Drift Semântico Qdrant</span></h3>
          <div id="p1-genai-drift" class="space-y-2 max-h-72 overflow-y-auto"></div>
        </div>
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

      const fleet = data.fleetMaturity || null;
      const fleetHost = byId('p1-fleet-table');
      const fleetKpis = byId('p1-fleet-kpis');
      const fleetMeta = byId('p1-fleet-meta');
      if (fleetHost && fleetKpis && fleetMeta) {
        const fSystems = (fleet && Array.isArray(fleet.systems)) ? fleet.systems : [];
        if (!fSystems.length) {
          fleetMeta.textContent = t('Nenhuma avaliação consolidada ainda — clique em "Auditar Frota 360° (A–H)".', 'No consolidated assessment yet — click "Audit 360° Fleet (A-H)".');
          fleetKpis.replaceChildren();
          fleetHost.replaceChildren(el('p', 'text-xs text-muted-foreground py-3 text-center', t('Aguardando primeira auditoria unificada ArchGate v4 + Runtime.', 'Waiting for the first unified ArchGate v4 + Runtime audit.')));
        } else {
          fleetMeta.textContent = (fleet.assessedAt ? ('Atualizado: ' + new Date(fleet.assessedAt).toLocaleString(localeCode()) + ' · ') : '') + fSystems.length + ' sistemas avaliados';
          fleetKpis.replaceChildren(
            kpiCard(t('Média da Frota', 'Fleet Average'), Number(fleet.averageScore || 0).toFixed(1) + '/100', t('Índice A–H ponderado', 'Weighted A-H index'), Number(fleet.averageScore || 0) >= 70 ? 'text-status-success' : 'text-amber-500'),
            kpiCard(t('Release Gates OK', 'Release Gates OK'), String(fleet.gatePassedCount || 0) + ' / ' + fSystems.length, t('Sem blocker H1/H2/H3/G3', 'No H1/H2/H3/G3 blocker'), (fleet.gatePassedCount || 0) === fSystems.length ? 'text-status-success' : 'text-amber-500'),
            kpiCard('Blockers Totais', String(fleet.totalBlockers || 0), t('ArchGate + DB + Runtime', 'ArchGate + DB + Runtime'), (fleet.totalBlockers || 0) === 0 ? 'text-status-success' : 'text-rose-400'),
            kpiCard('Warnings Totais', String(fleet.totalWarnings || 0), t('Melhorias recomendadas', 'Recommended improvements'), 'text-amber-500')
          );
          const ftbl = el('table', 'w-full text-left border-collapse text-[11px]');
          const fhead = el('thead', 'sticky top-0 bg-card border-b border-border text-muted-foreground uppercase text-[10px]');
          const fhr = el('tr', '');
          for (const h of [
            t('Sistema', 'System'),
            t('Nota 360°', '360° Score'),
            t('A–F Código/IA', 'A-F Code/AI'),
            'G DB/RLS',
            'H Runtime/DR',
            'B / W',
            'Gate',
            t('Top Achado Prioritário', 'Top Priority Finding')
          ]) fhr.append(el('th', 'py-1.5 px-2 font-semibold', h));
          fhead.append(fhr);
          const fbody = el('tbody', 'divide-y divide-border/60');
          for (const s of fSystems) {
            const tr = el('tr', 'hover:bg-muted/35');
            const gCls = s.maturityScore >= 80 ? 'text-emerald-400' : s.maturityScore >= 70 ? 'text-clinical-500' : s.maturityScore >= 60 ? 'text-amber-400' : 'text-rose-400';
            const ps = s.pillarScores || {};
            const codeAi = Math.round(((Number(ps.A ?? 0) + Number(ps.B ?? 0) + Number(ps.C ?? 0) + Number(ps.D ?? 0) + Number(ps.E ?? 0) + Number(ps.F ?? 0)) / 6));
            const topF = (Array.isArray(s.topFindings) && s.topFindings.length) ? (s.topFindings[0].ruleId + ' · ' + s.topFindings[0].title) : '—';
            const gateSpan = el('span', 'px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ' + (s.releaseGatePassed ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'), s.releaseGatePassed ? 'PASS' : 'BLOCK');
            const gateTd = el('td', 'py-1.5 px-2');
            gateTd.append(gateSpan);
            tr.append(
              el('td', 'py-1.5 px-2 font-mono font-semibold text-foreground', s.systemSlug),
              el('td', 'py-1.5 px-2 font-mono font-bold ' + gCls, Number(s.maturityScore || 0).toFixed(1) + ' (' + s.maturityGrade + ')'),
              el('td', 'py-1.5 px-2 font-mono', String(codeAi)),
              el('td', 'py-1.5 px-2 font-mono', String(ps.G ?? '—')),
              el('td', 'py-1.5 px-2 font-mono', String(ps.H ?? '—')),
              el('td', 'py-1.5 px-2 font-mono', String(s.blockerCount || 0) + ' / ' + String(s.warningCount || 0)),
              gateTd,
              el('td', 'py-1.5 px-2 text-muted-foreground max-w-xs truncate', topF)
            );
            fbody.append(tr);
          }
          ftbl.append(fhead, fbody);
          fleetHost.replaceChildren(ftbl);
        }
      }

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
            const box = el('div', 'p-2.5 rounded-xl bg-muted/35 border border-border/80 space-y-1.5 text-xs');
            const top = el('div', 'flex flex-wrap items-center justify-between gap-2');
            const vStatus = r.verdictStatus || (r.confidenceScore >= 85 ? 'confirmed' : r.confidenceScore > 0 ? 'probable' : 'inconclusive');
            const vBadgeCls = vStatus === 'confirmed'
              ? 'bg-emerald-500/15 text-emerald-400'
              : vStatus === 'inconclusive'
              ? 'bg-amber-500/15 text-amber-400'
              : 'bg-clinical-500/15 text-clinical-500';
            const vLabel = vStatus === 'confirmed'
              ? t('CONFIRMADO · ', 'CONFIRMED · ') + r.confidenceScore + '%'
              : vStatus === 'inconclusive'
              ? t('INCONCLUSIVO (0 provas ativas)', 'INCONCLUSIVE (0 active proofs)')
              : t('PROVÁVEL · ', 'PROBABLE · ') + r.confidenceScore + '%';
            top.append(
              el('span', 'font-mono font-bold text-foreground', r.systemSlug + (r.incidentId ? ' (INC #' + r.incidentId + ')' : '')),
              el('span', 'px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ' + vBadgeCls, vLabel)
            );
            box.append(top, el('p', 'font-semibold text-foreground', r.probableCause), el('p', 'text-[11px] text-muted-foreground', r.recommendation));

            const cited = Array.isArray(r.citedEvidenceIds) ? r.citedEvidenceIds : [];
            if (cited.length) {
              const evLine = el('div', 'text-[10px] font-mono text-muted-foreground flex flex-wrap items-center gap-1 pt-0.5');
              evLine.append(el('span', 'font-semibold text-foreground', (r.independentSourcesCount || cited.length) + t(' fonte(s) independente(s):', ' independent source(s):')));
              for (const cid of cited.slice(0, 4)) {
                evLine.append(el('span', 'px-1 py-0.5 rounded bg-background border border-border', String(cid).slice(0, 8)));
              }
              box.append(evLine);
            }

            const bup = Array.isArray(r.bubbleupRanking) ? r.bubbleupRanking : [];
            if (bup.length) {
              const b0 = bup[0];
              box.append(el('div', 'text-[10px] font-mono text-emerald-400', 'BubbleUp: ' + b0.dimension + '=' + b0.value + ' · lift ' + b0.lift + 'x (q=' + b0.qValue + ')'));
            }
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

      const genai = data.genaiGovernance || {};
      const budgets = Array.isArray(genai.budgets) ? genai.budgets : [];
      const drifts = Array.isArray(genai.driftEvaluations) ? genai.driftEvaluations : [];

      if (byId('p1-llm-budgets')) {
        if (!budgets.length) {
          byId('p1-llm-budgets').replaceChildren(el('p', 'text-xs text-muted-foreground py-2', t('Ledger de orçamento inicializado (0 consumos registrados).', 'Budget ledger initialized (0 consumptions recorded).')));
        } else {
          const bTbl = el('table', 'w-full text-left border-collapse text-[11px]');
          const bHead = el('thead', 'sticky top-0 bg-card border-b border-border text-muted-foreground uppercase text-[10px]');
          const bHr = el('tr', '');
          for (const h of [t('Sistema', 'System'), t('Reservado', 'Reserved'), t('Consumido', 'Consumed'), t('Teto Tokens', 'Token Limit'), 'USD']) bHr.append(el('th', 'py-1.5 px-2 font-semibold', h));
          bHead.append(bHr);
          const bBody = el('tbody', 'divide-y divide-border/60');
          for (const b of budgets.slice(0, 15)) {
            const tr = el('tr', 'hover:bg-muted/35');
            tr.append(
              el('td', 'py-1.5 px-2 font-mono font-semibold text-foreground', b.systemSlug),
              el('td', 'py-1.5 px-2 font-mono text-amber-400', String(b.tokensReserved)),
              el('td', 'py-1.5 px-2 font-mono text-foreground', String(b.tokensConsumed)),
              el('td', 'py-1.5 px-2 font-mono text-muted-foreground', String(b.tokenLimit)),
              el('td', 'py-1.5 px-2 font-mono', '$' + Number(b.usdConsumed || 0).toFixed(4) + ' / $' + Number(b.usdLimit || 0).toFixed(2))
            );
            bBody.append(tr);
          }
          bTbl.append(bHead, bBody);
          byId('p1-llm-budgets').replaceChildren(bTbl);
        }
      }

      if (byId('p1-genai-drift')) {
        byId('p1-genai-drift').replaceChildren(...(drifts.length
          ? drifts.map((d) => {
              const box = el('div', 'p-2.5 rounded-xl bg-muted/35 border border-border/80 space-y-1 text-xs');
              const top = el('div', 'flex items-center justify-between gap-2');
              const clsColor = d.classification === 'healthy'
                ? 'bg-emerald-500/15 text-emerald-400'
                : d.classification === 'incompatible_baseline' || d.classification === 'insufficient_samples'
                ? 'bg-amber-500/15 text-amber-400'
                : 'bg-rose-500/15 text-rose-400';
              top.append(
                el('span', 'font-mono font-bold text-foreground', d.systemSlug + ' · ' + d.collectionName + ' (' + d.vectorDim + 'd)'),
                el('span', 'px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ' + clsColor, d.classification.toUpperCase())
              );
              box.append(top, el('p', 'text-[11px] font-mono text-muted-foreground', d.embeddingModel + ' · ' + d.detail));
              return box;
            })
          : [el('p', 'text-xs text-muted-foreground py-3 text-center', t('Nenhuma anomalia de drift vetorial Qdrant ou queda de eval registrada.', 'No Qdrant vector drift anomaly or eval drop recorded.'))]));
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
