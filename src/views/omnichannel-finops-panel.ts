export function renderOmniFinopsSectionHtml(): string {
  return `
    <!-- ================= TAB: OMNICHANNEL & FINOPS 360 ================= -->
    <section id="tab-omni-finops" class="tab-panel hidden space-y-5">
      <div class="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-tower-broadcast text-clinical-500"></i> <span data-en="Omnichannel Alert Router & FinOps 360°">Roteador Omnichannel de Alertas &amp; FinOps 360°</span></h2>
          <p class="text-xs text-muted-foreground mt-0.5" data-en="Multi-channel alert routing (Telegram/WhatsApp/Slack/Discord/Webhook), HMAC bidirectional actions, scheduled reports, and FinOps cost allocation (incl. R2).">Roteamento multi-canal com guarda SSRF, ação bidirecional HMAC, relatórios agendados e rateio FinOps (vCPU + RAM + NVMe + R2).</p>
        </div>
        <div class="flex items-center gap-2">
          <button id="btn-omni-test" type="button" class="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"><i class="fa-solid fa-paper-plane"></i> <span data-en="Test Dispatch (Dry-Run)">Testar Roteamento</span></button>
          <button id="btn-omni-reload" type="button" class="px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"><i class="fa-solid fa-rotate"></i> <span data-en="Refresh">Atualizar</span></button>
        </div>
      </div>

      <div id="omni-finops-kpis" class="grid grid-cols-2 md:grid-cols-5 gap-3.5"></div>

      <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <!-- Omnichannel Channels, Rules & Scheduled Reports -->
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-bell text-amber-500"></i> <span data-en="Omnichannel Channels & Routing">Canais Omnichannel &amp; Regras</span></h3>
          <div class="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs bg-muted/25 p-2.5 rounded-xl border border-border/70">
            <input id="omni-ch-name" type="text" placeholder="Nome (ex: Telegram On-Call)" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
            <select id="omni-ch-type" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
              <option value="telegram">Telegram</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="slack">Slack</option>
              <option value="discord">Discord</option>
              <option value="webhook">Webhook</option>
              <option value="email">E-mail</option>
            </select>
            <input id="omni-ch-url" type="text" placeholder="https://... ou chat_id (-100...)" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono">
            <button id="btn-omni-add-ch" type="button" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer">+ Canal</button>
          </div>
          <div id="omni-channels-list" class="space-y-1.5 max-h-44 overflow-y-auto text-xs"></div>

          <h4 class="text-xs font-bold text-muted-foreground uppercase pt-2 border-t border-border/70">Relatórios Agendados (Envio Automático)</h4>
          <div class="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs bg-muted/25 p-2.5 rounded-xl border border-border/70">
            <input id="omni-rep-name" type="text" placeholder="Nome (ex: Resumo CEO)" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
            <select id="omni-rep-fmt" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
              <option value="pdf">PDF</option>
              <option value="xlsx">XLSX</option>
              <option value="csv">CSV</option>
            </select>
            <select id="omni-rep-cad" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground">
              <option value="daily">Diário</option>
              <option value="weekly">Semanal</option>
            </select>
            <button id="btn-omni-add-rep" type="button" class="px-3 py-1.5 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white font-bold cursor-pointer">+ Agendar</button>
          </div>
          <div id="omni-reports-list" class="space-y-1.5 max-h-36 overflow-y-auto text-xs"></div>

          <h4 class="text-xs font-bold text-muted-foreground uppercase pt-2 border-t border-border/70">Últimas Entregas &amp; Ações Bidirecionais</h4>
          <div id="omni-deliveries-list" class="space-y-1.5 max-h-44 overflow-y-auto text-xs"></div>
        </div>

        <!-- FinOps 360° Cost Allocation & Budget Editor -->
        <div class="glass-card rounded-2xl p-4 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2"><i class="fa-solid fa-coins text-emerald-500"></i> <span data-en="FinOps 360° · Monthly Projected Cost by System">FinOps 360° · Custo Mensal Projetado por Sistema</span></h3>
            <span id="finops-model-badge" class="text-[10px] font-mono text-muted-foreground">BRL · incl. R2</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs bg-muted/25 p-2.5 rounded-xl border border-border/70">
            <input id="finops-b-sys" type="text" placeholder="system slug (ex: tempo-agro)" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono">
            <input id="finops-b-val" type="number" step="10" min="0" placeholder="Novo teto mensal (BRL)" class="px-2.5 py-1.5 rounded-lg bg-background border border-border text-foreground font-mono">
            <button id="btn-finops-save-budget" type="button" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer">Atualizar Orçamento</button>
          </div>
          <div id="finops-systems-table" class="overflow-x-auto max-h-[26rem] overflow-y-auto"></div>
        </div>
      </div>
    </section>`;
}

