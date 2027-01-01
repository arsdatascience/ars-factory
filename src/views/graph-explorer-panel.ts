export function renderGraphExplorerSectionHtml(systemOptionsHtml: string): string {
  return `
<section id="tab-graph-explorer" class="hidden space-y-5" aria-label="Grafo Bitemporal, pgvector & Quotas V2">
  <div class="glass-card rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
    <div class="space-y-1">
      <div class="flex items-center gap-2 flex-wrap">
        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-clinical-500/15 text-clinical-600 dark:text-clinical-400 border border-clinical-500/35">V2 · pgvector &amp; Grafo</span>
        <span id="graph-backend-badge" class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-status-success/15 text-status-success border border-status-success/30">PostgreSQL 16 Bitemporal</span>
      </div>
      <h2 class="text-lg font-black text-foreground">Grafo Causal, Blast Radius &amp; Busca GraphRAG</h2>
      <p class="text-xs text-muted-foreground">Topologia multi-tenant com histórico bitemporal (as-of timestamp), FORCE RLS, índices pgvector/DiskANN e fila DLQ de ingestão.</p>
    </div>
    <div class="flex flex-wrap items-center gap-2 text-xs">
      <button id="btn-graph-sync" type="button" class="px-3 py-2 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white font-bold flex items-center gap-1.5 cursor-pointer">
        <i class="fa-solid fa-arrows-rotate"></i><span>Sincronizar Topologia</span>
      </button>
      <button id="btn-graph-refresh" type="button" class="px-3 py-2 rounded-xl border border-border bg-card hover:bg-muted font-bold flex items-center gap-1.5 cursor-pointer">
        <i class="fa-solid fa-rotate"></i><span>Atualizar</span>
      </button>
    </div>
  </div>

  <div class="grid grid-cols-2 lg:grid-cols-5 gap-3">
    <div class="glass-card rounded-2xl p-4">
      <div class="text-[11px] font-bold uppercase text-muted-foreground">Nós no Grafo</div>
      <div id="graph-kpi-nodes" class="text-2xl font-black font-mono mt-1">—</div>
    </div>
    <div class="glass-card rounded-2xl p-4">
      <div class="text-[11px] font-bold uppercase text-muted-foreground">Arestas Ativas</div>
      <div id="graph-kpi-edges" class="text-2xl font-black font-mono mt-1">—</div>
    </div>
    <div class="glass-card rounded-2xl p-4">
      <div class="text-[11px] font-bold uppercase text-muted-foreground">pgvector / DiskANN</div>
      <div id="graph-kpi-vector" class="text-sm font-black font-mono mt-2">—</div>
    </div>
    <div class="glass-card rounded-2xl p-4">
      <div class="text-[11px] font-bold uppercase text-muted-foreground">Eventos DLQ</div>
      <div id="graph-kpi-dlq" class="text-2xl font-black font-mono mt-1">—</div>
    </div>
    <div class="glass-card rounded-2xl p-4">
      <div class="text-[11px] font-bold uppercase text-muted-foreground">Plano / Quota</div>
      <div id="graph-kpi-plan" class="text-sm font-black font-mono mt-2">—</div>
    </div>
  </div>

  <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
    <div class="glass-card rounded-2xl p-5 space-y-3">
      <h3 class="font-black text-sm flex items-center gap-2"><i class="fa-solid fa-diagram-project text-clinical-500"></i> Blast Radius &amp; RCA Bitemporal (as-of)</h3>
      <form id="form-graph-traverse" class="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
        <input id="graph-node-key" type="text" placeholder="sys:ars-factory" class="sm:col-span-2 px-3 py-2 rounded-xl border border-border bg-card font-mono" value="sys:ars-factory" required>
        <input id="graph-as-of" type="datetime-local" aria-label="Timestamp as-of" class="px-3 py-2 rounded-xl border border-border bg-card font-mono">
        <button type="submit" class="px-3 py-2 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white font-bold cursor-pointer">Analisar</button>
      </form>
      <div id="graph-traverse-status" class="text-xs text-muted-foreground">Informe um canonical_key (ex.: sys:contdigital) e clique em Analisar.</div>
      <div class="overflow-x-auto max-h-64 scroll-slim">
        <table class="w-full text-xs text-left">
          <thead class="text-[10px] uppercase text-muted-foreground border-b border-border">
            <tr><th class="py-1.5 pr-2">Prof.</th><th class="py-1.5 pr-2">Nó</th><th class="py-1.5 pr-2">Tipo</th><th class="py-1.5 pr-2">Aresta</th><th class="py-1.5">Conf.</th></tr>
          </thead>
          <tbody id="graph-traverse-tbody" class="divide-y divide-border/50 font-mono"></tbody>
        </table>
      </div>
    </div>

    <div class="glass-card rounded-2xl p-5 space-y-3">
      <h3 class="font-black text-sm flex items-center gap-2"><i class="fa-solid fa-magnifying-glass-chart text-emerald-500"></i> Busca GraphRAG Híbrida</h3>
      <form id="form-graph-rag" class="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
        <select id="graph-rag-system" class="px-3 py-2 rounded-xl border border-border bg-card">${systemOptionsHtml}</select>
        <input id="graph-rag-query" type="text" placeholder="timeout postgres 42P01" class="sm:col-span-2 px-3 py-2 rounded-xl border border-border bg-card">
        <button type="submit" class="px-3 py-2 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white font-bold cursor-pointer">Buscar</button>
      </form>
      <div id="graph-rag-results" class="space-y-2 max-h-64 overflow-y-auto scroll-slim text-xs text-muted-foreground">Use o formulário acima para expandir o grafo causal a partir de evidências.</div>
    </div>
  </div>

  <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
    <div class="glass-card rounded-2xl p-5 space-y-3">
      <h3 class="font-black text-sm flex items-center gap-2"><i class="fa-solid fa-inbox text-status-warning"></i> Fila DLQ de Ingestão (Redis Streams)</h3>
      <div id="graph-dlq-list" class="space-y-2 max-h-56 overflow-y-auto scroll-slim text-xs text-muted-foreground">Carregando DLQ…</div>
    </div>
    <div class="glass-card rounded-2xl p-5 space-y-3">
      <h3 class="font-black text-sm flex items-center gap-2"><i class="fa-solid fa-gauge-simple-high text-clinical-500"></i> Quotas Mensais SaaS-6</h3>
      <div id="graph-quotas-list" class="space-y-2 text-xs text-muted-foreground">Carregando quotas…</div>
    </div>
  </div>
</section>`;
}

