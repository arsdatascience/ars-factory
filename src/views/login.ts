import { config } from "../config.js";
import { dashboardCss, PALETTES, renderPalettePickerMarkup, renderPrePaintScript } from "../theme.js";

export function renderLoginHtml(nonce: string, demoMode: boolean, sessionExpired = false): string {
  const palettesJson = JSON.stringify(PALETTES);
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Ars Factory | Painel 360° Mission Control &amp; Observability</title>
  <link rel="icon" href="/favicon.svg?v=2">
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
  ${renderPrePaintScript(nonce)}
  <style nonce="${nonce}">${dashboardCss}</style>
</head>
<body class="font-sans antialiased bg-background text-foreground">
  <div class="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-background text-foreground">
    <!-- Left panel matching ArsvitA Genomics Insight Navy split-screen -->
    <div class="hidden lg:flex flex-col justify-between p-12 bg-insight-navy text-white relative overflow-hidden">
      <div aria-hidden="true" class="pointer-events-none select-none absolute inset-0 opacity-15">
        <svg viewBox="0 0 600 800" preserveAspectRatio="xMidYMid slice" class="w-full h-full" fill="none">
          <circle cx="480" cy="140" r="180" stroke="currentColor" stroke-width="1.5" stroke-dasharray="6 8"/>
          <circle cx="480" cy="140" r="96" stroke="currentColor" stroke-width="1.5"/>
          <path d="M-40 620 C160 520 260 720 480 610 C560 570 620 530 660 500" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          <path d="M-40 660 C160 560 260 760 480 650 C560 610 620 570 660 540" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity="0.65"/>
        </svg>
      </div>

      <div class="relative z-10 flex items-center gap-3">
        <div class="p-2.5 rounded-xl bg-white/15 border border-white/20 text-white">
          <i class="fa-solid fa-gauge-high text-xl"></i>
        </div>
        <div>
          <div class="text-[11px] font-bold uppercase tracking-widest text-white/75">Ars Data Science</div>
          <div data-i18n="login.brandSubtitle" class="text-lg font-black leading-tight">Ars Factory · Painel 360°</div>
        </div>
      </div>

      <div class="relative z-10 space-y-4 max-w-lg">
        <h1 data-i18n="login.heroTitle" class="text-3xl font-black tracking-tight leading-tight">
          Plataforma Unificada de Observabilidade, Operação &amp; Cibersegurança
        </h1>
        <p data-i18n="login.heroDesc" class="text-sm text-white/80 leading-relaxed">
          Telemetria Prometheus, logs Loki, traces Tempo, monitoramento Uptime Kuma, resposta SOC CrowdSec &amp; Fail2ban, conformidade PQC Enterprise e guarda armada de armazenamento com limpeza seletiva na EVEO Cloud.
        </p>
      </div>

      <div class="relative z-10 flex items-center gap-2 text-xs text-white/80">
        <i class="fa-solid fa-shield-halved text-white/90"></i>
        <span data-i18n="${demoMode ? "login.heroFooterDemo" : "login.heroFooterOps"}">EVEO Cloud · Zero-Trust PQC Enterprise · ${demoMode ? "Modo Demonstrativo" : "Operação &amp; Controle"}</span>
      </div>
    </div>

    <!-- Right login panel -->
    <div class="flex flex-col justify-center items-center p-6 sm:p-12">
      <div class="w-full max-w-md space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2 lg:hidden">
            <i class="fa-solid fa-gauge-high text-lg text-clinical-500"></i>
            <span class="font-black text-lg">Ars Factory 360°</span>
          </div>
          <div class="flex items-center gap-2 ml-auto">
            ${renderPalettePickerMarkup()}
            <button id="btn-lang-toggle" type="button" aria-label="Mudar idioma para Inglês (Switch to English)" title="Mudar idioma / Switch language" class="px-2.5 py-1.5 rounded-xl border border-border bg-card hover:bg-muted/70 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer">
              <i class="fa-solid fa-globe text-clinical-500 text-[11px]"></i>
              <span id="lang-code-label" class="font-mono text-[11px]">PT</span>
            </button>
            <button id="btn-theme-toggle" type="button" aria-label="Alternar tema claro / escuro" title="Alternar tema claro / escuro" data-i18n-aria-label="theme.toggle" data-i18n-title="theme.toggle" class="p-2 rounded-xl border border-border bg-card hover:bg-muted/70 text-foreground cursor-pointer transition-colors">
              <i id="theme-icon" class="fa-solid fa-sun text-xs"></i>
            </button>
          </div>
        </div>

        <div class="p-8 rounded-2xl bg-card border border-border shadow-sm space-y-6">
          <div>
            <h2 data-i18n="login.heading" class="text-2xl font-black text-card-foreground">Entrar no Painel 360°</h2>
            <p class="text-xs text-muted-foreground mt-1">
              <span data-i18n="login.subtitlePrefix">Informe o token de operador configurado no serviço</span> <span class="font-mono font-semibold">${config.serviceName}</span>.
            </p>
          </div>

          ${sessionExpired ? `<div id="login-expired" data-i18n="login.expired" role="status" class="p-3 rounded-xl bg-status-warning/10 border border-status-warning/35 text-xs font-semibold text-status-warning">
            Sua sessão expirou. Autentique novamente para continuar.
          </div>` : ""}

          <div id="login-error" role="alert" class="hidden p-3 rounded-xl bg-status-danger/10 border border-status-danger/35 text-xs font-semibold text-status-danger"></div>

          <form id="login-form" method="post" action="/api/v1/auth/login" class="space-y-4">
            <div class="flex rounded-xl bg-muted/60 p-1 text-xs font-bold">
              <button id="btn-mode-token" type="button" class="flex-1 py-1.5 rounded-lg bg-card text-foreground shadow-2xs cursor-pointer">Token Operador</button>
              <button id="btn-mode-email" type="button" class="flex-1 py-1.5 rounded-lg text-muted-foreground hover:text-foreground cursor-pointer">E-mail &amp; Senha</button>
            </div>
            <div id="login-token-group">
              <input type="text" name="username" value="operator" autocomplete="username" class="sr-only" tabindex="-1" aria-hidden="true">
              <label for="login-token" data-i18n="login.tokenLabel" class="text-xs font-bold uppercase text-muted-foreground block mb-1.5">Token do Operador</label>
              <input id="login-token" name="token" type="password" autocomplete="current-password" required autofocus data-i18n-placeholder="login.tokenPlaceholder" placeholder="Token de operador (API_SECRET_TOKEN)" class="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-sm font-mono focus:ring-2 focus:ring-clinical-500/30">
            </div>
            <div id="login-email-group" class="hidden space-y-3">
              <div>
                <label for="login-email" class="text-xs font-bold uppercase text-muted-foreground block mb-1.5">E-mail Corporativo</label>
                <input id="login-email" name="email" type="email" autocomplete="username" placeholder="nome@arsdatascience.com.br" class="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-sm focus:ring-2 focus:ring-clinical-500/30">
              </div>
              <div>
                <label for="login-password" class="text-xs font-bold uppercase text-muted-foreground block mb-1.5">Senha</label>
                <input id="login-password" name="password" type="password" autocomplete="current-password" placeholder="Senha da conta" class="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-sm focus:ring-2 focus:ring-clinical-500/30">
              </div>
              <div id="login-totp-group" class="hidden">
                <label for="login-totp" class="text-xs font-bold uppercase text-clinical-600 dark:text-clinical-400 block mb-1.5">Código 2FA (TOTP ou Recuperação)</label>
                <input id="login-totp" name="totpCode" type="text" autocomplete="one-time-code" placeholder="000000" class="w-full px-3.5 py-2.5 rounded-xl border border-clinical-500/50 bg-background text-foreground text-sm font-mono tracking-widest text-center focus:ring-2 focus:ring-clinical-500/30">
              </div>
            </div>
            <button id="btn-login-submit" type="submit" class="w-full py-2.5 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50">
              <i id="login-spinner" class="fa-solid fa-spinner fa-spin hidden"></i>
              <i id="login-arrow" class="fa-solid fa-right-to-bracket"></i>
              <span data-i18n="login.submit">Acessar Painel 360°</span>
            </button>
          </form>

          <div class="pt-3 border-t border-border/70 text-[11px] text-muted-foreground space-y-1.5">
            <p class="flex items-center justify-between gap-2 pb-1">
              <span>Possui um convite contratual B2B?</span>
              <a href="/signup" class="font-bold text-clinical-600 dark:text-clinical-400 hover:underline">Ativar Workspace (/signup) →</a>
            </p>
            <p><span data-i18n="login.cookiePart1">Sessão protegida via cookie</span> <span class="font-mono">HttpOnly</span> <span data-i18n="login.cookiePart2">assinado com HMAC-SHA256.</span></p>
            <p><span data-i18n="login.apiPart1">Integrações de API também aceitam</span> <span class="font-mono">Authorization: Bearer</span> <span data-i18n="login.apiPart2">e</span> <span class="font-mono">Basic operator:&lt;token&gt;</span>.</p>
          </div>
        </div>
      </div>
    </div>
  </div>

  <script nonce="${nonce}">
    const PALETTES = ${palettesJson};
    const byId = (id) => document.getElementById(id);

    const LOGIN_I18N = {
      'login.brandSubtitle': ['Ars Factory · Painel 360°', 'Ars Factory · 360° Dashboard'],
      'login.heroTitle': ['Plataforma Unificada de Observabilidade, Operação & Cibersegurança', 'Unified Observability, Operations & Cybersecurity Platform'],
      'login.heroDesc': ['Telemetria Prometheus, logs Loki, traces Tempo, monitoramento Uptime Kuma, resposta SOC CrowdSec & Fail2ban, conformidade PQC Enterprise e guarda armada de armazenamento com limpeza seletiva na EVEO Cloud.', 'Prometheus telemetry, Loki logs, Tempo traces, Uptime Kuma monitoring, CrowdSec & Fail2ban SOC response, Enterprise PQC compliance, and armed storage guard with selective cleanup on EVEO Cloud.'],
      'login.heroFooterDemo': ['EVEO Cloud · Zero-Trust PQC Enterprise · Modo Demonstrativo', 'EVEO Cloud · Zero-Trust PQC Enterprise · Demo Mode'],
      'login.heroFooterOps': ['EVEO Cloud · Zero-Trust PQC Enterprise · Operação & Controle', 'EVEO Cloud · Zero-Trust PQC Enterprise · Operations & Control'],
      'login.heading': ['Entrar no Painel 360°', 'Sign in to 360° Dashboard'],
      'login.subtitlePrefix': ['Informe o token de operador configurado no serviço', 'Enter the operator token configured on service'],
      'login.expired': ['Sua sessão expirou. Autentique novamente para continuar.', 'Your session has expired. Sign in again to continue.'],
      'login.tokenLabel': ['Token do Operador', 'Operator Token'],
      'login.tokenPlaceholder': ['Token de operador (API_SECRET_TOKEN)', 'Operator token (API_SECRET_TOKEN)'],
      'login.submit': ['Acessar Painel 360°', 'Access 360° Dashboard'],
      'login.cookiePart1': ['Sessão protegida via cookie', 'Session protected via'],
      'login.cookiePart2': ['assinado com HMAC-SHA256.', 'cookie signed with HMAC-SHA256.'],
      'login.apiPart1': ['Integrações de API também aceitam', 'API integrations also accept'],
      'login.apiPart2': ['e', 'and'],
      'palette.buttonAria': ['Paleta de cores', 'Color palette'],
      'palette.buttonTitle': ['Alterar paleta de cores', 'Change color palette'],
      'palette.dialogAria': ['Seletor de paleta de cores', 'Color palette selector'],
      'palette.heading': ['Paleta do Workspace', 'Workspace Palette'],
      'theme.toggle': ['Alternar tema claro / escuro', 'Toggle light / dark theme']
    };

    function getLang() {
      const ds = document.documentElement.dataset.lang;
      if (ds === 'en' || ds === 'pt') return ds;
      return document.documentElement.lang === 'en' ? 'en' : 'pt';
    }

    function applyLoginI18n() {
      const lang = getLang();
      const idx = lang === 'en' ? 1 : 0;
      document.documentElement.lang = lang === 'en' ? 'en' : 'pt-BR';
      document.documentElement.dataset.lang = lang;
      document.title = lang === 'en'
        ? 'Ars Factory | 360° Mission Control & Observability'
        : 'Ars Factory | Painel 360° Mission Control & Observability';

      document.querySelectorAll('[data-i18n]').forEach((el) => {
        const pair = LOGIN_I18N[el.dataset.i18n];
        if (pair) el.textContent = pair[idx];
      });
      document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
        const pair = LOGIN_I18N[el.dataset.i18nPlaceholder];
        if (pair) el.setAttribute('placeholder', pair[idx]);
      });
      document.querySelectorAll('[data-i18n-title]').forEach((el) => {
        const pair = LOGIN_I18N[el.dataset.i18nTitle];
        if (pair) el.setAttribute('title', pair[idx]);
      });
      document.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
        const pair = LOGIN_I18N[el.dataset.i18nAriaLabel];
        if (pair) el.setAttribute('aria-label', pair[idx]);
      });

      const langLbl = byId('lang-code-label');
      if (langLbl) langLbl.textContent = lang === 'en' ? 'EN' : 'PT';
      const langBtn = byId('btn-lang-toggle');
      if (langBtn) {
        langBtn.setAttribute('aria-label', lang === 'en' ? 'Switch language to Portuguese (PT-BR)' : 'Mudar idioma para Inglês (EN-US)');
        langBtn.setAttribute('title', lang === 'en' ? 'Switch to Português' : 'Mudar para English');
      }
    }

    function setLanguage(next) {
      const clean = next === 'en' ? 'en' : 'pt';
      document.documentElement.dataset.lang = clean;
      document.documentElement.lang = clean === 'en' ? 'en' : 'pt-BR';
      try {
        localStorage.setItem('ars-ui-language', clean);
        localStorage.setItem('ars-factory-language', clean);
        localStorage.setItem('arsvita-genomics-language', clean);
      } catch {}
      applyLoginI18n();
      renderPaletteMenu();
      try {
        window.dispatchEvent(new CustomEvent('ars-ui-language-changed', { detail: { language: clean } }));
      } catch {}
    }

    function getCurrentPalette() {
      const p = document.documentElement.dataset.palette || 'slate-blue';
      return PALETTES.find((x) => x.id === p) || PALETTES[0];
    }

    function isDarkMode() {
      return document.documentElement.classList.contains('dark');
    }

    function renderPaletteMenu() {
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
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.className = 'w-full text-left px-2.5 py-2 rounded-xl flex items-start gap-2.5 transition-colors cursor-pointer ' +
          (active ? 'bg-clinical-500/12 text-foreground' : 'hover:bg-muted/70 text-foreground/90');

        const dots = document.createElement('span');
        dots.className = 'inline-flex items-center shrink-0 pt-1';
        for (const [idx, clr] of [m.primary, m.secondary, m.series[2]].entries()) {
          const d = document.createElement('span');
          d.className = (idx === 0 ? 'w-3 h-3 shadow-2xs ' : '-ml-1 w-2.5 h-2.5 ') + 'rounded-full border border-white/60';
          d.style.backgroundColor = clr;
          dots.append(d);
        }

        const copy = document.createElement('span');
        copy.className = 'min-w-0 flex-1';
        const title = document.createElement('span');
        title.className = 'block text-xs font-bold leading-snug';
        title.textContent = en ? (p.labelEn || p.label) : p.label;
        const desc = document.createElement('span');
        desc.className = 'block text-[11px] text-muted-foreground leading-snug mt-0.5';
        desc.textContent = en ? (p.descriptionEn || p.description) : p.description;
        copy.append(title, desc);

        btn.append(dots, copy);
        if (active) {
          const chk = document.createElement('i');
          chk.className = 'fa-solid fa-check text-clinical-500 text-xs shrink-0 mt-0.5';
          btn.append(chk);
        }
        btn.addEventListener('click', () => {
          document.documentElement.dataset.palette = p.id;
          try {
            localStorage.setItem('ars-ui-palette', p.id);
            localStorage.setItem('ars-factory-palette', p.id);
          } catch {}
          byId('palette-popover')?.classList.add('hidden');
          byId('btn-palette-toggle')?.setAttribute('aria-expanded', 'false');
          byId('palette-chevron')?.classList.remove('rotate-180');
          renderPaletteMenu();
        });
        return btn;
      });
      list.replaceChildren(...nodes);
    }

    byId('btn-lang-toggle')?.addEventListener('click', () => {
      setLanguage(getLang() === 'en' ? 'pt' : 'en');
    });

    window.addEventListener('storage', (e) => {
      if (e.key === 'ars-ui-language' || e.key === 'ars-factory-language' || e.key === 'arsvita-genomics-language') {
        const clean = e.newValue === 'en' ? 'en' : 'pt';
        document.documentElement.dataset.lang = clean;
        applyLoginI18n();
        renderPaletteMenu();
      }
    });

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
      renderPaletteMenu();
    });

    let loginMode = 'token';
    function setLoginMode(mode) {
      loginMode = mode === 'email' ? 'email' : 'token';
      const isEmail = loginMode === 'email';
      byId('login-token-group')?.classList.toggle('hidden', isEmail);
      byId('login-email-group')?.classList.toggle('hidden', !isEmail);
      if (byId('login-token')) byId('login-token').required = !isEmail;
      if (byId('login-email')) byId('login-email').required = isEmail;
      if (byId('login-password')) byId('login-password').required = isEmail;
      const bt = byId('btn-mode-token'), be = byId('btn-mode-email');
      if (bt) bt.className = 'flex-1 py-1.5 rounded-lg cursor-pointer ' + (!isEmail ? 'bg-card text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground');
      if (be) be.className = 'flex-1 py-1.5 rounded-lg cursor-pointer ' + (isEmail ? 'bg-card text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground');
    }
    byId('btn-mode-token')?.addEventListener('click', () => setLoginMode('token'));
    byId('btn-mode-email')?.addEventListener('click', () => setLoginMode('email'));

    byId('login-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const token = (byId('login-token')?.value || '').trim();
      const email = (byId('login-email')?.value || '').trim();
      const password = (byId('login-password')?.value || '');
      const totpCode = (byId('login-totp')?.value || '').trim();
      const errBox = byId('login-error');
      const btn = byId('btn-login-submit');
      const spin = byId('login-spinner');
      const arrow = byId('login-arrow');
      if (loginMode === 'token' && !token) return;
      if (loginMode === 'email' && (!email || !password)) return;
      if (errBox) { errBox.classList.add('hidden'); errBox.textContent = ''; }
      if (btn) btn.disabled = true;
      spin?.classList.remove('hidden');
      arrow?.classList.add('hidden');
      try {
        const res = await fetch('/api/v1/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(loginMode === 'email' ? { email, password, totpCode: totpCode || undefined } : { token })
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401 && data.mfaRequired) {
          byId('login-totp-group')?.classList.remove('hidden');
          byId('login-totp')?.focus();
          throw new Error(getLang() === 'en' ? 'Enter your 6-digit 2FA authenticator code.' : 'Informe o código 2FA (6 dígitos) do seu autenticador.');
        }
        if (!res.ok) {
          throw new Error(data.error || ((getLang() === 'en' ? 'Authentication failed (HTTP ' : 'Falha de autenticação (HTTP ') + res.status + ')'));
        }
        window.location.replace(data.redirectTo || '/');
      } catch (err) {
        if (errBox) {
          errBox.textContent = err.message || (getLang() === 'en' ? 'Invalid credentials.' : 'Credenciais inválidas.');
          errBox.classList.remove('hidden');
        }
        if (btn) btn.disabled = false;
        spin?.classList.add('hidden');
        arrow?.classList.remove('hidden');
      }
    });

    applyLoginI18n();
    renderPaletteMenu();
  </script>
</body>
</html>`;
}
