/**
 * Client-side controllers for Disk Guard, Memory/Swap Guard, vCPU Guard, Team Ops Kanban/SLA, and Users RBAC.
 */
export const CLIENT_GUARDS_ADMIN_SCRIPT = `    function updateDgSelectionSummary() {
      let count = 0, bytes = 0;
      for (const c of dgState.candidates || []) {
        if (!c.protected && dgState.selected.has(c.id)) {
          count += 1;
          bytes += Number(c.sizeBytes || 0);
        }
      }
      const elSum = byId('dg-selected-summary');
      if (elSum) elSum.textContent = count + t(' selecionado(s) · ', ' selected · ') + fmtBytes(bytes) + t(' est.', ' est.');
    }

    function filteredDgCandidates() {
      const q = (byId('dg-filter')?.value || '').trim().toLowerCase();
      const cat = byId('dg-cat-filter')?.value || 'all';
      return (dgState.candidates || []).filter((c) => {
        if (cat !== 'all' && c.category !== cat) return false;
        if (q && !(c.label + ' ' + c.detail + ' ' + c.reason + ' ' + c.id).toLowerCase().includes(q)) return false;
        return true;
      });
    }

    function renderDgCandidates() {
      const host = byId('dg-candidates-table');
      if (!host) return;
      const catLabels = {
        dangling_image: 'Dangling',
        build_cache: 'Build Cache',
        old_file: t('Arquivo/Log', 'File/Log'),
        unused_image: t('Imagem s/ uso', 'Unused image'),
        exited_container: t('Container Exited', 'Exited container')
      };
      const rows = filteredDgCandidates().map((c) => {
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = !c.protected && dgState.selected.has(c.id);
        chk.disabled = Boolean(c.protected);
        chk.addEventListener('change', () => {
          if (chk.checked) dgState.selected.add(c.id);
          else dgState.selected.delete(c.id);
          updateDgSelectionSummary();
        });
        const lblWrap = el('div', 'space-y-0.5');
        lblWrap.append(el('div', 'text-foreground font-mono text-[11px] break-all', c.label));
        if (c.detail) lblWrap.append(el('div', 'text-[10px] text-muted-foreground', c.detail));
        return [
          chk,
          el('span', 'px-1.5 py-0.5 rounded bg-muted text-[10px] text-foreground', catLabels[c.category] || c.category),
          lblWrap,
          c.reason || '—',
          el('span', 'font-mono text-clinical-600 dark:text-clinical-500', c.sizeLabel || fmtBytes(c.sizeBytes))
        ];
      });
      host.replaceChildren(simpleTable([t('Sel.', 'Sel.'), t('Categoria', 'Category'), t('Item / Arquivo', 'Item / File'), t('Segurança / Motivo', 'Safety / Reason'), t('Tamanho', 'Size')], rows));
      updateDgSelectionSummary();
    }

    function renderDiskGuardChrome() {
      if (!dgState.disk) return;
      const cfg = dgState.config || {};
      const busy = Boolean(dgState.activeDeploys?.busy);
      const depBadge = badge(!busy, t('Deploys livres', 'Deploys idle'), t('Deploy ativo (', 'Active deploy (') + (dgState.activeDeploys?.count ?? 0) + ')');
      const armBadge = badge(Boolean(cfg.armed), t('ARMADO (', 'ARMED (') + (cfg.warnPct ?? 82) + '%)', t('DESARMADO', 'DISARMED'));
      const diskBadge = el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-background border border-border text-clinical-600 dark:text-clinical-500',
        t('Disco /: ', 'Disk /: ') + dgState.disk.usedPct + '% (' + dgState.disk.availGb + t(' GB livres)', ' GB free)'));
      byId('dg-status-badges')?.replaceChildren(diskBadge, armBadge, depBadge);
      const pMsg = byId('dg-policy-msg');
      if (pMsg) {
        const depNames = (dgState.activeDeploys?.deploys || []).map((x) => x.app + ' (' + x.status + ')').join(', ');
        pMsg.textContent = (cfg.lastMessage || t('Pronto', 'Ready')) + (depNames ? t(' · Em fila: ', ' · Queued: ') + depNames : '');
      }
    }

    async function loadDiskGuard(preserveSelection) {
      if (!hasDomLists) return;
      try {
        const d = await getJson('/api/v1/ops/disk-guard');
        if (!d || !d.disk) return;
        dgState.disk = d.disk;
        dgState.config = d.config || {};
        dgState.activeDeploys = d.activeDeploys || { busy: false, count: 0, deploys: [] };
        dgState.candidates = d.candidates || [];
        if (!preserveSelection) {
          dgState.selected = new Set(dgState.candidates.filter((c) => c.defaultSelected && !c.protected).map((c) => c.id));
        } else {
          const validIds = new Set(dgState.candidates.map((c) => c.id));
          dgState.selected = new Set([...dgState.selected].filter((id) => validIds.has(id)));
        }
        const cfg = dgState.config;
        if (byId('dg-armed')) byId('dg-armed').checked = Boolean(cfg.armed);
        if (byId('dg-warn-pct')) byId('dg-warn-pct').value = cfg.warnPct ?? 82;
        if (byId('dg-crit-pct')) byId('dg-crit-pct').value = cfg.critPct ?? 88;
        if (byId('dg-min-free-gb')) byId('dg-min-free-gb').value = cfg.minFreeGb ?? 250;
        if (byId('dg-respect-deploys')) byId('dg-respect-deploys').checked = cfg.respectActiveDeploys !== false;
        if (byId('dg-auto-dangling')) byId('dg-auto-dangling').checked = cfg.autoIncludeDangling !== false;
        if (byId('dg-auto-cache24h')) byId('dg-auto-cache24h').checked = cfg.autoIncludeBuildCache24h !== false;
        if (byId('dg-auto-journal')) byId('dg-auto-journal').checked = cfg.autoIncludeJournal500m !== false;
        if (byId('dg-auto-gz')) byId('dg-auto-gz').checked = Boolean(cfg.autoIncludeOldGzLogs);

        renderDiskGuardChrome();
        renderDgCandidates();
      } catch {
        const host = byId('dg-candidates-table');
        if (host) host.textContent = t('Não foi possível carregar o inventário do Disk Guard.', 'Could not load Disk Guard inventory.');
      }
    }

    function fmtMbVal(mb) {
      if (!mb) return '—';
      return mb >= 1024 && mb % 1024 === 0 ? (mb / 1024) + ' GiB' : (mb >= 1024 ? (mb / 1024).toFixed(1) + ' GiB' : mb + ' MiB');
    }

    function round64(val) {
      return Math.max(64, Math.ceil(Number(val || 64) / 64) * 64);
    }

    function fmtShortCount(n) {
      const v = Number(n || 0);
      if (v >= 1000000) return (v / 1000000).toFixed(1) + 'M';
      if (v >= 1000) return (v / 1000).toFixed(1) + 'k';
      return String(v);
    }

    function updateMemoryGuardHint() {
      const hint = byId('mg-edit-guard-hint');
      const applyBtn = byId('btn-mg-apply');
      const c = mgState.editing;
      if (!hint || !c) return;
      const mem = Number(byId('mg-edit-mem')?.value || 0);
      const res = Number(byId('mg-edit-res')?.value || 0);
      const sw = Number(byId('mg-edit-sw')?.value || 0);
      const swp = Number(byId('mg-edit-swp')?.value ?? 10);
      const curMb = (c.currentBytes || 0) / 1048576;
      const swCurMb = (c.swapUsedBytes || 0) / 1048576;
      const minSafe = c.minSafeMb || 64;
      const swExtra = Math.max(0, sw - mem);
      const needDrainMb = (swCurMb > 10 && swExtra < swCurMb) ? round64((curMb + swCurMb) * 1.25) : 0;
      let blocked = false;
      if (mem < minSafe) {
        blocked = true;
        hint.className = 'font-mono text-[11px] text-status-danger';
        hint.textContent = t('BLOQUEADO: mínimo anti-OOMKill = ', 'BLOCKED: anti-OOMKill min = ') + minSafe + ' MiB (1,35× atual)';
      } else if (needDrainMb > 0 && mem < needDrainMb) {
        blocked = true;
        hint.className = 'font-mono text-[11px] text-status-danger';
        hint.textContent = t('BLOQUEADO: drenar swap exige RAM ≥ ', 'BLOCKED: swap drain needs RAM >= ') + needDrainMb + ' MiB';
      } else if (res < 0 || res > mem) {
        blocked = true;
        hint.className = 'font-mono text-[11px] text-status-danger';
        hint.textContent = t('BLOQUEADO: reserva soft > limite rígido', 'BLOCKED: soft reservation > hard limit');
      } else if (sw < mem || sw > mem * 3) {
        blocked = true;
        hint.className = 'font-mono text-[11px] text-status-danger';
        hint.textContent = t('BLOQUEADO: Swap+RAM deve estar entre 1× e 3× RAM', 'BLOCKED: RAM+Swap must be 1x..3x RAM');
      } else if (isNaN(swp) || swp < 0 || swp > 60) {
        blocked = true;
        hint.className = 'font-mono text-[11px] text-status-danger';
        hint.textContent = t('BLOQUEADO: Swappiness deve estar entre 0 e 60', 'BLOCKED: Swappiness must be 0..60');
      } else {
        hint.className = 'font-mono text-[11px] text-status-success';
        hint.textContent = t('OK: trava 1,35× (', 'OK: 1.35x floor (') + minSafe + 'M) · Swap extra: ' + fmtMbVal(swExtra);
      }
      if (applyBtn) applyBtn.disabled = blocked;
    }

    function closeMemoryEditor() {
      const card = byId('mg-editor-card');
      const wh = byId('mg-editor-warehouse');
      if (card && wh) wh.appendChild(card);
      mgState.editing = null;
    }

    function openMemoryEditor(c, slotId, outId) {
      if (!hasDomLists || !c) return;
      const card = byId('mg-editor-card');
      const slot = byId(slotId);
      if (!card || !slot) return;
      mgState.editing = c;
      mgState.slotId = slotId;
      mgState.outId = outId;
      slot.replaceChildren(card);

      const curLimMb = c.memoryLimitBytes > 0 ? round64(c.memoryLimitBytes / 1048576) : round64(c.recommended.memoryMb);
      const curResMb = c.reservationBytes > 0 ? round64(c.reservationBytes / 1048576) : round64(c.recommended.reservationMb);
      const curSwMb = c.swapLimitBytes > 0 ? round64(c.swapLimitBytes / 1048576) : round64(c.recommended.swapTotalMb);

      byId('mg-edit-title').textContent = c.name + ' (' + c.systemSlug + ')';
      byId('mg-edit-meta').textContent =
        t('Papel: ', 'Role: ') + c.role + ' · ' + c.environment +
        t(' · Atual: ', ' · Current: ') + fmtBytes(c.currentBytes) +
        t(' · Pico: ', ' · Peak: ') + fmtBytes(c.peakBytes) +
        t(' · Swap: ', ' · Swap: ') + fmtBytes(c.swapUsedBytes) +
        ' · Coolify: ' + c.coolifyKind;

      byId('mg-edit-mem').value = curLimMb;
      byId('mg-edit-res').value = Math.min(curResMb, curLimMb);
      byId('mg-edit-sw').value = Math.max(curLimMb, curSwMb);
      byId('mg-edit-swp').value = c.coolifySwappiness !== null && c.coolifySwappiness !== undefined ? c.coolifySwappiness : c.recommended.swappiness;

      const canPersist = ['application', 'standalone_pg', 'standalone_redis'].includes(c.coolifyKind);
      const pChk = byId('mg-edit-persist');
      if (pChk) {
        pChk.disabled = !canPersist;
        pChk.checked = canPersist;
      }
      const apiBtn = byId('btn-mg-preset-api');
      if (apiBtn) {
        const isDb = c.role === 'db';
        apiBtn.disabled = isDb;
        apiBtn.title = isDb ? t('Web / API não é recomendado para bancos de dados', 'Web / API preset is disabled for databases') : '';
      }
      updateMemoryGuardHint();
    }

    function applyMemoryPreset(kind) {
      const c = mgState.editing;
      if (!c) return;
      if (kind === 'api' && c.role === 'db') return;
      const rec = c.recommended;
      const swCurMb = (c.swapUsedBytes || 0) / 1048576;
      const curMb = (c.currentBytes || 0) / 1048576;
      const swSafetyFloor = swCurMb > 10 ? round64((curMb + swCurMb) * 1.25) : 64;
      const floor = Math.max(64, round64(c.minSafeMb || 64), swCurMb > 10 ? Math.max(round64(c.minSafeMb || 64), 64) : 64);

      let mem = Math.max(floor, round64(rec.memoryMb));
      let res = Math.min(mem, round64(rec.reservationMb));
      let sw = Math.max(mem, round64(rec.swapTotalMb));
      let swp = rec.swappiness;
      if (kind === 'db') {
        mem = Math.max(floor, round64(rec.memoryMb));
        res = Math.min(mem, round64(mem * 0.45));
        sw = Math.max(mem, mem + Math.min(1024, round64(Math.max(swCurMb * 1.25, mem * 0.25))));
        swp = 1;
      } else if (kind === 'ml') {
        mem = Math.max(floor, round64(rec.memoryMb), 2048);
        res = Math.min(mem, round64(mem * 0.28));
        sw = Math.max(mem, mem + Math.min(2048, round64(Math.max(swCurMb * 1.25, mem * 0.4))));
        swp = 10;
      } else if (kind === 'api') {
        mem = Math.max(floor, round64(Math.min(rec.memoryMb, 1536)));
        res = Math.min(mem, round64(mem * 0.25));
        sw = Math.max(mem, mem + Math.min(512, round64(Math.max(swCurMb * 1.25, mem * 0.4))));
        swp = 10;
      }
      if ((sw - mem) < swCurMb && swCurMb > 10) {
        mem = Math.max(mem, swSafetyFloor);
        res = Math.min(res, mem);
        sw = Math.max(sw, mem);
      }
      byId('mg-edit-mem').value = mem;
      byId('mg-edit-res').value = Math.min(res, mem);
      byId('mg-edit-sw').value = Math.max(mem, sw);
      byId('mg-edit-swp').value = swp;
      updateMemoryGuardHint();
    }

    async function runMemoryAction(endpoint, payload, label, outId) {
      const out = byId(outId || 'mg-action-output');
      if (out) {
        out.classList.remove('hidden');
        out.textContent = t('Executando ', 'Executing ') + label + '…';
      }
      const res = await postJson(endpoint, payload);
      if (out) out.textContent = formatActionResult(label, res);
      if (currentTab === 'incidents') await loadMemoryGuard(null);
      if (currentTab === 'system' && currentSystemSlug) await loadMemoryGuard(currentSystemSlug);
      if (currentTab === 'memory-server') await loadMemoryGuard(null);
      if (currentTab === 'governance-360') await loadSystemicGovernance();
      if (currentTab === 'incidents') await loadOpsLive();
      await loadOverview();
      return res;
    }

    function renderMemoryContainersTable(hostId, containers, slotId, outId) {
      const host = byId(hostId);
      if (!host) return;
      const rows = (containers || []).map((c) => {
        const unlim = c.memoryLimitBytes === 0;
        const swCur = c.swapUsedBytes || 0;
        const swExtraLim = c.swapLimitBytes > c.memoryLimitBytes ? c.swapLimitBytes - c.memoryLimitBytes : 0;

        const nameCol = el('div', 'space-y-0.5');
        nameCol.append(el('div', 'font-mono text-foreground font-semibold text-[11px] break-all', c.name));
        nameCol.append(el('div', 'text-[10px] text-muted-foreground', c.role + ' · ' + c.environment + ' · ' + c.coolifyKind));

        const limEl = unlim
          ? badge(false, '', t('SEM LIMITE', 'UNLIMITED'))
          : el('span', 'font-mono ' + ((c.usagePercentOfLimit || 0) >= 85 ? 'text-status-danger font-bold' : 'text-foreground'), fmtBytes(c.memoryLimitBytes) + ' (' + (c.usagePercentOfLimit ?? 0) + '%)');

        const maxTh = c.maxThrottles || 0;
        const oomClass = c.oomEvents > 0 || c.oomKilled
          ? 'text-status-danger font-bold'
          : (maxTh > 0 || (c.highThrottles || 0) > 0 ? 'text-status-warning font-semibold' : 'text-muted-foreground');
        const oomEl = el('span', 'font-mono text-[11px] ' + oomClass, 'OOM:' + (c.oomEvents || 0) + ' · M:' + fmtShortCount(maxTh));
        oomEl.title = 'cgroup v2 memory.events -> oom=' + (c.oomEvents || 0) + ', max_throttle=' + maxTh + ', high=' + (c.highThrottles || 0) + ', psi10=' + (c.psiSomeAvg10 ?? 0) + '%';

        const rec = c.recommended || {};
        const recTxt = c.transient ? t('Efêmero', 'Transient') : ('L:' + fmtMbVal(rec.memoryMb) + ' / R:' + fmtMbVal(rec.reservationMb));

        const acts = el('div', 'flex gap-1.5');
        if (!c.transient) {
          acts.append(
            actionButton(t('Ajustar', 'Tune'), 'px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] font-semibold', () => {
              openMemoryEditor(c, slotId, outId);
            }),
            actionButton('Ideal', 'px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold', () => {
              if (!confirmDangerous(t('Aplicar perfil ideal em "', 'Apply ideal profile on "') + c.name + '": RAM=' + rec.memoryMb + 'M, Res=' + rec.reservationMb + 'M, SwapTotal=' + rec.swapTotalMb + 'M?')) return;
              runMemoryAction('/api/v1/ops/memory-guard/update', {
                container: c.name,
                memoryMb: Math.max(rec.memoryMb, c.minSafeMb || 64),
                reservationMb: Math.min(rec.reservationMb, Math.max(rec.memoryMb, c.minSafeMb || 64)),
                swapTotalMb: Math.max(rec.swapTotalMb, Math.max(rec.memoryMb, c.minSafeMb || 64)),
                swappiness: rec.swappiness,
                persistCoolify: true,
                confirm: 'CONFIRMAR'
              }, 'Ideal ' + c.name, outId);
            })
          );
        }

        return [
          nameCol,
          el('div', 'font-mono text-[11px]', fmtBytes(c.currentBytes) + ' / ' + fmtBytes(c.peakBytes)),
          el('span', 'font-mono text-muted-foreground', c.reservationBytes > 0 ? fmtBytes(c.reservationBytes) : '—'),
          limEl,
          el('div', 'font-mono text-[11px] ' + (swCur > 10485760 ? 'text-status-warning' : 'text-muted-foreground'), fmtBytes(swCur) + ' / +' + (unlim ? '∞' : fmtBytes(swExtraLim))),
          oomEl,
          el('span', 'font-mono text-[10px] text-clinical-600 dark:text-clinical-500', recTxt),
          acts
        ];
      });
      host.replaceChildren(simpleTable(
        ['Container', t('RAM Atual / Pico', 'RAM Cur / Peak'), t('Reserva Soft', 'Soft Reserve'), t('Teto Hard (%)', 'Hard Limit (%)'), t('Swap Usado / Cota', 'Swap Used / Cap'), 'OOM / PSI', t('Perfil Ideal', 'Ideal Profile'), t('Ação', 'Action')],
        rows
      ));
    }

    function renderSystemMemoryPanel(d) {
      if (!hasDomLists || !d || !d.containers) return;
      const slug = currentSystemSlug;
      const sa = (d.bySystem || []).find((x) => x.systemSlug === slug) || {
        containersCount: d.containers.length,
        limitedCount: d.containers.filter((c) => c.memoryLimitBytes > 0).length,
        unlimitedCount: d.containers.filter((c) => c.memoryLimitBytes === 0 && !c.transient).length,
        currentBytes: d.containers.reduce((a, b) => a + (b.currentBytes || 0), 0),
        reservationBytes: d.containers.reduce((a, b) => a + (b.reservationBytes || 0), 0),
        limitBytes: d.containers.reduce((a, b) => a + (b.memoryLimitBytes || 0), 0),
        swapUsedBytes: d.containers.reduce((a, b) => a + (b.swapUsedBytes || 0), 0),
        oomEvents: d.containers.reduce((a, b) => a + (b.oomEvents || 0), 0),
        maxThrottles: d.containers.reduce((a, b) => a + (b.maxThrottles || 0), 0)
      };
      byId('sys-mem-badges')?.replaceChildren(
        badge(sa.unlimitedCount === 0, t('Todos protegidos (', 'All capped (') + sa.limitedCount + ')', t('Sem teto: ', 'Unlimited: ') + sa.unlimitedCount),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border text-foreground', t('Atual: ', 'Cur: ') + fmtBytes(sa.currentBytes)),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border text-foreground', t('Res: ', 'Res: ') + fmtBytes(sa.reservationBytes)),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border text-foreground', t('Teto: ', 'Lim: ') + fmtBytes(sa.limitBytes)),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border ' + (sa.oomEvents > 0 ? 'text-status-danger' : ((sa.maxThrottles || 0) > 0 ? 'text-status-warning' : 'text-muted-foreground')), 'Swap: ' + fmtBytes(sa.swapUsedBytes) + ' · OOM:' + sa.oomEvents + ' · M:' + fmtShortCount(sa.maxThrottles || 0))
      );
      renderMemoryContainersTable('sys-memory-table', d.containers, 'sys-mem-editor-slot', 'sys-mem-output');
    }

    function filteredGlobalMemoryContainers(list) {
      const q = (byId('mg-filter')?.value || '').trim().toLowerCase();
      const sys = byId('mg-sys-filter')?.value || 'all';
      const mode = byId('mg-mode-filter')?.value || 'all';
      return (list || []).filter((c) => {
        if (sys !== 'all' && c.systemSlug !== sys) return false;
        if (mode === 'unlimited' && (c.memoryLimitBytes > 0 || c.transient)) return false;
        if (mode === 'high' && ((c.usagePercentOfLimit || 0) < 70)) return false;
        if (mode === 'swapping' && (c.swapUsedBytes || 0) < 1048576) return false;
        if (mode === 'oom' && !(c.oomEvents > 0 || c.oomKilled || c.maxThrottles > 0 || c.highThrottles > 0)) return false;
        if (q && !(c.name + ' ' + c.role + ' ' + c.systemSlug + ' ' + c.image).toLowerCase().includes(q)) return false;
        return true;
      });
    }

    function renderGlobalMemoryPanel(d) {
      if (!hasDomLists || !d || !d.host) return;
      const h = d.host;
      const b = d.budget || {};
      const g = d.swapFlushGate || {};
      const psi = h.psi || {};
      const some10 = Number(psi.some?.avg10 || 0).toFixed(2);
      const full10 = Number(psi.full?.avg10 || 0).toFixed(2);
      const some60 = Number(psi.some?.avg60 || 0).toFixed(2);
      const some300 = Number(psi.some?.avg300 || 0).toFixed(2);
      const someTotSec = Number(psi.some?.totalSeconds ?? ((psi.some?.total || 0) / 1000000)).toFixed(1);
      const maxHits = Number(b.maxThrottlesTotal || 0);
      const throttledCnt = Number(b.throttledContainers || 0);

      byId('mg-status-badges')?.replaceChildren(
        badge(Boolean(h.earlyoomActive), 'EarlyOOM: ON', 'EarlyOOM: OFF'),
        badge(b.unlimitedContainers === 0, b.limitedContainers + ' / ' + b.totalContainers + t(' com limite', ' capped'), b.unlimitedContainers + t(' sem limite', ' unlimited')),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border text-clinical-600 dark:text-clinical-500', 'swappiness=' + (h.swappiness ?? '—'))
      );

      byId('mg-kpis').replaceChildren(
        kpiCard(t('RAM Física Disponível', 'Available Host RAM'), fmtBytes(h.availableBytes), fmtBytes(h.usedBytes) + ' / ' + fmtBytes(h.totalBytes) + ' (' + h.usedPercent + '%)', 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Swap Host (cryptswap)', 'Host Swap'), fmtBytes(h.swapUsedBytes), t('Total: ', 'Total: ') + fmtBytes(h.swapTotalBytes) + ' (' + h.swapPercent + '%)', h.swapUsedBytes > 4294967296 ? 'text-status-warning' : 'text-status-success'),
        kpiCard('PSI Memory (10s)', some10 + '% / ' + full10 + '%', '60s: ' + some60 + '% · 300s: ' + some300 + '% · acum: ' + someTotSec + 's', (Number(full10) >= 1 || Number(some10) >= 5) ? 'text-status-danger' : 'text-status-success'),
        kpiCard(t('Overcommit Tetos', 'Limit Overcommit'), (b.limitOvercommitRatio ?? 0) + '×', t('Soma limites: ', 'Sum limits: ') + fmtBytes(b.sumHardLimitBytes), (b.limitOvercommitRatio ?? 0) > 3.5 ? 'text-status-warning' : 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Reservas Soft', 'Soft Reservations'), (b.reservationCommitPercent ?? 0) + '%', fmtBytes(b.sumReservationBytes) + t(' garantidos', ' reserved'), (b.reservationCommitPercent ?? 0) > 80 ? 'text-status-danger' : 'text-status-success'),
        kpiCard(
          t('OOM / Teto cgroup', 'cgroup OOM / MaxHit'),
          'OOM:' + (b.oomEventsTotal ?? 0) + (throttledCnt > 0 ? ' · M:' + throttledCnt + ' cnt' : ''),
          (maxHits > 0 ? (fmtShortCount(maxHits) + t(' hits teto · ', ' max hits · ')) : '') +
            ((b.unlimitedContainers ?? 0) === 0
              ? ((b.limitedContainers ?? 0) + t(' prot. (0 s/ teto)', ' capped (0 unlim.)'))
              : (t('Sem limite: ', 'Unlimited: ') + b.unlimitedContainers)),
          ((b.oomEventsTotal ?? 0) > 0 || (b.unlimitedContainers ?? 0) > 0) ? 'text-status-danger' : (throttledCnt > 0 ? 'text-status-warning' : 'text-status-success')
        )
      );

      const chk = g.checks || {};
      byId('mg-swap-checks')?.replaceChildren(
        badge(Boolean(chk.deploysIdle), t('Deploys livres', 'Deploys idle'), t('Deploy ativo', 'Active deploy')),
        badge(Boolean(chk.lowPsi), t('PSI baixo', 'Low PSI'), t('PSI elevado', 'High PSI')),
        badge(Boolean(chk.enoughHeadroom), t('Folga após drain: ', 'Post-drain avail: ') + (g.projectedAvailableGb ?? '—') + ' GiB', t('Folga insuficiente: ', 'Low headroom: ') + (g.projectedAvailableGb ?? '—') + ' GiB')
      );
      if (byId('mg-swap-gate-msg')) byId('mg-swap-gate-msg').textContent = g.reason || '—';

      byId('mg-systems-table').replaceChildren(simpleTable(
        [t('Ecossistema', 'Ecosystem'), t('Lim / Sem Teto', 'Cap / Unlim'), t('RAM Atual / Pico', 'RAM Cur / Peak'), t('Reserva Soft', 'Soft Res.'), t('Teto Hard', 'Hard Cap'), 'Swap', t('Ação', 'Action')],
        (d.bySystem || []).map((s) => {
          const btn = actionButton(t('Filtrar', 'Filter'), 'whitespace-nowrap px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px]', () => {
            if (byId('mg-sys-filter')) byId('mg-sys-filter').value = s.systemSlug;
            if (byId('mg-batch-sys')) byId('mg-batch-sys').value = s.systemSlug;
            renderMemoryContainersTable('mg-containers-table', filteredGlobalMemoryContainers(d.containers), 'mg-editor-slot', 'mg-action-output');
          });
          const openBtn = actionButton(t('Página →', 'Page →'), 'whitespace-nowrap px-2 py-0.5 rounded bg-muted hover:bg-muted/80 border border-border text-foreground text-[10px]', () => {
            openSystem(s.systemSlug, true);
          });
          const wrap = el('div', 'flex items-center gap-1 whitespace-nowrap');
          wrap.append(btn, openBtn);
          return [
            s.systemSlug,
            s.limitedCount + ' / ' + (s.unlimitedCount > 0 ? s.unlimitedCount : 0),
            fmtBytes(s.currentBytes) + ' / ' + fmtBytes(s.peakBytes),
            fmtBytes(s.reservationBytes),
            fmtBytes(s.limitBytes),
            fmtBytes(s.swapUsedBytes),
            wrap
          ];
        })
      ));

      byId('mg-top-swap').replaceChildren(simpleTable(
        ['PID', t('Processo', 'Process'), 'Container', 'RSS', 'VmSwap'],
        (d.topSwapProcesses || []).map((p) => [p.pid, p.process, p.container, fmtBytes(p.rssBytes), fmtBytes(p.swapBytes)])
      ));

      renderMemoryContainersTable('mg-containers-table', filteredGlobalMemoryContainers(d.containers), 'mg-editor-slot', 'mg-action-output');
    }

    const cgState = { system: null, editing: null, slotId: 'sys-cpu-editor-slot', outId: 'sys-cpu-output' };

    function updateCpuGuardHint() {
      const c = cgState.editing;
      const hint = byId('cg-edit-guard-hint');
      const applyBtn = byId('btn-cg-apply');
      if (!c || !hint) return;
      const cpus = Number(byId('cg-edit-cpus')?.value || 0);
      const shares = Number(byId('cg-edit-shares')?.value || 1024);
      const minSafe = Number(c.minSafeCpus || 0.25);
      let blocked = false;
      if (!Number.isFinite(cpus) || cpus < 0.25 || cpus > 32) {
        hint.className = 'font-mono text-[11px] text-status-danger font-bold';
        hint.textContent = t('Bloqueado: vCPU deve ficar entre 0.25 e 32', 'Blocked: vCPU must be between 0.25 and 32');
        blocked = true;
      } else if (cpus < minSafe) {
        hint.className = 'font-mono text-[11px] text-status-danger font-bold';
        hint.textContent = t('Bloqueado: abaixo do piso seguro (', 'Blocked: below safe floor (') + minSafe + ' vCPU)';
        blocked = true;
      } else if (!Number.isFinite(shares) || shares < 128 || shares > 4096) {
        hint.className = 'font-mono text-[11px] text-status-danger font-bold';
        hint.textContent = t('Bloqueado: Shares entre 128 e 4096', 'Blocked: Shares must be 128..4096');
        blocked = true;
      } else {
        hint.className = 'font-mono text-[11px] text-status-success';
        hint.textContent = t('OK: piso seguro ', 'OK: safe floor ') + minSafe + ' vCPU · Shares=' + shares;
      }
      if (applyBtn) applyBtn.disabled = blocked;
    }

    function closeCpuEditor() {
      const card = byId('cg-editor-card');
      const wh = byId('cg-editor-warehouse');
      if (card && wh) wh.appendChild(card);
      cgState.editing = null;
    }

    function openCpuEditor(c, slotId, outId) {
      if (!hasDomLists || !c) return;
      const card = byId('cg-editor-card');
      const slot = byId(slotId);
      if (!card || !slot) return;
      cgState.editing = c;
      cgState.slotId = slotId;
      cgState.outId = outId;
      slot.replaceChildren(card);

      const curCpus = c.cpuLimitCpus > 0 ? c.cpuLimitCpus : (c.recommended?.cpus || 2);
      byId('cg-edit-title').textContent = c.name + ' (' + c.systemSlug + ')';
      byId('cg-edit-meta').textContent =
        t('Papel: ', 'Role: ') + c.role + ' · ' + c.environment +
        t(' · Uso atual: ', ' · Current usage: ') + (c.currentCpuPercent ?? 0) + '%' +
        t(' · Throttle: ', ' · Throttle: ') + (c.throttledPercent ?? 0) + '%' +
        ' · Coolify: ' + c.coolifyKind;
      byId('cg-edit-cpus').value = curCpus;
      byId('cg-edit-shares').value = c.cpuShares || 1024;
      byId('cg-edit-cpuset').value = c.cpusetCpus || '';

      const canPersist = ['application', 'standalone_pg', 'standalone_redis'].includes(c.coolifyKind);
      const pChk = byId('cg-edit-persist');
      if (pChk) {
        pChk.disabled = !canPersist;
        pChk.checked = canPersist;
      }
      updateCpuGuardHint();
    }

    function applyCpuPreset(kind) {
      const c = cgState.editing;
      if (!c) return;
      const rec = c.recommended || { cpus: 2, cpuShares: 1024 };
      const floor = Number(c.minSafeCpus || 0.25);
      let cpus = Math.max(floor, rec.cpus);
      let shares = rec.cpuShares;
      if (kind === 'db') {
        cpus = Math.max(floor, 6);
        shares = 2048;
      } else if (kind === 'ml') {
        cpus = Math.max(floor, 4);
        shares = 768;
      } else if (kind === 'api') {
        cpus = Math.max(floor, 2);
        shares = 1280;
      }
      byId('cg-edit-cpus').value = cpus;
      byId('cg-edit-shares').value = shares;
      updateCpuGuardHint();
    }

    async function runCpuAction(endpoint, payload, label, outId) {
      const out = byId(outId || 'sys-cpu-output');
      if (out) {
        out.classList.remove('hidden');
        out.textContent = t('Executando ', 'Executing ') + label + '…';
        try { out.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
      }
      const res = await postJson(endpoint, payload);
      if (out) out.textContent = formatActionResult(label, res);
      if (currentTab === 'system' && currentSystemSlug) await loadCpuGuard(currentSystemSlug);
      else if (currentTab === 'cpu-server') await loadCpuGuard(null);
      else if (currentTab === 'governance-360') await loadSystemicGovernance();
      return res;
    }

    function renderSystemCpuPanel(d) {
      if (!hasDomLists || !d || !d.containers) return;
      const slug = currentSystemSlug;
      const sa = (d.bySystem || []).find((x) => x.systemSlug === slug) || {
        containersCount: d.containers.length,
        limitedCount: d.containers.filter((c) => c.cpuLimitCpus > 0).length,
        unlimitedCount: d.containers.filter((c) => c.cpuLimitCpus === 0 && !c.transient).length,
        currentCpuPercent: d.containers.reduce((a, b) => a + (b.currentCpuPercent || 0), 0),
        sumLimitCpus: d.containers.reduce((a, b) => a + (b.cpuLimitCpus || 0), 0),
        throttledCount: d.containers.filter((c) => (c.throttledPercent || 0) >= 5).length
      };
      const hostVcpus = d.host?.logicalVcpus || 80;
      byId('sys-cpu-badges')?.replaceChildren(
        badge(sa.unlimitedCount === 0, t('Todos com teto (', 'All capped (') + sa.limitedCount + ')', t('Sem teto: ', 'Unlimited: ') + sa.unlimitedCount),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border text-foreground', 'Uso: ' + Number(sa.currentCpuPercent || 0).toFixed(1) + '%'),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border text-foreground', t('Teto: ', 'Cap: ') + Number(sa.sumLimitCpus || 0).toFixed(2) + ' / ' + hostVcpus + ' vCPU'),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border ' + (sa.throttledCount > 0 ? 'text-status-warning' : 'text-muted-foreground'), 'Throttled: ' + sa.throttledCount)
      );
      const host = byId('sys-cpu-table');
      if (!host) return;
      const rows = (d.containers || []).map((c) => {
        const unlim = !c.cpuLimitCpus || c.cpuLimitCpus === 0;
        const nameCol = el('div', 'space-y-0.5');
        nameCol.append(el('div', 'font-mono text-foreground font-semibold text-[11px] break-all', c.name));
        nameCol.append(el('div', 'text-[10px] text-muted-foreground', c.role + ' · ' + c.environment + ' · ' + c.coolifyKind));
        const limEl = unlim
          ? badge(false, '', t('SEM LIMITE', 'UNLIMITED'))
          : el('span', 'font-mono ' + ((c.usagePercentOfLimit || 0) >= 85 ? 'text-status-danger font-bold' : 'text-foreground'), c.cpuLimitCpus + ' vCPU (' + (c.usagePercentOfLimit ?? 0) + '%)');
        const thCls = (c.throttledPercent || 0) >= 10 ? 'text-status-danger font-bold' : ((c.throttledPercent || 0) >= 3 ? 'text-status-warning' : 'text-muted-foreground');
        const thEl = el('span', 'font-mono text-[11px] ' + thCls, (c.throttledPercent ?? 0) + '% · PSI:' + (c.psiSomeAvg10 ?? 0) + '%');
        const rec = c.recommended || {};
        const recTxt = c.transient ? t('Efêmero', 'Transient') : (rec.cpus + ' vCPU · S:' + rec.cpuShares);
        const acts = el('div', 'flex gap-1.5');
        if (!c.transient) {
          acts.append(
            actionButton(t('Ajustar', 'Tune'), 'px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] font-semibold cursor-pointer', () => {
              openCpuEditor(c, 'sys-cpu-editor-slot', 'sys-cpu-output');
            }),
            actionButton('Ideal', 'px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold cursor-pointer', () => {
              if (!confirmDangerous(t('Aplicar perfil vCPU ideal em "', 'Apply ideal vCPU profile on "') + c.name + '": ' + rec.cpus + ' vCPU, shares=' + rec.cpuShares + '?')) return;
              runCpuAction('/api/v1/ops/cpu-guard/update', {
                container: c.name,
                cpus: Math.max(rec.cpus, c.minSafeCpus || 0.25),
                cpuShares: rec.cpuShares,
                persistCoolify: true,
                confirm: 'CONFIRMAR'
              }, 'Ideal vCPU ' + c.name, 'sys-cpu-output');
            })
          );
        }
        return [
          nameCol,
          el('span', 'font-mono text-[11px] ' + ((c.currentCpuPercent || 0) >= 100 ? 'text-status-warning font-bold' : 'text-foreground'), (c.currentCpuPercent ?? 0) + '%'),
          limEl,
          el('span', 'font-mono text-muted-foreground', String(c.cpuShares || 1024)),
          thEl,
          el('span', 'font-mono text-[10px] text-muted-foreground', c.cpusetCpus || c.cpusetEffective || 'all'),
          el('span', 'font-mono text-[10px] text-clinical-600 dark:text-clinical-500', recTxt),
          acts
        ];
      });
      host.replaceChildren(simpleTable(
        ['Container', 'CPU %', t('Teto vCPU', 'vCPU Limit'), 'Shares', 'Throttle / PSI', 'CPUset', t('Perfil Ideal', 'Ideal Profile'), t('Ação', 'Action')],
        rows
      ));
    }

    function filteredGlobalCpuContainers(list) {
      const q = (byId('cg-filter')?.value || '').trim().toLowerCase();
      const sys = byId('cg-sys-filter')?.value || 'all';
      const mode = byId('cg-mode-filter')?.value || 'all';
      return (list || []).filter((c) => {
        if (sys !== 'all' && c.systemSlug !== sys) return false;
        if (mode === 'unlimited' && (c.cpuLimitCpus > 0 || c.transient)) return false;
        if (mode === 'throttled' && (c.throttledPercent || 0) < 5) return false;
        if (mode === 'high' && (c.currentCpuPercent || 0) < 100) return false;
        if (q && !(c.name + ' ' + c.role + ' ' + c.systemSlug + ' ' + c.environment).toLowerCase().includes(q)) return false;
        return true;
      });
    }

    function renderCpuContainersTable(targetId, containers, slotId, outId, showSystem) {
      const host = byId(targetId);
      if (!host) return;
      const rows = (containers || []).map((c) => {
        const unlim = !c.cpuLimitCpus || c.cpuLimitCpus === 0;
        const nameCol = el('div', 'space-y-0.5');
        nameCol.append(el('div', 'font-mono text-foreground font-semibold text-[11px] break-all', c.name));
        nameCol.append(el('div', 'text-[10px] text-muted-foreground', (showSystem ? (c.systemSlug + ' · ') : '') + c.role + ' · ' + c.environment + ' · ' + c.coolifyKind));
        const limEl = unlim
          ? badge(false, '', t('SEM LIMITE', 'UNLIMITED'))
          : el('span', 'font-mono ' + ((c.usagePercentOfLimit || 0) >= 85 ? 'text-status-danger font-bold' : 'text-foreground'), c.cpuLimitCpus + ' vCPU (' + (c.usagePercentOfLimit ?? 0) + '%)');
        const thCls = (c.throttledPercent || 0) >= 10 ? 'text-status-danger font-bold' : ((c.throttledPercent || 0) >= 3 ? 'text-status-warning' : 'text-muted-foreground');
        const thEl = el('span', 'font-mono text-[11px] ' + thCls, (c.throttledPercent ?? 0) + '% · PSI:' + (c.psiSomeAvg10 ?? 0) + '%');
        const rec = c.recommended || {};
        const recTxt = c.transient ? t('Efêmero', 'Transient') : (rec.cpus + ' vCPU · S:' + rec.cpuShares);
        const acts = el('div', 'flex gap-1.5');
        if (!c.transient) {
          acts.append(
            actionButton(t('Ajustar', 'Tune'), 'px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] font-semibold cursor-pointer', () => {
              openCpuEditor(c, slotId, outId);
            }),
            actionButton('Ideal', 'px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold cursor-pointer', () => {
              if (!confirmDangerous(t('Aplicar perfil vCPU ideal em "', 'Apply ideal vCPU profile on "') + c.name + '": ' + rec.cpus + ' vCPU, shares=' + rec.cpuShares + '?')) return;
              runCpuAction('/api/v1/ops/cpu-guard/update', {
                container: c.name,
                cpus: Math.max(rec.cpus, c.minSafeCpus || 0.25),
                cpuShares: rec.cpuShares,
                persistCoolify: true,
                confirm: 'CONFIRMAR'
              }, 'Ideal vCPU ' + c.name, outId);
            })
          );
        }
        return [
          nameCol,
          el('span', 'font-mono text-[11px] ' + ((c.currentCpuPercent || 0) >= 100 ? 'text-status-warning font-bold' : 'text-foreground'), (c.currentCpuPercent ?? 0) + '%'),
          limEl,
          el('span', 'font-mono text-muted-foreground', String(c.cpuShares || 1024)),
          thEl,
          el('span', 'font-mono text-[10px] text-muted-foreground', c.cpusetCpus || c.cpusetEffective || 'all'),
          el('span', 'font-mono text-[10px] text-clinical-600 dark:text-clinical-500', recTxt),
          acts
        ];
      });
      host.replaceChildren(simpleTable(
        ['Container', 'CPU %', t('Teto vCPU', 'vCPU Limit'), 'Shares', 'Throttle / PSI', 'CPUset', t('Perfil Ideal', 'Ideal Profile'), t('Ação', 'Action')],
        rows
      ));
    }

    function renderGlobalCpuPanel(d) {
      if (!hasDomLists || !d || !d.containers) return;
      const hostVcpus = d.host?.logicalVcpus || 80;
      const containers = d.containers || [];
      const limited = containers.filter((c) => c.cpuLimitCpus > 0).length;
      const unlimited = containers.filter((c) => (!c.cpuLimitCpus || c.cpuLimitCpus === 0) && !c.transient).length;
      const totalCpuPct = containers.reduce((a, b) => a + (b.currentCpuPercent || 0), 0);
      const sumLimitCpus = containers.reduce((a, b) => a + (b.cpuLimitCpus || 0), 0);
      const throttledCnt = containers.filter((c) => (c.throttledPercent || 0) >= 5).length;
      const avgPsi = containers.length ? (containers.reduce((a, b) => a + (b.psiSomeAvg10 || 0), 0) / containers.length) : 0;

      byId('cg-status-badges')?.replaceChildren(
        badge(unlimited === 0, limited + ' / ' + containers.length + t(' com teto', ' capped'), unlimited + t(' sem teto', ' unlimited')),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border text-foreground', hostVcpus + ' vCPUs (40c/80t)'),
        el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border ' + (throttledCnt > 0 ? 'text-status-warning' : 'text-status-success'), 'Throttled: ' + throttledCnt)
      );

      byId('cg-kpis')?.replaceChildren(
        kpiCard(t('Capacidade Host', 'Host Capacity'), hostVcpus + ' vCPU', t('40 Cores / 80 Threads', '40 Cores / 80 Threads'), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Uso Total Containers', 'Total Container CPU'), totalCpuPct.toFixed(1) + '%', (totalCpuPct / 100).toFixed(2) + ' / ' + hostVcpus + ' vCPU', totalCpuPct > hostVcpus * 70 ? 'text-status-warning' : 'text-status-success'),
        kpiCard(t('Soma Tetos vCPU', 'Sum vCPU Caps'), sumLimitCpus.toFixed(2) + ' vCPU', (sumLimitCpus / hostVcpus).toFixed(2) + '× ' + t('overcommit', 'overcommit'), (sumLimitCpus / hostVcpus) > 4 ? 'text-status-warning' : 'text-clinical-600 dark:text-clinical-500'),
        kpiCard(t('Containers com Teto', 'Capped Containers'), limited + ' / ' + containers.length, unlimited === 0 ? t('0 sem teto', '0 unlimited') : (t('Sem teto: ', 'Unlimited: ') + unlimited), unlimited === 0 ? 'text-status-success' : 'text-status-danger'),
        kpiCard(t('Throttle >= 5%', 'Throttled >= 5%'), String(throttledCnt), t('Containers limitados por CFS', 'CFS quota throttled'), throttledCnt > 0 ? 'text-status-warning' : 'text-status-success'),
        kpiCard(t('PSI CPU Médio (10s)', 'Avg CPU PSI (10s)'), avgPsi.toFixed(2) + '%', t('Pressão de fila de CPU', 'CPU runqueue pressure'), avgPsi >= 5 ? 'text-status-danger' : 'text-status-success')
      );

      byId('cg-systems-table')?.replaceChildren(simpleTable(
        [t('Ecossistema', 'Ecosystem'), t('Lim / Sem Teto', 'Cap / Unlim'), 'CPU %', t('Soma Tetos', 'Sum Caps'), 'Throttled', t('Ação', 'Action')],
        (d.bySystem || []).map((s) => {
          const btn = actionButton(t('Filtrar', 'Filter'), 'whitespace-nowrap px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] cursor-pointer', () => {
            if (byId('cg-sys-filter')) byId('cg-sys-filter').value = s.systemSlug;
            if (byId('cg-batch-sys')) byId('cg-batch-sys').value = s.systemSlug;
            renderCpuContainersTable('cg-containers-table', filteredGlobalCpuContainers(d.containers), 'cg-editor-slot', 'cg-action-output', true);
          });
          const openBtn = actionButton(t('Página →', 'Page →'), 'whitespace-nowrap px-2 py-0.5 rounded bg-muted hover:bg-muted/80 border border-border text-foreground text-[10px] cursor-pointer', () => {
            openSystem(s.systemSlug, true);
          });
          const wrap = el('div', 'flex items-center gap-1 whitespace-nowrap');
          wrap.append(btn, openBtn);
          return [
            s.systemSlug,
            s.limitedCount + ' / ' + (s.unlimitedCount > 0 ? s.unlimitedCount : 0),
            Number(s.currentCpuPercent || 0).toFixed(1) + '%',
            Number(s.sumLimitCpus || 0).toFixed(2) + ' vCPU',
            String(s.throttledCount || 0),
            wrap
          ];
        })
      ));

      renderCpuContainersTable('cg-containers-table', filteredGlobalCpuContainers(d.containers), 'cg-editor-slot', 'cg-action-output', true);
    }

    const topsState = { tasks: [], summary: {}, radar: null, sub: 'kanban' };
    const TOPS_STATUSES = [
      { id: 'triage', label: 'Triagem' },
      { id: 'ready', label: 'Priorizado' },
      { id: 'in_progress', label: 'Em Execução' },
      { id: 'qa', label: 'QA / Revisão' },
      { id: 'blocked', label: 'Bloqueado' },
      { id: 'done', label: 'Concluído' }
    ];

    function setTopsSubTab(sub) {
      topsState.sub = sub;
      document.querySelectorAll('.tops-sub-btn').forEach((btn) => {
        const active = btn.dataset.topsSub === sub;
        btn.className = 'tops-sub-btn px-3 py-1.5 rounded-lg font-semibold cursor-pointer ' + (active ? 'bg-clinical-btn text-white' : 'bg-muted text-foreground hover:bg-muted/80');
      });
      ['kanban', 'sla', 'workload', 'systems', 'radar', 'audit', 'git'].forEach((k) => {
        const pane = byId('tops-view-' + k);
        if (pane) pane.classList.toggle('hidden', k !== sub);
      });
    }

    function filteredTeamTasks() {
      const q = (byId('tops-filter')?.value || '').trim().toLowerCase();
      const sys = byId('tops-sys-filter')?.value || 'all';
      const typ = byId('tops-type-filter')?.value || 'all';
      return (topsState.tasks || []).filter((item) => {
        if (sys !== 'all' && item.systemSlug !== sys) return false;
        if (typ !== 'all' && item.taskType !== typ) return false;
        if (q && !(item.title + ' ' + item.assignee + ' ' + item.systemSlug + ' ' + (item.description || '')).toLowerCase().includes(q)) return false;
        return true;
      });
    }

    function slaStatusBadge(item) {
      if (item.status === 'done') return badge(true, 'CONCLUÍDA', '');
      const remMs = Date.parse(item.dueAt) - Date.now();
      const remH = Math.round(remMs / 3600000);
      if (remMs < 0) return el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-status-danger/15 text-status-danger font-bold', 'SLA VENCIDO (' + Math.abs(remH) + 'h)');
      if (remMs <= 4 * 3600000) return el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-status-warning/15 text-status-warning font-bold', 'SLA ' + remH + 'h');
      return el('span', 'px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted border border-border text-muted-foreground', 'SLA ' + remH + 'h');
    }

    async function patchTeamTask(id, patch) {
      await fetch('/api/v1/ops/team-tasks/' + id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      await loadTeamOps();
    }

    async function removeTeamTask(id) {
      if (!confirmDangerous('Excluir tarefa #' + id + '?')) return;
      await fetch('/api/v1/ops/team-tasks/' + id, { method: 'DELETE' });
      await loadTeamOps();
    }

    function renderTeamOpsAll() {
      if (!hasDomLists) return;
      const tasks = filteredTeamTasks();
      const sum = topsState.summary || {};
      const r = topsState.radar || {};

      byId('tops-kpis')?.replaceChildren(
        kpiCard('Em Execução', String(sum.inProgress ?? 0), 'Abertas: ' + (sum.open ?? 0), 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Bloqueadas', String(sum.blocked ?? 0), 'Requer desbloqueio', (sum.blocked ?? 0) > 0 ? 'text-status-danger' : 'text-status-success'),
        kpiCard('SLA em Risco / Venc.', String(sum.slaRisk ?? 0), 'Prazo <= 4h ou vencido', (sum.slaRisk ?? 0) > 0 ? 'text-status-warning' : 'text-status-success'),
        kpiCard('Sessões Coolify', String((r.coolifySessions || []).length), 'Tokens API: ' + (r.coolifyTokens || []).length, 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('SSH / IDEs / Agentes', String((r.activeSessions || []).length), 'Logins SSH recentes: ' + (r.sshLogins || []).length, 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Concluídas / Deploys', String(sum.done ?? 0), 'Deploys recentes: ' + (r.coolifyDeploys || []).length, 'text-status-success')
      );

      // 1. Kanban
      const kanbanHost = byId('tops-view-kanban');
      if (kanbanHost) {
        const grid = el('div', 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3');
        TOPS_STATUSES.forEach((col, colIdx) => {
          const colTasks = tasks.filter((x) => x.status === col.id);
          const box = el('div', 'rounded-xl bg-muted/30 border border-border p-2.5 space-y-2 min-h-[220px]');
          const hdr = el('div', 'flex items-center justify-between text-xs font-bold text-foreground pb-1 border-b border-border/70');
          hdr.append(el('span', '', col.label), el('span', 'px-1.5 py-0.5 rounded bg-background border border-border font-mono text-[10px]', String(colTasks.length)));
          box.append(hdr);
          colTasks.forEach((item) => {
            const card = el('div', 'rounded-lg bg-card border border-border p-2.5 space-y-1.5 text-xs');
            const topRow = el('div', 'flex items-center justify-between gap-1');
            topRow.append(el('span', 'px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ' + (item.priority === 'P0' ? 'bg-status-danger/15 text-status-danger' : 'bg-muted text-foreground'), item.priority + ' · ' + item.taskType), slaStatusBadge(item));
            card.append(topRow, el('div', 'font-semibold text-foreground leading-snug', '#' + item.id + ' ' + item.title));
            if (item.description) card.append(el('div', 'text-[10px] text-muted-foreground line-clamp-2', item.description));
            card.append(el('div', 'text-[10px] font-mono text-clinical-600 dark:text-clinical-500', item.systemSlug + ' · ' + item.assignee));
            const acts = el('div', 'flex flex-wrap gap-1 pt-1');
            if (colIdx > 0) acts.append(actionButton('←', 'px-1.5 py-0.5 rounded bg-muted hover:bg-muted/80 text-[10px] cursor-pointer', () => patchTeamTask(item.id, { status: TOPS_STATUSES[colIdx - 1].id })));
            if (colIdx < TOPS_STATUSES.length - 1) acts.append(actionButton('→', 'px-1.5 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] cursor-pointer', () => patchTeamTask(item.id, { status: TOPS_STATUSES[colIdx + 1].id })));
            if (item.status !== 'blocked' && item.status !== 'done') acts.append(actionButton('Bloq.', 'px-1.5 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] cursor-pointer', () => patchTeamTask(item.id, { status: 'blocked' })));
            acts.append(actionButton('×', 'ml-auto px-1.5 py-0.5 rounded bg-rose-600/20 hover:bg-rose-600 hover:text-white text-status-danger text-[10px] cursor-pointer', () => removeTeamTask(item.id)));
            card.append(acts);
            box.append(card);
          });
          grid.append(box);
        });
        kanbanHost.replaceChildren(grid);
      }

      // 2. Fila SLA & Suporte
      byId('tops-view-sla')?.replaceChildren(simpleTable(
        ['ID', 'Prioridade / Tipo', 'Título', 'Sistema', 'Responsável', 'Status', 'SLA', 'Ação'],
        tasks.map((item) => {
          const acts = el('div', 'flex gap-1');
          if (item.status !== 'in_progress') acts.append(actionButton('Executar', 'px-2 py-0.5 rounded bg-clinical-btn text-white text-[10px] cursor-pointer', () => patchTeamTask(item.id, { status: 'in_progress' })));
          if (item.status !== 'done') acts.append(actionButton('Concluir', 'px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] cursor-pointer', () => patchTeamTask(item.id, { status: 'done' })));
          return ['#' + item.id, item.priority + ' · ' + item.taskType, item.title, item.systemSlug, item.assignee, item.status, slaStatusBadge(item), acts];
        })
      ));

      // 3. Workload por Responsavel
      const byOwner = new Map();
      tasks.forEach((item) => {
        const k = item.assignee || 'Não atribuído';
        if (!byOwner.has(k)) byOwner.set(k, { owner: k, active: 0, blocked: 0, done: 0, total: 0 });
        const st = byOwner.get(k);
        st.total++;
        if (item.status === 'in_progress') st.active++;
        else if (item.status === 'blocked') st.blocked++;
        else if (item.status === 'done') st.done++;
      });
      byId('tops-view-workload')?.replaceChildren(simpleTable(
        ['Responsável', 'Em Execução (WIP)', 'Bloqueadas', 'Concluídas', 'Total'],
        Array.from(byOwner.values()).map((o) => [o.owner, String(o.active), String(o.blocked), String(o.done), String(o.total)])
      ));

      // 4. Por Sistema (Tarefas + Deploys)
      const bySys = new Map();
      tasks.forEach((item) => {
        if (!bySys.has(item.systemSlug)) bySys.set(item.systemSlug, { sys: item.systemSlug, open: 0, blocked: 0, p01: 0, done: 0 });
        const s = bySys.get(item.systemSlug);
        if (item.status === 'done') s.done++;
        else { s.open++; if (item.status === 'blocked') s.blocked++; if (item.priority === 'P0' || item.priority === 'P1') s.p01++; }
      });
      byId('tops-view-systems')?.replaceChildren(simpleTable(
        ['Sistema', 'Abertas', 'P0 / P1', 'Bloqueadas', 'Concluídas'],
        Array.from(bySys.values()).map((s) => [s.sys, String(s.open), String(s.p01), String(s.blocked), String(s.done)])
      ));

      // 5. Radar Coolify, IDEs, Terminais & Agentes
      const radarHost = byId('tops-view-radar');
      if (radarHost) {
        const secWrap = el('div', 'space-y-4');
        const grid1 = el('div', 'grid grid-cols-1 lg:grid-cols-2 gap-4');
        const c1 = el('div', 'space-y-2 overflow-x-auto');
        c1.append(el('h4', 'text-xs font-bold uppercase tracking-wider text-muted-foreground', 'Sessões Web Coolify & Tokens de Agentes'));
        c1.append(simpleTable(
          ['Usuário / Token', 'Origem / IP', 'Cliente / Navegador', 'Última Atividade'],
          [
            ...(r.coolifyTokens || []).map((tk) => ['Token: ' + tk.name, 'API/Agente', tk.user_name, tk.last_used_at || '—']),
            ...(r.coolifySessions || []).slice(0, 10).map((s) => [s.user_name, s.ip, (s.user_agent || '—').slice(0, 48), s.last_activity])
          ]
        ));
        const c2 = el('div', 'space-y-2 overflow-x-auto');
        c2.append(el('h4', 'text-xs font-bold uppercase tracking-wider text-muted-foreground', 'Alterações no Coolify (activity_log)'));
        c2.append(simpleTable(
          ['Quando', 'Ator', 'Ação', 'Alvo / Onde'],
          (r.coolifyActivity || []).slice(0, 15).map((a) => {
            const desc = String(a.description || '');
            const shortDesc = desc.length > 72 ? desc.slice(0, 72) + '…' : desc;
            return [a.created_at, a.actor, shortDesc, (a.subject_type || '').split(String.fromCharCode(92)).pop() + ' #' + a.subject_id];
          })
        ));
        grid1.append(c1, c2);

        const grid2 = el('div', 'grid grid-cols-1 lg:grid-cols-2 gap-4');
        const c3 = el('div', 'space-y-2 overflow-x-auto');
        c3.append(el('h4', 'text-xs font-bold uppercase tracking-wider text-muted-foreground', 'Sessões Ativas SSH / IDEs / Terminais / Agentes'));
        c3.append(simpleTable(
          ['Tipo', 'Usuário', 'TTY / Tempo', 'Processo / Comando'],
          (r.activeSessions || []).map((s) => [s.kind, s.user, s.tty + ' · ' + s.elapsed, s.command])
        ));
        const c4 = el('div', 'space-y-2 overflow-x-auto');
        c4.append(el('h4', 'text-xs font-bold uppercase tracking-wider text-muted-foreground', 'Deploys Coolify & Comandos Sudo Recentes'));
        c4.append(simpleTable(
          ['Origem', 'App / Evento', 'Status / Canal', 'Quando'],
          [
            ...(r.coolifyDeploys || []).slice(0, 10).map((d) => ['Deploy', d.application_name + ' (' + (d.commit || '—') + ')', d.status + (d.is_api ? ' · API' : (d.is_webhook ? ' · Webhook' : ' · UI')), d.created_at]),
            ...(r.sudoCommands || []).slice(0, 8).map((sc) => ['Sudo', sc.detail, 'root', sc.ts])
          ]
        ));
        grid2.append(c3, c4);
        secWrap.append(grid1, grid2);
        radarHost.replaceChildren(secWrap);
      }

      // 6. Auditoria & Entregas (Tarefas Concluídas + Histórico Persistido de Usuários/Agentes)
      const auditHost = byId('tops-view-audit');
      if (auditHost) {
        const wrap = el('div', 'space-y-4');
        const doneItems = tasks.filter((x) => x.status === 'done');
        const dBox = el('div', 'space-y-2');
        dBox.append(el('h4', 'text-xs font-bold uppercase tracking-wider text-muted-foreground', 'Entregas & Tarefas Concluídas'));
        dBox.append(simpleTable(
          ['ID', 'Título', 'Sistema', 'Responsável', 'Concluída em'],
          doneItems.map((d) => ['#' + d.id, d.title, d.systemSlug, d.assignee, d.completedAt || d.updatedAt])
        ));
        const hBox = el('div', 'space-y-2');
        hBox.append(el('h4', 'text-xs font-bold uppercase tracking-wider text-muted-foreground', 'Trilha Persistida no PostgreSQL (user_activity_events · Coolify / SSH / IDEs / Sudo)'));
        hBox.append(simpleTable(
          ['Quando', 'Canal / Origem', 'Ator / IP', 'Alvo', 'Resumo'],
          (r.persistedHistory || []).slice(0, 60).map((ev) => [ev.occurredAt, ev.channel + ' (' + ev.source + ')', ev.actor + (ev.originIp ? ' · ' + ev.originIp : ''), ev.target, ev.summary])
        ));
        wrap.append(dBox, hBox);
        auditHost.replaceChildren(wrap);
      }
    }

    const usersState = { users: [], roles: [], permissions: [], sessions: [] };

    function renderUsersRbac() {
      if (!hasDomLists) return;
      const users = usersState.users || [];
      const roles = usersState.roles || [];
      const perms = usersState.permissions || [];
      const sessions = usersState.sessions || [];
      const activeUsers = users.filter((u) => u.status === 'active').length;
      const activeSessions = sessions.filter((s) => !s.revokedAt).length;

      byId('users-kpis')?.replaceChildren(
        kpiCard('Usuários Cadastrados', String(users.length), 'Ativos: ' + activeUsers, 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Papéis RBAC', String(roles.length), 'super_admin · cto_ops · cpo_product · dev · support', 'text-clinical-600 dark:text-clinical-500'),
        kpiCard('Permissões Granulares', String(perms.length), 'tasks · infra · disk · security · users · audit', 'text-status-success'),
        kpiCard('Sessões Individuais', String(activeSessions), 'Total registradas: ' + sessions.length, 'text-clinical-600 dark:text-clinical-500')
      );

      byId('users-table')?.replaceChildren(simpleTable(
        ['ID', 'Nome / Cargo', 'E-mail', 'Papel RBAC', 'Escopo Sistemas', 'Senha / Status', 'Último Login', 'Ações'],
        users.map((u) => {
          const roleTxt = (u.roles || []).join(', ') || '—';
          const scopeTxt = (u.scopes || []).map((s) => s.systemSlug + ' (' + s.accessLevel + ')').join(', ') || '—';
          const acts = el('div', 'flex flex-wrap gap-1');
          acts.append(
            actionButton(u.status === 'active' ? 'Suspender' : 'Ativar', 'px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] cursor-pointer', async () => {
              const nextSt = u.status === 'active' ? 'suspended' : 'active';
              await fetch('/api/v1/ops/users/' + u.id, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: nextSt })
              });
              await loadUsersRbac();
            }),
            actionButton('Definir Senha', 'px-2 py-0.5 rounded bg-clinical-btn hover:bg-clinical-btn-hover text-white text-[10px] cursor-pointer', async () => {
              const pw = prompt('Nova senha para ' + u.email + ' (mín. 8 caracteres):');
              if (!pw || pw.length < 8) return;
              const r = await postJson('/api/v1/ops/users/' + u.id + '/password', { password: pw });
              if (r && r.ok) await loadUsersRbac();
              else alert(r?.error || 'Erro ao definir senha');
            })
          );
          return [
            '#' + u.id,
            u.name + ' · ' + (u.jobTitle || '—'),
            u.email,
            el('span', 'font-mono text-[11px] text-clinical-600 dark:text-clinical-500 font-semibold', roleTxt),
            el('span', 'font-mono text-[11px]', scopeTxt),
            badge(u.status === 'active', (u.hasPassword ? 'ATIVO (Senha OK)' : 'ATIVO (Sem senha)'), u.status.toUpperCase()),
            u.lastLoginAt || 'Nunca',
            acts
          ];
        })
      ));

      byId('users-roles-table')?.replaceChildren(simpleTable(
        ['Slug', 'Nome', 'Permissões'],
        roles.map((r) => [
          el('span', 'font-mono text-[11px] font-bold text-clinical-600 dark:text-clinical-500', r.slug),
          r.name,
          el('span', 'font-mono text-[10px]', (r.permissions || []).join(', '))
        ])
      ));

      byId('users-sessions-table')?.replaceChildren(simpleTable(
        ['Usuário', 'IP', 'Criada em', 'Status', 'Ação'],
        sessions.map((s) => {
          const btn = !s.revokedAt
            ? actionButton('Revogar', 'px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] cursor-pointer', async () => {
                await postJson('/api/v1/ops/users/sessions/' + s.id + '/revoke', {});
                await loadUsersRbac();
              })
            : el('span', 'text-[10px] text-muted-foreground', 'Revogada');
          return [s.userName + ' (' + s.userEmail + ')', s.ipAddress || '—', s.createdAt, badge(!s.revokedAt, 'ATIVA', 'REVOGADA'), btn];
        })
      ));
    }
`;
