/**
 * Client-side Systemic Governance, Loki Logs, System Detail, SPA Router, Workspace Preferences, and DOM Event Listeners.
 */
export const CLIENT_ROUTER_EVENTS_SCRIPT = `
    async function loadUsersRbac() {
      if (!hasDomLists) return;
      try {
        const res = await getJson('/api/v1/ops/users');
        if (!res) return;
        usersState.users = res.users || [];
        usersState.roles = res.roles || [];
        usersState.permissions = res.permissions || [];
        usersState.sessions = res.sessions || [];
        renderUsersRbac();
      } catch {
        // ignore
      }
    }

    async function loadTeamOps() {
      if (!hasDomLists) return;
      try {
        const [tasksRes, radarRes, gitRes] = await Promise.all([
          getJson('/api/v1/ops/team-tasks'),
          getJson('/api/v1/ops/activity-radar').catch(() => null),
          getJson('/api/v1/ops/git-team').catch(() => null)
        ]);
        if (tasksRes) {
          topsState.tasks = tasksRes.items || [];
          topsState.summary = tasksRes.summary || {};
        }
        if (radarRes) topsState.radar = radarRes;
        if (byId('tops-updated-at')) byId('tops-updated-at').textContent = 'Atualizado: ' + new Date().toLocaleTimeString(localeCode());
        renderTeamOpsAll();
        if (gitRes) renderGitTeamView(gitRes);
      } catch {
        // ignore
      }
    }

    const govState = { data: null, editingNet: null };

    function fmtRate(bps) {
      const n = Number(bps || 0);
      if (n < 1024) return n + ' B/s';
      if (n < 1048576) return (n / 1024).toFixed(1) + ' KB/s';
      return (n / 1048576).toFixed(2) + ' MB/s';
    }

    function closeNetEditor() {
      const card = byId('gov-net-editor-card');
      const wh = byId('gov-net-editor-warehouse');
      if (card && wh) wh.appendChild(card);
      govState.editingNet = null;
    }

    function openNetEditor(c) {
      if (!hasDomLists || !c) return;
      const card = byId('gov-net-editor-card');
      const slot = byId('gov-editor-slot');
      if (!card || !slot) return;
      govState.editingNet = c;
      slot.replaceChildren(card);
      byId('gov-net-title').textContent = c.name + ' (' + c.systemSlug + ')';
      byId('gov-net-meta').textContent =
        'RX: ' + fmtRate(c.rxBytesPerSec) + ' · TX: ' + fmtRate(c.txBytesPerSec) +
        ' · Redes: ' + ((c.networks && c.networks.length) ? c.networks.join(', ') : '—') +
        ((c.traefikHosts && c.traefikHosts.length) ? (' · Rotas: ' + c.traefikHosts.join(', ')) : '');
      byId('gov-net-tx-mbps').value = Number(c.txMbps || 0);
    }

    async function runNetAction(payload, label) {
      const out = byId('gov-action-output');
      if (out) {
        out.classList.remove('hidden');
        out.textContent = t('Executando ', 'Executing ') + label + '…';
        try { out.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
      }
      const res = await postJson('/api/v1/ops/network-guard/update', payload);
      if (out) out.textContent = formatActionResult(label, res);
      await loadSystemicGovernance();
      return res;
    }

    function filteredGovernanceContainers(list) {
      const q = (byId('gov-filter')?.value || '').trim().toLowerCase();
      const sys = byId('gov-sys-filter')?.value || 'all';
      const mode = byId('gov-mode-filter')?.value || 'all';
      return (list || []).filter((c) => {
        if (sys !== 'all' && c.systemSlug !== sys) return false;
        if (mode === 'cpu-high' && (c.currentCpuPercent || 0) < 50) return false;
        if (mode === 'cpu-unlim' && (c.cpuLimitCpus > 0 || c.transient)) return false;
        if (mode === 'mem-high' && (c.usagePercentOfLimit || 0) < 70) return false;
        if (mode === 'mem-unlim' && (c.memoryLimitBytes > 0 || c.transient)) return false;
        if (mode === 'throttled' && !((c.throttledPercent || 0) >= 5 || c.oomEvents > 0 || c.oomKilled || (c.maxThrottles || 0) > 0)) return false;
        if (mode === 'net-active' && ((c.rxBytesPerSec || 0) + (c.txBytesPerSec || 0)) < 10240) return false;
        if (mode === 'net-capped' && !(c.txMbps > 0)) return false;
        if (q) {
          const hay = [c.name, c.systemSlug, c.role, c.environment, (c.networks || []).join(' '), (c.traefikHosts || []).join(' ')].join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }

    function renderGovernanceContainers(containers) {
      const host = byId('gov-containers-table');
      if (!host) return;
      const filtered = filteredGovernanceContainers(containers);
      if (byId('gov-count-label')) byId('gov-count-label').textContent = filtered.length + ' / ' + (containers || []).length + ' containers';

      const rows = filtered.map((c) => {
        const nameCol = el('div', 'space-y-0.5 cursor-pointer group');
        const nameTitle = el('div', 'font-mono text-foreground group-hover:text-clinical-500 font-semibold text-[11px] break-all underline-offset-2 group-hover:underline', c.name);
        nameCol.append(nameTitle);
        nameCol.append(el('div', 'text-[10px] text-muted-foreground', c.systemSlug + ' · ' + c.role + ' · ' + c.environment));
        nameCol.addEventListener('click', () => openContainerInspector(c.name));

        const cpuUnlim = !c.cpuLimitCpus || c.cpuLimitCpus === 0;
        const cpuCell = el('div', 'space-y-0.5 font-mono text-[11px]');
        cpuCell.append(el('div', (c.currentCpuPercent || 0) >= 100 ? 'text-status-warning font-bold' : 'text-foreground', (c.currentCpuPercent ?? 0) + '% · ' + (cpuUnlim ? 'Sem teto' : (c.cpuLimitCpus + ' vCPU'))));
        cpuCell.append(el('div', 'text-[10px] ' + ((c.throttledPercent || 0) >= 5 ? 'text-status-warning' : 'text-muted-foreground'), 'S:' + (c.cpuShares || 1024) + ' · Thr:' + (c.throttledPercent ?? 0) + '%'));

        const memUnlim = !c.memoryLimitBytes || c.memoryLimitBytes === 0;
        const memCell = el('div', 'space-y-0.5 font-mono text-[11px]');
        memCell.append(el('div', 'text-foreground', fmtBytes(c.currentBytes) + ' / ' + (memUnlim ? 'Sem teto' : fmtBytes(c.memoryLimitBytes))));
        memCell.append(el('div', 'text-[10px] ' + ((c.swapUsedBytes || 0) > 1048576 ? 'text-status-warning' : 'text-muted-foreground'), 'Pico:' + fmtBytes(c.peakBytes) + ' · Sw:' + fmtBytes(c.swapUsedBytes)));

        const netCell = el('div', 'space-y-0.5 font-mono text-[11px]');
        netCell.append(el('div', 'text-foreground', '↓ ' + fmtRate(c.rxBytesPerSec) + ' · ↑ ' + fmtRate(c.txBytesPerSec)));
        const qosTxt = c.txMbps > 0 ? ('QoS: ' + c.txMbps + ' Mbps') : 'QoS: Ilimitado';
        netCell.append(el('div', 'text-[10px] ' + (c.txMbps > 0 ? 'text-clinical-600 dark:text-clinical-500 font-semibold' : 'text-muted-foreground'), qosTxt + ((c.dropPerSec || 0) > 0 ? (' · drops:' + c.dropPerSec + '/s') : '')));

        const topoCell = el('div', 'space-y-0.5 text-[10px] max-w-[200px]');
        topoCell.append(el('div', 'font-mono text-foreground truncate', (c.networks && c.networks.length) ? c.networks.join(', ') : '—'));
        if (c.traefikHosts && c.traefikHosts.length) {
          topoCell.append(el('div', 'font-mono text-clinical-600 dark:text-clinical-500 truncate', c.traefikHosts.join(', ')));
        } else if (c.publishedPorts && c.publishedPorts.length) {
          topoCell.append(el('div', 'font-mono text-status-warning truncate', c.publishedPorts.join(', ')));
        }

        const acts = el('div', 'flex flex-wrap gap-1');
        acts.append(
          actionButton(t('Inspecionar', 'Inspect'), 'px-2 py-0.5 rounded bg-muted hover:bg-muted/80 border border-border text-foreground text-[10px] font-semibold cursor-pointer', () => {
            openContainerInspector(c.name);
          })
        );
        if (!c.transient) {
          acts.append(
            actionButton('CPU', 'px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] font-semibold cursor-pointer', () => {
              openCpuEditor(c, 'gov-editor-slot', 'gov-action-output');
            }),
            actionButton('RAM', 'px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold cursor-pointer', () => {
              openMemoryEditor(c, 'gov-editor-slot', 'gov-action-output');
            }),
            actionButton('Rede', 'px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-semibold cursor-pointer', () => {
              openNetEditor(c);
            })
          );
        }
        return [nameCol, cpuCell, memCell, netCell, topoCell, acts];
      });

      host.replaceChildren(simpleTable(
        ['Container / Sistema', 'CPU / Shares / Throttle', 'RAM / Teto / Swap', 'Rede RX · TX / QoS', 'Redes & Rotas', t('Ajustar', 'Tune')],
        rows
      ));
    }

    function renderGovernancePanel(d) {
      if (!hasDomLists || !d) return;
      const mh = d.memHost || {};
      const mb = d.memBudget || {};
      const ch = d.cpuHost || {};
      const containers = d.containers || [];
      const hostVcpus = ch.logicalVcpus || 80;
      const totalCpuPct = containers.reduce((a, b) => a + (b.currentCpuPercent || 0), 0);
      const totalRx = containers.reduce((a, b) => a + (b.rxBytesPerSec || 0), 0);
      const totalTx = containers.reduce((a, b) => a + (b.txBytesPerSec || 0), 0);
      const netCapped = containers.filter((c) => (c.txMbps || 0) > 0).length;
      const cpuCapped = containers.filter((c) => (c.cpuLimitCpus || 0) > 0).length;
      const throttledCnt = containers.filter((c) => (c.throttledPercent || 0) >= 5).length;

      if (byId('gov-updated-at') && d.generatedAt) {
        byId('gov-updated-at').textContent = t('Atualizado: ', 'Updated: ') + new Date(d.generatedAt).toLocaleTimeString(localeCode());
      }

      byId('gov-status-badges')?.replaceChildren(
        badge(true, containers.length + ' containers', ''),
        badge(mb.unlimitedContainers === 0, 'RAM: 100% capped', 'RAM s/ teto: ' + (mb.unlimitedContainers ?? 0)),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border text-foreground', 'CPU capped: ' + cpuCapped + ' · Net QoS: ' + netCapped)
      );

      byId('gov-kpis')?.replaceChildren(
        kpiCard(t('CPU Total Containers', 'Total Container CPU'), totalCpuPct.toFixed(1) + '%', (totalCpuPct / 100).toFixed(2) + ' / ' + hostVcpus + ' vCPU', totalCpuPct > hostVcpus * 70 ? 'text-status-warning' : 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('RAM Host Disponível', 'Available Host RAM'), fmtBytes(mh.availableBytes), fmtBytes(mh.usedBytes) + ' / ' + fmtBytes(mh.totalBytes) + ' (' + (mh.usedPercent ?? 0) + '%)', 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Swap Host', 'Host Swap'), fmtBytes(mh.swapUsedBytes), t('Total: ', 'Total: ') + fmtBytes(mh.swapTotalBytes) + ' (' + (mh.swapPercent ?? 0) + '%)', (mh.swapUsedBytes || 0) > 4294967296 ? 'text-status-warning' : 'text-status-success'),
        kpiCard(t('Tráfego Rede Live', 'Live Network I/O'), '↓' + fmtRate(totalRx), '↑ ' + fmtRate(totalTx) + ' · QoS: ' + netCapped, 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Governança Tetos', 'Capped Resources'), 'RAM ' + (mb.limitedContainers ?? 0) + '/' + (mb.totalContainers ?? 0), 'CPU ' + cpuCapped + ' · Net QoS ' + netCapped, 'text-status-success'),
        kpiCard(t('OOM & CPU Throttle', 'OOM & CPU Throttle'), 'OOM:' + (mb.oomEventsTotal ?? 0) + ' · Thr:' + throttledCnt, t('Containers sob pressão', 'Containers under pressure'), ((mb.oomEventsTotal ?? 0) > 0 || throttledCnt > 0) ? 'text-status-warning' : 'text-status-success')
      );

      byId('gov-systems-table')?.replaceChildren(simpleTable(
        [t('Ecossistema', 'Ecosystem'), 'CPU % / Teto', 'RAM Atual / Teto', 'Swap', 'Rede RX / TX', t('Ação', 'Action')],
        (d.bySystem || []).map((s) => {
          const btn = actionButton(t('Filtrar', 'Filter'), 'whitespace-nowrap px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] cursor-pointer', () => {
            if (byId('gov-sys-filter')) byId('gov-sys-filter').value = s.systemSlug;
            renderGovernanceContainers(containers);
          });
          const openBtn = actionButton(t('Página →', 'Page →'), 'whitespace-nowrap px-2 py-0.5 rounded bg-muted hover:bg-muted/80 border border-border text-foreground text-[10px] cursor-pointer', () => {
            openSystem(s.systemSlug, true);
          });
          const wrap = el('div', 'flex items-center gap-1 whitespace-nowrap');
          wrap.append(btn, openBtn);
          return [
            s.systemSlug,
            Number(s.currentCpuPercent || 0).toFixed(1) + '% / ' + Number(s.sumLimitCpus || 0).toFixed(1) + ' vCPU',
            fmtBytes(s.currentBytes) + ' / ' + fmtBytes(s.limitBytes),
            fmtBytes(s.swapUsedBytes),
            '↓' + fmtRate(s.rxBytesPerSec) + ' · ↑' + fmtRate(s.txBytesPerSec),
            wrap
          ];
        })
      ));

      renderGovernanceContainers(containers);
    }

    async function loadSystemicGovernance(force) {
      if (!hasDomLists) return;
      const tbl = byId('gov-containers-table');
      try {
        const res = await getJson('/api/v1/ops/systemic-governance' + (force ? '?refresh=1' : ''));
        if (!res || !res.available) {
          if (tbl) tbl.textContent = t('Telemetria temporariamente indisponível. Clique em Atualizar Tempo Real.', 'Telemetry temporarily unavailable. Click Refresh Live.');
          return;
        }
        govState.data = res;
        renderGovernancePanel(res);
      } catch (err) {
        if (tbl && !govState.data) {
          tbl.textContent = t('Falha ao carregar telemetria: ', 'Failed to load telemetry: ') + (err?.message || 'timeout');
        }
      }
    }

    async function loadCpuGuard(systemSlug) {
      if (!hasDomLists) return;
      try {
        const qs = systemSlug ? ('?system=' + encodeURIComponent(systemSlug)) : '';
        const res = await getJson('/api/v1/ops/cpu-guard' + qs);
        if (!res || !res.available) return;
        if (systemSlug) {
          cgState.system = res;
          renderSystemCpuPanel(res);
        } else {
          cgState.global = res;
          renderGlobalCpuPanel(res);
        }
      } catch {
        // ignore
      }
    }

    async function loadMemoryGuard(systemSlug) {
      if (!hasDomLists) return;
      try {
        const qs = systemSlug ? ('?system=' + encodeURIComponent(systemSlug)) : '';
        const res = await getJson('/api/v1/ops/memory-guard' + qs);
        if (!res || !res.available) return;
        if (systemSlug) {
          mgState.system = res;
          renderSystemMemoryPanel(res);
        } else {
          mgState.global = res;
          renderGlobalMemoryPanel(res);
        }
      } catch {
        // ignore
      }
    }

    function renderLogsResult(data) {
      if (!hasDomLists || !data) return;
      const list = byId('logs-list');
      byId('log-selector').textContent = 'LogQL: ' + (data.selector || '—');
      byId('log-count').textContent = (data.entries?.length || 0) + t(' linhas', ' lines');
      if (!data.entries || data.entries.length === 0) {
        list.textContent = t('Nenhuma linha encontrada para os filtros selecionados.', 'No log lines found for selected filters.');
        return;
      }
      const nodes = data.entries.map((entry) => {
        const row = el('div', 'px-2.5 py-1.5 rounded log-row-' + (entry.level === 'error' ? 'error' : entry.level === 'warn' ? 'warn' : 'info'));
        const meta = el('div', 'flex flex-wrap gap-2 text-[10px] text-muted-foreground');
        meta.append(
          el('span', 'text-muted-foreground', entry.ts.replace('T', ' ').slice(0, 19)),
          el('span', 'text-clinical-600 dark:text-clinical-500', '[' + entry.job + ']'),
          el('span', 'text-clinical-600 dark:text-clinical-500', entry.container),
          entry.project ? el('span', 'text-muted-foreground', entry.project) : el('span', '', '')
        );
        const msg = el('div', 'text-foreground break-all whitespace-pre-wrap mt-0.5', entry.line);
        row.append(meta, msg);
        return row;
      });
      list.replaceChildren(...nodes);
    }

    async function loadLogs() {
      if (!hasDomLists) return;
      const job = byId('log-job').value;
      const level = byId('log-level').value;
      const since = byId('log-since').value;
      const limit = byId('log-limit').value;
      const q = byId('log-query').value || '';
      const list = byId('logs-list');
      list.textContent = t('Consultando Loki…', 'Querying Loki…');
      try {
        const params = 'job=' + encodeURIComponent(job) + '&level=' + encodeURIComponent(level) +
          '&since=' + encodeURIComponent(since) + '&limit=' + encodeURIComponent(limit) +
          '&q=' + encodeURIComponent(q);
        const data = await getJson('/api/v1/observability/logs?' + params);
        lastLogs = data;
        renderLogsResult(data);
      } catch {
        list.textContent = t('Falha ao consultar o Loki.', 'Failed to query Loki.');
      }
    }

    function renderSystemDetail(d) {
      if (!hasDomLists || !d || !d.system) return;
      const en = getLang() === 'en';
      byId('sys-title').textContent = en ? (d.system.nameEn || d.system.name) : d.system.name;
      byId('sys-desc').textContent = en ? (d.system.descriptionEn || d.system.description) : d.system.description;
      const gBtn = byId('sys-grafana-btn');
      if (d.system.grafanaUrl) {
        gBtn.href = d.system.grafanaUrl;
        gBtn.classList.remove('hidden');
      } else {
        gBtn.classList.add('hidden');
      }
      const totalBkp = (d.backups?.length || 0) + (d.coolifyBackups?.length || 0);
      const dParts = [];
      if ((d.summary.diskVolumesBytes || 0) > 0) dParts.push('Vols ' + fmtBytes(d.summary.diskVolumesBytes));
      if ((d.summary.diskBindsBytes || 0) > 0) dParts.push('Dirs ' + fmtBytes(d.summary.diskBindsBytes));
      if ((d.summary.diskImagesBytes || 0) > 0) dParts.push('Imgs ' + fmtBytes(d.summary.diskImagesBytes));
      byId('sys-kpis').replaceChildren(
        kpiCard(t('Containers Ativos', 'Active Containers'), d.summary.containersCount, t('Categoria: ', 'Category: ') + d.system.category, 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('RAM Total (Working Set)', fmtBytes(d.summary.totalMemoryBytes), t('Soma cAdvisor ao vivo', 'Live cAdvisor sum'), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('CPU Total', 'Total CPU'), (d.summary.totalCpuPercent ?? 0) + '%', t('Taxa 2m (vCPUs)', '2m rate (vCPUs)'), 'text-status-warning'),
        kpiCard(t('Disco no Servidor', 'Server Disk'), d.summary.diskBytes != null ? fmtBytes(d.summary.diskBytes) : '—', dParts.join(' · ') || 'Docker + Mounts', 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Backups Associados', 'Associated Backups'), totalBkp, 'Restic R2 + Coolify S3', 'text-status-success')
      );
      const allContainers = d.containers || [];
      const envBuckets = [
        { key: 'production', label: 'Production', badgeCls: 'bg-status-success/15 text-status-success border-status-success/30', items: [] },
        { key: 'staging', label: 'Staging', badgeCls: 'bg-status-warning/15 text-status-warning border-status-warning/35', items: [] },
        { key: 'other', label: t('Outros', 'Other'), badgeCls: 'bg-muted text-muted-foreground border-border', items: [] }
      ];
      for (const c of allContainers) {
        const envStr = String(c.environment || '').toLowerCase();
        if (envStr.includes('prod')) envBuckets[0].items.push(c);
        else if (envStr.includes('stag')) envBuckets[1].items.push(c);
        else envBuckets[2].items.push(c);
      }
      const buildContainerRow = (c) => {
        const targetContainer = c.dockerName || c.name;
        const act = el('div', 'flex gap-1.5');
        act.append(
          actionButton('Logs', 'px-2 py-0.5 rounded bg-muted hover:bg-muted/70 text-foreground text-[10px] cursor-pointer', () => {
            runOpsAction({ action: 'container_logs', container: targetContainer, tail: 80 }, 'Logs ' + c.name, 'sys-ops-output');
          }),
          actionButton(t('Reiniciar', 'Restart'), 'px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] cursor-pointer', () => {
            const needsConfirm = /(postgres|timescale|redis|neo4j|db|minio|silo|qdrant|emqx|pgbouncer|prometheus|loki|tempo|grafana|uptime-kuma|zljexo7)/i.test(c.name + ' ' + targetContainer);
            const isStatefulDb = /(postgres|timescale|redis|neo4j|db|minio|silo|qdrant|emqx|pgbouncer)/i.test(c.name + ' ' + targetContainer);
            const promptTxt = isStatefulDb
              ? t('Container stateful/DB: executa CHECKPOINT prévio + SIGTERM gracioso (60s) e bloqueia se houver backup ativo. Confirmar reinício de "', 'Stateful/DB container: runs pre-CHECKPOINT + 60s graceful SIGTERM and blocks if backup is active. Confirm restart of "') + c.name + '"?'
              : t('Confirmar reinício de "', 'Confirm restart of "') + c.name + '"?';
            if (!confirmDangerous(promptTxt)) return;
            runOpsAction({ action: 'container_restart', container: targetContainer, ...(needsConfirm ? { confirm: 'CONFIRMAR' } : {}) }, t('Reiniciar ', 'Restart ') + c.name, 'sys-ops-output');
          })
        );
        return [
          c.name,
          c.environment,
          fmtBytes(c.memoryBytes),
          (c.cpuPercent ?? 0) + '%',
          fmtBytes(c.rxBytesPerSec) + '/s',
          fmtBytes(c.txBytesPerSec) + '/s',
          act
        ];
      };
      const containerSections = [];
      for (const bucket of envBuckets) {
        if (!bucket.items.length) continue;
        bucket.items.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR', { sensitivity: 'base' }));
        const sec = el('div', 'space-y-1.5');
        const hdr = el('div', 'flex items-center gap-2');
        hdr.append(
          el('span', 'px-2 py-0.5 rounded-full text-[11px] font-bold border ' + bucket.badgeCls, bucket.label),
          el('span', 'text-[11px] text-muted-foreground font-mono', bucket.items.length + (bucket.items.length === 1 ? ' container' : ' containers'))
        );
        sec.append(hdr, simpleTable(
          ['Container', t('Ambiente', 'Environment'), 'RAM', 'CPU %', 'RX/s', 'TX/s', t('Ações', 'Actions')],
          bucket.items.map(buildContainerRow)
        ));
        containerSections.push(sec);
      }
      if (!containerSections.length) {
        containerSections.push(simpleTable(['Container', t('Ambiente', 'Environment'), 'RAM', 'CPU %', 'RX/s', 'TX/s', t('Ações', 'Actions')], []));
      }
      byId('sys-containers').replaceChildren(...containerSections);
      const bNodes = [
        simpleTable(
          [t('Dump / Banco Restic R2', 'Restic R2 Dump / Database'), t('Lido', 'Read'), t('Novo no R2', 'New on R2'), t('Duração', 'Duration')],
          (d.backups || []).map((b) => [b.item, fmtBytes(b.readBytes), fmtBytes(b.newBytes), fmtDuration(b.durationSeconds)])
        )
      ];
      if ((d.coolifyBackups || []).length) {
        bNodes.push(simpleTable(
          [t('Rotina Coolify S3', 'Coolify S3 Routine'), t('Último Sucesso', 'Last Success'), 'Status'],
          d.coolifyBackups.map((cb) => [cb.database, fmtEpoch(cb.lastSuccessTimestamp), badge(!cb.lastFailed, 'OK', t('FALHA', 'FAILED'))])
        ));
      }
      byId('sys-backups').replaceChildren(...bNodes);

      const logNodes = (d.logs || []).map((entry) => {
        const row = el('div', 'px-2.5 py-1.5 rounded log-row-' + (entry.level === 'error' ? 'error' : entry.level === 'warn' ? 'warn' : 'info'));
        const meta = el('div', 'flex flex-wrap gap-2 text-[10px] text-muted-foreground');
        meta.append(el('span', 'text-muted-foreground', entry.ts.replace('T', ' ').slice(0, 19)), el('span', 'text-clinical-600 dark:text-clinical-500', entry.container));
        const msg = el('div', 'text-foreground break-all whitespace-pre-wrap mt-0.5', entry.line);
        row.append(meta, msg);
        return row;
      });
      byId('sys-logs').replaceChildren(...(logNodes.length ? logNodes : [el('p', 'text-muted-foreground', t('Sem logs no Loki nos últimos 7 dias para este sistema.', 'No Loki logs found in the last 7 days for this system.'))]));
    }

    async function loadSystemDetail(slug) {
      if (!hasDomLists || !slug) return;
      currentSystemSlug = slug;
      byId('sys-slug-crumb').textContent = slug;
      byId('sys-title').textContent = t('Carregando ', 'Loading ') + slug + '…';
      byId('sys-ops-output-wrap')?.classList.add('hidden');
      byId('sys-ops-output')?.classList.add('hidden');
      try {
        const [d] = await Promise.all([
          getJson('/api/v1/observability/systems/' + encodeURIComponent(slug)),
          loadMemoryGuard(slug),
          loadCpuGuard(slug),
          loadStackGuardian(slug)
        ]);
        lastSystemDetail = d;
        renderSystemDetail(d);
      } catch {
        byId('sys-title').textContent = t('Erro ao carregar sistema ', 'Error loading system ') + slug;
      }
    }

    function openSystem(slug, push) {
      currentSystemSlug = slug;
      setTab('system', false);
      if (push && typeof history !== 'undefined' && history.pushState) {
        history.pushState({ tab: 'system', systemSlug: slug }, '', '/sistemas/' + slug);
      }
      loadSystemDetail(slug);
    }

    function setTab(tab, pushPath) {
      currentTab = tab;
      if (!hasDomLists) return;
      setMobileMenu(false);
      document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.tab === tab || (tab === 'system' && btn.dataset.tab === 'systems'));
      });
      document.querySelectorAll('.tab-panel').forEach((panel) => {
        panel.classList.toggle('hidden', panel.id !== 'tab-' + tab);
      });
      const meta = getTabMeta(tab);
      const pt = byId('page-title');
      const ps = byId('page-subtitle');
      if (pt) pt.textContent = meta[0];
      if (ps) {
        const demo = document.body?.dataset?.demoMode === '1';
        ps.textContent = tab === 'overview'
          ? t('EVEO Cloud · Observabilidade & Cibersegurança · ' + (demo ? 'Modo demonstrativo' : 'Operação & Controle'), 'EVEO Cloud · Observability & Cybersecurity · ' + (demo ? 'Demo mode' : 'Operations & Control'))
          : meta[1];
      }
      if (pushPath && typeof history !== 'undefined' && history.pushState) {
        history.pushState({ tab }, '', pushPath);
      }
      if (tab === 'logs') loadLogs();
      else if (tab === 'uptime') loadUptimeAndTempo();
      else if (tab === 'security') loadSecurityLive();
      else if (tab === 'incidents') loadOpsLive();
      else if (tab === 'ssd-server') loadDiskGuard(false);
      else if (tab === 'memory-server') loadMemoryGuard(null);
      else if (tab === 'cpu-server') loadCpuGuard(null);
      else if (tab === 'governance-360') loadSystemicGovernance();
      else if (tab === 'slo-incidents') loadSloIncidents();
      else if (tab === 'p1-intel') loadP1Intel();
      else if (tab === 'p2-synthetics') loadP2Synthetics();
      else if (tab === 'omni-finops') loadOmniFinops();
      else if (tab === 'fase-b') loadFaseB();
      else if (tab === 'team-ops') loadTeamOps();
      else if (tab === 'users-rbac') loadUsersRbac();
      else if (tab === 'saas-b2b') loadSaasB2bPanel();
      else if (tab === 'graph-explorer') loadGraphExplorer();
      else if (tab === 'overview') {
        const tasks = [];
        if (!lastMetrics || Date.now() - lastJobsFetchedAt > 30000) {
          lastJobsFetchedAt = Date.now();
          tasks.push(loadMetrics(), loadJobs('tasks', 'type'), loadJobs('builds', 'targetPlatform'));
        }
        if (!lastOverview || Date.now() - lastOverviewFetchedAt > 30000) tasks.push(loadOverview());
        if (!lastSeriesFetchedAt || Date.now() - lastSeriesFetchedAt > 30000) tasks.push(loadSeries());
        if (tasks.length) void Promise.all(tasks);
      } else if (tab === 'factory') {
        if (!lastJobsFetchedAt || Date.now() - lastJobsFetchedAt > 30000) {
          lastJobsFetchedAt = Date.now();
          void Promise.all([loadMetrics(), loadJobs('tasks', 'type'), loadJobs('builds', 'targetPlatform')]);
        }
      } else if (tab !== 'system' && (!lastOverview || Date.now() - lastOverviewFetchedAt > 30000)) {
        void loadOverview();
      }
      updateAutoLabel();
      scheduleNextRefresh();
    }

    function rerenderOnLangChange() {
      if (!hasDomLists) return;
      applyStaticI18n();
      renderPaletteChrome();
      redrawCachedSparklines();
      if (lastMetrics !== null) renderMetrics(lastMetrics);
      if (lastJobs.tasks) renderJobs('tasks', 'type', lastJobs.tasks);
      if (lastJobs.builds) renderJobs('builds', 'targetPlatform', lastJobs.builds);
      if (lastOverview) {
        renderOverview(lastOverview);
        renderHost(lastOverview);
        renderContainers(lastOverview);
        renderBackups(lastOverview);
        renderSecurity(lastOverview);
        renderNetworkAndStorage(lastOverview);
        renderPlatforms(lastOverview);
        renderCatalog(lastOverview);
        const lu = byId('last-updated');
        if (lu && lu.textContent && lu.textContent !== '--:--:--') lu.textContent = new Date().toLocaleTimeString(localeCode());
      }
      if (lastKumaTempo) renderUptimeAndTempo(lastKumaTempo.kuma, lastKumaTempo.tempo);
      if (lastSecLive) renderSecurityLive(lastSecLive);
      if (lastOpsLive) renderOpsLive(lastOpsLive);
      if (dgState.disk) {
        renderDiskGuardChrome();
        renderDgCandidates();
      }
      if (mgState.global) renderGlobalMemoryPanel(mgState.global);
      if (mgState.system && currentSystemSlug) renderSystemMemoryPanel(mgState.system);
      if (lastLogs) renderLogsResult(lastLogs);
      if (lastSystemDetail && currentSystemSlug) renderSystemDetail(lastSystemDetail);
    }

    function currentWorkspacePrefs() {
      let theme = 'dark', side = 'left';
      try {
        theme = localStorage.getItem('ars-ui-theme') || (isDarkMode() ? 'dark' : 'light');
        side = localStorage.getItem('ars-factory-sidebar-side') || 'left';
      } catch {}
      if (theme !== 'light' && theme !== 'dark' && theme !== 'system') theme = isDarkMode() ? 'dark' : 'light';
      return {
        palette: getCurrentPalette().id,
        theme,
        language: getLang(),
        sidebarSide: side === 'right' ? 'right' : 'left'
      };
    }

    let prefsSaveTimer = null;
    function persistWorkspacePrefs() {
      if (!hasDomLists) return;
      if (prefsSaveTimer) clearTimeout(prefsSaveTimer);
      prefsSaveTimer = setTimeout(() => {
        fetch('/api/v1/preferences', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(currentWorkspacePrefs())
        }).catch(() => {});
      }, 150);
    }

    async function hydrateWorkspacePrefs() {
      if (!hasDomLists) return;
      try {
        const p = await getJson('/api/v1/preferences');
        if (!p || !p.persisted) return;
        if (p.palette && PALETTES.some((x) => x.id === p.palette)) {
          document.documentElement.dataset.palette = p.palette;
          try {
            localStorage.setItem('ars-ui-palette', p.palette);
            localStorage.setItem('ars-factory-palette', p.palette);
          } catch {}
        }
        if (p.theme === 'light' || p.theme === 'dark') {
          document.documentElement.classList.remove('light', 'dark');
          document.documentElement.classList.add(p.theme);
          document.documentElement.style.colorScheme = p.theme;
          try {
            localStorage.setItem('ars-ui-theme', p.theme);
            localStorage.setItem('ars-factory-theme', p.theme);
            localStorage.setItem('theme', p.theme);
          } catch {}
        }
        if (p.sidebarSide === 'left' || p.sidebarSide === 'right') {
          try { localStorage.setItem('ars-factory-sidebar-side', p.sidebarSide); } catch {}
          applySidebarSide(p.sidebarSide);
        }
        if ((p.language === 'en' || p.language === 'pt') && p.language !== getLang()) {
          setLanguage(p.language, true);
          return;
        }
        renderPaletteChrome();
        redrawCachedSparklines();
      } catch {
        // fallback cleanly to localStorage
      }
    }

    function setLanguage(next, skipPersist) {
      if (!hasDomLists) return;
      const clean = next === 'en' ? 'en' : 'pt';
      if (document.documentElement) {
        document.documentElement.dataset.lang = clean;
        document.documentElement.lang = clean === 'en' ? 'en' : 'pt-BR';
      }
      try {
        localStorage.setItem('ars-ui-language', clean);
        localStorage.setItem('ars-factory-language', clean);
        localStorage.setItem('arsvita-genomics-language', clean);
      } catch {}
      rerenderOnLangChange();
      if (!skipPersist) persistWorkspacePrefs();
      try {
        if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
          window.dispatchEvent(new CustomEvent('ars-ui-language-changed', { detail: { language: clean } }));
        }
      } catch {}
    }

    async function refresh(force) {
      const hidden = hasDomLists && typeof document !== 'undefined' && document.visibilityState === 'hidden';
      if (!force && hidden) {
        if (refreshTimer) {
          clearTimeout(refreshTimer);
          refreshTimer = null;
        }
        return;
      }
      lastRefreshAt = Date.now();
      const tasks = [];
      if (!hasDomLists) {
        tasks.push(loadMetrics(), loadJobs('tasks', 'type'), loadJobs('builds', 'targetPlatform'));
      } else {
        const needJobs = Boolean(force) || currentTab === 'overview' || currentTab === 'factory';
        const needMetrics = needJobs || !lastMetrics || (Date.now() - lastJobsFetchedAt >= 60000);
        if (needMetrics) tasks.push(loadMetrics());
        if (needJobs) {
          lastJobsFetchedAt = Date.now();
          tasks.push(loadJobs('tasks', 'type'), loadJobs('builds', 'targetPlatform'));
        }
        if (Boolean(force) || !lastOverview || ['overview', 'host', 'containers', 'backups', 'security', 'network', 'storage', 'platforms', 'systems', 'catalog', 'uptime', 'incidents', 'ssd-server', 'memory-server', 'cpu-server'].includes(currentTab)) {
          tasks.push(loadOverview());
        }
        if (currentTab === 'overview') tasks.push(loadSeries());
        if (currentTab === 'logs') tasks.push(loadLogs());
        else if (currentTab === 'uptime') tasks.push(loadUptimeAndTempo());
        else if (currentTab === 'security') tasks.push(loadSecurityLive());
        else if (currentTab === 'incidents') tasks.push(loadOpsLive());
        else if (currentTab === 'ssd-server') tasks.push(loadDiskGuard(true));
        else if (currentTab === 'memory-server') tasks.push(loadMemoryGuard(null));
        else if (currentTab === 'cpu-server') tasks.push(loadCpuGuard(null));
        else if (currentTab === 'governance-360') tasks.push(loadSystemicGovernance());
        else if (currentTab === 'slo-incidents') tasks.push(loadSloIncidents());
        else if (currentTab === 'p1-intel') tasks.push(loadP1Intel());
        else if (currentTab === 'p2-synthetics') tasks.push(loadP2Synthetics());
        else if (currentTab === 'omni-finops') tasks.push(loadOmniFinops());
        else if (currentTab === 'fase-b') tasks.push(loadFaseB());
        else if (currentTab === 'team-ops') tasks.push(loadTeamOps());
        else if (currentTab === 'users-rbac') tasks.push(loadUsersRbac());
        else if (currentTab === 'saas-b2b') tasks.push(loadSaasB2bPanel());
        else if (currentTab === 'graph-explorer') tasks.push(loadGraphExplorer());
        else if (currentTab === 'system' && currentSystemSlug) tasks.push(loadSystemDetail(currentSystemSlug));
      }
      await Promise.all(tasks);
      scheduleNextRefresh();
    }

    async function submitDemo(kind, label) {
      const name = prompt(label);
      if (!name) return;
      const status = byId('action-status');
      try {
        const response = await fetch('/api/v1/' + kind, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name })
        });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        status.textContent = t('Simulação enfileirada.', 'Simulation queued.');
      } catch (error) {
        status.textContent = t('Falha ao enfileirar a simulação. ', 'Failed to enqueue simulation. ') + error.message;
      }
    }

    if (hasDomLists) {
      applyStaticI18n();
      renderPaletteChrome();
      try {
        applySidebarSide(localStorage.getItem('ars-factory-sidebar-side') || 'left');
      } catch {}

      byId('btn-lang-toggle')?.addEventListener('click', () => {
        setLanguage(getLang() === 'en' ? 'pt' : 'en');
      });

      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('storage', (e) => {
          if (e.key === 'ars-ui-language' || e.key === 'ars-factory-language' || e.key === 'arsvita-genomics-language') {
            const clean = e.newValue === 'en' ? 'en' : 'pt';
            if (document.documentElement) document.documentElement.dataset.lang = clean;
            rerenderOnLangChange();
          }
        });
      }

      byId('btn-mobile-menu')?.addEventListener('click', () => setMobileMenu(true));
      byId('btn-close-menu')?.addEventListener('click', () => setMobileMenu(false));
      byId('sidebar-backdrop')?.addEventListener('click', () => setMobileMenu(false));

      byId('btn-palette-toggle')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const pop = byId('palette-popover');
        if (!pop) return;
        const hidden = pop.classList.toggle('hidden');
        byId('btn-palette-toggle')?.setAttribute('aria-expanded', hidden ? 'false' : 'true');
        byId('palette-chevron')?.classList.toggle('rotate-180', !hidden);
      });

      document.addEventListener('pointerdown', (e) => {
        const wrap = byId('palette-picker-wrap');
        const pop = byId('palette-popover');
        if (wrap && pop && !pop.classList.contains('hidden') && !wrap.contains(e.target)) {
          pop.classList.add('hidden');
          byId('btn-palette-toggle')?.setAttribute('aria-expanded', 'false');
          byId('palette-chevron')?.classList.remove('rotate-180');
        }
      });

      byId('btn-theme-toggle')?.addEventListener('click', () => {
        const next = isDarkMode() ? 'light' : 'dark';
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(next);
        document.documentElement.style.colorScheme = next;
        try {
          localStorage.setItem('ars-ui-theme', next);
          localStorage.setItem('ars-factory-theme', next);
          localStorage.setItem('theme', next);
        } catch {}
        renderPaletteChrome();
        redrawCachedSparklines();
        persistWorkspacePrefs();
      });

      byId('btn-sidebar-side')?.addEventListener('click', () => {
        let next = 'right';
        try {
          next = localStorage.getItem('ars-factory-sidebar-side') === 'right' ? 'left' : 'right';
          localStorage.setItem('ars-factory-sidebar-side', next);
        } catch {}
        applySidebarSide(next);
        persistWorkspacePrefs();
      });

      byId('btn-logout')?.addEventListener('click', async () => {
        try {
          try { sessionStorage.clear(); } catch {} latestOverview = null; latestSecLive = null; latestOpsLive = null; await fetch('/api/v1/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        } catch {}
        window.location.href = '/login';
      });

      document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => setTab(btn.dataset.tab, btn.dataset.path));
      });
      document.querySelectorAll('[data-nav-tab]').forEach((a) => {
        a.addEventListener('click', (e) => {
          e.preventDefault();
          setTab(a.dataset.navTab, a.getAttribute('href'));
        });
      });
      document.querySelectorAll('.ops-hermes-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const p = btn.dataset.hermesProject;
          runOpsAction({ action: 'hermes_check', project: p }, t('Guardião Hermes: ', 'Hermes Guardian: ') + p);
        });
      });
      byId('sys-back')?.addEventListener('click', (e) => {
        e.preventDefault();
        setTab('systems', '/sistemas');
      });
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('popstate', (ev) => {
          const st = ev.state;
          if (st?.tab === 'system' && st.systemSlug) openSystem(st.systemSlug, false);
          else if (st?.tab) setTab(st.tab, false);
        });
      }
      const initTab = document.body?.dataset?.initialTab || 'overview';
      const initSys = document.body?.dataset?.initialSystem || '';
      if (initTab === 'system' && initSys) openSystem(initSys, false);
      else if (initTab !== 'overview') setTab(initTab, false);

      document.querySelectorAll('.range-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          currentRange = btn.dataset.range;
          document.querySelectorAll('.range-btn').forEach((b) => b.classList.toggle('active', b === btn));
          loadSeries();
        });
      });
      byId('btn-refresh')?.addEventListener('click', () => void refresh(true));
      byId('btn-toggle-auto')?.addEventListener('click', () => {
        autoEnabled = !autoEnabled;
        updateAutoLabel();
        if (autoEnabled) void refresh(true);
        else if (refreshTimer) {
          clearTimeout(refreshTimer);
          refreshTimer = null;
        }
      });
      if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') {
            if (refreshTimer) {
              clearTimeout(refreshTimer);
              refreshTimer = null;
            }
          } else if (autoEnabled) {
            const elapsed = Date.now() - lastRefreshAt;
            const interval = nextRefreshIntervalMs();
            if (elapsed >= interval) void refresh(false);
            else scheduleNextRefresh(interval - elapsed);
          }
        });
      }
      byId('btn-fetch-logs')?.addEventListener('click', loadLogs);
      byId('btn-export-logs')?.addEventListener('click', () => {
        const items = lastLogs?.items || [];
        const text = items.length
          ? items.map((e) => '[' + (e.ts || '') + '] [' + (e.level || 'info') + '] [' + (e.job || '') + '/' + (e.container || '') + '] ' + (e.line || '')).join('\\n')
          : (byId('logs-list')?.textContent || '');
        downloadTextFile('loki-logs-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.log', text);
      });
      byId('btn-export-sys-logs')?.addEventListener('click', () => {
        const items = lastSystemDetail?.logs || [];
        const text = items.length
          ? items.map((e) => '[' + (e.ts || '') + '] [' + (e.level || 'info') + '] [' + (e.container || '') + '] ' + (e.line || '')).join('\\n')
          : (byId('sys-logs')?.textContent || '');
        downloadTextFile('system-logs-' + (currentSystemSlug || 'sistema') + '-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.log', text);
      });
      byId('btn-export-sys-ops')?.addEventListener('click', () => {
        const text = byId('sys-ops-output')?.textContent || '';
        downloadTextFile('container-logs-' + (currentSystemSlug || 'sistema') + '-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.log', text);
      });
      byId('btn-close-sys-ops')?.addEventListener('click', () => {
        byId('sys-ops-output-wrap')?.classList.add('hidden');
      });
      byId('log-query')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') loadLogs(); });
      byId('container-filter')?.addEventListener('input', () => { if (lastOverview) renderContainers(lastOverview); });
      byId('storage-db-sys-filter')?.addEventListener('change', () => { if (lastOverview) renderStorageDatabases(lastOverview); });
      byId('storage-db-svc-filter')?.addEventListener('change', () => { if (lastOverview) renderStorageDatabases(lastOverview); });
      byId('storage-db-search')?.addEventListener('input', () => { if (lastOverview) renderStorageDatabases(lastOverview); });

      byId('btn-reload-uptime')?.addEventListener('click', loadUptimeAndTempo);
      byId('btn-reload-sec')?.addEventListener('click', loadSecurityLive);
      byId('btn-reload-ops')?.addEventListener('click', loadOpsLive);
      byId('btn-p0-reload')?.addEventListener('click', loadSloIncidents);
      byId('btn-p1-reload')?.addEventListener('click', loadP1Intel);
      byId('btn-p2-reload')?.addEventListener('click', loadP2Synthetics);
      byId('btn-ci-close')?.addEventListener('click', closeContainerInspector);
      byId('btn-ci-refresh')?.addEventListener('click', () => { if (ciState.name) loadContainerInspector(ciState.name); });
      byId('container-inspect-modal')?.addEventListener('click', (e) => { if (e.target && e.target.id === 'container-inspect-modal') closeContainerInspector(); });
      byId('btn-open-report')?.addEventListener('click', openReportModal);
      byId('btn-rep-close')?.addEventListener('click', () => byId('report-builder-modal')?.classList.add('hidden'));
      byId('report-builder-modal')?.addEventListener('click', (e) => { if (e.target && e.target.id === 'report-builder-modal') byId('report-builder-modal')?.classList.add('hidden'); });
      byId('btn-rep-all')?.addEventListener('click', () => document.querySelectorAll('.rep-ds-chk').forEach((c) => { c.checked = true; }));
      byId('btn-rep-none')?.addEventListener('click', () => document.querySelectorAll('.rep-ds-chk').forEach((c) => { c.checked = false; }));
      byId('btn-rep-download')?.addEventListener('click', downloadCustomReport);
      byId('btn-omni-reload')?.addEventListener('click', loadOmniFinops);
      byId('btn-fb-reload')?.addEventListener('click', loadFaseB);
      byId('btn-fb-sh-dry')?.addEventListener('click', async () => {
        await postJson('/api/v1/fase-b/self-healing/run', { dryRun: true });
        await loadFaseB();
      });
      byId('btn-omni-test')?.addEventListener('click', async () => {
        await postJson('/api/v1/omnichannel/test-dispatch', { eventCategory: 'all', dryRun: true });
        await loadOmniFinops();
      });
      byId('btn-omni-add-ch')?.addEventListener('click', async () => {
        const name = (byId('omni-ch-name')?.value || '').trim();
        const channelType = byId('omni-ch-type')?.value || 'webhook';
        const endpointTarget = (byId('omni-ch-url')?.value || '').trim();
        if (!name) return;
        const chRes = await postJson('/api/v1/omnichannel/channels', { name, channelType, endpointTarget });
        if (chRes?.id) {
          await postJson('/api/v1/omnichannel/rules', { name: 'Rota ' + name, eventCategory: 'all', minSeverity: 'warn', channelId: chRes.id, allowBidirectionalAck: true });
        }
        if (byId('omni-ch-name')) byId('omni-ch-name').value = '';
        await loadOmniFinops();
      });
      byId('btn-omni-add-rep')?.addEventListener('click', async () => {
        const name = (byId('omni-rep-name')?.value || '').trim();
        const format = byId('omni-rep-fmt')?.value || 'pdf';
        const cadence = byId('omni-rep-cad')?.value || 'daily';
        if (!name) return;
        await postJson('/api/v1/omnichannel/scheduled-reports', { name, format, cadence, datasets: ['overview_host', 'systems', 'slos', 'dora'] });
        if (byId('omni-rep-name')) byId('omni-rep-name').value = '';
        await loadOmniFinops();
      });
      byId('btn-finops-save-budget')?.addEventListener('click', async () => {
        const systemSlug = (byId('finops-b-sys')?.value || '').trim();
        const monthlyBudgetAmount = Number(byId('finops-b-val')?.value || 0);
        if (!systemSlug || monthlyBudgetAmount < 0) return;
        await postJson('/api/v1/finops/budgets', { systemSlug, monthlyBudgetAmount });
        if (byId('finops-b-val')) byId('finops-b-val').value = '';
        await loadOmniFinops();
      });
      byId('btn-sys-stack-refresh')?.addEventListener('click', () => { if (currentSystemSlug) loadStackGuardian(currentSystemSlug); });
      byId('btn-sys-rel-preflight')?.addEventListener('click', async () => {
        if (!currentSystemSlug) return;
        const targetComponent = (byId('sys-rel-comp')?.value || '').trim();
        const fromVersion = (byId('sys-rel-from')?.value || '').trim();
        const toVersion = (byId('sys-rel-to')?.value || '').trim();
        const changeType = byId('sys-rel-type')?.value || 'deploy';
        if (!targetComponent || !toVersion) return;
        await postJson('/api/v1/systems/' + encodeURIComponent(currentSystemSlug) + '/release-preflight', { targetComponent, fromVersion, toVersion, changeType });
        if (byId('sys-rel-to')) byId('sys-rel-to').value = '';
        await loadStackGuardian(currentSystemSlug);
      });
      byId('btn-p2-run')?.addEventListener('click', async () => {
        const btn = byId('btn-p2-run');
        if (btn) btn.disabled = true;
        try { await postJson('/api/v1/p2/synthetics/run', {}); await loadP2Synthetics(); } finally { if (btn) btn.disabled = false; }
      });
      byId('btn-p2-add')?.addEventListener('click', async () => {
        const systemSlug = (byId('p2-syn-sys')?.value || '').trim();
        const name = (byId('p2-syn-name')?.value || '').trim();
        const url = (byId('p2-syn-url')?.value || '').trim();
        if (!systemSlug || !name || !url) return;
        await postJson('/api/v1/p2/synthetics', { systemSlug, name, method: 'GET', url, expectedStatus: 200, maxLatencyMs: 3000 });
        if (byId('p2-syn-name')) byId('p2-syn-name').value = '';
        await loadP2Synthetics();
      });
      byId('btn-p1-fleet-audit')?.addEventListener('click', async () => {
        const btn = byId('btn-p1-fleet-audit');
        if (btn) btn.disabled = true;
        try { await postJson('/api/v1/p1/fleet-maturity/assess', { rescanArchgate: false }); await loadP1Intel(); } finally { if (btn) btn.disabled = false; }
      });
      byId('btn-p1-rca')?.addEventListener('click', async () => {
        const btn = byId('btn-p1-rca');
        if (btn) btn.disabled = true;
        try { await postJson('/api/v1/p1/rca/run', {}); await loadP1Intel(); } finally { if (btn) btn.disabled = false; }
      });
      byId('btn-p1-cnapp')?.addEventListener('click', async () => {
        const btn = byId('btn-p1-cnapp');
        if (btn) btn.disabled = true;
        try { await postJson('/api/v1/p1/cnapp/scan', {}); await loadP1Intel(); } finally { if (btn) btn.disabled = false; }
      });
      byId('btn-p0-eval-slos')?.addEventListener('click', async () => {
        const btn = byId('btn-p0-eval-slos');
        if (btn) btn.disabled = true;
        try {
          await postJson('/api/v1/p0/slos/evaluate', {});
          await loadSloIncidents();
        } finally {
          if (btn) btn.disabled = false;
        }
      });
      byId('btn-p0-add-slo')?.addEventListener('click', async () => {
        const systemSlug = (byId('p0-slo-sys')?.value || '').trim();
        const name = (byId('p0-slo-name')?.value || '').trim();
        const targetPercent = Number(byId('p0-slo-target')?.value || 99.9);
        if (!systemSlug || !name) return;
        await postJson('/api/v1/p0/slos', { systemSlug, name, sliType: 'availability', targetPercent, windowDays: 30 });
        if (byId('p0-slo-name')) byId('p0-slo-name').value = '';
        await loadSloIncidents();
      });
      byId('btn-p0-open-inc')?.addEventListener('click', async () => {
        const title = (byId('p0-inc-title')?.value || '').trim();
        const systemSlug = (byId('p0-inc-sys')?.value || '').trim();
        const severity = byId('p0-inc-sev')?.value || 'sev3';
        if (!title || !systemSlug) return;
        await postJson('/api/v1/p0/incidents', { title, systemSlug, severity });
        if (byId('p0-inc-title')) byId('p0-inc-title').value = '';
        await loadSloIncidents();
      });

      // Cybersecurity controls
      byId('btn-sec-cs-ban')?.addEventListener('click', () => {
        const ip = (byId('sec-ip-input')?.value || '').trim();
        const duration = byId('sec-ban-duration')?.value || '4h';
        const reason = (byId('sec-ban-reason')?.value || 'painel-360-manual').trim();
        if (!ip || !confirmDangerous(t('Confirmar banimento no CrowdSec do IP/CIDR "', 'Confirm CrowdSec ban for IP/CIDR "') + ip + t('" por ', '" for ') + duration + '?')) return;
        runSecurityAction({ action: 'crowdsec_ban', ip, duration, reason }, 'CrowdSec Ban ' + ip);
      });
      byId('btn-sec-cs-unban')?.addEventListener('click', () => {
        const ip = (byId('sec-ip-input')?.value || '').trim();
        if (!ip) return;
        runSecurityAction({ action: 'crowdsec_unban', ip }, 'CrowdSec Unban ' + ip);
      });
      byId('btn-sec-f2b-ban')?.addEventListener('click', () => {
        const ip = (byId('sec-ip-input')?.value || '').trim();
        if (!ip || !confirmDangerous(t('Confirmar banimento Fail2ban SSH do IP "', 'Confirm Fail2ban SSH ban for IP "') + ip + '"?')) return;
        runSecurityAction({ action: 'fail2ban_ban', ip }, 'Fail2ban Ban ' + ip);
      });
      byId('btn-sec-f2b-unban')?.addEventListener('click', () => {
        const ip = (byId('sec-ip-input')?.value || '').trim();
        if (!ip) return;
        runSecurityAction({ action: 'fail2ban_unban', ip }, 'Fail2ban Unban ' + ip);
      });
      byId('btn-sec-pqc')?.addEventListener('click', () => runSecurityAction({ action: 'pqc_audit' }, t('Auditoria PQC Enterprise', 'Enterprise PQC Audit')));
      byId('btn-sec-cf-sync')?.addEventListener('click', () => runSecurityAction({ action: 'cloudflare_sync' }, t('Sync CIDRs Cloudflare', 'Cloudflare CIDR Sync')));
      byId('btn-sec-maint-30m')?.addEventListener('click', () => runSecurityAction({ action: 'sec_maintenance', window: '30m' }, t('Manutenção 30m', 'Maintenance 30m')));
      byId('btn-sec-maint-2h')?.addEventListener('click', () => runSecurityAction({ action: 'sec_maintenance', window: '2h' }, t('Manutenção 2h', 'Maintenance 2h')));
      byId('btn-sec-maint-end')?.addEventListener('click', () => runSecurityAction({ action: 'sec_maintenance', window: 'fim' }, t('Encerrar Manutenção', 'End Maintenance')));
      byId('btn-sec-accept')?.addEventListener('click', () => {
        if (!confirmDangerous(t('Aceitar a nova linha de base de arquivos/portas/containers (--aceitar)?', 'Accept new files/ports/containers baseline (--aceitar)?'))) return;
        runSecurityAction({ action: 'sec_accept_baseline', confirm: 'CONFIRMAR' }, t('Aceitar Baseline SOC', 'Accept SOC Baseline'));
      });
      function setSecSubtab(which) {
        const tabs = ['global', 'threats', 'pqc', 'vpn', 'logs'];
        for (const id of tabs) {
          const active = id === which;
          byId('sec-subpanel-' + id)?.classList.toggle('hidden', !active);
          const btn = byId('btn-sec-subtab-' + id);
          if (btn) {
            btn.className = 'px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ' + (active ? 'bg-clinical-btn text-white' : 'border border-border bg-card hover:bg-muted text-foreground');
          }
        }
      }
      byId('btn-sec-subtab-global')?.addEventListener('click', () => setSecSubtab('global'));
      byId('sec-sys-filter')?.addEventListener('change', () => {
        renderSecSystemFocusCard();
        if (lastSecLive) renderSecurityLive(lastSecLive);
        else renderSecurityEvents();
      });
      byId('sec-cve-sev-filter')?.addEventListener('change', () => {
        renderCveTracker(lastSecLive?.cveTracker);
      });
      byId('btn-sec-cve-scan')?.addEventListener('click', async () => {
        const btn = byId('btn-sec-cve-scan');
        const metaEl = byId('sec-cve-meta');
        if (btn) btn.disabled = true;
        if (metaEl) metaEl.textContent = t('Executando varredura OSV.dev ao vivo em todos os containers...', 'Running live OSV.dev scan across all containers...');
        try {
          const scanRes = await postJson('/api/v1/security/cve-scan', {});
          if (scanRes?.cveTracker) {
            if (!lastSecLive) lastSecLive = {};
            lastSecLive.cveTracker = scanRes.cveTracker;
            renderCveTracker(scanRes.cveTracker);
          }
        } catch (err) {
          if (metaEl) metaEl.textContent = t('Erro ao reescanear CVEs: ', 'CVE rescan error: ') + (err?.message || 'failed');
        } finally {
          if (btn) btn.disabled = false;
        }
      });
      byId('btn-sec-subtab-threats')?.addEventListener('click', () => setSecSubtab('threats'));
      byId('btn-sec-subtab-pqc')?.addEventListener('click', () => setSecSubtab('pqc'));
      byId('btn-sec-subtab-vpn')?.addEventListener('click', () => setSecSubtab('vpn'));
      byId('btn-sec-subtab-logs')?.addEventListener('click', () => setSecSubtab('logs'));
      byId('btn-wg-restart')?.addEventListener('click', () => {
        if (!confirmDangerous(t('Reiniciar interface WireGuard wg0?', 'Restart WireGuard interface wg0?'))) return;
        runSecurityAction({ action: 'wg_restart' }, t('Reiniciar WireGuard wg0', 'Restart WireGuard wg0'));
      });
      byId('btn-wg-add-peer')?.addEventListener('click', () => {
        const peerName = (byId('wg-peer-name')?.value || '').trim();
        const mode = byId('wg-peer-mode')?.value === 'full' ? 'full' : 'split';
        if (!/^[A-Za-z0-9_-]{2,24}$/.test(peerName)) {
          const out = byId('sec-action-output');
          if (out) { out.classList.remove('hidden'); out.textContent = t('Informe um nome válido (2-24 chars: letras, números, - ou _).', 'Enter a valid peer name (2-24 chars: letters, digits, - or _).'); }
          return;
        }
        if (!confirmDangerous(t('Gerar novo peer WireGuard "', 'Generate new WireGuard peer "') + peerName + '" (' + mode + ') com PresharedKey 256-bit?')) return;
        runSecurityAction({ action: 'wg_add_peer', peerName, mode, confirm: 'CONFIRMAR' }, 'WireGuard Add Peer ' + peerName);
      });
      byId('btn-export-sec-loki')?.addEventListener('click', () => {
        const items = lastSecLive?.logs || [];
        const text = items.length
          ? items.map((e) => '[' + (e.ts || '') + '] [' + (e.level || 'info') + '] [' + (e.container || '') + '] ' + (e.line || '')).join('\\n')
          : (byId('sec-loki-logs')?.textContent || '');
        downloadTextFile('soc-loki-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.log', text);
      });

      // Remediation & backup controls
      byId('btn-ops-restart-svc')?.addEventListener('click', () => {
        const svc = byId('ops-service-select')?.value;
        if (!svc || !confirmDangerous(t('Confirmar reinício do serviço "', 'Confirm restart of service "') + svc + '.service"?')) return;
        runOpsAction({ action: 'service_restart', service: svc, confirm: 'CONFIRMAR' }, t('Reiniciar ', 'Restart ') + svc + '.service');
      });
      byId('btn-ops-prune')?.addEventListener('click', () => {
        if (!confirmDangerous(t('Executar Docker Prune Seguro (imagens dangling e cache >24h, SEM volumes)?', 'Run Safe Docker Prune (dangling images and >24h build cache, NO volumes)?'))) return;
        runOpsAction({ action: 'docker_prune_safe', confirm: 'CONFIRMAR' }, t('Docker Prune Seguro', 'Safe Docker Prune'));
      });
      byId('btn-ops-journal')?.addEventListener('click', () => {
        if (!confirmDangerous(t('Reduzir logs antigos do journald para 500M?', 'Vacuum old journald logs down to 500M?'))) return;
        runOpsAction({ action: 'journal_vacuum', confirm: 'CONFIRMAR' }, 'Journald Vacuum 500M');
      });
      byId('btn-ops-unlock')?.addEventListener('click', () => {
        if (!confirmDangerous(t('Desbloquear locks órfãos do Restic (abortado se houver processo ativo)?', 'Remove stale Restic locks (aborts if active backup process exists)?'))) return;
        runOpsAction({ action: 'restic_unlock', confirm: 'CONFIRMAR' }, t('Restic Unlock Seguro', 'Safe Restic Unlock'));
      });
      byId('btn-bkp-factory')?.addEventListener('click', () => runOpsAction({ action: 'backup_trigger', target: 'ars-factory-restic' }, 'Backup Ars Factory Restic', 'backups-ops-output'));
      byId('btn-bkp-colibri')?.addEventListener('click', () => runOpsAction({ action: 'backup_trigger', target: 'backup-colibri-pg' }, 'Backup Colibri PG', 'backups-ops-output'));
      byId('btn-bkp-unlock')?.addEventListener('click', () => {
        if (!confirmDangerous(t('Executar Restic Unlock Seguro?', 'Run Safe Restic Unlock?'))) return;
        runOpsAction({ action: 'restic_unlock', confirm: 'CONFIRMAR' }, t('Restic Unlock Seguro', 'Safe Restic Unlock'), 'backups-ops-output');
      });

      // Armable Disk Guard & Selective Prune controls
      byId('dg-filter')?.addEventListener('input', renderDgCandidates);
      byId('dg-cat-filter')?.addEventListener('change', renderDgCandidates);
      byId('btn-dg-reload')?.addEventListener('click', () => loadDiskGuard(true));
      byId('btn-dg-sel-safe')?.addEventListener('click', () => {
        dgState.selected = new Set((dgState.candidates || []).filter((c) => c.defaultSelected && !c.protected).map((c) => c.id));
        renderDgCandidates();
      });
      byId('btn-dg-sel-all')?.addEventListener('click', () => {
        for (const c of filteredDgCandidates()) {
          if (!c.protected) dgState.selected.add(c.id);
        }
        renderDgCandidates();
      });
      byId('btn-dg-sel-none')?.addEventListener('click', () => {
        dgState.selected.clear();
        renderDgCandidates();
      });
      byId('btn-dg-save')?.addEventListener('click', async () => {
        const payload = {
          armed: Boolean(byId('dg-armed')?.checked),
          warnPct: Number(byId('dg-warn-pct')?.value || 82),
          critPct: Number(byId('dg-crit-pct')?.value || 88),
          minFreeGb: Number(byId('dg-min-free-gb')?.value || 250),
          respectActiveDeploys: Boolean(byId('dg-respect-deploys')?.checked),
          autoIncludeDangling: Boolean(byId('dg-auto-dangling')?.checked),
          autoIncludeBuildCache24h: Boolean(byId('dg-auto-cache24h')?.checked),
          autoIncludeJournal500m: Boolean(byId('dg-auto-journal')?.checked),
          autoIncludeOldGzLogs: Boolean(byId('dg-auto-gz')?.checked)
        };
        const out = byId('ops-action-output');
        if (out) { out.dataset.touched = '1'; out.classList.remove('hidden'); out.textContent = t('Salvando política Disk Guard…', 'Saving Disk Guard policy…'); }
        const res = await postJson('/api/v1/ops/disk-guard/config', payload);
        if (out) out.textContent = formatActionResult(t('Configurar Disk Guard', 'Configure Disk Guard'), res);
        await loadDiskGuard(true);
        await loadOpsLive();
      });
      byId('btn-dg-execute')?.addEventListener('click', async () => {
        const ids = [...dgState.selected];
        if (!ids.length) {
          const out = byId('ops-action-output');
          if (out) { out.dataset.touched = '1'; out.classList.remove('hidden'); out.textContent = t('Selecione pelo menos 1 item para limpar.', 'Select at least 1 item to remove.'); }
          return;
        }
        let bytes = 0;
        for (const c of dgState.candidates || []) if (dgState.selected.has(c.id)) bytes += Number(c.sizeBytes || 0);
        if (!confirmDangerous(t('Confirmar limpeza seletiva de ', 'Confirm selective cleanup of ') + ids.length + t(' item(ns) (~', ' item(s) (~') + fmtBytes(bytes) + t(')? Volumes nunca são removidos.', ')? Volumes are never deleted.'))) return;
        const allowDuringDeploy = Boolean(byId('dg-allow-deploy')?.checked);
        const out = byId('ops-action-output');
        if (out) { out.dataset.touched = '1'; out.classList.remove('hidden'); out.textContent = t('Executando limpeza seletiva…', 'Running selective cleanup…'); }
        const res = await postJson('/api/v1/ops/disk-guard/execute', { confirm: 'CONFIRMAR', allowDuringDeploy, itemIds: ids });
        if (out) out.textContent = formatActionResult(t('Limpeza Seletiva (', 'Selective Cleanup (') + ids.length + t(' itens)', ' items)'), res);
        await loadDiskGuard(false);
        await loadOpsLive();
        await loadOverview();
      });

      // Analytical RAM, Swap & cgroup v2 Governance controls
      byId('btn-sys-mem-reload')?.addEventListener('click', () => { if (currentSystemSlug) loadMemoryGuard(currentSystemSlug); });
      byId('btn-mg-reload')?.addEventListener('click', () => loadMemoryGuard(null));
      byId('mg-filter')?.addEventListener('input', () => { if (mgState.global) renderMemoryContainersTable('mg-containers-table', filteredGlobalMemoryContainers(mgState.global.containers), 'mg-editor-slot', 'mg-action-output'); });
      byId('mg-sys-filter')?.addEventListener('change', () => { if (mgState.global) renderMemoryContainersTable('mg-containers-table', filteredGlobalMemoryContainers(mgState.global.containers), 'mg-editor-slot', 'mg-action-output'); });
      byId('mg-mode-filter')?.addEventListener('change', () => { if (mgState.global) renderMemoryContainersTable('mg-containers-table', filteredGlobalMemoryContainers(mgState.global.containers), 'mg-editor-slot', 'mg-action-output'); });

      byId('btn-mg-preset-rec')?.addEventListener('click', () => applyMemoryPreset('rec'));
      byId('btn-mg-preset-db')?.addEventListener('click', () => applyMemoryPreset('db'));
      byId('btn-mg-preset-ml')?.addEventListener('click', () => applyMemoryPreset('ml'));
      byId('btn-mg-preset-api')?.addEventListener('click', () => applyMemoryPreset('api'));
      byId('mg-edit-mem')?.addEventListener('input', updateMemoryGuardHint);
      byId('mg-edit-res')?.addEventListener('input', updateMemoryGuardHint);
      byId('mg-edit-sw')?.addEventListener('input', updateMemoryGuardHint);
      byId('mg-edit-swp')?.addEventListener('input', updateMemoryGuardHint);
      byId('btn-mg-cancel')?.addEventListener('click', closeMemoryEditor);
      byId('btn-mg-apply')?.addEventListener('click', () => {
        const c = mgState.editing;
        if (!c) return;
        const mem = Number(byId('mg-edit-mem')?.value || 0);
        const res = Number(byId('mg-edit-res')?.value || 0);
        const sw = Number(byId('mg-edit-sw')?.value || 0);
        const swp = Number(byId('mg-edit-swp')?.value || 10);
        const persist = Boolean(byId('mg-edit-persist')?.checked);
        const allowDep = Boolean(byId('mg-edit-allow-dep')?.checked);
        if (!confirmDangerous(t('Aplicar ajuste ao vivo em "', 'Apply live limit to "') + c.name + '": RAM=' + mem + 'MiB, Res=' + res + 'MiB, Swap+RAM=' + sw + 'MiB?')) return;
        runMemoryAction('/api/v1/ops/memory-guard/update', {
          container: c.name,
          memoryMb: mem,
          reservationMb: res,
          swapTotalMb: sw,
          swappiness: swp,
          persistCoolify: persist,
          allowDuringDeploy: allowDep,
          confirm: 'CONFIRMAR'
        }, t('Ajustar RAM/Swap ', 'Tune RAM/Swap ') + c.name, mgState.outId);
      });

      function bindBatchProfile(btnId, mode, slugFn, dryFn, persistFn, outId) {
        byId(btnId)?.addEventListener('click', () => {
          const slug = slugFn();
          const dryRun = Boolean(dryFn());
          const persistCoolify = Boolean(persistFn());
          if (!slug) return;
          if (!dryRun && !confirmDangerous(t('Confirmar ajuste em lote [', 'Confirm batch profile [') + mode + t('] em "', '] on "') + slug + '"?')) return;
          runMemoryAction('/api/v1/ops/memory-guard/system-profile', {
            systemSlug: slug,
            mode,
            dryRun,
            persistCoolify,
            ...(dryRun ? {} : { confirm: 'CONFIRMAR' })
          }, (dryRun ? 'Preview ' : 'Aplicar ') + mode + ' (' + slug + ')', outId);
        });
      }
      bindBatchProfile('btn-sys-mem-cap-unlim', 'cap_unlimited', () => currentSystemSlug, () => byId('sys-mem-dryrun')?.checked, () => byId('sys-mem-persist')?.checked, 'sys-mem-output');
      bindBatchProfile('btn-sys-mem-rec', 'recommended', () => currentSystemSlug, () => byId('sys-mem-dryrun')?.checked, () => byId('sys-mem-persist')?.checked, 'sys-mem-output');
      bindBatchProfile('btn-sys-mem-tighten', 'tighten_swap', () => currentSystemSlug, () => byId('sys-mem-dryrun')?.checked, () => byId('sys-mem-persist')?.checked, 'sys-mem-output');
      bindBatchProfile('btn-mg-batch-cap', 'cap_unlimited', () => byId('mg-batch-sys')?.value || 'all', () => byId('mg-batch-dryrun')?.checked, () => byId('mg-batch-persist')?.checked, 'mg-action-output');
      bindBatchProfile('btn-mg-batch-rec', 'recommended', () => byId('mg-batch-sys')?.value || 'all', () => byId('mg-batch-dryrun')?.checked, () => byId('mg-batch-persist')?.checked, 'mg-action-output');
      bindBatchProfile('btn-mg-batch-tighten', 'tighten_swap', () => byId('mg-batch-sys')?.value || 'all', () => byId('mg-batch-dryrun')?.checked, () => byId('mg-batch-persist')?.checked, 'mg-action-output');

      byId('btn-mg-swap-flush')?.addEventListener('click', () => {
        const minReserveGb = Number(byId('mg-swap-min-res')?.value || 48);
        const allowDuringDeploy = Boolean(byId('mg-swap-allow-deploy')?.checked);
        if (!confirmDangerous(t('Executar drenagem analítica do Swap (trava exige >= ', 'Run analytical Swap drain (gate requires >= ') + minReserveGb + t(' GiB livres)?', ' GiB headroom)?'))) return;
        runMemoryAction('/api/v1/ops/memory-guard/swap-flush', {
          confirm: 'CONFIRMAR',
          minReserveGb,
          allowDuringDeploy
        }, t('Esvaziar Swap Analítico', 'Analytical Swap Drain'), 'mg-action-output');
      });

      // Analytical vCPU Governance controls
      byId('btn-sys-cpu-reload')?.addEventListener('click', () => { if (currentSystemSlug) loadCpuGuard(currentSystemSlug); });
      byId('btn-cg-reload')?.addEventListener('click', () => loadCpuGuard(null));
      byId('cg-filter')?.addEventListener('input', () => { if (cgState.global) renderCpuContainersTable('cg-containers-table', filteredGlobalCpuContainers(cgState.global.containers), 'cg-editor-slot', 'cg-action-output', true); });
      byId('cg-sys-filter')?.addEventListener('change', () => { if (cgState.global) renderCpuContainersTable('cg-containers-table', filteredGlobalCpuContainers(cgState.global.containers), 'cg-editor-slot', 'cg-action-output', true); });
      byId('cg-mode-filter')?.addEventListener('change', () => { if (cgState.global) renderCpuContainersTable('cg-containers-table', filteredGlobalCpuContainers(cgState.global.containers), 'cg-editor-slot', 'cg-action-output', true); });
      byId('btn-cg-preset-rec')?.addEventListener('click', () => applyCpuPreset('rec'));
      byId('btn-cg-preset-db')?.addEventListener('click', () => applyCpuPreset('db'));
      byId('btn-cg-preset-ml')?.addEventListener('click', () => applyCpuPreset('ml'));
      byId('btn-cg-preset-api')?.addEventListener('click', () => applyCpuPreset('api'));
      byId('cg-edit-cpus')?.addEventListener('input', updateCpuGuardHint);
      byId('cg-edit-shares')?.addEventListener('input', updateCpuGuardHint);
      byId('btn-cg-cancel')?.addEventListener('click', closeCpuEditor);
      byId('btn-cg-apply')?.addEventListener('click', () => {
        const c = cgState.editing;
        if (!c) return;
        const cpus = Number(byId('cg-edit-cpus')?.value || 0);
        const cpuShares = Number(byId('cg-edit-shares')?.value || 1024);
        const cpusetCpus = (byId('cg-edit-cpuset')?.value || '').trim();
        const persistCoolify = Boolean(byId('cg-edit-persist')?.checked);
        const allowDuringDeploy = Boolean(byId('cg-edit-allow-dep')?.checked);
        if (!confirmDangerous(t('Aplicar limite vCPU ao vivo em "', 'Apply live vCPU limit to "') + c.name + '": ' + cpus + ' vCPU, shares=' + cpuShares + '?')) return;
        runCpuAction('/api/v1/ops/cpu-guard/update', {
          container: c.name,
          cpus,
          cpuShares,
          cpusetCpus,
          persistCoolify,
          allowDuringDeploy,
          confirm: 'CONFIRMAR'
        }, t('Ajustar vCPU ', 'Tune vCPU ') + c.name, cgState.outId);
      });
      function bindCpuBatch(btnId, mode, slugFn, dryFn, persistFn, outId) {
        byId(btnId)?.addEventListener('click', () => {
          const slug = slugFn();
          const dryRun = Boolean(dryFn());
          const persistCoolify = Boolean(persistFn());
          if (!slug) return;
          if (!dryRun && !confirmDangerous(t('Confirmar ajuste vCPU em lote [', 'Confirm batch vCPU profile [') + mode + t('] em "', '] on "') + slug + '"?')) return;
          runCpuAction('/api/v1/ops/cpu-guard/system-profile', {
            systemSlug: slug,
            mode,
            dryRun,
            persistCoolify,
            ...(dryRun ? {} : { confirm: 'CONFIRMAR' })
          }, (dryRun ? 'Preview vCPU ' : 'Aplicar vCPU ') + mode + ' (' + slug + ')', outId);
        });
      }
      bindCpuBatch('btn-sys-cpu-cap-unlim', 'cap_unlimited', () => currentSystemSlug, () => byId('sys-cpu-dryrun')?.checked, () => byId('sys-cpu-persist')?.checked, 'sys-cpu-output');
      bindCpuBatch('btn-sys-cpu-rec', 'recommended', () => currentSystemSlug, () => byId('sys-cpu-dryrun')?.checked, () => byId('sys-cpu-persist')?.checked, 'sys-cpu-output');
      bindCpuBatch('btn-sys-cpu-rebalance', 'rebalance_staging', () => currentSystemSlug, () => byId('sys-cpu-dryrun')?.checked, () => byId('sys-cpu-persist')?.checked, 'sys-cpu-output');
      bindCpuBatch('btn-cg-batch-cap', 'cap_unlimited', () => byId('cg-batch-sys')?.value || 'all', () => byId('cg-batch-dryrun')?.checked, () => byId('cg-batch-persist')?.checked, 'cg-action-output');
      bindCpuBatch('btn-cg-batch-rec', 'recommended', () => byId('cg-batch-sys')?.value || 'all', () => byId('cg-batch-dryrun')?.checked, () => byId('cg-batch-persist')?.checked, 'cg-action-output');
      bindCpuBatch('btn-cg-batch-rebalance', 'rebalance_staging', () => byId('cg-batch-sys')?.value || 'all', () => byId('cg-batch-dryrun')?.checked, () => byId('cg-batch-persist')?.checked, 'cg-action-output');

      // Unified Systemic Governance 360 controls
      byId('btn-gov-reload')?.addEventListener('click', () => loadSystemicGovernance(true));
      byId('gov-filter')?.addEventListener('input', () => { if (govState.data) renderGovernanceContainers(govState.data.containers); });
      byId('gov-sys-filter')?.addEventListener('change', () => { if (govState.data) renderGovernanceContainers(govState.data.containers); });
      byId('gov-mode-filter')?.addEventListener('change', () => { if (govState.data) renderGovernanceContainers(govState.data.containers); });
      byId('btn-net-preset-unlim')?.addEventListener('click', () => { if (byId('gov-net-tx-mbps')) byId('gov-net-tx-mbps').value = 0; });
      byId('btn-net-preset-50')?.addEventListener('click', () => { if (byId('gov-net-tx-mbps')) byId('gov-net-tx-mbps').value = 50; });
      byId('btn-net-preset-200')?.addEventListener('click', () => { if (byId('gov-net-tx-mbps')) byId('gov-net-tx-mbps').value = 200; });
      byId('btn-net-preset-1000')?.addEventListener('click', () => { if (byId('gov-net-tx-mbps')) byId('gov-net-tx-mbps').value = 1000; });
      byId('btn-net-cancel')?.addEventListener('click', closeNetEditor);
      byId('btn-net-apply')?.addEventListener('click', () => {
        const c = govState.editingNet;
        if (!c) return;
        const txMbps = Number(byId('gov-net-tx-mbps')?.value || 0);
        if (!confirmDangerous(t('Aplicar QoS de rede em "', 'Apply network QoS on "') + c.name + '": ' + (txMbps === 0 ? 'Ilimitado' : (txMbps + ' Mbps')) + '?')) return;
        runNetAction({ container: c.name, txMbps, confirm: 'CONFIRMAR' }, 'QoS Rede ' + c.name);
      });

      // Team Tasks & Activity Radar controls
      byId('btn-tops-reload')?.addEventListener('click', loadTeamOps);
      document.querySelectorAll('.tops-sub-btn').forEach((btn) => {
        btn.addEventListener('click', () => setTopsSubTab(btn.dataset.topsSub || 'kanban'));
      });
      byId('tops-filter')?.addEventListener('input', renderTeamOpsAll);
      byId('tops-sys-filter')?.addEventListener('change', renderTeamOpsAll);
      byId('tops-type-filter')?.addEventListener('change', renderTeamOpsAll);
      byId('btn-tops-create')?.addEventListener('click', async () => {
        const title = (byId('tops-new-title')?.value || '').trim();
        if (title.length < 2) return;
        const st = byId('tops-form-status');
        if (st) st.textContent = 'Salvando…';
        const res = await postJson('/api/v1/ops/team-tasks', {
          title,
          description: (byId('tops-new-desc')?.value || '').trim(),
          systemSlug: byId('tops-new-system')?.value || 'coolify-core',
          taskType: byId('tops-new-type')?.value || 'dev',
          priority: byId('tops-new-prio')?.value || 'P2',
          assignee: (byId('tops-new-assignee')?.value || 'Não atribuído').trim(),
          slaHours: Number(byId('tops-new-sla')?.value || 24)
        });
        if (res && res.ok) {
          if (byId('tops-new-title')) byId('tops-new-title').value = '';
          if (byId('tops-new-desc')) byId('tops-new-desc').value = '';
          if (st) st.textContent = 'Tarefa #' + res.task?.id + ' criada.';
          await loadTeamOps();
        } else if (st) {
          st.textContent = res?.error || 'Erro ao criar tarefa.';
        }
      });

      // Users & RBAC controls
      byId('btn-users-reload')?.addEventListener('click', loadUsersRbac);
      byId('btn-usr-create')?.addEventListener('click', async () => {
        const name = (byId('usr-new-name')?.value || '').trim();
        const email = (byId('usr-new-email')?.value || '').trim();
        if (name.length < 2 || !email.includes('@')) return;
        const st = byId('users-form-status');
        if (st) st.textContent = 'Cadastrando…';
        const pw = (byId('usr-new-password')?.value || '');
        const payload = {
          name,
          email,
          jobTitle: (byId('usr-new-title')?.value || 'Dev').trim(),
          roleSlug: byId('usr-new-role')?.value || 'dev',
          systemSlug: byId('usr-new-scope')?.value || '*',
          accessLevel: byId('usr-new-level')?.value || 'operator',
          ...(pw.length >= 8 ? { password: pw } : {})
        };
        const res = await postJson('/api/v1/ops/users', payload);
        if (res && res.ok) {
          if (byId('usr-new-name')) byId('usr-new-name').value = '';
          if (byId('usr-new-email')) byId('usr-new-email').value = '';
          if (byId('usr-new-password')) byId('usr-new-password').value = '';
          if (st) st.textContent = 'Usuário ' + res.user?.email + ' cadastrado.';
          await loadUsersRbac();
        } else if (st) {
          st.textContent = res?.error || 'Erro ao cadastrar usuário.';
        }
      });
    }

    byId('new-task')?.addEventListener('click', () => submitDemo('tasks', t('Nome da tarefa de demonstração', 'Demo task name')));
    byId('new-build')?.addEventListener('click', () => submitDemo('builds', t('Nome do build de demonstração', 'Demo build name')));
    if (hasDomLists) void hydrateWorkspacePrefs();
    refresh();`;
