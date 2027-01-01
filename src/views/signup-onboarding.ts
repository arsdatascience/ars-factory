import type { InvitationInspection } from "../services/tenants.js";
import { dashboardCss, PALETTES, renderPalettePickerMarkup, renderPrePaintScript } from "../theme.js";

function escHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface SignupPageRenderOptions {
  nonce: string;
  demoMode: boolean;
  cfVerifiedEmail: string | null;
  initialInviteToken: string;
  inspection: InvitationInspection | null;
  mfaBundle: { secretBase32: string; otpauthUri: string };
}

export function renderSignupHtml(opts: SignupPageRenderOptions): string {
  const palettesJson = JSON.stringify(PALETTES);
  const initialStateJson = JSON.stringify({
    cfVerifiedEmail: opts.cfVerifiedEmail,
    initialInviteToken: opts.initialInviteToken,
    inspection: opts.inspection,
    mfaBundle: opts.mfaBundle
  }).replace(/</g, "\\u003c");

  const inv = opts.inspection?.valid ? opts.inspection.invitation : undefined;

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Ars Observabilidade 360° | Onboarding Corporativo B2B</title>
  <link rel="icon" href="/favicon.svg?v=2">
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
  ${renderPrePaintScript(opts.nonce)}
  <style nonce="${opts.nonce}">${dashboardCss}</style>
</head>
<body class="font-sans antialiased bg-background text-foreground">
  <div class="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-background text-foreground">
    <!-- Left Hero Panel -->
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
          <i class="fa-solid fa-building-shield text-xl"></i>
        </div>
        <div>
          <div class="text-[11px] font-bold uppercase tracking-widest text-white/75">Ars Data Science</div>
          <div data-en="Ars Observability 360° · Enterprise SaaS" class="text-lg font-black leading-tight">Ars Observabilidade 360° · Enterprise SaaS</div>
        </div>
      </div>

      <div class="relative z-10 space-y-5 max-w-lg">
        <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-xs font-bold">
          <i class="fa-solid fa-file-contract text-emerald-300"></i>
          <span data-en="Contract-Managed B2B Onboarding">Onboarding B2B Gerenciado por Contrato</span>
        </div>
        <h1 data-en="Activate Your Isolated Multi-Tenant Observability &amp; AIOps Workspace" class="text-3xl font-black tracking-tight leading-tight">
          Ative seu Workspace Multi-Tenant Isolado de Observabilidade &amp; AIOps
        </h1>
        <p data-en="Protected by Cloudflare Zero Trust SSO, RFC 6238 TOTP MFA, PostgreSQL 16 FORCE ROW LEVEL SECURITY, and scoped SHA-256 ingest keys." class="text-sm text-white/80 leading-relaxed">
          Protegido por Cloudflare Zero Trust SSO, TOTP MFA RFC 6238, isolamento estrito PostgreSQL 16 FORCE ROW LEVEL SECURITY e chaves de ingestão SHA-256 com escopo mínimo.
        </p>
        <div class="grid grid-cols-2 gap-3 pt-2 text-xs">
          <div class="p-3 rounded-xl bg-white/10 border border-white/15">
            <div class="font-bold text-white" data-en="Zero Open Checkout">Sem Checkout Aberto</div>
            <div class="text-white/75 mt-0.5" data-en="Provisioned exclusively via signed B2B contract &amp; token.">Ativação exclusiva via contrato B2B e token criptográfico.</div>
          </div>
          <div class="p-3 rounded-xl bg-white/10 border border-white/15">
            <div class="font-bold text-white" data-en="Zero-Trust Edge">Borda Zero-Trust</div>
            <div class="text-white/75 mt-0.5" data-en="Cloudflare Access SSO + native 2FA authenticator.">SSO Cloudflare Access + autenticador 2FA nativo.</div>
          </div>
        </div>
      </div>

      <div class="relative z-10 flex items-center gap-2 text-xs text-white/80">
        <i class="fa-solid fa-shield-halved text-white/90"></i>
        <span>ars-observabilidade360.arsdatascience.com · Zero-Trust PQC Enterprise</span>
      </div>
    </div>

    <!-- Right Onboarding Card -->
    <div class="flex flex-col justify-center items-center p-6 sm:p-10">
      <div class="w-full max-w-lg space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2 lg:hidden">
            <i class="fa-solid fa-building-shield text-lg text-clinical-500"></i>
            <span class="font-black text-lg">Ars Observabilidade 360°</span>
          </div>
          <div class="flex items-center gap-2 ml-auto">
            ${renderPalettePickerMarkup()}
            <button id="btn-lang-toggle" type="button" aria-label="Mudar idioma / Switch language" class="px-2.5 py-1.5 rounded-xl border border-border bg-card hover:bg-muted/70 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
              <i class="fa-solid fa-globe text-clinical-500 text-[11px]"></i>
              <span id="lang-code-label" class="font-mono text-[11px]">PT</span>
            </button>
            <button id="btn-theme-toggle" type="button" aria-label="Alternar tema" class="p-2 rounded-xl border border-border bg-card hover:bg-muted/70 text-foreground cursor-pointer">
              <i id="theme-icon" class="fa-solid fa-sun text-xs"></i>
            </button>
          </div>
        </div>

        <div class="p-7 sm:p-8 rounded-2xl bg-card border border-border shadow-sm space-y-5">
          <div class="space-y-1">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <h2 data-en="B2B Workspace Activation" class="text-2xl font-black text-card-foreground">Ativação de Workspace B2B</h2>
              <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-clinical-500/15 text-clinical-600 dark:text-clinical-400 border border-clinical-500/35" data-en="Invite Only">Convite Contratual</span>
            </div>
            <p data-en="Onboarding managed by B2B contract/invitation. Validate your invitation token to activate access." class="text-xs text-muted-foreground">
              Onboarding gerenciado por contrato/convite corporativo. Valide seu token para ativar o acesso ao workspace.
            </p>
          </div>

          ${opts.cfVerifiedEmail ? `
          <div id="cf-sso-banner" class="p-3 rounded-xl bg-status-success/10 border border-status-success/35 text-xs flex items-start gap-2.5">
            <i class="fa-solid fa-circle-check text-status-success mt-0.5"></i>
            <div>
              <div class="font-bold text-status-success" data-en="Cloudflare Zero Trust SSO Verified">Identidade Verificada via Cloudflare Zero Trust SSO</div>
              <div class="text-foreground/90 font-mono text-[11px] mt-0.5">${escHtml(opts.cfVerifiedEmail)}</div>
            </div>
          </div>` : ""}

          <div id="signup-error" role="alert" class="${opts.initialInviteToken && opts.inspection && !opts.inspection.valid ? "" : "hidden "}p-3 rounded-xl bg-status-danger/10 border border-status-danger/35 text-xs font-semibold text-status-danger">${opts.initialInviteToken && opts.inspection && !opts.inspection.valid ? escHtml(opts.inspection.reason || "Convite inválido.") : ""}</div>

          <!-- Step A: Invite Token Gate -->
          <div id="invite-gate-box" class="space-y-3">
            <label for="signup-invite-token" data-en="B2B Contract Invitation Token" class="text-xs font-bold uppercase text-muted-foreground block">Token de Convite Contratual B2B</label>
            <div class="flex gap-2">
              <input id="signup-invite-token" type="text" value="${escHtml(opts.initialInviteToken)}" placeholder="ars_inv_..." class="flex-1 px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-xs font-mono focus:ring-2 focus:ring-clinical-500/30">
              <button id="btn-inspect-invite" type="button" class="px-4 py-2.5 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-bold cursor-pointer shrink-0">
                <span data-en="Validate">Validar</span>
              </button>
            </div>
          </div>

          <!-- Step B: Validated Contract Summary & Account Activation Form -->
          <form id="signup-form" class="${inv ? "" : "hidden "}space-y-4 pt-2 border-t border-border/70">
            <div class="p-3.5 rounded-xl bg-muted/50 border border-border space-y-1.5 text-xs">
              <div class="flex items-center justify-between gap-2">
                <span class="text-muted-foreground font-semibold" data-en="Organization:">Organização:</span>
                <span id="inv-tenant-name" class="font-black text-foreground">${escHtml(inv?.tenantName || "")}</span>
              </div>
              <div class="flex items-center justify-between gap-2">
                <span class="text-muted-foreground font-semibold" data-en="Contract / Tier:">Contrato / Plano:</span>
                <span id="inv-contract-meta" class="font-mono text-[11px] text-clinical-600 dark:text-clinical-400 font-bold">${escHtml((inv?.contractCode || "B2B") + " · " + (inv?.planTier || "").toUpperCase())}</span>
              </div>
              <div class="flex items-center justify-between gap-2">
                <span class="text-muted-foreground font-semibold" data-en="Corporate E-mail:">E-mail Convidado:</span>
                <span id="inv-email" class="font-mono text-[11px] text-foreground">${escHtml(inv?.email || "")}</span>
              </div>
              <div class="flex items-center justify-between gap-2">
                <span class="text-muted-foreground font-semibold" data-en="RBAC Role:">Papel RBAC:</span>
                <span id="inv-role" class="font-mono text-[11px] uppercase font-bold text-status-success">${escHtml(inv?.roleSlug || "")}</span>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label for="signup-name" data-en="Full Name" class="text-xs font-bold uppercase text-muted-foreground block mb-1">Nome Completo</label>
                <input id="signup-name" type="text" required value="${escHtml(inv?.invitedName || "")}" placeholder="Nome e Sobrenome" class="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-sm">
              </div>
              <div>
                <label for="signup-job" data-en="Job Title" class="text-xs font-bold uppercase text-muted-foreground block mb-1">Cargo / Função</label>
                <input id="signup-job" type="text" value="${escHtml(inv?.jobTitle || "")}" placeholder="CTO / Head of SRE" class="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground text-sm">
              </div>
            </div>

            <div>
              <label for="signup-password" class="text-xs font-bold uppercase text-muted-foreground block mb-1">
                <span data-en="Account Password (min. 10 chars)">Senha da Conta (mín. 10 caracteres)</span>
                ${opts.cfVerifiedEmail ? `<span class="text-[10px] text-status-success font-normal ml-1" data-en="(Optional with Cloudflare SSO)">(Opcional com SSO Cloudflare)</span>` : ""}
              </label>
              <input id="signup-password" type="password" autocomplete="new-password" ${opts.cfVerifiedEmail ? "" : "required"} minlength="10" placeholder="••••••••••" class="w-full px-3.5 py-2 rounded-xl border border-border bg-background text-foreground text-sm">
            </div>

            <!-- Optional Instant TOTP MFA Setup -->
            <div class="p-3.5 rounded-xl border border-border bg-background/60 space-y-2.5">
              <label class="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input id="signup-enable-mfa" type="checkbox" class="rounded border-border">
                <i class="fa-solid fa-mobile-screen-button text-clinical-500"></i>
                <span data-en="Configure Authenticator App (TOTP 2FA) now">Configurar Autenticador 2FA (TOTP) agora</span>
              </label>
              <div id="signup-mfa-box" class="hidden space-y-2 pt-1 text-xs">
                <p class="text-[11px] text-muted-foreground" data-en="Add this Base32 key to Google Authenticator, Authy, or 1Password and enter the 6-digit code:">
                  Adicione esta chave Base32 no Google Authenticator, Authy ou 1Password e informe o código de 6 dígitos:
                </p>
                <div class="p-2 rounded-lg bg-muted font-mono text-[11px] break-all select-all text-foreground" id="signup-mfa-secret">${escHtml(opts.mfaBundle.secretBase32)}</div>
                <input id="signup-mfa-code" type="text" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" placeholder="000000" class="w-40 px-3 py-1.5 rounded-lg border border-border bg-card font-mono text-sm tracking-widest text-center">
              </div>
            </div>

            <button id="btn-signup-submit" type="submit" class="w-full py-2.5 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50">
              <i id="signup-spinner" class="fa-solid fa-spinner fa-spin hidden"></i>
              <i class="fa-solid fa-rocket"></i>
              <span data-en="Activate Workspace &amp; Enter 360° Panel">Ativar Workspace &amp; Entrar no Painel 360°</span>
            </button>
          </form>

          <!-- Step C: One-Time Recovery Codes Banner (shown if MFA enabled during signup) -->
          <div id="signup-recovery-box" class="hidden space-y-3 p-4 rounded-xl bg-status-success/10 border border-status-success/35 text-xs">
            <div class="font-black text-status-success text-sm" data-en="Workspace Activated! Save your 2FA Recovery Codes:">Workspace Ativado! Guarde seus Códigos de Recuperação 2FA:</div>
            <div id="signup-recovery-list" class="grid grid-cols-2 gap-1.5 font-mono text-[11px] p-2.5 rounded-lg bg-card border border-border"></div>
            <button id="btn-go-dashboard" type="button" class="w-full py-2.5 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white font-bold cursor-pointer">
              <span data-en="Proceed to 360° Dashboard →">Prosseguir para o Painel 360° →</span>
            </button>
          </div>

          <div class="pt-3 border-t border-border/70 flex items-center justify-between text-xs text-muted-foreground">
            <span data-en="Already have an active account?">Já possui conta ativa?</span>
            <a href="/login" class="font-bold text-clinical-600 dark:text-clinical-400 hover:underline" data-en="Sign in (/login) →">Entrar (/login) →</a>
          </div>
        </div>
      </div>
    </div>
  </div>

  <script nonce="${opts.nonce}">
    const PALETTES = ${palettesJson};
    const SIGNUP_INIT = ${initialStateJson};
    const byId = (id) => document.getElementById(id);

    function getLang() {
      const ds = document.documentElement.dataset.lang;
      return ds === 'en' ? 'en' : 'pt';
    }

    function applyStaticI18n() {
      const en = getLang() === 'en';
      document.documentElement.lang = en ? 'en' : 'pt-BR';
      document.querySelectorAll('[data-en]').forEach((node) => {
        if (!node.dataset.pt) node.dataset.pt = node.textContent || '';
        node.textContent = en ? (node.dataset.en || node.dataset.pt) : node.dataset.pt;
      });
      const lbl = byId('lang-code-label');
      if (lbl) lbl.textContent = en ? 'EN' : 'PT';
    }

    function isDarkMode() {
      return document.documentElement.classList.contains('dark');
    }

    function getCurrentPalette() {
      const p = document.documentElement.dataset.palette || 'slate-blue';
      return PALETTES.find((x) => x.id === p) || PALETTES[0];
    }

    function renderPaletteMenu() {
      const current = getCurrentPalette();
      const dark = isDarkMode();
      const en = getLang() === 'en';
      const cMode = dark ? current.dark : current.light;
      if (byId('palette-dot-a')) byId('palette-dot-a').style.backgroundColor = cMode.primary;
      if (byId('palette-dot-b')) byId('palette-dot-b').style.backgroundColor = cMode.series[2];
      if (byId('palette-order-label')) byId('palette-order-label').textContent = String(current.order);
      if (byId('theme-icon')) byId('theme-icon').className = dark ? 'fa-solid fa-sun text-xs' : 'fa-solid fa-moon text-xs';
      const list = byId('palette-options-list');
      if (!list) return;
      list.replaceChildren(...PALETTES.map((p) => {
        const active = p.id === current.id;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'w-full text-left px-2.5 py-2 rounded-xl flex items-center justify-between text-xs font-bold cursor-pointer ' +
          (active ? 'bg-clinical-500/12 text-foreground' : 'hover:bg-muted/70 text-foreground/90');
        btn.textContent = en ? (p.labelEn || p.label) : p.label;
        btn.addEventListener('click', () => {
          document.documentElement.dataset.palette = p.id;
          try { localStorage.setItem('ars-ui-palette', p.id); } catch {}
          byId('palette-popover')?.classList.add('hidden');
          renderPaletteMenu();
        });
        return btn;
      }));
    }

    byId('btn-lang-toggle')?.addEventListener('click', () => {
      const next = getLang() === 'en' ? 'pt' : 'en';
      document.documentElement.dataset.lang = next;
      try { localStorage.setItem('ars-ui-language', next); } catch {}
      applyStaticI18n();
      renderPaletteMenu();
    });

    byId('btn-theme-toggle')?.addEventListener('click', () => {
      const next = isDarkMode() ? 'light' : 'dark';
      document.documentElement.classList.remove('light', 'dark');
      document.documentElement.classList.add(next);
      try { localStorage.setItem('ars-ui-theme', next); } catch {}
      renderPaletteMenu();
    });

    byId('btn-palette-toggle')?.addEventListener('click', (e) => {
      e.stopPropagation();
      byId('palette-popover')?.classList.toggle('hidden');
    });

    byId('signup-enable-mfa')?.addEventListener('change', (e) => {
      byId('signup-mfa-box')?.classList.toggle('hidden', !e.target.checked);
    });

    function showError(msg) {
      const box = byId('signup-error');
      if (!box) return;
      if (!msg) {
        box.classList.add('hidden');
        box.textContent = '';
      } else {
        box.textContent = msg;
        box.classList.remove('hidden');
      }
    }

    byId('btn-inspect-invite')?.addEventListener('click', async () => {
      const token = (byId('signup-invite-token')?.value || '').trim();
      if (!token) {
        showError(getLang() === 'en' ? 'Enter your B2B invitation token (ars_inv_...).' : 'Informe seu token de convite B2B (ars_inv_...).');
        return;
      }
      showError('');
      try {
        const res = await fetch('/api/v1/auth/signup/inspect?invite=' + encodeURIComponent(token));
        const data = await res.json();
        if (!res.ok || !data.valid || !data.invitation) {
          byId('signup-form')?.classList.add('hidden');
          showError(data.reason || data.error || 'Convite inválido.');
          return;
        }
        const inv = data.invitation;
        if (byId('inv-tenant-name')) byId('inv-tenant-name').textContent = inv.tenantName;
        if (byId('inv-contract-meta')) byId('inv-contract-meta').textContent = (inv.contractCode || 'B2B') + ' · ' + String(inv.planTier || '').toUpperCase();
        if (byId('inv-email')) byId('inv-email').textContent = inv.email;
        if (byId('inv-role')) byId('inv-role').textContent = inv.roleSlug;
        if (byId('signup-name') && !byId('signup-name').value) byId('signup-name').value = inv.invitedName || '';
        if (byId('signup-job') && !byId('signup-job').value) byId('signup-job').value = inv.jobTitle || '';
        byId('signup-form')?.classList.remove('hidden');
      } catch (err) {
        showError(err.message || 'Falha ao validar convite.');
      }
    });

    byId('signup-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      showError('');
      const inviteToken = (byId('signup-invite-token')?.value || '').trim();
      const name = (byId('signup-name')?.value || '').trim();
      const jobTitle = (byId('signup-job')?.value || '').trim();
      const password = byId('signup-password')?.value || '';
      const enableMfa = Boolean(byId('signup-enable-mfa')?.checked);
      const mfaTotpCode = (byId('signup-mfa-code')?.value || '').trim();

      const btn = byId('btn-signup-submit');
      const spin = byId('signup-spinner');
      if (btn) btn.disabled = true;
      spin?.classList.remove('hidden');

      try {
        const payload = {
          inviteToken,
          name,
          jobTitle,
          password: password || undefined,
          mfaSecretBase32: enableMfa ? SIGNUP_INIT.mfaBundle.secretBase32 : undefined,
          mfaTotpCode: enableMfa ? mfaTotpCode : undefined
        };
        const res = await fetch('/api/v1/auth/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || ('HTTP ' + res.status));
        }
        if (Array.isArray(data.recoveryCodes) && data.recoveryCodes.length > 0) {
          byId('signup-form')?.classList.add('hidden');
          byId('invite-gate-box')?.classList.add('hidden');
          const list = byId('signup-recovery-list');
          if (list) {
            list.replaceChildren(...data.recoveryCodes.map((code) => {
              const item = document.createElement('div');
              item.className = 'px-2 py-1 rounded bg-muted text-center select-all';
              item.textContent = code;
              return item;
            }));
          }
          byId('signup-recovery-box')?.classList.remove('hidden');
          return;
        }
        window.location.replace(data.redirectTo || '/');
      } catch (err) {
        showError(err.message || 'Falha ao concluir ativação.');
        if (btn) btn.disabled = false;
        spin?.classList.add('hidden');
      }
    });

    byId('btn-go-dashboard')?.addEventListener('click', () => {
      window.location.replace('/');
    });

    applyStaticI18n();
    renderPaletteMenu();
  </script>
</body>
</html>`;
}
