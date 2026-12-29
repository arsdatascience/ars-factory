export function renderReportModalHtml(systemOptionsHtml: string): string {
  return `
  <!-- Universal Report Builder Modal (PDF, XLSX, CSV) -->
  <div id="report-builder-modal" class="hidden fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
    <div class="glass-card rounded-2xl w-full max-w-2xl border border-clinical-500/40 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
      <div class="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-border bg-card/90">
        <div>
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-file-export text-clinical-500"></i> <span data-en="Generate Custom Report (PDF / XLSX / CSV)">Gerar Relatório Personalizado (PDF / XLSX / CSV)</span></h3>
          <p class="text-[11px] text-muted-foreground mt-0.5" data-en="Select which datasets and optional system scope to export.">Escolha os blocos de dados que deseja incluir no relatório e o formato de saída.</p>
        </div>
        <button id="btn-rep-close" type="button" class="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-muted text-foreground text-xs font-semibold cursor-pointer">Fechar</button>
      </div>
      <div class="p-5 overflow-y-auto space-y-4 text-xs">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <button id="btn-rep-all" type="button" class="px-2.5 py-1 rounded-lg bg-muted hover:bg-muted/80 border border-border text-foreground font-semibold cursor-pointer">Selecionar Todos</button>
            <button id="btn-rep-none" type="button" class="px-2.5 py-1 rounded-lg bg-muted hover:bg-muted/80 border border-border text-foreground font-semibold cursor-pointer">Limpar</button>
          </div>
          <select id="rep-system-filter" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
            <option value="all">Todos os Sistemas</option>
            ${systemOptionsHtml}
          </select>
        </div>

        <div id="rep-datasets-grid" class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label class="flex items-center gap-2 p-2.5 rounded-xl bg-muted/30 border border-border/80 cursor-pointer"><input type="checkbox" class="rep-ds-chk rounded" value="overview_host"> <span><strong>Host &amp; Infra</strong> (CPU, RAM, Swap, NVMe)</span></label>
          <label class="flex items-center gap-2 p-2.5 rounded-xl bg-muted/30 border border-border/80 cursor-pointer"><input type="checkbox" class="rep-ds-chk rounded" value="systems"> <span><strong>Sistemas em Produção</strong> (12 ecossistemas)</span></label>
          <label class="flex items-center gap-2 p-2.5 rounded-xl bg-muted/30 border border-border/80 cursor-pointer"><input type="checkbox" class="rep-ds-chk rounded" value="containers"> <span><strong>Containers Docker</strong> (CPU, RAM, Status)</span></label>
          <label class="flex items-center gap-2 p-2.5 rounded-xl bg-muted/30 border border-border/80 cursor-pointer"><input type="checkbox" class="rep-ds-chk rounded" value="slos"> <span><strong>SLOs &amp; Error Budgets</strong> (P0)</span></label>
          <label class="flex items-center gap-2 p-2.5 rounded-xl bg-muted/30 border border-border/80 cursor-pointer"><input type="checkbox" class="rep-ds-chk rounded" value="incidents"> <span><strong>Incidentes &amp; MTTA/MTTR</strong> (P0)</span></label>
          <label class="flex items-center gap-2 p-2.5 rounded-xl bg-muted/30 border border-border/80 cursor-pointer"><input type="checkbox" class="rep-ds-chk rounded" value="cves"> <span><strong>Vulnerabilidades CVEs</strong> (OSV.dev)</span></label>
          <label class="flex items-center gap-2 p-2.5 rounded-xl bg-muted/30 border border-border/80 cursor-pointer"><input type="checkbox" class="rep-ds-chk rounded" value="cnapp"> <span><strong>Postura CNAPP CIS</strong> (P1)</span></label>
          <label class="flex items-center gap-2 p-2.5 rounded-xl bg-muted/30 border border-border/80 cursor-pointer"><input type="checkbox" class="rep-ds-chk rounded" value="dora"> <span><strong>Scorecard DORA 30d</strong> (P1)</span></label>
          <label class="flex items-center gap-2 p-2.5 rounded-xl bg-muted/30 border border-border/80 cursor-pointer"><input type="checkbox" class="rep-ds-chk rounded" value="synthetics"> <span><strong>Monitores Sintéticos</strong> (P2)</span></label>
          <label class="flex items-center gap-2 p-2.5 rounded-xl bg-muted/30 border border-border/80 cursor-pointer"><input type="checkbox" class="rep-ds-chk rounded" value="git_team"> <span><strong>Git &amp; Versões da Equipe</strong></span></label>
          <label class="flex items-center gap-2 p-2.5 rounded-xl bg-muted/30 border border-border/80 cursor-pointer"><input type="checkbox" class="rep-ds-chk rounded" value="anomalies"> <span><strong>Anomalias &amp; Auto-Triagem</strong></span></label>
          <label class="flex items-center gap-2 p-2.5 rounded-xl bg-muted/30 border border-border/80 cursor-pointer"><input type="checkbox" class="rep-ds-chk rounded" value="backups"> <span><strong>Backups Restic R2</strong></span></label>
        </div>

        <div class="pt-3 border-t border-border flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2">
            <span class="font-semibold text-foreground">Formato:</span>
            <select id="rep-format" class="px-3 py-1.5 rounded-xl bg-background border border-border text-foreground font-bold">
              <option value="pdf">PDF (.pdf)</option>
              <option value="xlsx">Excel (.xlsx)</option>
              <option value="csv">CSV (.csv)</option>
            </select>
          </div>
          <div class="flex items-center gap-2">
            <span id="rep-status" class="font-mono text-[11px] text-muted-foreground"></span>
            <button id="btn-rep-download" type="button" class="px-4 py-2 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white font-bold cursor-pointer inline-flex items-center gap-1.5"><i class="fa-solid fa-download"></i> <span>Baixar Relatório</span></button>
          </div>
        </div>
      </div>
    </div>
  </div>`;
}