export const OMNI_FINOPS_CLIENT_SCRIPT = `
    function renderOmniFinops(data) {
      if (!hasDomLists || !data) return;
      const omni = data.omnichannel || {};
      const fin = data.finops || {};
      const channels = omni.channels || [];
      const rules = omni.rules || [];
      const deliveries = omni.deliveries || [];
      const schedReps = omni.scheduledReports || [];
      const sysCosts = fin.bySystem || [];
      const cur = fin.currency || 'BRL';

      byId('omni-finops-kpis').replaceChildren(
        kpiCard(t('Custo Mensal Projetado', 'Monthly Projected Cost'), cur + ' ' + Number(fin.totalMonthlyProjected || 0).toFixed(2), t('Orçamento: ', 'Budget: ') + cur + ' ' + Number(fin.totalMonthlyBudget || 0).toFixed(2), (fin.totalMonthlyProjected || 0) > (fin.totalMonthlyBudget || 1) ? 'text-rose-500' : 'text-status-success'),
        kpiCard(t('Sistemas Acima do Teto', 'Over-Budget Systems'), sysCosts.filter((s) => s.overBudget).length, sysCosts.length + ' sistemas rateados', sysCosts.some((s) => s.overBudget) ? 'text-amber-500' : 'text-status-success'),
        kpiCard(t('Canais Omnichannel', 'Omnichannel Channels'), channels.length, rules.length + ' regras ativas', 'text-clinical-500'),
        kpiCard(t('Entregas & Ações', 'Deliveries & Actions'), deliveries.length, t('Histórico recente', 'Recent history'), 'text-foreground'),
        kpiCard(t('Relatórios Agendados', 'Scheduled Reports'), schedReps.length, 'PDF / XLSX / CSV', 'text-clinical-500')
      );

      byId('omni-channels-list').replaceChildren(...(channels.length
        ? channels.map((c) => {
            const box = el('div', 'px-2.5 py-2 rounded-lg bg-muted/35 border border-border/80 flex items-center justify-between gap-2');
            const left = el('div', 'min-w-0 flex-1');
            left.append(el('p', 'font-semibold text-foreground truncate', '[' + c.channelType.toUpperCase() + '] ' + c.name), el('p', 'text-[10px] font-mono text-muted-foreground truncate', c.endpointTarget || '—'));
            const right = el('div', 'flex items-center gap-1.5 shrink-0');
            right.append(
              badge(c.enabled, 'ATIVO', 'INATIVO'),
              actionButton('Remover', 'px-2 py-0.5 rounded bg-rose-600/80 hover:bg-rose-600 text-white text-[10px]', async () => {
                await fetch('/api/v1/omnichannel/channels/' + c.id, { method: 'DELETE' });
                await loadOmniFinops();
              })
            );
            box.append(left, right);
            return box;
          })
        : [el('p', 'text-muted-foreground', t('Nenhum canal cadastrado ainda. Adicione Telegram, WhatsApp, Slack, Discord ou Webhook acima.', 'No channels configured yet.'))]));

      byId('omni-reports-list').replaceChildren(...(schedReps.length
        ? schedReps.map((r) => {
            const box = el('div', 'px-2.5 py-1.5 rounded-lg bg-muted/30 border border-border/70 flex items-center justify-between gap-2');
            const left = el('div', 'min-w-0 flex-1');
            left.append(el('p', 'font-semibold text-foreground truncate', r.name + ' (' + r.format.toUpperCase() + ' · ' + r.cadence + ')'), el('p', 'text-[10px] font-mono text-muted-foreground', 'Último envio: ' + (r.lastSentAt ? new Date(r.lastSentAt).toLocaleString(localeCode()) : 'nunca')));
            const right = el('div', 'flex items-center gap-1.5 shrink-0');
            right.append(
              actionButton('Enviar', 'px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px]', async () => {
                await postJson('/api/v1/omnichannel/scheduled-reports/' + r.id + '/send', {});
                await loadOmniFinops();
              }),
              actionButton('X', 'px-2 py-0.5 rounded bg-rose-600/80 hover:bg-rose-600 text-white text-[10px]', async () => {
                await fetch('/api/v1/omnichannel/scheduled-reports/' + r.id, { method: 'DELETE' });
                await loadOmniFinops();
              })
            );
            box.append(left, right);
            return box;
          })
        : [el('p', 'text-muted-foreground', 'Nenhum relatório agendado.')]));

      byId('omni-deliveries-list').replaceChildren(...(deliveries.length
        ? deliveries.map((d) => {
            const box = el('div', 'px-2.5 py-1.5 rounded-lg bg-muted/30 border border-border/70 flex items-center justify-between gap-2');
            const left = el('div', 'min-w-0 flex-1');
            left.append(el('p', 'font-semibold text-foreground truncate', d.title), el('p', 'text-[10px] font-mono text-muted-foreground truncate', d.channelName + ' · ' + d.responseDetail));
            box.append(left, el('span', 'text-[10px] font-mono font-bold uppercase ' + (d.status === 'failed' ? 'text-rose-400' : 'text-status-success'), d.status));
            return box;
          })
        : [el('p', 'text-muted-foreground', '—')]));

      if (byId('finops-model-badge')) byId('finops-model-badge').textContent = cur + ' · vCPU/h + RAM/h + NVMe + R2';

      byId('finops-systems-table').replaceChildren(simpleTable(
        [t('Sistema', 'System'), 'vCPU / RAM / Disco / LLM', t('Custo Proj.', 'Proj. Cost'), t('Orçamento', 'Budget'), '% Uso'],
        sysCosts.map((s) => {
          const pctCls = s.overBudget ? 'text-rose-400 font-bold' : s.budgetUtilizationPct >= 85 ? 'text-amber-400 font-bold' : 'text-status-success';
          return [
            el('span', 'font-mono font-semibold text-foreground', s.systemSlug),
            el('span', 'font-mono text-[10px] text-muted-foreground', s.vcpusUsed + 'c · ' + s.ramGb + 'G · ' + s.diskGb + 'G · LLM ' + cur + ' ' + Number(s.llmCost || 0).toFixed(2)),
            el('span', 'font-mono font-bold text-foreground', cur + ' ' + s.monthlyProjectedCost.toFixed(2)),
            el('span', 'font-mono text-muted-foreground', cur + ' ' + s.monthlyBudget.toFixed(2)),
            el('span', 'font-mono ' + pctCls, s.budgetUtilizationPct + '%')
          ];
        })
      ));
    }

    async function loadOmniFinops() {
      if (!hasDomLists) return;
      try {
        const res = await getJson('/api/v1/omnichannel-finops/overview');
        renderOmniFinops(res);
      } catch {
        // ignore
      }
    }
`;
