/**
 * Core client-side i18n, palette/theme controls, sparkline SVG builder, and safe DOM/HTTP helpers (zero innerHTML).
 */
export const CLIENT_CORE_HELPERS_SCRIPT = `    const TAB_META = {
      overview: ['Visão 360°', 'Resumo executivo em tempo real da nuvem EVEO, containers, backups R2 e defesa SOC', '360° Overview', 'Real-time executive summary of EVEO Cloud, containers, R2 backups, and SOC defense'],
      'governance-360': ['Governança Sistêmica 360°', 'Controle unificado em tempo real de CPU, Memória/Swap e Rede QoS por sistema, serviço e container', 'Systemic Governance 360°', 'Unified real-time control plane for CPU, Memory/Swap, and Network QoS across all systems and containers'],
      'slo-incidents': ['SLOs, Error Budgets & Incidentes', 'Objetivos de nível de serviço (SLOs), burn-rate, incidentes (MTTA/MTTR), On-Call e Runbooks', 'SLOs, Error Budgets & Incidents', 'Service Level Objectives, burn-rate tracking, incident lifecycle (MTTA/MTTR), On-Call, and Runbooks'],
      'p1-intel': ['AIOps RCA, DORA & CNAPP', 'Correlação causal AIOps, scorecard DORA por sistema e postura Docker CIS Benchmark', 'AIOps RCA, DORA & CNAPP', 'AIOps causal root-cause correlation, per-system DORA scorecard, and Docker CIS Benchmark posture'],
      'p2-synthetics': ['Synthetics & Service Map', 'Jornadas sintéticas HTTP/JSON e topologia de dependências Tempo/OTel', 'Synthetics & Service Map', 'HTTP/JSON synthetic journeys and Tempo/OTel dependency topology'],
      'omni-finops': ['Omnichannel & FinOps 360°', 'Roteador omnichannel de alertas e rateio de custos FinOps por sistema', 'Omnichannel & FinOps 360°', 'Omnichannel alert router and per-system FinOps cost allocation'],
      'fase-b': ['Self-Healing, RUM & Filas', 'Auto-remediação fechada, Core Web Vitals (RUM), filas e Status Page', 'Self-Healing, RUM & Queues', 'Closed-loop self-healing, RUM Core Web Vitals, queues, and Status Page'],
      'team-ops': ['Tarefas & Radar 360°', 'Controle de tarefas Dev & Suporte (Kanban, SLA, WIP, Sistemas) + Radar Coolify, IDEs, terminais e agentes', 'Team Tasks & Activity Radar', 'Dev & Support task control (Kanban, SLA, WIP, Systems) + Coolify, IDE, terminal, and agent radar'],
      'users-rbac': ['Usuários & Acessos RBAC', 'Cadastro da equipe, papéis RBAC, permissões granulares, escopo por sistema e sessões', 'Users & RBAC Access', 'Team directory, RBAC roles, granular permissions, per-system scopes, and active sessions'],
      'saas-b2b': ['SaaS Multi-Tenant & Contratos B2B', 'Workspaces B2B isolados por RLS, convites contratuais (/signup), catálogo dinâmico, API Keys SHA-256 e SSO / TOTP 2FA', 'SaaS Multi-Tenant & B2B Contracts', 'RLS-isolated B2B workspaces, contract invitations (/signup), dynamic catalog, SHA-256 API keys, and SSO / TOTP 2FA'],
      systems: ['Sistemas em Produção', 'Inventário unificado dos 12 projetos e stacks em operação na EVEO', 'Production Systems', 'Unified inventory of all 12 projects and active stacks running on EVEO'],
      system: ['Detalhe do Sistema', 'Containers, logs recentes, saúde HTTP e backups dedicados do sistema', 'System Detail', 'Containers, recent logs, HTTP health, and system-dedicated backups'],
      incidents: ['Incidentes & Correções', 'Guardião Hermes, containers anômalos, reinício seguro de serviços systemd e trilha de auditoria', 'Incidents & Remediation', 'Hermes Guardian, anomalous containers, safe systemd service restart, and audit trail'],
      'ssd-server': ['SSD Server 1 · Armazenamento', 'Guardião de Armazenamento armável, Docker Prune seletivo e limpeza controlada de disco', 'SSD Server 1 · Storage', 'Armable Storage Guard, selective Docker Prune, and controlled disk cleanup'],
      'memory-server': ['Memoria Server 1 · RAM & Swap', 'Governança global de RAM, Swap, Pressão Kernel PSI e tetos cgroup v2 nos 12 ecossistemas', 'Memory Server 1 · RAM & Swap', 'Global RAM, Swap, Kernel PSI pressure, and cgroup v2 limits across all 12 ecosystems'],
      'cpu-server': ['CPU Server 1 · vCPU & Shares', 'Governança global de vCPU, shares cgroup v2, throttle e balanceamento entre ecossistemas', 'CPU Server 1 · vCPU & Shares', 'Global vCPU, cgroup v2 shares, throttling, and ecosystem balancing'],
      security: ['SOC & Cibersegurança', 'CrowdSec, Fail2ban SSH, auditoria PQC Enterprise, integridade e manutenção controlada', 'SOC & Cybersecurity', 'CrowdSec, Fail2ban SSH, Enterprise PQC audit, integrity FIM, and controlled maintenance'],
      uptime: ['Uptime & Rastreamento Tempo', 'Monitores Uptime Kuma e traces distribuídos OpenTelemetry / Grafana Tempo', 'Uptime & Tempo Tracing', 'Uptime Kuma monitors and OpenTelemetry / Grafana Tempo distributed traces'],
      network: ['Rede, Borda & PQC', 'Cloudflared, Traefik Edge, TLS pós-quântico e regras nftables/ipset', 'Network, Edge & PQC', 'Cloudflared, Traefik Edge, post-quantum TLS, and nftables/ipset rules'],
      storage: ['Bancos & Storage NVMe', 'Saúde SMART NVMe, PostgreSQL/TimescaleDB, Redis e volumes persistentes', 'Databases & NVMe Storage', 'NVMe SMART health, PostgreSQL/TimescaleDB, Redis, and persistent volumes'],
      host: ['Host & Hardware NVMe', 'CPU, RAM, Swap, carga do kernel, discos montados e temperaturas SMART', 'Host & NVMe Hardware', 'CPU, RAM, Swap, kernel load average, mounted disks, and SMART temperatures'],
      containers: ['Containers Docker', 'Uso de CPU, memória e status dos containers em execução no servidor', 'Docker Containers', 'CPU, memory usage, and container status running across the server'],
      backups: ['Backups PQC R2', 'Snapshots Restic criptografados no Cloudflare R2 e disparos sob demanda', 'PQC R2 Backups', 'Encrypted Restic snapshots on Cloudflare R2 and on-demand backup triggers'],
      logs: ['Central de Logs (Loki)', 'Consulta e filtragem estruturada em tempo real nos logs agregados pelo Loki', 'Logs Explorer (Loki)', 'Real-time structured query and filtering across aggregated Loki log streams'],
      platforms: ['Plataformas 360°', 'Painéis Grafana, Uptime Kuma e consoles operacionais dedicados', '360° Platforms', 'Grafana dashboards, Uptime Kuma, and dedicated operational consoles'],
      catalog: ['Catálogo de Visões & APIs', 'Mapa completo das rotas /visoes/*, /sistemas/* e endpoints de observabilidade', 'Views & APIs Catalog', 'Complete directory of /visoes/*, /sistemas/* routes, and observability endpoints']
    };
    const STATUS_LABELS = {
      queued: ['Na fila', 'Queued'],
      simulated: ['Simulado', 'Simulated'],
      cancelled: ['Cancelado', 'Cancelled']
    };
    const SHARED_PALETTE_KEYS = {
      'palette.buttonAria': ['Paleta de cores', 'Color palette'],
      'palette.buttonTitle': ['Alterar paleta de cores', 'Change color palette'],
      'palette.dialogAria': ['Seletor de paleta de cores', 'Color palette selector'],
      'palette.heading': ['Paleta do Workspace', 'Workspace Palette']
    };
    const byId = (id) => document.getElementById(id);
    const hasDomLists = typeof document.querySelectorAll === 'function';
    const hasSvg = typeof document.createElementNS === 'function';

    function getLang() {
      if (typeof document !== 'undefined' && document.documentElement) {
        const ds = document.documentElement.dataset && document.documentElement.dataset.lang;
        if (ds === 'en' || ds === 'pt') return ds;
        if (document.documentElement.lang === 'en') return 'en';
      }
      return 'pt';
    }
    function t(pt, en) { return getLang() === 'en' ? en : pt; }
    function localeCode() { return getLang() === 'en' ? 'en-US' : 'pt-BR'; }
    function getTabMeta(tab) {
      const m = TAB_META[tab] || TAB_META.overview;
      const en = getLang() === 'en';
      return [en ? m[2] : m[0], en ? m[3] : m[1]];
    }

    let currentTab = 'overview';
    let currentSystemSlug = '';
    let currentRange = '1h';
    let autoEnabled = true;
    let lastOverview = null;
    let lastMetrics = null;
    let lastJobs = { tasks: null, builds: null };
    let lastKumaTempo = null;
    let lastSecLive = null;
    let lastOpsLive = null;
    let lastSystemDetail = null;
    let lastLogs = null;
    let lastSeriesData = {};
    let refreshTimer = null;
    let lastRefreshAt = 0;
    let lastOverviewFetchedAt = 0;
    let lastSeriesFetchedAt = 0;
    let lastJobsFetchedAt = 0;
    const STATIC_POLL_TABS = new Set(['backups', 'host', 'containers', 'network', 'storage', 'systems', 'platforms', 'catalog', 'factory']);
    function nextRefreshIntervalMs() {
      return STATIC_POLL_TABS.has(currentTab) ? 60000 : 30000;
    }
    function autoIntervalLabel() {
      return autoEnabled ? ('Auto ' + Math.round(nextRefreshIntervalMs() / 1000) + 's') : t('Pausado', 'Paused');
    }
    function updateAutoLabel() {
      const autoLbl = byId('auto-label');
      if (autoLbl) autoLbl.textContent = autoIntervalLabel();
    }
    function scheduleNextRefresh(delayMs) {
      if (refreshTimer) {
        clearTimeout(refreshTimer);
        refreshTimer = null;
      }
      if (!autoEnabled) return;
      if (hasDomLists && typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      refreshTimer = setTimeout(() => void refresh(false), Math.max(1000, delayMs ?? nextRefreshIntervalMs()));
    }
    let dgState = { disk: null, config: null, activeDeploys: null, candidates: [], selected: new Set() };
    let mgState = { global: null, system: null, editing: null, slotId: null, outId: null };

    function getCurrentPalette() {
      const p = (typeof document !== 'undefined' && document.documentElement && document.documentElement.dataset && document.documentElement.dataset.palette) || 'slate-blue';
      return PALETTES.find((x) => x.id === p) || PALETTES[0];
    }

    function isDarkMode() {
      return typeof document !== 'undefined' && document.documentElement && document.documentElement.classList
        ? document.documentElement.classList.contains('dark')
        : true;
    }

    function getSeriesColors() {
      const p = getCurrentPalette();
      return (isDarkMode() ? p.dark : p.light).series;
    }

    function setMobileMenu(open) {
      if (!hasDomLists) return;
      const sb = byId('workspace-sidebar');
      const bd = byId('sidebar-backdrop');
      const btn = byId('btn-mobile-menu');
      const side = (typeof localStorage !== 'undefined' && localStorage.getItem('ars-factory-sidebar-side')) === 'right' ? 'right' : 'left';
      if (!sb) return;
      if (open) {
        sb.classList.remove('hidden');
        sb.classList.add('flex', 'fixed', 'inset-y-0', side === 'right' ? 'right-0' : 'left-0', 'z-50', 'w-[256px]', 'max-w-[85vw]', 'shadow-2xl');
        bd?.classList.remove('hidden');
        btn?.setAttribute('aria-expanded', 'true');
      } else {
        sb.classList.add('hidden');
        sb.classList.remove('flex', 'fixed', 'inset-y-0', 'left-0', 'right-0', 'z-50', 'w-[256px]', 'max-w-[85vw]', 'shadow-2xl');
        bd?.classList.add('hidden');
        btn?.setAttribute('aria-expanded', 'false');
      }
    }

    function applySidebarSide(side) {
      if (!hasDomLists) return;
      const sb = byId('workspace-sidebar');
      const mn = byId('workspace-main');
      const sideBtn = byId('btn-sidebar-side');
      const right = side === 'right';
      if (sb) {
        sb.classList.toggle('lg:order-2', right);
        sb.classList.toggle('border-l', right);
        sb.classList.toggle('lg:order-1', !right);
        sb.classList.toggle('border-r', !right);
      }
      if (mn) {
        mn.classList.toggle('lg:order-1', right);
        mn.classList.toggle('lg:order-2', !right);
      }
      if (sideBtn) {
        sideBtn.title = right
          ? t('Mover barra lateral para a esquerda', 'Move sidebar to the left')
          : t('Mover barra lateral para a direita', 'Move sidebar to the right');
      }
    }

    function shouldSkipDynamicEl(el) {
      if (!el || !el.id) return false;
      if (el.id === 'ops-action-output') return el.dataset.touched === '1';
      if (el.id === 'readiness') return lastMetrics !== null;
      if (['ov-disk-sub', 'ov-services', 'ov-targets', 'ov-nvme-hermes'].includes(el.id)) return lastOverview !== null;
      if (el.id === 'sys-title') return currentSystemSlug !== '';
      if (el.id === 'ops-anomalies') return lastOpsLive !== null;
      if (['dg-policy-msg', 'dg-selected-summary', 'dg-candidates-table'].includes(el.id)) return dgState.disk !== null;
      if (['mg-swap-gate-msg', 'mg-containers-table', 'sys-memory-table'].includes(el.id)) return mgState.global !== null || mgState.system !== null;
      if (['sec-live-summary', 'sec-maint-status'].includes(el.id)) return lastSecLive !== null;
      if (el.id === 'uptime-kuma-table') return lastKumaTempo !== null;
      if (['log-selector', 'log-count', 'logs-list'].includes(el.id)) return lastLogs !== null;
      return false;
    }

    function applyStaticI18n() {
      if (!hasDomLists) return;
      const lang = getLang();
      const en = lang === 'en';
      const idx = en ? 1 : 0;
      if (document.documentElement) {
        document.documentElement.lang = en ? 'en' : 'pt-BR';
        document.documentElement.dataset.lang = lang;
      }
      document.title = en
        ? 'Ars Factory | 360° Mission Control & Observability'
        : 'Ars Factory | Painel 360° Mission Control & Observability';

      document.querySelectorAll('[data-en]').forEach((el) => {
        if (shouldSkipDynamicEl(el)) return;
        if (el.dataset.pt === undefined) el.dataset.pt = el.textContent || '';
        el.textContent = en ? el.dataset.en : el.dataset.pt;
      });
      document.querySelectorAll('[data-en-placeholder]').forEach((el) => {
        if (el.dataset.ptPlaceholder === undefined) el.dataset.ptPlaceholder = el.getAttribute('placeholder') || '';
        el.setAttribute('placeholder', en ? el.dataset.enPlaceholder : el.dataset.ptPlaceholder);
      });
      document.querySelectorAll('[data-en-title]').forEach((el) => {
        if (el.dataset.ptTitle === undefined) el.dataset.ptTitle = el.getAttribute('title') || '';
        el.setAttribute('title', en ? el.dataset.enTitle : el.dataset.ptTitle);
      });
      document.querySelectorAll('[data-en-aria-label]').forEach((el) => {
        if (el.dataset.ptAriaLabel === undefined) el.dataset.ptAriaLabel = el.getAttribute('aria-label') || '';
        el.setAttribute('aria-label', en ? el.dataset.enAriaLabel : el.dataset.ptAriaLabel);
      });
      document.querySelectorAll('[data-i18n]').forEach((el) => {
        const pair = SHARED_PALETTE_KEYS[el.dataset.i18n];
        if (pair) el.textContent = pair[idx];
      });
      document.querySelectorAll('[data-i18n-title]').forEach((el) => {
        const pair = SHARED_PALETTE_KEYS[el.dataset.i18nTitle];
        if (pair) el.setAttribute('title', pair[idx]);
      });
      document.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
        const pair = SHARED_PALETTE_KEYS[el.dataset.i18nAriaLabel];
        if (pair) el.setAttribute('aria-label', pair[idx]);
      });

      const langLbl = byId('lang-code-label');
      if (langLbl) langLbl.textContent = en ? 'EN' : 'PT';
      const langBtn = byId('btn-lang-toggle');
      if (langBtn) {
        langBtn.setAttribute('aria-label', en ? 'Switch language to Portuguese (PT-BR)' : 'Mudar idioma para Inglês (EN-US)');
        langBtn.setAttribute('title', en ? 'Switch to Português' : 'Mudar para English');
      }
      updateAutoLabel();

      const meta = getTabMeta(currentTab);
      const pt = byId('page-title');
      const ps = byId('page-subtitle');
      if (pt) pt.textContent = meta[0];
      if (ps) {
        const demo = document.body?.dataset?.demoMode === '1';
        ps.textContent = currentTab === 'overview'
          ? (en
            ? 'EVEO Cloud · Observability & Cybersecurity · ' + (demo ? 'Demo mode' : 'Operations & Control')
            : 'EVEO Cloud · Observabilidade & Cibersegurança · ' + (demo ? 'Modo demonstrativo' : 'Operação & Controle'))
          : meta[1];
      }
      try {
        applySidebarSide(localStorage.getItem('ars-factory-sidebar-side') || 'left');
      } catch {}
    }

    function renderPaletteChrome() {
      if (!hasDomLists) return;
      const current = getCurrentPalette();
      const dark = isDarkMode();
      const en = getLang() === 'en';
      const cMode = dark ? current.dark : current.light;

      const dotA = byId('palette-dot-a');
      const dotB = byId('palette-dot-b');
      const ord = byId('palette-order-label');
      if (dotA) dotA.style.backgroundColor = cMode.primary;
      if (dotB) dotB.style.backgroundColor = cMode.series[2];
      if (ord) ord.textContent = String(current.order);

      const themeIcon = byId('theme-icon');
      if (themeIcon) themeIcon.className = dark ? 'fa-solid fa-sun text-xs' : 'fa-solid fa-moon text-xs';

      const list = byId('palette-options-list');
      if (!list) return;
      const nodes = PALETTES.map((p) => {
        const active = p.id === current.id;
        const m = dark ? p.dark : p.light;
        const btn = el('button', 'w-full text-left px-2.5 py-2 rounded-xl flex items-start gap-2.5 transition-colors cursor-pointer ' + (active ? 'bg-clinical-500/12 text-foreground' : 'hover:bg-muted/70 text-foreground/90'));
        btn.type = 'button';
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');

        const dots = el('span', 'inline-flex items-center shrink-0 pt-1');
        for (const [idx, clr] of [m.primary, m.secondary, m.series[2]].entries()) {
          const d = el('span', (idx === 0 ? 'w-3 h-3 shadow-2xs ' : '-ml-1 w-2.5 h-2.5 ') + 'rounded-full border border-white/60');
          d.style.backgroundColor = clr;
          dots.append(d);
        }

        const copy = el('span', 'min-w-0 flex-1');
        copy.append(
          el('span', 'block text-xs font-bold leading-snug', en ? (p.labelEn || p.label) : p.label),
          el('span', 'block text-[11px] text-muted-foreground leading-snug mt-0.5', en ? (p.descriptionEn || p.description) : p.description)
        );
        btn.append(dots, copy);
        if (active) btn.append(el('i', 'fa-solid fa-check text-clinical-500 text-xs shrink-0 mt-0.5'));

        btn.addEventListener('click', () => {
          document.documentElement.dataset.palette = p.id;
          try {
            localStorage.setItem('ars-ui-palette', p.id);
            localStorage.setItem('ars-factory-palette', p.id);
          } catch {}
          byId('palette-popover')?.classList.add('hidden');
          byId('btn-palette-toggle')?.setAttribute('aria-expanded', 'false');
          byId('palette-chevron')?.classList.remove('rotate-180');
          renderPaletteChrome();
          redrawCachedSparklines();
          persistWorkspacePrefs();
        });
        return btn;
      });
      list.replaceChildren(...nodes);
    }

    function redrawCachedSparklines() {
      const series = getSeriesColors();
      const map = [
        ['cpu', series[0], '%'],
        ['ram', series[1], '%'],
        ['load', series[3], ''],
        ['net_rx', series[2], 'MB/s'],
        ['traefik_rps', series[4], 'req/s'],
        ['swap', series[5], '%']
      ];
      for (const [metric, color, defaultUnit] of map) {
        const cached = lastSeriesData[metric];
        if (cached) renderSparkline('chart-' + metric, cached.points, color, cached.unit || defaultUnit);
      }
    }

    function el(tag, className, text) {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined && text !== null) node.textContent = String(text);
      return node;
    }

    function linkEl(url, className) {
      const a = el('a', className);
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      return a;
    }

    function fmtBytes(bytes) {
      if (bytes === null || bytes === undefined) return '—';
      const units = ['B', 'KB', 'MB', 'GB', 'TB'];
      let v = Number(bytes), i = 0;
      while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
      return (i === 0 ? v : v.toFixed(2)) + ' ' + units[i];
    }

    function fmtUptime(secs) {
      if (!secs) return '—';
      const d = Math.floor(secs / 86400);
      const h = Math.floor((secs % 86400) / 3600);
      const m = Math.floor((secs % 3600) / 60);
      return d > 0 ? d + 'd ' + h + 'h' : h + 'h ' + m + 'm';
    }

    function fmtEpoch(ts) {
      if (!ts) return '—';
      return new Date(ts * 1000).toLocaleString(localeCode(), { dateStyle: 'short', timeStyle: 'short' });
    }

    function fmtDuration(secs) {
      if (secs === null || secs === undefined) return '—';
      const m = Math.floor(secs / 60), s = Math.round(secs % 60);
      return m > 0 ? m + 'm ' + s + 's' : s + 's';
    }

    function badge(ok, okText, failText) {
      const span = el('span', 'inline-block whitespace-nowrap px-2 py-0.5 rounded-full text-[10px] font-semibold border ');
      span.className += ok
        ? 'bg-status-success/15 text-status-success border-status-success/30'
        : 'bg-status-danger/15 text-status-danger border-status-danger/35';
      span.textContent = ok ? okText : failText;
      return span;
    }

    function actionButton(label, cls, onClick) {
      const b = el('button', cls, label);
      b.type = 'button';
      b.addEventListener('click', onClick);
      return b;
    }

    function kpiCard(title, value, sub, accentClass) {
      const card = el('div', 'glass-card rounded-2xl p-4');
      card.append(
        el('p', 'text-[11px] text-muted-foreground font-medium', title),
        el('p', 'text-2xl font-bold mt-1 ' + (accentClass || 'text-foreground'), value),
        el('p', 'text-[11px] text-muted-foreground mt-1 font-mono', sub)
      );
      return card;
    }

    function renderSparkline(containerId, points, color, unit) {
      const host = byId(containerId);
      const valNode = byId(containerId + '-val');
      if (!host || !hasSvg) return;
      const valid = (points || []).filter((p) => p.value !== null && Number.isFinite(p.value));
      if (valid.length < 2) {
        host.textContent = t('Sem dados no intervalo', 'No data in range');
        if (valNode) valNode.textContent = '—';
        return;
      }
      const lastVal = valid[valid.length - 1].value;
      if (valNode) valNode.textContent = lastVal + (unit ? ' ' + unit : '');

      const w = 260, h = 86, pad = 4;
      const vals = valid.map((p) => p.value);
      const min = Math.min(...vals);
      const max = Math.max(...vals);
      const span = max - min || 1;

      const coords = valid.map((p, idx) => {
        const x = pad + (idx / (valid.length - 1)) * (w - pad * 2);
        const y = h - pad - ((p.value - min) / span) * (h - pad * 2);
        return x.toFixed(1) + ',' + y.toFixed(1);
      });

      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      svg.setAttribute('class', 'w-full h-full overflow-visible');

      const area = document.createElementNS(svgNS, 'polygon');
      area.setAttribute('fill', color);
      area.setAttribute('fill-opacity', '0.14');
      area.setAttribute('points', pad + ',' + (h - pad) + ' ' + coords.join(' ') + ' ' + (w - pad) + ',' + (h - pad));

      const line = document.createElementNS(svgNS, 'polyline');
      line.setAttribute('fill', 'none');
      line.setAttribute('stroke', color);
      line.setAttribute('stroke-width', '2');
      line.setAttribute('stroke-linejoin', 'round');
      line.setAttribute('points', coords.join(' '));

      svg.append(area, line);
      host.replaceChildren(svg);
    }

    function simpleTable(headers, rows) {
      const table = el('table', 'w-full text-left border-collapse text-xs');
      const thead = el('thead');
      const htr = el('tr', 'border-b border-border text-[11px] text-muted-foreground');
      for (const h of headers) htr.append(el('th', 'py-2 px-2.5 font-semibold', h));
      thead.append(htr);

      const tbody = el('tbody', 'divide-y divide-border/70');
      if (!rows.length) {
        const tr = el('tr');
        const td = el('td', 'py-4 px-2.5 text-muted-foreground text-center', t('Sem registros no momento.', 'No records at the moment.'));
        td.colSpan = headers.length;
        tr.append(td);
        tbody.append(tr);
      } else {
        for (const r of rows) {
          const tr = el('tr', 'hover:bg-muted/50');
          for (const cell of r) {
            const td = el('td', 'py-2 px-2.5 font-mono text-[11px] text-foreground');
            if (cell && typeof cell === 'object' && cell.nodeType) td.append(cell);
            else td.textContent = cell === null || cell === undefined ? '—' : String(cell);
            tr.append(td);
          }
          tbody.append(tr);
        }
      }
      table.append(thead, tbody);
      return table;
    }

    function barList(items, valueFn, maxVal, colorClass, labelFmt) {
      if (!items.length) return [el('p', 'text-xs text-muted-foreground py-3', t('Nenhum container correspondente.', 'No matching containers.'))];
      return items.map((item) => {
        const wrap = el('div', 'space-y-1');
        const top = el('div', 'flex justify-between items-center text-[11px] gap-2');
        top.append(
          el('span', 'text-foreground font-mono truncate', item.name + (item.project ? ' (' + item.project + ')' : '')),
          el('span', 'text-foreground/90 font-mono shrink-0', labelFmt(item))
        );
        const track = el('div', 'h-1.5 w-full rounded-full bg-muted overflow-hidden');
        const bar = el('div', 'h-full rounded-full ' + colorClass);
        const pct = maxVal > 0 ? Math.max(2, Math.min(100, (valueFn(item) / maxVal) * 100)) : 2;
        bar.style.width = pct.toFixed(1) + '%';
        track.append(bar);
        wrap.append(top, track);
        return wrap;
      });
    }

    function buildLinkTile(item) {
      const en = getLang() === 'en';
      const a = linkEl(item.url, 'link-tile rounded-xl bg-muted/35 border border-border p-3.5 flex flex-col justify-between gap-2');
      const top = el('div', 'flex items-center justify-between gap-2');
      top.append(
        el('strong', 'text-xs font-bold text-foreground', en ? (item.nameEn || item.name) : item.name),
        el('i', 'fa-solid fa-arrow-up-right-from-square text-[11px] text-clinical-500')
      );
      const desc = el('p', 'text-[11px] text-muted-foreground leading-snug', en ? (item.descriptionEn || item.description) : item.description);
      const urlLine = el('span', 'text-[10px] font-mono text-muted-foreground truncate', item.url.replace(/^https?:\\/\\//, ''));
      a.append(top, desc, urlLine);
      return a;
    }

    function confirmDangerous(message) {
      if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        return window.confirm(message);
      }
      return true;
    }

    async function postJson(path, body) {
      const res = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok && data.ok !== false, status: res.status, data };
    }

    function formatActionResult(label, res) {
      const head = '[' + new Date().toLocaleTimeString(localeCode()) + '] ' + label + ' -> HTTP ' + res.status + (res.ok ? ' (OK)' : t(' (FALHA)', ' (FAILED)'));
      const parts = [head, res.data?.stdout, res.data?.stderr, res.data?.error].filter(Boolean);
      return parts.join('\\n');
    }

    function downloadTextFile(filename, content) {
      if (typeof document === 'undefined' || typeof Blob === 'undefined') return;
      const blob = new Blob([String(content || '')], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    async function runOpsAction(payload, label, outputId) {
      const targetId = outputId || 'ops-action-output';
      const out = byId(targetId);
      const wrap = targetId === 'sys-ops-output' ? byId('sys-ops-output-wrap') : null;
      const titleEl = targetId === 'sys-ops-output' ? byId('sys-ops-output-title') : null;
      if (wrap) wrap.classList.remove('hidden');
      if (titleEl) titleEl.textContent = label;
      if (out) {
        out.dataset.touched = '1';
        out.classList.remove('hidden');
        out.textContent = t('Executando ', 'Executing ') + label + '…';
        try { (wrap || out).scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
      }
      const res = await postJson('/api/v1/ops/actions', payload);
      if (out) {
        out.textContent = formatActionResult(label, res);
        try { (wrap || out).scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
      }
      if (currentTab === 'incidents') await loadOpsLive();
      if (currentTab === 'overview' || currentTab === 'backups') await loadOverview();
      return res;
    }

    async function runSecurityAction(payload, label, outputId) {
      const out = byId(outputId || 'sec-action-output');
      if (out) {
        out.classList.remove('hidden');
        out.textContent = t('Executando ', 'Executing ') + label + '…';
        try { out.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
      }
      const res = await postJson('/api/v1/security/actions', payload);
      if (out) {
        out.textContent = formatActionResult(label, res);
        try { out.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
      }
      await loadSecurityLive();
      return res;
    }
`;
