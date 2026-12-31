/**
 * Client-side controllers for 360 Overview, Host, Containers, Backups, Storage/DBs, Network, Platforms, Catalog, Tempo, PQC, eBPF, CVE & SOC.
 */
export const CLIENT_OBS_SECURITY_SCRIPT = `    function renderOverview(d) {
      if (!d || !d.host) return;
      const h = d.host, c = d.containers, b = d.backups, s = d.security;
      byId('ov-cpu').textContent = h.cpuPercent !== null ? h.cpuPercent + '%' : '—';
      byId('ov-cpu-sub').textContent = 'Load ' + [h.load.m1, h.load.m5, h.load.m15].map((x) => x ?? '—').join(' / ');
      byId('ov-ram').textContent = h.memory.usedPercent !== null ? h.memory.usedPercent + '%' : '—';
      byId('ov-ram-sub').textContent = fmtBytes(h.memory.usedBytes) + ' / ' + fmtBytes(h.memory.totalBytes);
      const en = getLang() === 'en';
      byId('ov-disk').textContent = h.diskRoot.usedPercent !== null ? h.diskRoot.usedPercent + '%' : '—';
      byId('ov-disk-sub').textContent = fmtBytes(h.diskRoot.availableBytes) + t(' livre', ' free');
      byId('ov-containers').textContent = c.active !== null ? c.active : '—';
      byId('ov-uptime').textContent = 'Uptime ' + fmtUptime(h.uptimeSeconds);
      const bStatus = b.running ? t('Rodando', 'Running') : b.lastSuccess ? 'OK (' + (b.itemsOk ?? '—') + ')' : t('Falha', 'Failed');
      const ovB = byId('ov-backup');
      ovB.textContent = bStatus;
      ovB.className = 'text-2xl font-bold mt-1 ' + (b.running ? 'text-clinical-600 dark:text-clinical-500' : b.lastSuccess ? 'text-status-success' : 'text-status-danger');
      byId('ov-backup-sub').textContent = (b.snapshots ?? '—') + ' snapshots · ' + fmtBytes(b.repoBytes);
      const rpsText = d.traefik?.rps !== null && d.traefik?.rps !== undefined ? d.traefik.rps + ' req/s' : (s.crowdsecActiveDecisions ?? '—') + ' ban(s)';
      byId('ov-sec').textContent = rpsText;
      byId('ov-sec-sub').textContent = 'CrowdSec: ' + (s.crowdsecActiveDecisions ?? '—') + ' · SSH fail: ' + (s.sshFailures10m ?? '—');

      const alerts = d.alerts || [];
      const critWarn = alerts.filter((a) => a.severity === 'critical' || a.severity === 'warn');
      const badgeEl = byId('nav-alert-badge');
      if (badgeEl) {
        badgeEl.textContent = String(critWarn.length);
        badgeEl.classList.toggle('hidden', critWarn.length === 0);
      }
      const banner = byId('ov-alerts-banner');
      if (banner) {
        banner.classList.toggle('hidden', critWarn.length === 0);
        if (critWarn.length > 0) {
          byId('ov-alerts-text').textContent = critWarn.length + t(' alerta(s) ativo(s): ', ' active alert(s): ') + critWarn.slice(0, 3).map((x) => x.title).join(' · ');
        }
      }

      const svcList = [...(d.services || [])].sort((a, b) => Number(a.status === 'up') - Number(b.status === 'up'));
      const svcRows = svcList.map((svc) => {
        const row = el('div', 'flex items-center justify-between px-3 py-2 rounded-lg bg-muted/35 border border-border/80');
        row.append(el('span', 'text-foreground font-medium truncate', svc.name));
        const right = el('div', 'flex items-center gap-2 font-mono text-[11px] shrink-0');
        right.append(el('span', 'text-muted-foreground', svc.latencyMs + 'ms'), badge(svc.status === 'up', 'UP', 'DOWN'));
        row.append(right);
        return row;
      });
      if (byId('ov-services-count')) byId('ov-services-count').textContent = svcRows.length > 5 ? ('5 / ' + svcRows.length) : String(svcRows.length || '');
      byId('ov-services').replaceChildren(...svcRows);

      const tgtList = [...(d.prometheusTargets || [])].sort((a, b) => Number(Boolean(a.up)) - Number(Boolean(b.up)));
      const tgtRows = tgtList.map((tItem) => {
        const row = el('div', 'flex items-center justify-between px-3 py-2 rounded-lg bg-muted/35 border border-border/80');
        row.append(el('span', 'text-foreground truncate font-mono text-[11px]', tItem.job), badge(tItem.up, 'UP', 'DOWN'));
        return row;
      });
      if (byId('ov-targets-count')) byId('ov-targets-count').textContent = tgtRows.length > 5 ? ('5 / ' + tgtRows.length) : String(tgtRows.length || '');
      byId('ov-targets').replaceChildren(...(tgtRows.length ? tgtRows : [el('p', 'text-muted-foreground', t('Sem targets.', 'No targets.'))]));

      const nhItems = [];
      for (const n of h.nvme || []) {
        const ok = n.smartOk !== false && (n.mediaErrors ?? 0) === 0;
        const row = el('div', 'flex items-center justify-between px-3 py-2 rounded-lg bg-muted/35 border border-border/80');
        row.append(
          el('span', 'text-foreground font-mono text-[11px]', n.device.replace('/dev/', '')),
          el('span', 'text-muted-foreground font-mono text-[11px]', (n.temperatureC ?? '—') + '°C · ' + t('uso ', 'wear ') + (n.percentageUsed ?? '—') + '%'),
          badge(ok, 'SMART OK', t('ALERTA', 'ALERT'))
        );
        nhItems.push({ ok, node: row });
      }
      for (const g of s.hermesGates || []) {
        const ok = Boolean(g.ok);
        const row = el('div', 'flex items-center justify-between px-3 py-2 rounded-lg bg-muted/35 border border-border/80');
        row.append(el('span', 'text-foreground text-[11px] truncate', 'Hermes gate: ' + g.unit), badge(ok, 'OK', t('FALHA', 'FAILED')));
        nhItems.push({ ok, node: row });
      }
      const nhNodes = nhItems.sort((a, b) => Number(a.ok) - Number(b.ok)).map((x) => x.node);
      if (byId('ov-nh-count')) byId('ov-nh-count').textContent = nhNodes.length > 5 ? ('5 / ' + nhNodes.length) : String(nhNodes.length || '');
      byId('ov-nvme-hermes').replaceChildren(...(nhNodes.length ? nhNodes : [el('p', 'text-muted-foreground', t('Sem telemetria SMART/Hermes.', 'No SMART/Hermes telemetry.'))]));

      const allLinks = [
        ...(d.catalog?.principal || []),
        ...(d.catalog?.grafanaDashboards || []),
        ...(d.catalog?.coolifyNative || [])
      ];
      byId('ov-links-grid').replaceChildren(...allLinks.map(buildLinkTile));

      const sysTile = (sys) => {
        const a = el('a', 'link-tile rounded-xl bg-muted/35 border border-border p-3.5 flex flex-col justify-between gap-2');
        a.href = '/sistemas/' + sys.slug;
        a.addEventListener('click', (e) => {
          e.preventDefault();
          openSystem(sys.slug, true);
        });
        const top = el('div', 'flex items-center justify-between gap-2');
        top.append(
          el('strong', 'text-xs font-bold text-foreground truncate', en ? (sys.nameEn || sys.name) : sys.name),
          el('span', 'px-1.5 py-0.5 rounded text-[10px] font-mono bg-clinical-500/12 text-clinical-600 dark:text-clinical-500 border border-clinical-500/35', sys.containers + ' cnt')
        );
        const mid = el('p', 'text-[11px] text-muted-foreground leading-snug', en ? (sys.descriptionEn || sys.description) : sys.description);
        const bot = el('div', 'flex justify-between text-[10px] font-mono text-muted-foreground pt-1 border-t border-border/70');
        bot.append(
          el('span', '', 'RAM: ' + fmtBytes(sys.memoryBytes)),
          el('span', '', 'CPU: ' + (sys.cpuPercent ?? 0) + '% · Bkp: ' + (sys.backupsCount ?? 0))
        );
        const diskParts = [];
        if ((sys.diskVolumesBytes || 0) > 0) diskParts.push('Vols ' + fmtBytes(sys.diskVolumesBytes));
        if ((sys.diskBindsBytes || 0) > 0) diskParts.push('Dirs ' + fmtBytes(sys.diskBindsBytes));
        if ((sys.diskImagesBytes || 0) > 0) diskParts.push('Imgs ' + fmtBytes(sys.diskImagesBytes));
        const diskRow = el('div', 'flex justify-between items-center gap-2 text-[10px] font-mono pt-1 border-t border-border/50');
        diskRow.append(
          el('span', 'text-foreground font-semibold shrink-0', t('Disco: ', 'Disk: ') + (sys.diskBytes != null ? fmtBytes(sys.diskBytes) : '—')),
          el('span', 'text-muted-foreground truncate', diskParts.join(' · ') || t('Aguardando leitura', 'Awaiting reading'))
        );
        a.append(top, mid, bot, diskRow);
        return a;
      };
      const sysList = d.systems || [];
      byId('ov-systems-grid')?.replaceChildren(...sysList.map(sysTile));
      byId('systems-grid')?.replaceChildren(...sysList.map(sysTile));
    }

    function renderHost(d) {
      if (!d || !d.host) return;
      const h = d.host;
      byId('host-stats').replaceChildren(
        kpiCard(t('CPU Host (', 'Host CPU (') + (h.cpuCores ?? '?') + ' vCPUs)', (h.cpuPercent ?? '—') + '%', 'Load 1m/5m/15m: ' + [h.load.m1, h.load.m5, h.load.m15].join(' / '), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Memória RAM', 'RAM Memory'), (h.memory.usedPercent ?? '—') + '%', fmtBytes(h.memory.usedBytes) + t(' de ', ' of ') + fmtBytes(h.memory.totalBytes), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Swap (cryptswap_lvm)', (h.swap.usedPercent ?? '—') + '%', fmtBytes(h.swap.usedBytes) + t(' de ', ' of ') + fmtBytes(h.swap.totalBytes), 'text-status-warning'),
        kpiCard(t('Uptime do Servidor', 'Server Uptime'), fmtUptime(h.uptimeSeconds), t('Disco /: ', 'Disk /: ') + (h.diskRoot.usedPercent ?? '—') + t('% usado', '% used'), 'text-status-success')
      );
      const memBox = el('div', 'space-y-1.5');
      memBox.append(
        el('p', 'text-foreground/90 font-semibold', t('Memória', 'Memory')),
        el('p', 'font-mono text-muted-foreground', t('Disponível: ', 'Available: ') + fmtBytes(h.memory.availableBytes)),
        el('p', 'font-mono text-muted-foreground', 'Shared (Shmem): ' + fmtBytes(h.memory.sharedBytes)),
        el('p', 'font-mono text-muted-foreground', 'Buffers / Cache: ' + fmtBytes(h.memory.buffersBytes) + ' / ' + fmtBytes(h.memory.cachedBytes))
      );
      const diskBox = el('div', 'space-y-1.5');
      diskBox.append(
        el('p', 'text-foreground/90 font-semibold', t('Armazenamento (/)', 'Storage (/)')),
        el('p', 'font-mono text-muted-foreground', 'Total: ' + fmtBytes(h.diskRoot.totalBytes)),
        el('p', 'font-mono text-muted-foreground', t('Usado: ', 'Used: ') + fmtBytes(h.diskRoot.usedBytes)),
        el('p', 'font-mono text-muted-foreground', t('Livre: ', 'Free: ') + fmtBytes(h.diskRoot.availableBytes))
      );
      const netBox = el('div', 'space-y-1.5');
      netBox.append(
        el('p', 'text-foreground/90 font-semibold', t('Rede Externa', 'External Network')),
        el('p', 'font-mono text-muted-foreground', 'RX: ' + fmtBytes(h.network.rxBytesPerSec) + '/s'),
        el('p', 'font-mono text-muted-foreground', 'TX: ' + fmtBytes(h.network.txBytesPerSec) + '/s'),
        el('p', 'font-mono text-muted-foreground', t('TCP ativos: ', 'Active TCP: ') + (h.network.tcpCurrEstab ?? '—'))
      );
      byId('host-breakdown').replaceChildren(memBox, diskBox, netBox);
      byId('host-nvme').replaceChildren(simpleTable(
        [t('Dispositivo', 'Device'), 'Temp.', t('Desgaste', 'Wear'), 'Spare', t('Erros Mídia', 'Media Errors'), 'I/O Busy', 'Status'],
        (h.nvme || []).map((n) => [
          n.device,
          (n.temperatureC ?? '—') + ' °C',
          (n.percentageUsed ?? '—') + ' %',
          (n.availableSpare ?? '—') + ' %',
          n.mediaErrors ?? '—',
          n.ioUtilPercent !== null && n.ioUtilPercent !== undefined ? n.ioUtilPercent + '%' : '—',
          badge(n.smartOk !== false && (n.mediaErrors ?? 0) === 0, 'OK', t('ALERTA', 'ALERT'))
        ])
      ));
    }

    function renderContainers(d) {
      if (!d || !d.containers) return;
      const filter = (byId('container-filter')?.value || '').trim().toLowerCase();
      const projs = (d.containers.byProject || []).slice(0, 15).map((p) => {
        const c = el('div', 'rounded-xl bg-muted/35 border border-border/80 p-3');
        c.append(el('p', 'text-[11px] text-muted-foreground truncate', p.project), el('p', 'text-lg font-bold text-foreground mt-0.5', p.count));
        return c;
      });
      byId('containers-projects').replaceChildren(...projs);

      const memList = (d.containers.topMemory || []).filter((x) => !filter || (x.name + ' ' + x.project).toLowerCase().includes(filter));
      const cpuList = (d.containers.topCpu || []).filter((x) => !filter || (x.name + ' ' + x.project).toLowerCase().includes(filter));
      const maxMem = Math.max(1, ...memList.map((x) => x.bytes || 0));
      const maxCpu = Math.max(1, ...cpuList.map((x) => x.percent || 0));
      byId('containers-mem').replaceChildren(...barList(memList, (x) => x.bytes || 0, maxMem, 'bg-purple-500', (x) => fmtBytes(x.bytes)));
      byId('containers-cpu').replaceChildren(...barList(cpuList, (x) => x.percent || 0, maxCpu, 'bg-cyan-500', (x) => (x.percent ?? 0) + '%'));
    }

    function renderBackups(d) {
      if (!d || !d.backups) return;
      const b = d.backups;
      const loc = localeCode();
      const stateText = b.running ? t('Em andamento', 'Running') : b.lastSuccess ? t('Sucesso', 'Success') : t('Falha', 'Failed');
      const stateColor = b.running ? 'text-clinical-600 dark:text-clinical-500' : b.lastSuccess ? 'text-status-success' : 'text-status-danger';
      byId('backups-kpis').replaceChildren(
        kpiCard(t('Status PQC Restic', 'PQC Restic Status'), stateText, t('Falhas: ', 'Failures: ') + (b.lastFailures ?? '—'), stateColor),
        kpiCard(t('Bancos Enviados', 'Databases Backed Up'), b.itemsOk ?? '—', t('Duração: ', 'Duration: ') + fmtDuration(b.lastDurationSeconds), 'text-foreground'),
        kpiCard('Snapshots R2', b.snapshots ?? '—', t('Deduplicação: ', 'Deduplication: ') + (b.dedupRatio ?? '—') + 'x', 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Tamanho no R2', 'R2 Storage Size'), fmtBytes(b.repoBytes), t('Bruto: ', 'Raw: ') + fmtBytes(b.repoUncompressedBytes), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Última Execução', 'Last Run'), b.lastEndTimestamp ? new Date(b.lastEndTimestamp * 1000).toLocaleDateString(loc) : '—', fmtEpoch(b.lastEndTimestamp), 'text-foreground'),
        kpiCard(t('Último Sucesso', 'Last Success'), b.lastSuccessTimestamp ? new Date(b.lastSuccessTimestamp * 1000).toLocaleDateString(loc) : '—', fmtEpoch(b.lastSuccessTimestamp), 'text-status-success')
      );
      const en = getLang() === 'en';
      byId('backups-items').replaceChildren(simpleTable(
        [
          t('Banco / Dump (', 'Database / Dump (') + (b.topItems || []).length + ')',
          t('Sistema', 'System'),
          t('Criado em', 'Created At'),
          t('Lido', 'Read'),
          t('Novo no R2', 'New on R2'),
          t('Duração', 'Duration')
        ],
        (b.topItems || []).map((i) => [
          el('span', 'break-all', i.item),
          el('span', 'px-1.5 py-0.5 rounded bg-clinical-500/12 text-clinical-600 dark:text-clinical-500 border border-clinical-500/25 text-[10px] whitespace-nowrap', en ? (i.systemNameEn || i.systemName || i.systemSlug || '—') : (i.systemName || i.systemSlug || '—')),
          el('span', 'whitespace-nowrap', fmtEpoch(i.createdAtTimestamp ?? b.lastEndTimestamp)),
          el('span', 'whitespace-nowrap', fmtBytes(i.readBytes)),
          el('span', 'whitespace-nowrap', fmtBytes(i.newBytes)),
          el('span', 'whitespace-nowrap', fmtDuration(i.durationSeconds))
        ])
      ));
      byId('backups-coolify').replaceChildren(simpleTable(
        [t('Banco Coolify', 'Coolify Database'), t('Sistema', 'System'), 'S3/R2', t('Último Sucesso', 'Last Success'), 'Status'],
        (b.coolifyS3 || []).map((cb) => [
          el('span', 'break-all', cb.database),
          el('span', 'px-1.5 py-0.5 rounded bg-clinical-500/12 text-clinical-600 dark:text-clinical-500 border border-clinical-500/25 text-[10px] whitespace-nowrap', en ? (cb.systemNameEn || cb.systemName || cb.systemSlug || '—') : (cb.systemName || cb.systemSlug || '—')),
          el('span', 'whitespace-nowrap', cb.s3 ? t('Sim', 'Yes') : t('Não', 'No')),
          el('span', 'whitespace-nowrap', fmtEpoch(cb.lastSuccessTimestamp)),
          badge(!cb.lastFailed, 'OK', t('FALHA', 'FAILED'))
        ])
      ));
    }

    function renderSecurity(d) {
      if (!d || !d.security) return;
      const s = d.security;
      byId('sec-kpis').replaceChildren(
        kpiCard(t('Decisões CrowdSec', 'CrowdSec Decisions'), s.crowdsecActiveDecisions ?? '—', s.crowdsecOk === false ? t('Consulta falhou', 'Query failed') : t('IPS ativo', 'Active IPS'), s.crowdsecOk === false ? 'text-status-danger' : 'text-status-success'),
        kpiCard(t('Falhas SSH (10m)', 'SSH Failures (10m)'), s.sshFailures10m ?? '—', t('Logins OK: ', 'Successful logins: ') + (s.sshLogins10m ?? '—'), (s.sshFailures10m ?? 0) > 20 ? 'text-status-warning' : 'text-foreground'),
        kpiCard('Logins SSH (10m)', s.sshLogins10m ?? '—', t('Apenas chave pública', 'Public key only'), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('UID 0 Extras', 'Extra UID 0 Accounts'), s.extraUid0Accounts ?? '—', t('Esperado: 0', 'Expected: 0'), (s.extraUid0Accounts ?? 0) > 0 ? 'text-status-danger' : 'text-status-success'),
        kpiCard(t('Arquivos Vigiados', 'Watched Files (FIM)'), s.watchedFiles ?? '—', t('Integridade FIM', 'FIM integrity'), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Uso Disco (SOC)', 'Disk Usage (SOC)'), (s.securityDiskPercent ?? '—') + '%', t('Threshold alerta: 85%', 'Alert threshold: 85%'), (s.securityDiskPercent ?? 0) >= 85 ? 'text-status-danger' : 'text-status-success')
      );
      const svcNodes = (s.services || []).map((x) => {
        const r = el('div', 'flex justify-between items-center px-3 py-1.5 rounded-lg bg-muted/35 border border-border/80');
        r.append(el('span', 'text-foreground font-mono text-[11px]', x.name), badge(x.active, t('ATIVO', 'ACTIVE'), t('INATIVO', 'INACTIVE')));
        return r;
      });
      byId('sec-services').replaceChildren(...(svcNodes.length ? svcNodes : [el('p', 'text-muted-foreground', t('Sem métricas de serviços.', 'No service metrics.'))]));

      const hNodes = (s.hermesGates || []).map((g) => {
        const r = el('div', 'flex justify-between items-center px-3 py-1.5 rounded-lg bg-muted/35 border border-border/80');
        r.append(el('span', 'text-foreground font-mono text-[11px]', g.unit), badge(g.ok, 'OK', t('FALHA', 'FAILED')));
        return r;
      });
      byId('sec-hermes').replaceChildren(...(hNodes.length ? hNodes : [el('p', 'text-muted-foreground', t('Sem métricas Hermes.', 'No Hermes metrics.'))]));

      renderSecSystemFocusCard();
      renderSecurityEvents();
    }

    function parseCollectorStateEvents(rawState) {
      if (!rawState || typeof rawState !== 'string') return [];
      const lines = rawState.split(/\\r?\\n/).map((l) => l.trim()).filter(Boolean).reverse();
      const parsed = [];
      for (const line of lines) {
        if (/^manutencao:/i.test(line)) continue;
        const m = /^(\\d{2}\\/\\d{2}\\s+\\d{2}:\\d{2})\\s+(\\S+)\\s+([^|]+?)(?:\\s+\\|\\s+(.*))?$/.exec(line);
        if (m) {
          const sev = m[2].trim();
          const title = m[3].trim();
          const detail = (m[4] || '').trim();
          parsed.push({
            when: m[1],
            severity: sev,
            label: '[' + sev + '] ' + title,
            detail,
            value: 1
          });
        } else {
          parsed.push({
            when: '',
            severity: 'info',
            label: t('Histórico Coletor', 'Collector History'),
            detail: line,
            value: 1
          });
        }
      }
      return parsed;
    }

    function getSecSystemFilter() {
      return byId('sec-sys-filter')?.value || 'all';
    }

    function secMatchSystem(text, sys) {
      if (!sys || sys === 'all') return true;
      const hay = String(text || '').toLowerCase();
      const sysObj = (lastOverview?.systems || []).find((x) => x.slug === sys);
      const tokens = [sys, ...(sysObj?.projects || []), sysObj?.name || '']
        .map((t) => String(t || '').toLowerCase().trim())
        .filter((t) => t.length >= 3);
      return tokens.some((tok) => hay.includes(tok));
    }

    function renderSecSystemFocusCard() {
      const card = byId('sec-sys-focus-card');
      const badgeEl = byId('sec-sys-filter-badge');
      if (!card) return;
      const sys = getSecSystemFilter();
      if (sys === 'all') {
        card.classList.add('hidden');
        if (badgeEl) badgeEl.textContent = t('Escopo: Servidor EVEO Global (12 sistemas)', 'Scope: Entire EVEO Server (12 systems)');
        return;
      }
      const s = (lastOverview?.systems || []).find((x) => x.slug === sys);
      if (!s) {
        card.classList.add('hidden');
        return;
      }
      const en = getLang() === 'en';
      const sysName = en ? (s.nameEn || s.name) : s.name;
      if (badgeEl) badgeEl.textContent = t('Escopo filtrado: ', 'Filtered scope: ') + sysName + ' (' + sys + ')';
      card.classList.remove('hidden');

      const hdr = el('div', 'flex flex-wrap items-center justify-between gap-2');
      hdr.append(
        el('div', 'text-sm font-bold text-foreground flex items-center gap-2', sysName + ' · ' + t('Postura Individual de Segurança & Zero Trust', 'Individual Security & Zero Trust Posture')),
        actionButton(t('Abrir Página do Sistema →', 'Open System Page →'), 'px-2.5 py-1 rounded-lg bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-semibold cursor-pointer', () => openSystem(sys, true))
      );
      const kpiRow = el('div', 'grid grid-cols-2 md:grid-cols-4 gap-3');
      const pqc = lastSecLive?.pqcStatus || {};
      const edge = pqc.edge || {};
      const zt = pqc.zeroTrust || {};
      const isAios = sys === 'aios-ars-matraix';
      const allProbes = lastOverview?.platforms?.probes || [];
      const sysProbes = allProbes.filter((pr) => secMatchSystem((pr.target || '') + ' ' + (pr.system || '') + ' ' + (pr.name || ''), sys));
      const probesUp = sysProbes.filter((pr) => pr.up).length;
      const projLabel = (s.projects && s.projects.length) ? s.projects.join(', ') : sys;
      kpiRow.append(
        kpiCard(t('Containers Ativos', 'Active Containers'), String(s.containers ?? 0), projLabel + ' · ' + fmtBytes(s.memoryBytes), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Túnel & TLS PQC', 'Tunnel & TLS PQC'), edge.cloudflaredPqc ? 'ML-KEM-768 (' + (edge.pqcPercent ?? 0) + '%)' : 'OFF', edge.traefikTls13 ? 'Traefik TLS 1.3' : 'TLS 1.2', edge.cloudflaredPqc ? 'text-status-success' : 'text-status-warning'),
        kpiCard(t('Rate Limit & Headers', 'Rate Limit & Headers'), (zt.traefikHeaders && zt.traefikRateLimit) ? 'HSTS · 120/s' : 'PARCIAL', t('InFlight 100 · SAMEORIGIN · nosniff', 'InFlight 100 · SAMEORIGIN · nosniff'), (zt.traefikHeaders && zt.traefikRateLimit) ? 'text-status-success' : 'text-status-warning'),
        kpiCard(t('Isolamento & Sondas', 'Isolation & Probes'), isAios ? (zt.sandboxIsolated ? 'Sandboxes + Qdrant 403' : 'Parcial') : ('Redes: ' + (zt.isolatedNetworksCount ?? 0) + ' · R2 (' + (s.backupsCount ?? 0) + ')'), sysProbes.length ? ('Sondas: ' + probesUp + ' / ' + sysProbes.length) : t('Sem sonda HTTP', 'No HTTP probe'), (!sysProbes.length || probesUp === sysProbes.length) ? 'text-status-success' : 'text-status-warning')
      );
      card.replaceChildren(hdr, kpiRow);
    }

    function renderSecurityEvents() {
      const box = byId('sec-events');
      if (!box) return;
      const loc = localeCode();
      const sysFilter = getSecSystemFilter();
      const s = lastOverview?.security || {};
      const promEvents = [
        ...(s.summary || []).map((x) => ({ label: t('Resumo: ', 'Summary: ') + x.label, detail: x.detail || '', when: '', value: x.value })),
        ...(s.events || [])
      ];
      const historyEvents = parseCollectorStateEvents(lastSecLive?.live?.collectorState);
      const dbEvents = (lastSecLive?.persistedEvents || []).map((pe) => {
        const d = pe.details || {};
        const when = d.when || new Date(pe.timestamp).toLocaleString(loc);
        const title = d.title || pe.eventType;
        const det = d.detail || (pe.sourceIp && pe.sourceIp !== '127.0.0.1' ? ('IP: ' + pe.sourceIp + (pe.targetService ? ' · ' + pe.targetService : '') + ' · ' + pe.actionTaken) : (pe.targetService || pe.actionTaken || ''));
        return {
          when,
          severity: pe.severity,
          label: '[DB · ' + pe.severity + '] ' + title,
          detail: det,
          value: 1
        };
      });
      const combined = [];
      const seen = new Set();
      for (const ev of [...promEvents, ...historyEvents, ...dbEvents]) {
        const sig = (ev.when || '') + '|' + (ev.detail || ev.label || '');
        if (seen.has(sig)) continue;
        seen.add(sig);
        if (sysFilter !== 'all' && !secMatchSystem((ev.label || '') + ' ' + (ev.detail || ''), sysFilter)) continue;
        combined.push(ev);
      }
      const evNodes = combined.slice(0, 45).map((e) => {
        const r = el('div', 'px-3 py-2 rounded-lg bg-muted/35 border border-border/80 space-y-0.5');
        const top = el('div', 'flex justify-between items-center gap-2');
        top.append(
          el('span', 'text-foreground font-semibold text-[11px]', e.label),
          el('span', 'font-mono text-muted-foreground text-[10px] shrink-0', e.when || ('val=' + (e.value ?? '1')))
        );
        r.append(top);
        if (e.detail) r.append(el('p', 'font-mono text-[10px] text-muted-foreground break-all', e.detail));
        return r;
      });
      box.replaceChildren(...(evNodes.length ? evNodes : [el('p', 'text-muted-foreground', t('Sem eventos SOC recentes ou guardados.', 'No recent or archived SOC events.'))]));
    }

    function detectDbServiceKind(name) {
      const n = String(name || '').toLowerCase();
      if (n.includes('pgbouncer')) return ['pgbouncer', 'PgBouncer Pooler'];
      if (n.includes('timescale')) return ['timescaledb', 'TimescaleDB'];
      if (n.includes('postgres')) return ['postgresql', 'PostgreSQL'];
      if (n.includes('redis') || n.includes('valkey')) return ['redis', 'Redis / Valkey'];
      if (n.includes('neo4j')) return ['neo4j', 'Neo4j Graph'];
      if (n.includes('qdrant')) return ['qdrant', 'Qdrant Vector'];
      if (n.includes('minio') || n.includes('silo')) return ['minio', 'MinIO / Silo S3'];
      if (n.includes('emqx')) return ['emqx', 'EMQX MQTT'];
      return ['other', t('Outros', 'Other')];
    }

    function renderStorageDatabases(d) {
      if (!hasDomLists || !d) return;
      const en = getLang() === 'en';
      const dbs = d.containers?.databases || [];
      const sysSel = byId('storage-db-sys-filter');
      const svcSel = byId('storage-db-svc-filter');
      const searchEl = byId('storage-db-search');
      const countEl = byId('storage-db-count');

      const sysEntries = new Map();
      for (const db of dbs) {
        const slug = db.systemSlug || 'coolify-core';
        if (!sysEntries.has(slug)) {
          sysEntries.set(slug, en ? (db.systemNameEn || db.systemName || slug) : (db.systemName || slug));
        }
      }
      if (sysSel) {
        const prevSys = sysSel.value || 'all';
        const sysOpts = [el('option', '', t('Todos os sistemas', 'All systems'))];
        sysOpts[0].value = 'all';
        for (const [slug, label] of sysEntries.entries()) {
          const opt = el('option', '', label);
          opt.value = slug;
          sysOpts.push(opt);
        }
        sysSel.replaceChildren(...sysOpts);
        sysSel.value = sysEntries.has(prevSys) ? prevSys : 'all';
      }

      const selectedSys = sysSel?.value || 'all';
      const scopedBySys = selectedSys === 'all' ? dbs : dbs.filter((db) => (db.systemSlug || 'coolify-core') === selectedSys);

      const svcEntries = new Map();
      for (const db of scopedBySys) {
        const [k, label] = detectDbServiceKind(db.name);
        if (!svcEntries.has(k)) svcEntries.set(k, label);
      }
      if (svcSel) {
        const prevSvc = svcSel.value || 'all';
        const svcOpts = [el('option', '', t('Todos os serviços', 'All services'))];
        svcOpts[0].value = 'all';
        for (const [k, label] of svcEntries.entries()) {
          const opt = el('option', '', label);
          opt.value = k;
          svcOpts.push(opt);
        }
        svcSel.replaceChildren(...svcOpts);
        svcSel.value = svcEntries.has(prevSvc) ? prevSvc : 'all';
      }

      const selectedSvc = svcSel?.value || 'all';
      const q = (searchEl?.value || '').trim().toLowerCase();
      const filtered = scopedBySys.filter((db) => {
        if (selectedSvc !== 'all' && detectDbServiceKind(db.name)[0] !== selectedSvc) return false;
        if (q && !(db.name + ' ' + (db.environment || '') + ' ' + (db.systemName || '')).toLowerCase().includes(q)) return false;
        return true;
      });
      if (countEl) countEl.textContent = filtered.length + ' / ' + dbs.length;

      if (!filtered.length) {
        byId('storage-dbs').replaceChildren(el('p', 'text-muted-foreground text-xs py-2', t('Nenhum container de banco/serviço corresponde ao filtro selecionado.', 'No database/service containers match the selected filter.')));
        return;
      }

      const dbGroups = new Map();
      for (const db of filtered) {
        const slug = db.systemSlug || 'coolify-core';
        let g = dbGroups.get(slug);
        if (!g) {
          g = {
            slug,
            name: en ? (db.systemNameEn || db.systemName || slug) : (db.systemName || slug),
            items: [],
            ram: 0,
            disk: 0,
            hasDisk: false
          };
          dbGroups.set(slug, g);
        }
        g.items.push(db);
        g.ram += db.memoryBytes || 0;
        if (db.diskBytes != null) {
          g.disk += db.diskBytes;
          g.hasDisk = true;
        }
      }
      const groupNodes = [];
      for (const g of dbGroups.values()) {
        const card = el('div', 'rounded-xl border border-border/80 bg-muted/20 p-3 space-y-2');
        const hdr = el('div', 'flex flex-wrap justify-between items-center gap-2 pb-2 border-b border-border/60');
        const link = el('a', 'text-xs font-bold text-foreground hover:text-clinical-500 flex items-center gap-2', g.name);
        link.href = '/sistemas/' + g.slug;
        link.addEventListener('click', (e) => {
          e.preventDefault();
          openSystem(g.slug, true);
        });
        const meta = el('div', 'flex flex-wrap items-center gap-3 font-mono text-[11px] text-muted-foreground');
        meta.append(
          el('span', '', g.items.length + ' ' + t(g.items.length === 1 ? 'banco/serviço' : 'bancos/serviços', g.items.length === 1 ? 'db/store' : 'dbs/stores')),
          el('span', '', 'RAM: ' + fmtBytes(g.ram)),
          el('span', 'text-foreground font-semibold', t('Disco: ', 'Disk: ') + (g.hasDisk ? fmtBytes(g.disk) : '—'))
        );
        hdr.append(link, meta);
        const tbl = simpleTable(
          [t('Container (Banco / Cache / Object Store)', 'Container (DB / Cache / Object Store)'), t('Serviço', 'Service'), 'RAM Working Set', 'CPU %', t('Disco no Servidor', 'Server Disk'), t('Detalhe Disco', 'Disk Breakdown')],
          g.items.map((db) => {
            const dp = [];
            if ((db.diskVolumesBytes || 0) > 0) dp.push('Vols ' + fmtBytes(db.diskVolumesBytes));
            if ((db.diskBindsBytes || 0) > 0) dp.push('Dirs ' + fmtBytes(db.diskBindsBytes));
            if ((db.diskContainersBytes || 0) > 0) dp.push('RW ' + fmtBytes(db.diskContainersBytes));
            const svcLabel = detectDbServiceKind(db.name)[1];
            return [
              db.name + (db.environment ? ' (' + db.environment + ')' : ''),
              el('span', 'px-1.5 py-0.5 rounded bg-muted text-[10px] text-foreground whitespace-nowrap', svcLabel),
              fmtBytes(db.memoryBytes),
              (db.cpuPercent ?? 0) + '%',
              el('span', 'font-mono font-semibold text-foreground', db.diskBytes != null ? fmtBytes(db.diskBytes) : '—'),
              dp.join(' · ') || '—'
            ];
          })
        );
        card.append(hdr, tbl);
        groupNodes.push(card);
      }
      const wrap = el('div', 'space-y-3');
      wrap.append(...groupNodes);
      byId('storage-dbs').replaceChildren(wrap);
    }

    function renderNetworkAndStorage(d) {
      if (!d || !d.host) return;
      const net = d.host.network || {};
      const tr = d.traefik || {};
      const sc = tr.statusRps || {};
      byId('net-kpis').replaceChildren(
        kpiCard('Throughput RX', fmtBytes(net.rxBytesPerSec) + '/s', t('Interface externa host', 'External host NIC'), 'text-status-success'),
        kpiCard('Throughput TX', fmtBytes(net.txBytesPerSec) + '/s', t('Saída host EVEO', 'EVEO host egress'), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Traefik Edge', (tr.rps ?? '—') + ' req/s', t('Latência p95: ', 'p95 latency: ') + (tr.p95Ms ?? '—') + ' ms', 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('TCP Sockets InUse', net.tcpInuse ?? '—', 'CurrEstab: ' + (net.tcpCurrEstab ?? '—'), 'text-foreground'),
        kpiCard('HTTP 4xx / 5xx Edge', (sc.c4xx ?? 0) + ' / ' + (sc.c5xx ?? 0), '2xx/s: ' + (sc.c2xx ?? 0) + ' · 3xx/s: ' + (sc.c3xx ?? 0), (sc.c5xx ?? 0) > 1 ? 'text-status-danger' : 'text-status-warning'),
        kpiCard(t('Retransmissões TCP', 'TCP Retransmits'), net.tcpRetransPerSec ?? '—', 'ListenOverflows/s: ' + (net.listenOverflowsPerSec ?? '—'), 'text-clinical-600 dark:text-clinical-500')
      );

      byId('net-traefik').replaceChildren(simpleTable(
        [t('Router Traefik', 'Traefik Router'), t('Taxa (req/s)', 'Rate (req/s)')],
        (tr.topRouters || []).map((r) => [el('span', 'break-all', r.router), el('span', 'whitespace-nowrap', r.rps ?? '—')])
      ));

      byId('net-firewall').replaceChildren(simpleTable(
        [t('Camada / Controle', 'Layer / Control'), t('Configuração / Regra', 'Configuration / Rule'), 'Status'],
        [
          [
            t('Túnel Cloudflare PQC', 'Cloudflare PQC Tunnel'),
            el('span', 'break-words', 'cloudflared.service -> localhost:443 (X25519MLKEM768)'),
            badge(true, 'PQC TLS 1.3', 'PQC TLS 1.3')
          ],
          [
            'SSH Admin Hardened',
            el('span', 'break-words', t('2247/tcp · PasswordAuth=no · sntrup761x25519 · UFW 10.0.1.0/24', '2247/tcp · PasswordAuth=no · sntrup761x25519 · UFW 10.0.1.0/24')),
            badge(true, 'HARDENED', 'HARDENED')
          ],
          [
            t('Borda Docker (DOCKER-USER)', 'Docker Edge (DOCKER-USER)'),
            el('span', 'break-words', 'DOCKER_EXT_GUARD + CROWDSEC_CHAIN'),
            badge(true, t('ATIVO', 'ACTIVE'), t('ATIVO', 'ACTIVE'))
          ],
          [
            'Traefik Proxy (:8080)',
            el('span', 'break-words', t('Fechada externamente · coleta interna coolify', 'Closed externally · internal coolify scrape only')),
            badge(true, t('ISOLADO', 'ISOLATED'), t('ISOLADO', 'ISOLATED'))
          ],
          [
            t('Rotas Qdrant (*.sslip.io)', 'Qdrant Routes (*.sslip.io)'),
            el('span', 'break-words', t('Bloqueio HTTP/HTTPS 403 (priority 10000)', 'HTTP/HTTPS 403 block (priority 10000)')),
            badge(true, t('403 BLOQ.', '403 BLOCKED'), t('403 BLOQ.', '403 BLOCKED'))
          ]
        ]
      ));

      const h = d.host;
      byId('storage-kpis').replaceChildren(
        kpiCard(t('Disco Raiz / Usado', 'Root Disk / Used'), (h.diskRoot.usedPercent ?? '—') + '%', fmtBytes(h.diskRoot.usedBytes) + ' / ' + fmtBytes(h.diskRoot.totalBytes), 'text-status-warning'),
        kpiCard(t('Memória Disponível', 'Available Memory'), fmtBytes(h.memory.availableBytes), 'Shared: ' + fmtBytes(h.memory.sharedBytes), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Swap (cryptswap_lvm)', (h.swap.usedPercent ?? '—') + '%', fmtBytes(h.swap.usedBytes) + t(' de ', ' of ') + fmtBytes(h.swap.totalBytes), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Bancos Monitorados', 'Monitored Databases'), (d.containers?.databases || []).length, 'Dumps Restic OK: ' + (d.backups?.itemsOk ?? '—'), 'text-status-success')
      );

      const nvmeByShort = new Map((h.nvme || []).map((n) => [n.device.replace('/dev/', ''), n]));
      byId('storage-disk-io').replaceChildren(simpleTable(
        [t('Dispositivo', 'Device'), 'Reads/s', 'Writes/s', 'I/O Busy %', 'Temp.', t('Desgaste %', 'Wear %'), 'SMART'],
        (h.diskIo || []).map((io) => {
          const sm = nvmeByShort.get(io.device);
          return [
            io.device,
            io.readsPerSec ?? '—',
            io.writesPerSec ?? '—',
            (io.utilPercent ?? '—') + '%',
            sm ? (sm.temperatureC ?? '—') + ' °C' : '—',
            sm ? (sm.percentageUsed ?? '—') + ' %' : '—',
            sm ? badge(sm.smartOk !== false, 'OK', t('ALERTA', 'ALERT')) : 'RAID'
          ];
        })
      ));

      renderStorageDatabases(d);

      const alerts = d.alerts || [];
      const aNodes = alerts.map((a) => {
        const box = el('div', 'px-3 py-2 rounded-lg border ' + (a.severity === 'critical' ? 'log-row-error border-status-danger/35' : a.severity === 'warn' ? 'log-row-warn border-status-warning/35' : 'log-row-info border-border'));
        const top = el('div', 'flex justify-between items-center gap-2');
        top.append(
          el('span', 'text-foreground font-semibold text-[11px]', a.title),
          el('span', 'font-mono text-[10px] text-muted-foreground shrink-0', '[' + a.source + ']')
        );
        box.append(top, el('p', 'font-mono text-[10px] text-muted-foreground mt-0.5 break-all', a.detail));
        return box;
      });
      byId('ops-alerts-list')?.replaceChildren(...(aNodes.length ? aNodes : [el('p', 'text-status-success text-xs', t('Nenhum alerta ativo nas fontes Prometheus/Blackbox/Dados/SOC.', 'No active alerts across Prometheus/Blackbox/Data/SOC sources.'))]));

      const triageHost = byId('ops-triage-history');
      if (triageHost) {
        const recs = (d.triageRecords || []).slice(0, 20);
        const stMeta = {
          auto_corrected: ['CORRIGIDA', 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'],
          false_positive: ['FALSO POSITIVO', 'bg-sky-500/15 text-sky-400 border-sky-500/35'],
          suppressed: ['SUPRIMIDA', 'bg-muted text-muted-foreground border-border'],
          confirmed: ['CONFIRMADA', 'bg-rose-500/15 text-rose-400 border-rose-500/35'],
          open: ['ABERTA', 'bg-amber-500/15 text-amber-400 border-amber-500/35']
        };
        const tNodes = recs.map((r) => {
          const [lbl, cls] = stMeta[r.status] || stMeta.open;
          const row = el('div', 'px-2.5 py-2 rounded-lg bg-muted/30 border border-border/70 flex flex-wrap items-center justify-between gap-2');
          const left = el('div', 'min-w-0 flex-1');
          left.append(
            el('p', 'font-semibold text-foreground truncate', '[' + r.source + '] ' + r.title),
            el('p', 'text-[10px] font-mono text-muted-foreground truncate', (r.verificationNote || r.detail || '—'))
          );
          const right = el('div', 'flex items-center gap-1.5 shrink-0');
          right.append(el('span', 'px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold ' + cls, lbl));
          if (r.status === 'open' || r.status === 'confirmed') {
            right.append(actionButton('Falso Positivo', 'px-2 py-0.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-[10px] font-semibold', async () => {
              await postJson('/api/v1/ops/anomalies/' + r.id + '/triage', { status: 'false_positive', note: 'Marcado manualmente pelo operador' });
              await loadMetrics();
            }));
          }
          row.append(left, right);
          return row;
        });
        triageHost.replaceChildren(...(tNodes.length ? tNodes : [el('p', 'text-muted-foreground text-[11px]', '—')]));
      }
    }

    function renderPlatforms(d) {
      if (!d || !d.platforms) return;
      const en = getLang() === 'en';
      const grafanaBase = ((d.catalog && d.catalog.principal) || []).find((x) => String(x.url || '').includes('grafana'))?.url || 'https://grafana.arsdatascience.com';
      const probes = d.platforms.probes || [];
      const gridHost = byId('plat-grafana-grid');
      if (gridHost && Array.isArray(d.systems) && d.systems.length) {
        const gTiles = [];
        const globalCard = el('a', 'link-tile rounded-xl bg-clinical-500/10 border border-clinical-500/35 p-3 block');
        globalCard.href = grafanaBase + '/d/eveo-all-systems-360/';
        globalCard.target = '_blank';
        globalCard.rel = 'noopener noreferrer';
        const gTop = el('div', 'flex items-center justify-between gap-2');
        gTop.append(
          el('strong', 'text-foreground', t('Visão Global 360° (12 Ecossistemas)', 'Global 360° (12 Ecosystems)')),
          badge(probes.every((p) => p.up), probes.length + ' PROBES', 'ALERTA')
        );
        globalCard.append(gTop, el('p', 'text-[11px] text-muted-foreground mt-1', t('Matriz consolidada de saúde, sondas HTTP, containers e alertas de todo o servidor.', 'Consolidated fleet health, HTTP probes, containers and alerts across the entire server.')));
        gTiles.push(globalCard);

        for (const sys of d.systems) {
          const cnt = sys.containers ?? 0;
          const sysProbes = probes.filter((p) => p.system === sys.slug);
          const probesOk = sysProbes.length ? sysProbes.every((p) => p.up) : true;
          const card = el('div', 'rounded-xl bg-muted/35 border border-border p-3 flex flex-col justify-between gap-2');
          const top = el('div', '');
          const hdr = el('div', 'flex items-center justify-between gap-2');
          hdr.append(
            el('strong', 'text-foreground truncate', en ? (sys.nameEn || sys.name) : sys.name),
            badge(cnt > 0 && probesOk, cnt + ' UP', cnt === 0 ? 'DOWN' : 'DEGRADED')
          );
          const sub = el('p', 'text-[11px] text-muted-foreground mt-1',
            cnt + ' ' + t('containers', 'containers') + ' · ' +
            (sys.cpuPercent ?? 0) + '% CPU · ' +
            fmtBytes(sys.memoryBytes || 0) + ' · ' +
            sysProbes.length + ' ' + t('sondas', 'probes')
          );
          top.append(hdr, sub);
          const acts = el('div', 'flex flex-wrap items-center gap-2 pt-1');
          const ga = el('a', 'px-2 py-1 rounded bg-clinical-500/12 hover:bg-clinical-500/20 text-clinical-600 dark:text-clinical-500 border border-clinical-500/30 text-[10px] font-mono', 'Grafana 360°');
          ga.href = sys.grafanaUrl || (grafanaBase + '/d/eveo-all-systems-360/');
          ga.target = '_blank';
          ga.rel = 'noopener noreferrer';
          const sa = el('a', 'px-2 py-1 rounded glass-card hover:bg-muted text-[10px] font-mono text-foreground', t('Detalhe 360°', '360° Detail'));
          sa.href = '/sistemas/' + sys.slug;
          acts.append(ga, sa);
          card.append(top, acts);
          gTiles.push(card);
        }
        gridHost.replaceChildren(...gTiles);
      }

      const pNodes = probes.map((p) => {
        const r = el('div', 'flex flex-wrap justify-between items-center gap-2 px-3 py-2 rounded-lg bg-muted/35 border border-border/80');
        const left = el('div', 'flex items-center gap-2 min-w-0 flex-1');
        if (p.system) left.append(el('span', 'px-1.5 py-0.5 rounded bg-clinical-500/12 text-clinical-600 dark:text-clinical-500 border border-clinical-500/25 font-mono text-[10px] shrink-0', p.system));
        left.append(el('span', 'text-foreground font-mono text-[11px] truncate', p.instance));
        const right = el('div', 'flex items-center gap-2 font-mono text-[10px] shrink-0');
        right.append(
          el('span', 'text-muted-foreground', 'HTTP ' + (p.httpStatus ?? '—')),
          el('span', 'text-muted-foreground', (p.latencyMs ?? '—') + 'ms'),
          el('span', 'text-muted-foreground', 'SSL ' + (p.sslDaysRemaining ?? '—') + 'd'),
          badge(p.up, 'ONLINE', 'OFFLINE')
        );
        r.append(left, right);
        return r;
      });
      byId('plat-probes').replaceChildren(...(pNodes.length ? pNodes : [el('p', 'text-muted-foreground', t('Sem sondas configuradas.', 'No probes configured.'))]));

      const fNodes = (d.platforms.dataFreshness || []).map((f) => {
        const r = el('div', 'flex justify-between items-center gap-2 px-3 py-2 rounded-lg bg-muted/35 border border-border/80');
        r.append(
          el('span', 'text-foreground font-mono text-[11px] truncate', f.name),
          el('span', 'text-muted-foreground font-mono text-[11px]', (f.ageHours ?? '—') + 'h / lim ' + (f.limitHours ?? '—') + 'h'),
          badge(!f.delayed, t('EM DIA', 'FRESH'), t('ATRASADO', 'DELAYED'))
        );
        return r;
      });
      byId('plat-freshness').replaceChildren(...(fNodes.length ? fNodes : [el('p', 'text-muted-foreground', t('Sem métricas de frescor.', 'No freshness metrics.'))]));

      const prjNodes = (d.containers?.byProject || []).map((p) => {
        const c = el('div', 'rounded-xl bg-muted/35 border border-border/80 p-3');
        c.append(el('p', 'text-[11px] text-muted-foreground truncate', p.project), el('p', 'text-xl font-bold text-foreground mt-0.5', p.count));
        return c;
      });
      byId('plat-projects').replaceChildren(...prjNodes);
    }

    function renderCatalog(d) {
      if (!d || !d.catalog) return;
      const en = getLang() === 'en';
      const host = byId('catalog-sections');
      const section = (title, items) => {
        const wrap = el('div', 'glass-card rounded-2xl p-5 space-y-3');
        wrap.append(el('h3', 'text-sm font-bold text-foreground', title));
        const grid = el('div', 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3');
        grid.append(...items.map(buildLinkTile));
        wrap.append(grid);
        return wrap;
      };
      const stackWrap = el('div', 'glass-card rounded-2xl p-5 space-y-3');
      stackWrap.append(
        el('h3', 'text-sm font-bold text-foreground', t('Pilha Interna de Observabilidade', 'Internal Observability Stack')),
        simpleTable(
          [t('Serviço', 'Service'), 'Container', t('Função', 'Role'), 'Endpoint'],
          (d.catalog.observabilityStack || []).map((s) => [s.name, s.container, en ? (s.roleEn || s.role) : s.role, s.scrapeEndpoint || t('interno', 'internal')])
        )
      );
      const gDash = d.catalog.grafanaDashboards || [];
      const cNative = d.catalog.coolifyNative || [];
      host.replaceChildren(
        section(t('Principais', 'Primary Consoles'), d.catalog.principal || []),
        section(t('Dashboards do Grafana', 'Grafana Dashboards') + ' (' + gDash.length + ')', gDash),
        section(t('Painéis Nativos do Coolify', 'Coolify Native Panels') + ' (' + cNative.length + ')', cNative),
        stackWrap
      );
    }

    async function getJson(path) {
      const response = await fetch(path);
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.json();
    }

    function renderMetrics(data) {
      if (!data) {
        for (const id of ['kpi-completed', 'kpi-active', 'kpi-builds', 'kpi-memory']) byId(id).textContent = '—';
        byId('readiness').textContent = t('Dados indisponíveis', 'Data unavailable');
        return;
      }
      byId('kpi-completed').textContent = data.tasks.simulated;
      byId('kpi-active').textContent = data.tasks.queued;
      byId('kpi-builds').textContent = data.builds.simulated;
      byId('kpi-memory').textContent = data.system.memory.rssMb + ' MB';
      byId('readiness').textContent = t('Painel 360° ativo', '360° Dashboard active');
    }

    async function loadMetrics() {
      try {
        const data = await getJson('/api/v1/metrics');
        lastMetrics = data;
        renderMetrics(data);
      } catch {
        lastMetrics = null;
        renderMetrics(null);
      }
    }

    function jobCard(job, target) {
      const card = document.createElement('div');
      card.className = 'p-3 rounded-lg bg-muted/35 border border-border/80';
      const title = document.createElement('strong');
      title.className = 'text-xs font-semibold text-foreground';
      title.textContent = job.name;
      const details = document.createElement('p');
      details.className = 'text-[11px] text-muted-foreground mt-1 font-mono';
      const stPair = STATUS_LABELS[job.status];
      const stText = stPair ? stPair[getLang() === 'en' ? 1 : 0] : job.status;
      details.textContent = [stText, target, job.id].join(' · ');
      card.append(title, details);
      return card;
    }

    function renderJobs(kind, targetField, data) {
      const container = byId(kind + '-container');
      if (!container) return;
      if (!data) {
        container.textContent = t('Histórico indisponível.', 'History unavailable.');
        return;
      }
      const cards = data[kind].map(job => jobCard(job, job[targetField]));
      container.replaceChildren(...cards);
      if (cards.length === 0) container.textContent = t('Nenhum registro.', 'No records.');
    }

    async function loadJobs(kind, targetField) {
      try {
        const data = await getJson('/api/v1/' + kind);
        lastJobs[kind] = data;
        renderJobs(kind, targetField, data);
      } catch {
        lastJobs[kind] = null;
        renderJobs(kind, targetField, null);
      }
    }

    let overviewInFlight = null;
    async function loadOverview() {
      if (overviewInFlight) return overviewInFlight;
      lastOverviewFetchedAt = Date.now();
      overviewInFlight = (async () => {
        try {
          const d = await getJson('/api/v1/observability/overview');
          if (!d || !d.host) return;
          lastOverview = d;
          renderOverview(d);
          renderHost(d);
          renderContainers(d);
          renderBackups(d);
          renderSecurity(d);
          renderNetworkAndStorage(d);
          renderPlatforms(d);
          renderCatalog(d);
          const lu = byId('last-updated');
          if (lu) lu.textContent = new Date().toLocaleTimeString(localeCode());
        } catch {
          // Keep previous UI state
        } finally {
          overviewInFlight = null;
        }
      })();
      return overviewInFlight;
    }

    async function loadSeries() {
      lastSeriesFetchedAt = Date.now();
      const series = getSeriesColors();
      const defs = [
        ['cpu', series[0]],
        ['ram', series[1]],
        ['load', series[3]],
        ['net_rx', series[2]],
        ['traefik_rps', series[4]],
        ['swap', series[5]]
      ];
      await Promise.all(defs.map(async ([metric, color]) => {
        try {
          const data = await getJson('/api/v1/observability/series?metric=' + metric + '&range=' + currentRange);
          lastSeriesData[metric] = data;
          renderSparkline('chart-' + metric, data.points, color, data.unit);
        } catch {
          // ignore
        }
      }));
    }

    function renderUptimeAndTempo(kuma, tempo) {
      if (!hasDomLists || !kuma || !tempo) return;
      const tr = lastOverview?.traefik || {};
      byId('uptime-kpis').replaceChildren(
        kpiCard(t('Monitores Kuma UP', 'Kuma Monitors UP'), kuma.available ? kuma.up + ' / ' + kuma.total : t('Indisponível', 'Unavailable'), 'Offline: ' + (kuma.down ?? '—'), kuma.down > 0 ? 'text-status-danger' : 'text-status-success'),
        kpiCard('Traefik Edge RPS', tr.rps ?? '—', '2xx/s: ' + (tr.statusRps?.c2xx ?? '—') + ' · 5xx/s: ' + (tr.statusRps?.c5xx ?? '—'), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Latência p95 Edge', 'Edge p95 Latency'), (tr.p95Ms ?? '—') + ' ms', t('Janela 5m Traefik', 'Traefik 5m window'), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Grafana Tempo Traces', tempo.available ? (tempo.traces?.length ?? 0) : t('Indisponível', 'Unavailable'), 'OTel Collector -> Tempo:3200', 'text-status-warning')
      );
      byId('uptime-kuma-table').replaceChildren(simpleTable(
        ['Monitor', t('Tipo', 'Type'), t('Alvo', 'Target'), 'Ping', 'Uptime 24h', 'Status', t('Mensagem', 'Message')],
        (kuma.monitors || []).map((m) => [
          m.name,
          m.type,
          m.target,
          m.pingMs !== null && m.pingMs !== undefined ? m.pingMs + 'ms' : '—',
          m.uptime24h !== null && m.uptime24h !== undefined ? m.uptime24h + '%' : '—',
          badge(m.status === 'up', 'UP', m.status === 'pending' ? 'PEND' : 'DOWN'),
          m.message || 'OK'
        ])
      ));
      byId('uptime-traefik-routers').replaceChildren(simpleTable(
        [t('Router Traefik', 'Traefik Router'), 'req/s'],
        (tr.topRouters || []).map((r) => [r.router, r.rps ?? '—'])
      ));
      const traceRows = (tempo.traces || []).map((trItem) => {
        let tm = '—';
        if (trItem.timestamp) {
          try {
            tm = new Date(trItem.timestamp).toLocaleTimeString(localeCode(), { hour12: false });
          } catch {
            tm = String(trItem.timestamp).slice(11, 19);
          }
        }
        return [
          trItem.traceId.slice(0, 12),
          trItem.service,
          trItem.operation,
          (trItem.durationMs ?? '—') + 'ms',
          trItem.spans ?? '—',
          tm
        ];
      });
      if (!tempo.available) {
        byId('uptime-tempo-traces').replaceChildren(el('p', 'text-xs text-status-warning py-3', t('Grafana Tempo indisponível no endpoint interno (:3200).', 'Grafana Tempo unavailable on internal endpoint (:3200).')));
      } else if (!traceRows.length) {
        byId('uptime-tempo-traces').replaceChildren(el('p', 'text-xs text-muted-foreground py-3', t('Aguardando primeiros spans OTLP em otel-collector:4318/v1/traces.', 'Waiting for first OTLP spans on otel-collector:4318/v1/traces.')));
      } else {
        byId('uptime-tempo-traces').replaceChildren(simpleTable(
          ['Trace ID', t('Serviço', 'Service'), t('Operação', 'Operation'), t('Duração', 'Duration'), 'Spans', t('Hora', 'Time')],
          traceRows
        ));
      }
    }

    async function loadUptimeAndTempo() {
      if (!hasDomLists) return;
      try {
        const [kuma, tempo] = await Promise.all([
          getJson('/api/v1/observability/kuma').catch(() => ({ available: false, total: 0, up: 0, down: 0, monitors: [] })),
          getJson('/api/v1/observability/tempo').catch(() => ({ available: false, traces: [] }))
        ]);
        lastKumaTempo = { kuma, tempo };
        renderUptimeAndTempo(kuma, tempo);
      } catch {
        // ignore
      }
    }

    function renderPqcAndWireGuard(p) {
      if (!hasDomLists || !p) return;
      const ssh = p.ssh || {};
      const edge = p.edge || {};
      const wg = p.wireguard || {};
      const zt = p.zeroTrust || {};
      const peers = wg.peers || [];

      byId('sec-pqc-kpis')?.replaceChildren(
        kpiCard(t('Borda ML-KEM-768', 'Edge ML-KEM-768'), (edge.pqcPercent ?? 0) + '%', (edge.pqcSampleHits ?? 0) + '/' + (edge.pqcSampleTotal ?? 0) + ' ' + t('sessões PQC', 'PQC sessions'), edge.cloudflaredPqc ? 'text-status-success' : 'text-status-danger'),
        kpiCard('SSH PQC KEX', ssh.pqc ? 'sntrup761' : 'OFF', (ssh.allowRules || []).length + ' ' + t('regras UFW (sem Anywhere)', 'UFW rules (no Anywhere)'), (ssh.pqc && ssh.denyAnywhere) ? 'text-status-success' : 'text-status-warning'),
        kpiCard('Traefik Edge TLS', edge.traefikTls13 ? 'TLS 1.3' : 'TLS 1.2', edge.traefikPqcCurve ? 'X25519MLKEM768 ativo' : 'Sem curva ML-KEM', (edge.traefikTls13 && edge.traefikPqcCurve) ? 'text-clinical-600 dark:text-clinical-500' : 'text-status-warning'),
        kpiCard('WireGuard wg0', wg.up ? 'UP :' + (wg.port || 51820) : 'DOWN', peers.length + ' peer(s) · PSK 256-bit', wg.up ? 'text-status-success' : 'text-status-warning')
      );

      byId('sec-pqc-badges')?.replaceChildren(
        badge(Boolean(ssh.pqc), 'SSH PQC: sntrup761', 'SSH PQC: OFF'),
        badge(Boolean(edge.cloudflaredPqc), 'Cloudflared PQC: ON', 'Cloudflared PQC: OFF'),
        badge(Boolean(edge.traefikTls13 && edge.traefikPqcCurve), 'Traefik TLS 1.3 + ML-KEM', 'Traefik TLS 1.2'),
        badge(Boolean(ssh.denyAnywhere), 'SSH Deny-by-Default', 'SSH Anywhere'),
        badge(Boolean(wg.up), 'WireGuard wg0: UP', 'WireGuard: DOWN'),
        badge(Boolean(zt.traefikHeaders && zt.traefikRateLimit), 'Traefik HSTS + RateLimit', 'Traefik: Sem Headers'),
        badge(Boolean(zt.qdrantRoutesBlocked && zt.sandboxIsolated && zt.previewIsolated), 'Zero Trust Docker: OK', 'Docker: Parcial')
      );

      byId('sec-pqc-matrix')?.replaceChildren(simpleTable(
        [t('Camada / Controle', 'Layer / Control'), t('Configuração Ativa', 'Active Configuration'), 'Status'],
        [
          [
            t('Túnel Cloudflare PQC', 'Cloudflare PQC Tunnel'),
            el('span', 'break-words', 'TUNNEL_POST_QUANTUM=true · X25519MLKEM768'),
            badge(Boolean(edge.cloudflaredPqc), 'PQC ATIVO', 'INATIVO')
          ],
          [
            'Traefik Edge TLS',
            el('span', 'break-words', 'minVersion: VersionTLS13 · X25519MLKEM768 (' + (edge.pqcPercent ?? 0) + '% amostra)'),
            badge(Boolean(edge.traefikTls13 && edge.traefikPqcCurve), 'TLS 1.3 PQC', 'VERIFICAR')
          ],
          [
            t('Traefik Rate Limit & InFlight', 'Traefik Rate Limit & InFlight'),
            el('span', 'break-words', 'enterprise-ratelimit (120 req/s · burst 240) + enterprise-inflight (100)'),
            badge(Boolean(zt.traefikRateLimit), 'GLOBAL ATIVO', 'INATIVO')
          ],
          [
            t('Security Headers Globais', 'Global Security Headers'),
            el('span', 'break-words', 'HSTS 1 ano · X-Content-Type-Options: nosniff · Referrer-Policy · SAMEORIGIN'),
            badge(Boolean(zt.traefikHeaders), 'APLICADO', 'AUSENTE')
          ],
          [
            'SSH Admin (2247/tcp)',
            el('span', 'break-words', (ssh.kex || '—').split(',')[0] + ' · ' + (ssh.allowRules || []).length + ' regra(s) UFW'),
            badge(Boolean(ssh.pqc && ssh.denyAnywhere), 'PQC + RESTRITO', 'REVISAR')
          ],
          [
            t('Segmentação Docker & Sandboxes', 'Docker Segmentation & Sandboxes'),
            el('span', 'break-words', (zt.isolatedNetworksCount ?? 0) + ' redes no proxy · aios-sandbox-net + aios-preview-net isoladas'),
            badge(Boolean(zt.sandboxIsolated && zt.previewIsolated), 'ISOLADO', 'COMPARTILHADO')
          ],
          [
            'Qdrant *.sslip.io',
            el('span', 'break-words', t('Bloqueio HTTP/HTTPS 403 no proxy', 'HTTP/HTTPS 403 proxy block')),
            badge(Boolean(zt.qdrantRoutesBlocked), '403 BLOQ.', 'EXPOSTO')
          ]
        ]
      ));

      byId('sec-wg-peers')?.replaceChildren(simpleTable(
        ['Peer (PublicKey)', 'PSK PQC', 'AllowedIPs', 'Endpoint', 'RX / TX'],
        peers.map((pr) => [
          el('span', 'font-mono text-[11px]', pr.publicKey),
          badge(Boolean(pr.presharedKey), 'PSK 256b', 'NO PSK'),
          pr.allowedIps,
          pr.endpoint || '—',
          fmtBytes(pr.rxBytes) + ' / ' + fmtBytes(pr.txBytes)
        ])
      ));

      byId('sec-global-summary')?.replaceChildren(simpleTable(
        [t('Domínio de Segurança', 'Security Domain'), t('Resumo Ao Vivo', 'Live Summary'), 'Status'],
        [
          [
            t('Borda Cloudflare & Traefik', 'Cloudflare Edge & Traefik'),
            'TUNNEL_POST_QUANTUM=true · TLS 1.3 ML-KEM (' + (edge.pqcPercent ?? 0) + '%) · HSTS + RateLimit 120/s',
            badge(Boolean(edge.cloudflaredPqc && edge.traefikTls13 && zt.traefikHeaders && zt.traefikRateLimit), 'PQC + HARDENED', 'VERIFICAR')
          ],
          [
            'OpenSSH Admin (2247/tcp)',
            (ssh.kex || '—').split(',')[0] + ' · ' + (ssh.allowRules || []).length + ' ' + t('IPs permitidos', 'allowed IPs'),
            badge(Boolean(ssh.pqc && ssh.denyAnywhere), 'PQC + RESTRITO', 'REVISAR')
          ],
          [
            'WireGuard VPN (wg0)',
            (wg.up ? 'wg0 UP :' + (wg.port || 51820) : 'wg0 DOWN') + ' · ' + peers.length + ' peer(s) PSK 256b',
            badge(Boolean(wg.up), 'ATIVO', 'INATIVO')
          ],
          [
            t('Zero Trust Docker & Qdrant', 'Docker Zero Trust & Qdrant'),
            t('Sandboxes isolados + Qdrant 403 proxy block', 'Isolated sandboxes + Qdrant 403 proxy block'),
            badge(Boolean(zt.sandboxIsolated && zt.previewIsolated && zt.qdrantRoutesBlocked), 'PROTEGIDO', 'PARCIAL')
          ]
        ]
      ));

      byId('sec-ssh-rules')?.replaceChildren(...((ssh.allowRules || []).length
        ? (ssh.allowRules || []).map((r) => el('div', 'px-3 py-1.5 rounded-lg bg-muted/40 border border-border text-foreground', r))
        : [el('p', 'text-muted-foreground', t('Nenhuma regra encontrada.', 'No rules found.'))]
      ));

      const sysFilter = getSecSystemFilter();
      const sysList = (lastOverview?.systems || []).filter((s) => sysFilter === 'all' || s.slug === sysFilter);
      const en = getLang() === 'en';
      byId('sec-pqc-systems')?.replaceChildren(simpleTable(
        [t('Sistema', 'System'), 'Containers', t('Borda Túnel PQC', 'PQC Tunnel Edge'), 'Traefik TLS 1.3', 'RateLimit & Headers', t('Isolamento / Rede', 'Isolation / Network'), 'Status'],
        sysList.map((s) => {
          const isAios = s.slug === 'aios-ars-matraix';
          const isoTxt = isAios
            ? (zt.sandboxIsolated && zt.previewIsolated ? t('Sandboxes + Qdrant 403', 'Sandboxes + Qdrant 403') : t('Parcial', 'Partial'))
            : t('Rede Projeto + DOCKER_EXT_GUARD', 'Project Net + DOCKER_EXT_GUARD');
          const rlTxt = (zt.traefikHeaders && zt.traefikRateLimit) ? '120/s · HSTS · SAMEORIGIN' : 'PARCIAL';
          return [
            el('span', 'font-semibold text-foreground', en ? (s.nameEn || s.name) : s.name),
            String(s.containers ?? 0),
            edge.cloudflaredPqc ? 'X25519MLKEM768' : 'OFF',
            edge.traefikTls13 ? 'VersionTLS13' : 'TLS 1.2',
            rlTxt,
            isoTxt,
            badge(Boolean(edge.cloudflaredPqc && edge.traefikTls13 && zt.traefikHeaders && zt.traefikRateLimit), 'HARDENED', 'VERIFICAR')
          ];
        })
      ));
      renderSecSystemFocusCard();
    }

    function renderEbpfRuntime(ebpfData) {
      if (!hasDomLists) return;
      const stEl = byId('sec-ebpf-status');
      const evEl = byId('sec-ebpf-events');
      if (!stEl || !evEl) return;
      if (!ebpfData || !ebpfData.available) {
        stEl.textContent = t('Sensor Falco eBPF indisponível no momento.', 'Falco eBPF sensor currently unavailable.');
        evEl.replaceChildren(el('p', 'text-xs text-muted-foreground', '—'));
        return;
      }
      const sysFilter = getSecSystemFilter();
      const all = Array.isArray(ebpfData.events) ? ebpfData.events : [];
      const filtered = sysFilter === 'all' ? all : all.filter((e) => e.systemSlug === sysFilter);
      stEl.textContent = 'Engine: ' + (ebpfData.engine || 'modern_ebpf') + ' · Sensor: ' + (ebpfData.active ? 'ATIVO (kernel syscalls)' : 'INATIVO') + ' · ' + filtered.length + t(' evento(s) recentes', ' recent event(s)');

      if (!filtered.length) {
        evEl.replaceChildren(el('p', 'text-xs text-status-success py-3 text-center', t('Nenhuma anomalia de syscall/container detectada pelo Falco eBPF para o filtro atual.', 'No syscall/container anomalies detected by Falco eBPF for current filter.')));
        return;
      }
      const tbl = el('table', 'w-full text-left border-collapse text-[11px]');
      const thead = el('thead', 'sticky top-0 bg-card border-b border-border text-muted-foreground uppercase text-[10px]');
      const hr = el('tr', '');
      for (const h of [t('Prioridade', 'Priority'), 'MITRE ATT&CK', t('Regra / Processo', 'Rule / Process'), t('Sistema / Container', 'System / Container'), t('Ação', 'Action')]) hr.append(el('th', 'py-1.5 px-2 font-semibold', h));
      thead.append(hr);
      const tbody = el('tbody', 'divide-y divide-border/60');
      for (const ev of filtered.slice(0, 60)) {
        const tr = el('tr', 'hover:bg-muted/35');
        const prioCls = /critical|alert|emergency|error/i.test(ev.priority) ? 'bg-rose-500/20 text-rose-400 border-rose-500/40' : 'bg-amber-500/20 text-amber-400 border-amber-500/40';
        const tdP = el('td', 'py-1.5 px-2 whitespace-nowrap');
        tdP.append(el('span', 'px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold ' + prioCls, ev.priority));
        const tdM = el('td', 'py-1.5 px-2 font-mono text-[10px] text-muted-foreground', [ev.mitreTechnique, ev.mitreTactic].filter(Boolean).join(' · ') || 'Runtime Syscall');
        const tdR = el('td', 'py-1.5 px-2');
        tdR.append(el('div', 'font-semibold text-foreground', ev.ruleName), el('div', 'text-[10px] font-mono text-muted-foreground truncate max-w-[300px]', ev.output));
        const tdS = el('td', 'py-1.5 px-2 font-mono');
        tdS.append(el('div', 'text-foreground', ev.systemSlug), el('div', 'text-[10px] text-muted-foreground', ev.containerName + (ev.processName ? ' (' + ev.processName + ')' : '')));
        const tdA = el('td', 'py-1.5 px-2 whitespace-nowrap');
        if (ev.acknowledged) {
          tdA.append(badge(true, 'ACK', 'ACK'));
        } else {
          tdA.append(actionButton('Ack', 'px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] font-bold', async () => {
            await postJson('/api/v1/p0/ebpf/' + encodeURIComponent(ev.eventHash) + '/ack', {});
            loadSecurityLive();
          }));
        }
        tr.append(tdP, tdM, tdR, tdS, tdA);
        tbody.append(tr);
      }
      tbl.append(thead, tbody);
      evEl.replaceChildren(tbl);
    }

    function renderCveTracker(cveData) {
      if (!hasDomLists) return;
      const kpisEl = byId('sec-cve-kpis');
      const sysEl = byId('sec-cve-systems');
      const findEl = byId('sec-cve-findings');
      const metaEl = byId('sec-cve-meta');
      if (!kpisEl || !sysEl || !findEl || !metaEl) return;

      if (!cveData || !cveData.available) {
        metaEl.textContent = t('Scanner OSV.dev indisponível ou aguardando primeira coleta.', 'OSV.dev scanner unavailable or awaiting initial scan.');
        kpisEl.replaceChildren();
        sysEl.replaceChildren(el('p', 'text-muted-foreground', '—'));
        findEl.replaceChildren(el('p', 'text-xs text-muted-foreground', t('Nenhum dado de CVE disponível no momento.', 'No CVE data available yet.')));
        return;
      }

      const loc = localeCode();
      const sysFilter = getSecSystemFilter();
      const sevFilter = byId('sec-cve-sev-filter')?.value || 'ALL';
      const allFindings = Array.isArray(cveData.findings) ? cveData.findings : [];
      const sysFiltered = sysFilter === 'all' ? allFindings : allFindings.filter((f) => f.systemSlug === sysFilter);
      const filtered = sevFilter === 'ALL' ? sysFiltered : sysFiltered.filter((f) => String(f.severity || '').toUpperCase() === sevFilter);

      let crit = 0, high = 0, med = 0, low = 0;
      if (sysFilter === 'all' && cveData.summary) {
        crit = Number(cveData.summary.critical || 0);
        high = Number(cveData.summary.high || 0);
        med = Number(cveData.summary.medium || 0);
        low = Number(cveData.summary.low || 0);
      } else {
        for (const f of sysFiltered) {
          const s = String(f.severity || '').toUpperCase();
          if (s === 'CRITICAL') crit++;
          else if (s === 'HIGH') high++;
          else if (s === 'MEDIUM') med++;
          else low++;
        }
      }
      const totalCount = sysFilter === 'all' && cveData.summary ? Number(cveData.summary.total || (crit + high + med + low)) : sysFiltered.length;
      const scannedStr = cveData.scannedAt ? new Date(cveData.scannedAt).toLocaleString(loc) : '—';
      metaEl.textContent = t('Última varredura: ', 'Last scan: ') + scannedStr +
        ' · ' + (cveData.containersScanned ?? 0) + ' containers · ' +
        (cveData.uniquePackagesScanned ?? 0) + t(' pacotes únicos · ', ' unique packages · ') +
        Math.round((cveData.durationMs ?? 0) / 1000) + 's';

      kpisEl.replaceChildren(
        kpiCard(t('Total CVEs', 'Total CVEs'), totalCount, sysFilter === 'all' ? ((cveData.summary?.affectedSystems ?? 0) + t(' sistemas afetados', ' affected systems')) : sysFilter, totalCount > 0 ? 'text-foreground' : 'text-status-success'),
        kpiCard(t('Críticas (CRITICAL)', 'Critical'), crit, 'CVSS >= 9.0', crit > 0 ? 'text-rose-500' : 'text-status-success'),
        kpiCard(t('Altas (HIGH)', 'High'), high, 'CVSS 7.0 - 8.9', high > 0 ? 'text-amber-500' : 'text-status-success'),
        kpiCard(t('Médias (MEDIUM)', 'Medium'), med, 'CVSS 4.0 - 6.9', med > 0 ? 'text-yellow-500' : 'text-muted-foreground'),
        kpiCard(t('Baixas (LOW)', 'Low'), low, 'CVSS < 4.0', 'text-muted-foreground')
      );

      const bySystem = Array.isArray(cveData.bySystem) ? cveData.bySystem : [];
      const sysNodes = bySystem.map((s) => {
        const active = sysFilter === s.systemSlug;
        const row = el('button', 'w-full text-left flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ' + (active ? 'bg-clinical-500/15 border-clinical-500 text-foreground' : 'bg-card/60 border-border/70 hover:bg-muted/60 text-foreground'));
        row.type = 'button';
        row.addEventListener('click', () => {
          const sel = byId('sec-sys-filter');
          if (sel) {
            sel.value = active ? 'all' : s.systemSlug;
            sel.dispatchEvent(new Event('change'));
          }
        });
        const left = el('span', 'font-mono font-semibold truncate', s.systemSlug);
        const right = el('span', 'flex items-center gap-1 shrink-0 font-mono text-[10px]');
        if (s.critical > 0) right.append(el('span', 'px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-400 font-bold', s.critical + 'C'));
        if (s.high > 0) right.append(el('span', 'px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 font-bold', s.high + 'H'));
        right.append(el('span', 'text-muted-foreground', String(s.total)));
        row.append(left, right);
        return row;
      });
      sysEl.replaceChildren(...(sysNodes.length ? sysNodes : [el('p', 'text-muted-foreground', t('Nenhum sistema com CVEs detectadas.', 'No systems with CVEs detected.'))]));

      const sevBadgeCls = (sev) => {
        const u = String(sev || '').toUpperCase();
        if (u === 'CRITICAL') return 'bg-rose-500/20 text-rose-400 border-rose-500/40';
        if (u === 'HIGH') return 'bg-amber-500/20 text-amber-400 border-amber-500/40';
        if (u === 'MEDIUM') return 'bg-yellow-500/20 text-yellow-400 border-yellow-500/40';
        return 'bg-muted text-muted-foreground border-border';
      };

      const shown = filtered.slice(0, 120);
      if (!shown.length) {
        findEl.replaceChildren(el('p', 'text-xs text-status-success py-4 text-center', t('Nenhuma CVE encontrada para o filtro selecionado.', 'No CVEs found for the selected filter.')));
        return;
      }

      const tbl = el('table', 'w-full text-left border-collapse text-[11px]');
      const thead = el('thead', 'sticky top-0 bg-card border-b border-border text-muted-foreground uppercase text-[10px]');
      const hdrRow = el('tr', '');
      for (const h of [t('Severidade', 'Severity'), 'CVE / OSV', t('Sistema / Container', 'System / Container'), t('Pacote (Instalado → Fix)', 'Package (Installed → Fix)'), t('Resumo', 'Summary')]) {
        hdrRow.append(el('th', 'py-1.5 px-2 font-semibold', h));
      }
      thead.append(hdrRow);
      const tbody = el('tbody', 'divide-y divide-border/60');
      for (const f of shown) {
        const tr = el('tr', 'hover:bg-muted/35');
        const tdSev = el('td', 'py-1.5 px-2 whitespace-nowrap');
        const sevLabel = String(f.severity || 'LOW').toUpperCase() + (f.cvssScore ? ' (' + Number(f.cvssScore).toFixed(1) + ')' : '');
        tdSev.append(el('span', 'px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold ' + sevBadgeCls(f.severity), sevLabel));

        const tdId = el('td', 'py-1.5 px-2 whitespace-nowrap font-mono');
        const cveTxt = f.cveId || f.osvId || '—';
        if (f.referenceUrl) {
          const a = el('a', 'text-clinical-500 hover:underline font-semibold', cveTxt);
          a.href = f.referenceUrl;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          tdId.append(a);
        } else {
          tdId.textContent = cveTxt;
        }

        const tdSys = el('td', 'py-1.5 px-2 font-mono');
        tdSys.append(el('div', 'font-semibold text-foreground', f.systemSlug || '—'), el('div', 'text-[10px] text-muted-foreground truncate max-w-[170px]', f.containerName || '—'));

        const tdPkg = el('td', 'py-1.5 px-2 font-mono');
        const pkgLine = (f.packageName || '—') + '@' + (f.installedVersion || '?');
        const fixLine = f.fixedVersion ? ('→ ' + f.fixedVersion) : t('sem fix upstream', 'no upstream fix');
        tdPkg.append(el('div', 'text-foreground', pkgLine), el('div', 'text-[10px] ' + (f.fixedVersion ? 'text-status-success' : 'text-muted-foreground'), '[' + (f.ecosystem || '?') + '] ' + fixLine));

        const tdSum = el('td', 'py-1.5 px-2 text-muted-foreground max-w-[260px] truncate', f.summary || '—');
        tdSum.title = f.summary || '';

        tr.append(tdSev, tdId, tdSys, tdPkg, tdSum);
        tbody.append(tr);
      }
      tbl.append(thead, tbody);
      const wrap = el('div', 'space-y-1.5');
      wrap.append(tbl);
      if (filtered.length > shown.length) {
        wrap.append(el('p', 'text-[10px] text-muted-foreground text-right font-mono', t('Exibindo ', 'Showing ') + shown.length + ' / ' + filtered.length + t(' CVEs (filtre por sistema ou severidade para refinar).', ' CVEs (filter by system or severity to refine).')));
      }
      findEl.replaceChildren(wrap);
    }

    function renderSecurityLive(res) {
      if (!hasDomLists || !res) return;
      if (res.pqcStatus) renderPqcAndWireGuard(res.pqcStatus);
      const loc = localeCode();
      if (!res.available || !res.live) {
        byId('sec-live-summary').textContent = t('Ops-agent indisponível: ', 'Ops-agent unavailable: ') + (res.error || t('verifique OPS_AGENT_TOKEN', 'check OPS_AGENT_TOKEN'));
      } else {
        const live = res.live;
        const cs = live.crowdsec || {};
        const f2b = live.fail2ban || {};
        const fw = live.firewall || {};
        const dbBlacklist = res.blacklistedIps || [];
        const dbActiveCount = dbBlacklist.filter((b) => b.isActive).length;
        byId('sec-live-summary').textContent =
          t('CrowdSec decisões: ', 'CrowdSec decisions: ') + (cs.activeDecisionsCount ?? 0) +
          ' (bouncers: ' + (cs.bouncers?.length ?? 0) + ', chain drops: ' + (cs.chainBlockedPackets ?? 0) + ')' +
          t(' | Fail2ban sshd: ', ' | Fail2ban sshd: ') + (f2b.currentlyBanned ?? 0) + t(' ban(s), falhas totais: ', ' ban(s), total failures: ') + (f2b.totalFailed ?? 0) +
          ' | DOCKER_EXT_GUARD drops: ' + (fw.dockerExtGuardDrops ?? 0) +
          t(' | Blacklist DB: ', ' | DB Blacklist: ') + dbActiveCount + t(' ativo(s)', ' active');

        const maint = live.maintenance || {};
        byId('sec-maint-status').textContent = maint.ate
          ? t('Manutenção ativa até ', 'Maintenance active until ') + new Date(maint.ate * 1000).toLocaleString(loc)
          : t('Modo vigilância normal (sem janela de manutenção ativa)', 'Normal surveillance mode (no active maintenance window)');

        const csNodes = [];
        for (const dec of (cs.decisions || []).slice(0, 20)) {
          const row = el('div', 'flex justify-between items-center gap-2 px-3 py-1.5 rounded-lg bg-muted/35 border border-border/80');
          row.append(
            el('span', 'font-mono text-status-danger', dec.value + ' (' + dec.duration + ')'),
            el('span', 'text-muted-foreground truncate', dec.scenario || dec.origin),
            actionButton(t('Desbanir', 'Unban'), 'px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px]', () => {
              runSecurityAction({ action: 'crowdsec_unban', ip: String(dec.value) }, t('Desbanir ', 'Unban ') + dec.value);
            })
          );
          csNodes.push(row);
        }
        for (const ip of (f2b.bannedIps || [])) {
          const row = el('div', 'flex justify-between items-center gap-2 px-3 py-1.5 rounded-lg bg-muted/35 border border-status-warning/35');
          row.append(
            el('span', 'font-mono text-status-warning', 'Fail2ban SSH: ' + ip),
            actionButton(t('Desbanir SSH', 'Unban SSH'), 'px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px]', () => {
              runSecurityAction({ action: 'fail2ban_unban', ip }, t('Desbanir Fail2ban ', 'Unban Fail2ban ') + ip);
            })
          );
          csNodes.push(row);
        }
        for (const bl of dbBlacklist.slice(0, 15)) {
          const row = el('div', 'flex justify-between items-center gap-2 px-3 py-1.5 rounded-lg bg-muted/35 border border-border/80 text-[11px]');
          row.append(
            el('span', 'font-mono ' + (bl.isActive ? 'text-status-danger' : 'text-muted-foreground'), '[DB Blacklist] ' + bl.ipAddress + ' (' + bl.offenseCount + 'x)'),
            el('span', 'text-muted-foreground truncate', bl.reason || '—'),
            badge(bl.isActive, t('ATIVO', 'ACTIVE'), t('HISTÓRICO', 'EXPIRED'))
          );
          csNodes.push(row);
        }
        for (const al of (cs.alerts || []).slice(0, 10)) {
          const row = el('div', 'px-3 py-1.5 rounded-lg bg-muted/35 border border-border/80 text-[11px]');
          row.append(el('span', 'font-mono text-clinical-600 dark:text-clinical-500', '[' + (al.country || '?') + ' ' + (al.sourceIp || '—') + '] '), el('span', 'text-foreground/90', al.scenario || 'alert'));
          csNodes.push(row);
        }
        for (const kl of (fw.recentBlocks || []).slice(0, 8)) {
          csNodes.push(el('div', 'px-2.5 py-1 rounded bg-muted/40 border border-border/70 font-mono text-[10px] text-muted-foreground break-all', kl));
        }
        byId('sec-crowdsec-live').replaceChildren(...(csNodes.length ? csNodes : [el('p', 'text-muted-foreground', t('Nenhum banimento local ou bloqueio recente.', 'No local bans or recent firewall blocks.'))]));
      }

      const sysFilter = getSecSystemFilter();
      const secLogNodes = (res.logs || [])
        .filter((entry) => sysFilter === 'all' || secMatchSystem((entry.container || '') + ' ' + (entry.line || ''), sysFilter))
        .map((entry) => {
        const row = el('div', 'px-2.5 py-1.5 rounded log-row-' + (entry.level === 'error' ? 'error' : entry.level === 'warn' ? 'warn' : 'info'));
        const meta = el('div', 'flex gap-2 text-[10px] text-muted-foreground');
        meta.append(el('span', 'text-muted-foreground', entry.ts.replace('T', ' ').slice(0, 19)), el('span', 'text-status-danger', entry.container));
        row.append(meta, el('div', 'text-foreground break-all', entry.line));
        return row;
      });
      byId('sec-loki-logs').replaceChildren(...(secLogNodes.length ? secLogNodes : [el('p', 'text-muted-foreground', t('Sem eventos SSH/HTTP de ameaça recentes no Loki.', 'No recent SSH/HTTP threat events in Loki.'))]));
      renderCveTracker(res.cveTracker);
      renderEbpfRuntime(res.ebpfRuntime);
      renderSecurityEvents();
    }

    async function loadSecurityLive() {
      if (!hasDomLists) return;
      try {
        const res = await getJson('/api/v1/security/live');
        lastSecLive = res;
        renderSecurityLive(res);
      } catch {
        // ignore
      }
    }

    function renderOpsLive(res) {
      if (!hasDomLists || !res) return;
      const loc = localeCode();
      const live = res.live;
      if (res.available && live) {
        const mem = live.memory || {};
        byId('ops-kpis').replaceChildren(
          kpiCard('Containers Running', live.containersRunning + ' / ' + live.containersTotal, t('Anomalias: ', 'Anomalies: ') + (live.anomalies?.length ?? 0), live.anomalies?.length ? 'text-status-warning' : 'text-status-success'),
          kpiCard('Systemd Failed', (live.failedServices?.length ?? 0), t('Unidades com falha', 'Failed units'), (live.failedServices?.length ?? 0) > 0 ? 'text-status-danger' : 'text-status-success'),
          kpiCard(t('Alertas Ativos', 'Active Alerts'), (lastOverview?.alerts || []).filter((x) => x.severity !== 'info').length, t('Prometheus + Blackbox + Dados', 'Prometheus + Blackbox + Data'), 'text-status-warning'),
          kpiCard(t('RAM Disponível Host', 'Host Available RAM'), fmtBytes(mem.available), t('Swap usada: ', 'Swap used: ') + fmtBytes(mem.swapUsed), 'text-clinical-600 dark:text-clinical-500'),
          kpiCard('Watchdog IPMI', String(live.watchdog || '').includes('Started/Running') ? t('ARMADO', 'ARMED') : t('VERIFICAR', 'CHECK'), t('Reset hardware 120s', 'Hardware reset 120s'), 'text-status-success'),
          kpiCard(t('Registros Auditoria', 'Audit Records'), (res.audit?.length ?? 0), t('Tabela ops_audit_log', 'Table ops_audit_log'), 'text-clinical-600 dark:text-clinical-500')
        );
        byId('ops-watchdog-info').textContent = 'IPMI Watchdog: ' + String(live.watchdog || '—').replace(/\\s+/g, ' ').slice(0, 140);

        const anomNodes = (live.anomalies || []).map((c) => {
          const box = el('div', 'flex flex-wrap justify-between items-center gap-2 px-3 py-2 rounded-lg bg-muted/35 border border-status-warning/35');
          const left = el('div', 'min-w-0 flex-1');
          left.append(el('p', 'font-mono text-foreground font-semibold truncate', c.name), el('p', 'font-mono text-[10px] text-status-warning', c.status));
          const btns = el('div', 'flex gap-1.5 shrink-0');
          btns.append(
            actionButton('Logs', 'px-2 py-1 rounded bg-muted hover:bg-muted/70 text-foreground text-[10px]', () => {
              runOpsAction({ action: 'container_logs', container: c.name, tail: 80 }, 'Logs ' + c.name);
            }),
            actionButton(t('Reiniciar', 'Restart'), 'px-2 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-semibold', () => {
              const needsConfirm = /(postgres|timescale|redis|neo4j|db|minio|silo|qdrant|emqx|pgbouncer|prometheus|loki|tempo|grafana|uptime-kuma|zljexo7)/i.test(c.name);
              const isStatefulDb = /(postgres|timescale|redis|neo4j|db|minio|silo|qdrant|emqx|pgbouncer)/i.test(c.name);
              const promptTxt = isStatefulDb
                ? t('Container stateful/DB: executa CHECKPOINT prévio + SIGTERM gracioso (60s) e bloqueia se houver backup ativo. Confirmar reinício de "', 'Stateful/DB container: runs pre-CHECKPOINT + 60s graceful SIGTERM and blocks if backup is active. Confirm restart of "') + c.name + '"?'
                : t('Confirmar reinício do container "', 'Confirm restart of container "') + c.name + '"?';
              if (!confirmDangerous(promptTxt)) return;
              runOpsAction({ action: 'container_restart', container: c.name, ...(needsConfirm ? { confirm: 'CONFIRMAR' } : {}) }, t('Reiniciar ', 'Restart ') + c.name);
            })
          );
          box.append(left, btns);
          return box;
        });
        byId('ops-anomalies').replaceChildren(...(anomNodes.length ? anomNodes : [el('p', 'text-status-success', t('Todos os containers essenciais em execução normal.', 'All essential containers running normally.'))]));

        const failNodes = (live.failedServices || []).map((s) => el('p', 'font-mono text-status-danger text-[11px] bg-rose-500/10 px-2.5 py-1 rounded border border-rose-500/25', s));
        byId('ops-failed-services').replaceChildren(...(failNodes.length ? failNodes : [el('p', 'text-status-success text-[11px]', t('Nenhuma unidade systemd com falha reportada.', 'No failed systemd units reported.'))]));

        const sigNodes = (live.hermesSignatures || []).slice(0, 10).map((sg) => {
          const d = el('div', 'px-2.5 py-1.5 rounded bg-muted/35 border border-border/80 font-mono text-foreground/90 flex justify-between gap-2');
          d.append(el('span', 'truncate', sg.signature), el('span', 'text-muted-foreground shrink-0', (sg.count ?? 1) + 'x'));
          return d;
        });
        byId('ops-hermes-sigs').replaceChildren(...(sigNodes.length ? sigNodes : [el('p', 'text-muted-foreground', t('Sem assinaturas recentes.', 'No recent signatures.'))]));
      } else {
        byId('ops-anomalies').textContent = t('Ops-agent indisponível: ', 'Ops-agent unavailable: ') + (res.error || t('verifique OPS_AGENT_TOKEN', 'check OPS_AGENT_TOKEN'));
      }

      byId('ops-audit-table').replaceChildren(simpleTable(
        [t('Data/Hora', 'Timestamp'), t('Categoria', 'Category'), t('Ação', 'Action'), t('Alvo', 'Target'), 'IP', 'Status', t('Duração', 'Duration'), t('Resumo', 'Summary')],
        (res.audit || []).map((row) => [
          new Date(row.createdAt).toLocaleString(loc),
          row.category,
          row.action,
          row.target,
          row.actorIp,
          badge(row.ok, 'OK', t('FALHA (', 'FAILED (') + row.statusCode + ')'),
          (row.durationMs ?? 0) + 'ms',
          String(row.outputExcerpt || '').replace(/\\s+/g, ' ').slice(0, 90)
        ])
      ));
    }

    async function loadOpsLive() {
      if (!hasDomLists) return;
      try {
        const res = await getJson('/api/v1/ops/live');
        lastOpsLive = res;
        renderOpsLive(res);
      } catch {
        // ignore
      }
    }
`;
