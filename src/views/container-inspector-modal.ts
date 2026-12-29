export function renderContainerInspectorModalHtml(): string {
  return `
  <!-- Real-Time Container Deep-Dive Inspector Modal -->
  <div id="container-inspect-modal" class="hidden fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
    <div class="glass-card rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col border border-clinical-500/40 shadow-2xl overflow-hidden">
      <div class="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-border bg-card/90">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <span id="ci-kind-badge" class="px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase bg-clinical-500/20 text-clinical-500 border border-clinical-500/40">—</span>
            <h3 id="ci-title" class="text-sm font-bold font-mono text-foreground truncate">—</h3>
          </div>
          <p id="ci-subtitle" class="text-[11px] font-mono text-muted-foreground truncate mt-0.5">—</p>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <label class="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
            <input id="ci-autorefresh" type="checkbox" checked class="rounded bg-background border-border">
            <span data-en="Live (3s)">Ao Vivo (3s)</span>
          </label>
          <button id="btn-ci-refresh" type="button" class="px-2.5 py-1 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-semibold cursor-pointer"><i class="fa-solid fa-rotate"></i></button>
          <button id="btn-ci-close" type="button" class="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-muted text-foreground text-xs font-semibold cursor-pointer">Fechar</button>
        </div>
      </div>
      <div id="ci-body" class="p-5 overflow-y-auto space-y-4 text-xs">
        <p class="text-muted-foreground">Carregando telemetria em tempo real…</p>
      </div>
    </div>
  </div>`;
}