export const GRAPH_EXPLORER_CLIENT_SCRIPT = `
async function loadGraphExplorer() {
  try {
    const [status, dlq, quotas] = await Promise.all([
      apiJson('/api/v1/graph/status'),
      apiJson('/api/v1/observability/ingest/dlq'),
      apiJson('/api/v1/billing/quotas')
    ]);
    const badge = document.getElementById('graph-backend-badge');
    if (badge) badge.textContent = status.activeBackend === 'neo4j' ? 'Neo4j Enterprise (Plugável)' : 'PostgreSQL 16 Bitemporal';
    const kn = document.getElementById('graph-kpi-nodes');
    if (kn) kn.textContent = String(status.nodeCount ?? 0);
    const ke = document.getElementById('graph-kpi-edges');
    if (ke) ke.textContent = String(status.edgeCount ?? 0);
    const kv = document.getElementById('graph-kpi-vector');
    if (kv) {
      const caps = status.vectorCapabilities || {};
      kv.textContent = caps.vectorscaleEnabled ? 'DiskANN + halfvec' : (caps.pgvectorEnabled ? 'pgvector HNSW' : 'JSON Exact');
    }
    const kd = document.getElementById('graph-kpi-dlq');
    if (kd) kd.textContent = String(dlq.count ?? status.dlqCount ?? 0);
    const kp = document.getElementById('graph-kpi-plan');
    if (kp) kp.textContent = String(quotas.planTier || 'starter');

    const dlqBox = document.getElementById('graph-dlq-list');
    if (dlqBox) {
      dlqBox.textContent = '';
      const items = Array.isArray(dlq.items) ? dlq.items : [];
      if (!items.length) {
        const empty = document.createElement('div');
        empty.className = 'text-status-success font-bold';
        empty.textContent = 'DLQ limpa — zero mensagens falhadas.';
        dlqBox.appendChild(empty);
      } else {
        for (const item of items) {
          const row = document.createElement('div');
          row.className = 'p-2.5 rounded-xl border border-border bg-card/60 flex flex-col gap-0.5';
          const hdr = document.createElement('div');
          hdr.className = 'font-mono font-bold text-foreground';
          hdr.textContent = String(item.signalType || '') + ' · ' + String(item.eventId || '') + ' (tentativas: ' + String(item.attempts || 1) + ')';
          const msg = document.createElement('div');
          msg.className = 'text-muted-foreground';
          msg.textContent = String(item.errorReason || '');
          row.appendChild(hdr);
          row.appendChild(msg);
          dlqBox.appendChild(row);
        }
      }
    }

    const qBox = document.getElementById('graph-quotas-list');
    if (qBox) {
      qBox.textContent = '';
      const entries = [
        ['Nós de Grafo', quotas.usageMonth?.graphNodes ?? 0, quotas.limits?.maxGraphNodes ?? 0, quotas.utilizationPercent?.graphNodes ?? 0],
        ['Vetores pgvector', quotas.usageMonth?.vectorEmbeddings ?? 0, quotas.limits?.maxVectorEmbeddings ?? 0, quotas.utilizationPercent?.vectorEmbeddings ?? 0],
        ['Ingestão OTLP (bytes)', quotas.usageMonth?.ingestedBytes ?? 0, quotas.limits?.maxIngestBytesMonth ?? 0, quotas.utilizationPercent?.ingestBytes ?? 0],
        ['Tokens LLM', quotas.usageMonth?.llmTokensConsumed ?? 0, quotas.limits?.maxLlmTokensMonth ?? 0, quotas.utilizationPercent?.llmTokens ?? 0]
      ];
      for (const [label, used, max, pct] of entries) {
        const line = document.createElement('div');
        line.className = 'flex items-center justify-between py-1.5 border-b border-border/50 font-mono';
        const lSpan = document.createElement('span');
        lSpan.className = 'font-sans font-bold text-foreground';
        lSpan.textContent = String(label);
        const rSpan = document.createElement('span');
        rSpan.textContent = String(used) + ' / ' + String(max) + ' (' + String(pct) + '%)';
        line.appendChild(lSpan);
        line.appendChild(rSpan);
        qBox.appendChild(line);
      }
    }
  } catch (err) {
    const statusEl = document.getElementById('graph-traverse-status');
    if (statusEl) statusEl.textContent = 'Falha ao carregar grafo: ' + (err?.message || 'erro');
  }
}

function initGraphExplorerBindings() {
  const syncBtn = document.getElementById('btn-graph-sync');
  if (syncBtn && typeof syncBtn.addEventListener === 'function') {
    syncBtn.addEventListener('click', async () => {
      syncBtn.disabled = true;
      try {
        const res = await apiJson('/api/v1/graph/sync', { method: 'POST', body: '{}' });
        const st = document.getElementById('graph-traverse-status');
        if (st) st.textContent = 'Sincronizado: ' + String(res.nodesSynced || 0) + ' nós, ' + String(res.edgesSynced || 0) + ' arestas.';
        await loadGraphExplorer();
      } finally {
        syncBtn.disabled = false;
      }
    });
  }
  const refBtn = document.getElementById('btn-graph-refresh');
  if (refBtn && typeof refBtn.addEventListener === 'function') refBtn.addEventListener('click', () => void loadGraphExplorer());

  const travForm = document.getElementById('form-graph-traverse');
  if (travForm && typeof travForm.addEventListener === 'function') {
    travForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const key = (document.getElementById('graph-node-key')?.value || '').trim();
      const asOfVal = (document.getElementById('graph-as-of')?.value || '').trim();
      const qs = new URLSearchParams({ nodeKey: key, maxHops: '4' });
      if (asOfVal) qs.set('asOf', new Date(asOfVal).toISOString());
      const [blast, rca] = await Promise.all([
        apiJson('/api/v1/graph/blast-radius?' + qs.toString()),
        apiJson('/api/v1/graph/rca-paths?' + qs.toString())
      ]);
      const st = document.getElementById('graph-traverse-status');
      if (st) st.textContent = 'Backend=' + String(blast.backend) + ' · asOf=' + String(blast.asOfIso) + ' · Blast=' + String((blast.nodes || []).length) + ' · RCA=' + String((rca.nodes || []).length);
      const tbody = document.getElementById('graph-traverse-tbody');
      if (tbody) {
        tbody.textContent = '';
        const merged = [...(blast.nodes || []), ...(rca.nodes || [])];
        for (const n of merged.slice(0, 40)) {
          const tr = document.createElement('tr');
          for (const val of [String(n.depth ?? 0), String(n.canonicalKey || ''), String(n.nodeType || ''), String(n.edgeType || 'ROOT'), String(n.pathConfidence ?? 1)]) {
            const td = document.createElement('td');
            td.className = 'py-1.5 pr-2';
            td.textContent = val;
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
        }
      }
    });
  }

  const ragForm = document.getElementById('form-graph-rag');
  if (ragForm && typeof ragForm.addEventListener === 'function') {
    ragForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const systemSlug = (document.getElementById('graph-rag-system')?.value || 'ars-factory').trim();
      const queryText = (document.getElementById('graph-rag-query')?.value || '').trim();
      const out = await apiJson('/api/v1/graph/rag-search', {
        method: 'POST',
        body: JSON.stringify({ systemSlug, queryText, maxHops: 2, limit: 8 })
      });
      const box = document.getElementById('graph-rag-results');
      if (box) {
        box.textContent = '';
        const seeds = Array.isArray(out.expandedNeighborhood) ? out.expandedNeighborhood : [];
        if (!seeds.length) {
          const empty = document.createElement('div');
          empty.textContent = 'Nenhum nó correspondente encontrado.';
          box.appendChild(empty);
          return;
        }
        for (const n of seeds) {
          const card = document.createElement('div');
          card.className = 'p-2 rounded-xl border border-border bg-card/60';
          const title = document.createElement('div');
          title.className = 'font-mono font-bold text-foreground';
          title.textContent = String(n.canonicalKey || '') + ' (' + String(n.nodeType || '') + ')';
          const sub = document.createElement('div');
          sub.className = 'text-muted-foreground';
          sub.textContent = String(n.label || '') + ' · ' + (n.pathKeys || []).join(' → ');
          card.appendChild(title);
          card.appendChild(sub);
          box.appendChild(card);
        }
      }
    });
  }
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('DOMContentLoaded', initGraphExplorerBindings);
} else {
  initGraphExplorerBindings();
}
`;
