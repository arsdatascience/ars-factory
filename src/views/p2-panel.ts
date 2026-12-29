export function renderP2SectionHtml(): string {
  return `
    <!-- ================= TAB: P2 SYNTHETICS & SERVICE MAP ================= -->
    <section id="tab-p2-synthetics" class="tab-panel hidden space-y-5">
      <div class="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-route text-clinical-500"></i> <span data-en="Synthetic Journeys & Tempo Service Map">Jornadas Sintéticas &amp; Service Map (Tempo / OTel)</span></h2>
          <p class="text-xs text-muted-foreground mt-0.5" data-en="HTTP/JSON synthetic assertions with latency budgets and live distributed dependency topology.">Asserções HTTP/JSON com teto de latência e topologia de dependências distribuídas em tempo real.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button id="btn-p2-run" type="button" class="px-3.5 py-1.5 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"><i class="fa-solid fa-play"></i> <span data-en="Run Synthetics Now">Executar Synthetics Agora</span></button>
          <button id="btn-p2-reload" type="button" class="px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"><i class="fa-solid fa-rotate"></i> <span data-en="Refresh">Atualizar</span></button>
        </div>
      </div>
      <div id="p2-kpis" class="grid grid-cols-2 md:grid-cols-4 gap-3.5"></div>
      <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-vial-circle-check text-emerald-500"></i> <span data-en="Synthetic Monitors">Monitores Sintéticos</span></h3>
          <div class="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs bg-muted/25 p-2.5 rounded-xl border border-border/70">
            <input id="p2-syn-sys" type="text" placeholder="system slug" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono">
            <input id="p2-syn-name" type="text" placeholder="Nome do check" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
            <input id="p2-syn-url" type="text" placeholder="https://...arsdatascience.com" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono">
            <button id="btn-p2-add" type="button" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer">+ Adicionar</button>
          </div>
          <div id="p2-synthetics-table" class="overflow-x-auto max-h-96 overflow-y-auto"></div>
        </div>
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-diagram-project text-clinical-500"></i> <span data-en="Service Dependency Topology">Topologia de Dependências (Service Map)</span></h3>
          <div id="p2-servicemap-nodes" class="grid grid-cols-2 sm:grid-cols-3 gap-2"></div>
          <h4 class="text-xs font-bold text-muted-foreground uppercase pt-2 border-t border-border/70" data-en="Observed Dependency Edges">Fluxos &amp; Latência entre Serviços</h4>
          <div id="p2-servicemap-edges" class="overflow-x-auto max-h-64 overflow-y-auto"></div>
        </div>
      </div>
    </section>`;
}