export const CONTAINER_INSPECTOR_CLIENT_SCRIPT = `
    const ciState = { name: null, timer: null };

    function closeContainerInspector() {
      ciState.name = null;
      if (ciState.timer) { clearInterval(ciState.timer); ciState.timer = null; }
      byId('container-inspect-modal')?.classList.add('hidden');
    }

    function renderContainerInspector(d) {
      const body = byId('ci-body');
      if (!body) return;
      if (!d || !d.available) {
        body.replaceChildren(el('p', 'text-rose-400 font-mono', d?.error || 'Falha ao inspecionar container.'));
        return;
      }

      byId('ci-kind-badge').textContent = String(d.kind || 'service').toUpperCase();
      byId('ci-title').textContent = d.name || '—';
      byId('ci-subtitle').textContent = (d.image || '') + ' · Status: ' + (d.status || '?') + ' (Health: ' + (d.health || 'none') + ') · Restarts: ' + (d.restartCount ?? 0);

      const st = d.stats || {};
      const kpis = el('div', 'grid grid-cols-2 md:grid-cols-5 gap-2.5');
      kpis.append(
        kpiCard('CPU Live', st.CPUPerc || '—', d.nanoCpus ? (d.nanoCpus / 1e9).toFixed(2) + ' vCPU' : 'Sem teto', 'text-clinical-500'),
        kpiCard('RAM Live', st.MemUsage || '—', st.MemPerc || '—', 'text-foreground'),
        kpiCard('Net I/O', st.NetIO || '—', (d.ports || []).join(', ') || 'Sem portas expostas', 'text-foreground'),
        kpiCard('Block I/O', st.BlockIO || '—', (d.mounts || []).length + ' volume(s)/bind(s)', 'text-foreground'),
        kpiCard('PIDs / Threads', st.PIDs || String((d.processes || []).length), 'Em execução agora', 'text-status-success')
      );

      const sections = [kpis];

      if (d.dbInfo) {
        const dbBox = el('div', 'rounded-xl bg-muted/25 border border-border/80 p-3 space-y-2');
        dbBox.append(el('h4', 'text-xs font-bold text-foreground', 'PostgreSQL · Processamentos Ativos (pg_stat_activity · DB: ' + d.dbInfo.database + ')'));
        const acts = d.dbInfo.activities || [];
        dbBox.append(acts.length
          ? simpleTable(['PID', 'Usuário / DB', 'Estado', 'Duração', 'Query'], acts.map((a) => [
              el('span', 'font-mono', a.pid),
              el('span', 'font-mono', a.user + '@' + a.db),
              el('span', 'font-mono font-bold ' + (a.state === 'active' ? 'text-emerald-400' : 'text-amber-400'), a.state || '—'),
              el('span', 'font-mono', (a.durationSec || '0') + 's'),
              el('span', 'font-mono text-[10px] break-all', a.query || '—')
            ]))
          : el('p', 'text-muted-foreground', 'Nenhuma query ativa ou conexão aberta no momento.'));

        dbBox.append(el('h4', 'text-xs font-bold text-foreground pt-2', 'Tabelas Mais Acessadas (pg_stat_user_tables)'));
        const tbls = d.dbInfo.tables || [];
        dbBox.append(tbls.length
          ? simpleTable(['Tabela', 'Linhas Vivas', 'Leituras (Scans)', 'Escritas (Ins/Upd/Del)', 'Tamanho'], tbls.map((tb) => [
              el('span', 'font-mono font-semibold text-foreground', tb.table),
              el('span', 'font-mono', tb.liveRows),
              el('span', 'font-mono text-clinical-500', tb.scans),
              el('span', 'font-mono text-amber-400', tb.writes),
              el('span', 'font-mono', tb.size)
            ]))
          : el('p', 'text-muted-foreground', 'Sem estatísticas de tabelas disponíveis.'));
        sections.push(dbBox);
      }

      if (d.redisInfo) {
        const r = d.redisInfo;
        const rBox = el('div', 'rounded-xl bg-muted/25 border border-border/80 p-3 space-y-1.5');
        rBox.append(
          el('h4', 'text-xs font-bold text-foreground', 'Redis ' + r.version + ' · Telemetria ao Vivo'),
          el('p', 'font-mono text-[11px] text-foreground', 'Clientes: ' + r.connectedClients + ' · Memória: ' + r.usedMemoryHuman + ' · Ops/s: ' + r.opsPerSec + ' · Hits/Misses: ' + r.hits + '/' + r.misses),
          el('p', 'font-mono text-[10px] text-muted-foreground', 'Keyspace db0: ' + r.db0)
        );
        sections.push(rBox);
      }

      const procBox = el('div', 'rounded-xl bg-muted/25 border border-border/80 p-3 space-y-2');
      procBox.append(el('h4', 'text-xs font-bold text-foreground', 'Processos em Execução no Container (' + (d.processes || []).length + ')'));
      procBox.append((d.processes || []).length
        ? simpleTable(['PID', 'User', 'CPU%', 'MEM%', 'Comando'], (d.processes || []).map((p) => [
            el('span', 'font-mono', p.pid),
            el('span', 'font-mono', p.user),
            el('span', 'font-mono', p.cpu),
            el('span', 'font-mono', p.mem),
            el('span', 'font-mono text-[10px] break-all', p.command + ' ' + p.args)
          ]))
        : el('p', 'text-muted-foreground', '—'));
      sections.push(procBox);

      const logBox = el('div', 'rounded-xl bg-muted/25 border border-border/80 p-3 space-y-1.5');
      logBox.append(el('h4', 'text-xs font-bold text-foreground', 'Stream de Logs Recentes (últimas 35 linhas)'));
      const logPre = el('pre', 'font-mono text-[10px] text-foreground/90 bg-background/80 p-2.5 rounded-lg border border-border max-h-56 overflow-y-auto whitespace-pre-wrap break-all', (d.recentLogs || []).join('\\n') || 'Sem logs recentes.');
      logBox.append(logPre);
      sections.push(logBox);

      body.replaceChildren(...sections);
    }

    async function loadContainerInspector(name) {
      if (!name) return;
      try {
        const res = await getJson('/api/v1/ops/container-inspect?name=' + encodeURIComponent(name));
        if (ciState.name === name) renderContainerInspector(res);
      } catch {
        // ignore
      }
    }

    function openContainerInspector(name) {
      ciState.name = name;
      byId('container-inspect-modal')?.classList.remove('hidden');
      byId('ci-title').textContent = name;
      byId('ci-body').replaceChildren(el('p', 'text-muted-foreground font-mono', 'Inspecionando ' + name + ' em tempo real…'));
      void loadContainerInspector(name);
      if (ciState.timer) clearInterval(ciState.timer);
      ciState.timer = setInterval(() => {
        if (ciState.name && byId('ci-autorefresh')?.checked) {
          void loadContainerInspector(ciState.name);
        }
      }, 3000);
    }
`;