export const REPORT_MODAL_CLIENT_SCRIPT = `
    function defaultReportDatasetsForTab(tab) {
      const map = {
        overview: ['overview_host', 'systems', 'slos', 'anomalies'],
        'governance-360': ['overview_host', 'systems', 'containers'],
        'team-ops': ['git_team'],
        security: ['cves', 'cnapp', 'anomalies'],
        'slo-incidents': ['slos', 'incidents'],
        'p1-intel': ['dora', 'cnapp', 'incidents'],
        'p2-synthetics': ['synthetics'],
        containers: ['containers'],
        backups: ['backups'],
        incidents: ['anomalies', 'incidents'],
        system: ['systems', 'containers', 'slos', 'cves']
      };
      return map[tab] || ['overview_host', 'systems', 'slos'];
    }

    function openReportModal() {
      const modal = byId('report-builder-modal');
      if (!modal) return;
      const defaults = new Set(defaultReportDatasetsForTab(currentTab));
      document.querySelectorAll('.rep-ds-chk').forEach((chk) => {
        chk.checked = defaults.has(chk.value);
      });
      const sysSel = byId('rep-system-filter');
      if (sysSel) sysSel.value = (currentTab === 'system' && currentSystemSlug) ? currentSystemSlug : 'all';
      if (byId('rep-status')) byId('rep-status').textContent = '';
      modal.classList.remove('hidden');
    }

    async function downloadCustomReport() {
      const datasets = Array.from(document.querySelectorAll('.rep-ds-chk:checked')).map((c) => c.value);
      const statusEl = byId('rep-status');
      const btn = byId('btn-rep-download');
      if (!datasets.length) {
        if (statusEl) statusEl.textContent = 'Selecione ao menos 1 bloco.';
        return;
      }
      const format = byId('rep-format')?.value || 'pdf';
      const systemSlug = byId('rep-system-filter')?.value || 'all';
      if (btn) btn.disabled = true;
      if (statusEl) statusEl.textContent = 'Gerando ' + format.toUpperCase() + '…';
      try {
        const resp = await fetch('/api/v1/reports/export', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ format, datasets, systemSlug })
        });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'ars-factory-relatorio-' + new Date().toISOString().slice(0, 10) + '.' + format;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        if (statusEl) statusEl.textContent = 'Concluído!';
      } catch (err) {
        if (statusEl) statusEl.textContent = 'Erro: ' + (err?.message || 'falha');
      } finally {
        if (btn) btn.disabled = false;
      }
    }
`;
