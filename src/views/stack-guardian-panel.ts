export function renderStackGuardianSectionHtml(): string {
  return `
      <!-- Per-System Stack Versions & Cross-Monitored Safe Release Guardian -->
      <div class="glass-card rounded-2xl p-4 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-layer-group text-clinical-500"></i> <span data-en="Stack Version Inventory & Cross-Monitored Updates">Inventário de Versões da Estrutura &amp; Atualização Cruzada Segura</span></h3>
            <p id="sys-stack-meta" class="text-[11px] font-mono text-muted-foreground mt-0.5">—</p>
          </div>
          <button id="btn-sys-stack-refresh" type="button" class="px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-foreground text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"><i class="fa-solid fa-rotate"></i> <span data-en="Refresh Versions">Atualizar Versões</span></button>
        </div>
        <div id="sys-stack-table" class="overflow-x-auto max-h-72 overflow-y-auto"></div>

        <div class="pt-3 border-t border-border/80 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h4 class="text-xs font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-shield-halved text-emerald-500"></i> <span data-en="Safe Release & Cross-System Impact Guard">Guardião de Atualização Segura (Monitoramento Cruzado)</span></h4>
            <p id="sys-release-impact" class="text-[11px] font-mono text-muted-foreground"></p>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs bg-muted/25 p-2.5 rounded-xl border border-border/70">
            <input id="sys-rel-comp" type="text" placeholder="Componente (ex: api-gateway)" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono">
            <input id="sys-rel-from" type="text" placeholder="Versão atual (ex: 1.4.2)" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono">
            <input id="sys-rel-to" type="text" placeholder="Nova versão (ex: 1.5.0)" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono">
            <select id="sys-rel-type" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono">
              <option value="deploy">deploy</option>
              <option value="patch">patch</option>
              <option value="minor">minor</option>
              <option value="major">major</option>
              <option value="config">config</option>
            </select>
            <button id="btn-sys-rel-preflight" type="button" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-bold cursor-pointer">1. Analisar Pré-Voo</button>
          </div>
          <div id="sys-releases-list" class="space-y-2 max-h-72 overflow-y-auto"></div>
        </div>
      </div>`;
}

export const STACK_GUARDIAN_CLIENT_SCRIPT = `
    function renderStackGuardian(slug, data) {
      if (!hasDomLists || !data) return;
      const containers = data.containers || [];
      const releases = data.releases || [];
      const impacted = data.impactedSystems || [];

      const meta = byId('sys-stack-meta');
      if (meta) {
        meta.textContent = containers.length + ' containers inspecionados · ' + (data.cvePackages ?? 0) + ' pacotes com CVE · Captura: ' + (data.capturedAt ? new Date(data.capturedAt).toLocaleString(localeCode()) : '—');
      }
      const impEl = byId('sys-release-impact');
      if (impEl) {
        impEl.textContent = impacted.length ? ('Sistemas conectados (monitoramento cruzado): ' + impacted.join(', ')) : 'Sem dependências cruzadas mapeadas';
      }

      if (!containers.length) {
        byId('sys-stack-table').replaceChildren(el('p', 'text-xs text-muted-foreground', t('Nenhum container ativo encontrado para este sistema.', 'No active containers found for this system.')));
      } else {
        const tbl = el('table', 'w-full text-left border-collapse text-[11px]');
        const thead = el('thead', 'sticky top-0 bg-card border-b border-border text-muted-foreground uppercase text-[10px]');
        const hr = el('tr', '');
        for (const h of ['Container', t('Imagem & Tag', 'Image & Tag'), 'Commit / Digest', 'SO Base', 'Runtimes']) hr.append(el('th', 'py-1.5 px-2 font-semibold', h));
        thead.append(hr);
        const tbody = el('tbody', 'divide-y divide-border/60');
        for (const c of containers) {
          const tr = el('tr', 'hover:bg-muted/35');
          const rts = (c.runtimes || []).map((r) => r.name + ' ' + r.version).join(', ') || '—';
          tr.append(
            el('td', 'py-1.5 px-2 font-mono font-semibold text-foreground', c.containerName),
            el('td', 'py-1.5 px-2 font-mono text-foreground', c.image),
            el('td', 'py-1.5 px-2 font-mono text-muted-foreground', (c.commitSha ? c.commitSha.slice(0, 10) : '—') + ' · ' + (c.digest || '').slice(0, 16)),
            el('td', 'py-1.5 px-2 font-mono text-muted-foreground', c.osBase || '—'),
            el('td', 'py-1.5 px-2 font-mono text-clinical-500', rts)
          );
          tbody.append(tr);
        }
        tbl.append(thead, tbody);
        byId('sys-stack-table').replaceChildren(tbl);
      }

      byId('sys-releases-list').replaceChildren(...(releases.length
        ? releases.map((rel) => {
            const card = el('div', 'p-2.5 rounded-xl bg-muted/30 border border-border/80 flex flex-wrap items-center justify-between gap-2 text-xs');
            const left = el('div', 'min-w-0 flex-1 space-y-0.5');
            const stCls = rel.status === 'approved' ? 'text-status-success' : rel.status === 'conflict_detected' ? 'text-rose-500' : rel.status === 'rolled_back' ? 'text-amber-500' : 'text-clinical-500';
            left.append(
              el('p', 'font-mono font-bold text-foreground', rel.releaseKey + ' · ' + rel.targetComponent + ' (' + (rel.fromVersion || '?') + ' → ' + rel.toVersion + ') [' + rel.changeType.toUpperCase() + ']'),
              el('p', 'text-[10px] font-mono ' + stCls, 'Status: ' + rel.status.toUpperCase() + (rel.conflictReason ? ' · ' + rel.conflictReason : ''))
            );
            const btns = el('div', 'flex gap-1.5 shrink-0');
            if (rel.status === 'preflight' || rel.status === 'watching') {
              btns.append(actionButton('2. Monitoramento Cruzado', 'px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold', async () => {
                await postJson('/api/v1/releases/' + rel.id + '/cross-watch', {});
                await loadStackGuardian(slug);
              }));
            }
            if (rel.status === 'conflict_detected' || rel.status === 'watching') {
              btns.append(actionButton('3. Rollback', 'px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold', async () => {
                await postJson('/api/v1/releases/' + rel.id + '/rollback', {});
                await loadStackGuardian(slug);
              }));
            }
            card.append(left, btns);
            return card;
          })
        : [el('p', 'text-xs text-muted-foreground', t('Nenhuma atualização registrada ainda para este sistema.', 'No release guards recorded yet for this system.'))]));
    }

    async function loadStackGuardian(slug) {
      if (!hasDomLists || !slug) return;
      try {
        const res = await getJson('/api/v1/systems/' + encodeURIComponent(slug) + '/stack-guardian');
        renderStackGuardian(slug, res);
      } catch {
        // ignore
      }
    }
`;