export const P2_CLIENT_SCRIPT = `
    function renderP2Synthetics(data) {
      if (!hasDomLists || !data) return;
      const mons = data.synthetics?.items || [];
      const sm = data.serviceMap || {};
      const nodes = sm.nodes || [];
      const edges = sm.edges || [];
      const passedCount = mons.filter((m) => m.latestRun?.passed).length;
      const failedCount = mons.filter((m) => m.latestRun && !m.latestRun.passed).length;

      byId('p2-kpis').replaceChildren(
        kpiCard(t('Monitores Sintéticos', 'Synthetic Monitors'), mons.length, passedCount + ' OK · ' + failedCount + ' falhas', failedCount > 0 ? 'text-rose-500' : 'text-status-success'),
        kpiCard(t('Nós no Service Map', 'Service Map Nodes'), nodes.length, edges.length + ' conexões mapeadas', 'text-clinical-500'),
        kpiCard(t('Traces OTel Amostrados', 'Sampled OTel Traces'), sm.tracesSampled ?? 0, 'Grafana Tempo', 'text-clinical-500'),
        kpiCard(t('Taxa de Sucesso', 'Pass Rate'), mons.length ? Math.round((passedCount / mons.length) * 100) + '%' : '—', 'Jornadas HTTP/JSON', failedCount === 0 ? 'text-status-success' : 'text-amber-500')
      );

      if (!mons.length) {
        byId('p2-synthetics-table').replaceChildren(el('p', 'text-xs text-muted-foreground', '—'));
      } else {
        const tbl = el('table', 'w-full text-left border-collapse text-[11px]');
        const thead = el('thead', 'sticky top-0 bg-card border-b border-border text-muted-foreground uppercase text-[10px]');
        const hr = el('tr', '');
        for (const h of [t('Sistema', 'System'), 'Monitor', 'URL', 'Status / Latência', t('Resultado', 'Result')]) hr.append(el('th', 'py-1.5 px-2 font-semibold', h));
        thead.append(hr);
        const tbody = el('tbody', 'divide-y divide-border/60');
        for (const m of mons) {
          const r = m.latestRun;
          const tr = el('tr', 'hover:bg-muted/35');
          tr.append(
            el('td', 'py-1.5 px-2 font-mono font-semibold text-foreground', m.systemSlug),
            el('td', 'py-1.5 px-2 text-foreground', m.name),
            el('td', 'py-1.5 px-2 font-mono text-[10px] text-muted-foreground truncate max-w-[180px]', m.url),
            el('td', 'py-1.5 px-2 font-mono', r ? ((r.httpStatus ?? 'ERR') + ' · ' + r.latencyMs + 'ms') : '—'),
            el('td', 'py-1.5 px-2 font-mono font-bold ' + (r ? (r.passed ? 'text-status-success' : 'text-rose-500') : 'text-muted-foreground'), r ? (r.passed ? 'PASS' : ('FAIL: ' + (r.errorMessage || 'err'))) : 'PENDING')
          );
          tbody.append(tr);
        }
        tbl.append(thead, tbody);
        byId('p2-synthetics-table').replaceChildren(tbl);
      }

      byId('p2-servicemap-nodes').replaceChildren(...nodes.map((n) => {
        const box = el('div', 'p-2 rounded-xl bg-muted/35 border border-border/80 text-xs');
        const dotCls = n.status === 'down' ? 'text-rose-500' : n.status === 'degraded' ? 'text-amber-500' : 'text-status-success';
        box.append(
          el('p', 'font-bold text-foreground truncate', n.label),
          el('p', 'text-[10px] font-mono ' + dotCls, n.kind.toUpperCase() + ' · ' + n.status + (n.reqPerSec ? ' · ' + n.reqPerSec.toFixed(1) + ' rps' : ''))
        );
        return box;
      }));

      const eTbl = el('table', 'w-full text-left border-collapse text-[11px]');
      const eHead = el('thead', 'sticky top-0 bg-card border-b border-border text-muted-foreground uppercase text-[10px]');
      const eHr = el('tr', '');
      for (const h of [t('Origem', 'Source'), t('Destino', 'Target'), t('Chamadas', 'Calls'), t('Latência Média', 'Avg Latency')]) eHr.append(el('th', 'py-1.5 px-2 font-semibold', h));
      eHead.append(eHr);
      const eBody = el('tbody', 'divide-y divide-border/60');
      for (const e of edges) {
        const tr = el('tr', 'hover:bg-muted/35');
        tr.append(
          el('td', 'py-1.5 px-2 font-mono text-foreground', e.source),
          el('td', 'py-1.5 px-2 font-mono font-semibold text-clinical-500', e.target),
          el('td', 'py-1.5 px-2 font-mono', e.observed ? String(e.calls) : t('estrutural', 'structural')),
          el('td', 'py-1.5 px-2 font-mono', e.avgDurationMs > 0 ? e.avgDurationMs + 'ms' : '—')
        );
        eBody.append(tr);
      }
      eTbl.append(eHead, eBody);
      byId('p2-servicemap-edges').replaceChildren(eTbl);
    }

    async function loadP2Synthetics() {
      if (!hasDomLists) return;
      try {
        const res = await getJson('/api/v1/p2/overview');
        renderP2Synthetics(res);
      } catch {
        // ignore
      }
    }
`;
