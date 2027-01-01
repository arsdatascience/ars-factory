/**
 * SaaS Multi-Tenant & Managed B2B Governance Panel (`#tab-saas-b2b` / `/visoes/saas-multitenant`)
 * + Topbar Workspace Switcher (`#tenant-workspace-select`) hydration & cache-isolated workspace switching.
 * Zero inline `style=`, zero `innerHTML`, strict CSP nonce compliance.
 */

export function renderSaasB2bSectionHtml(): string {
  return `
      <!-- TAB: SAAS MULTI-TENANT & B2B GOVERNANCE (SaaS-1..SaaS-3) -->
      <section id="tab-saas-b2b" class="tab-panel hidden space-y-5">
        <div class="glass-card rounded-2xl p-5 border border-clinical-500/30 space-y-4">
          <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <h2 class="text-lg font-black text-foreground" data-en="SaaS Multi-Tenant, B2B Contracts &amp; Identity">SaaS Multi-Tenant, Contratos B2B &amp; Identidade</h2>
                <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-status-success/15 text-status-success border border-status-success/35" data-en="RLS FORCE ISOLATION">RLS FORCE ISOLATION</span>
              </div>
              <p class="text-xs text-muted-foreground mt-0.5" data-en="Manage isolated B2B client workspaces, closed contract invitations (/signup), dynamic per-tenant system catalog, scoped SHA-256 API keys, and TOTP 2FA / Cloudflare Access SSO.">
                Gerencie workspaces B2B isolados, convites contratuais fechados (/signup), catálogo dinâmico de sistemas por tenant, chaves de API SHA-256 com escopo e TOTP 2FA / SSO Cloudflare Access.
              </p>
            </div>
            <div class="flex items-center gap-2">
              <a href="/signup" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-xl border border-clinical-500/40 bg-clinical-500/12 hover:bg-clinical-500/20 text-clinical-600 dark:text-clinical-400 text-xs font-bold inline-flex items-center gap-1.5">
                <i class="fa-solid fa-up-right-from-square text-[10px]"></i>
                <span data-en="Preview /signup">Abrir /signup</span>
              </a>
              <button id="btn-saas-refresh" type="button" class="px-3 py-1.5 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                <i class="fa-solid fa-rotate"></i>
                <span data-en="Sync">Sincronizar</span>
              </button>
            </div>
          </div>

          <div id="saas-kpis" class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3"></div>
          <div id="saas-feedback" role="status" class="hidden p-3 rounded-xl border border-clinical-500/40 bg-clinical-500/10 text-xs font-mono break-all text-foreground"></div>
        </div>

        <!-- 1. B2B Organizations, Managed Contracts & Closed Invitation Generator -->
        <div id="saas-b2b-admin-block" class="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <div class="xl:col-span-2 glass-card rounded-2xl p-5 space-y-4">
            <div class="flex items-center justify-between gap-2">
              <h3 class="text-sm font-black uppercase tracking-wider text-foreground flex items-center gap-2">
                <i class="fa-solid fa-building-shield text-clinical-500"></i>
                <span data-en="B2B Organizations &amp; Active Contracts">Organizações B2B &amp; Contratos Ativos</span>
              </h3>
              <span id="saas-tenants-count" class="text-[11px] font-mono text-muted-foreground">0 tenants</span>
            </div>
            <div id="saas-tenants-table" class="overflow-x-auto text-xs"></div>

            <div class="pt-3 border-t border-border/70 space-y-3">
              <h4 class="text-xs font-black uppercase tracking-wider text-muted-foreground" data-en="Recent Contract Invitations (/signup)">Convites Contratuais Recentes (/signup)</h4>
              <div id="saas-invites-table" class="overflow-x-auto text-xs"></div>
            </div>
          </div>

          <div class="space-y-4">
            <!-- Provision B2B Organization + Contract -->
            <form id="form-saas-create-tenant" class="glass-card rounded-2xl p-5 space-y-3">
              <h3 class="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-2">
                <i class="fa-solid fa-file-signature text-emerald-500"></i>
                <span data-en="New B2B Client &amp; Contract">Novo Cliente B2B &amp; Contrato</span>
              </h3>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label for="saas-tnt-slug" class="text-[11px] font-bold text-muted-foreground block mb-1">Slug</label>
                  <input id="saas-tnt-slug" type="text" required pattern="[a-z0-9-]{2,64}" placeholder="acme-corp" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs font-mono">
                </div>
                <div>
                  <label for="saas-tnt-tier" class="text-[11px] font-bold text-muted-foreground block mb-1" data-en="Tier">Plano</label>
                  <select id="saas-tnt-tier" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs">
                    <option value="enterprise">Enterprise B2B</option>
                    <option value="pro">Pro B2B</option>
                    <option value="starter">Starter B2B</option>
                  </select>
                </div>
              </div>
              <div>
                <label for="saas-tnt-name" class="text-[11px] font-bold text-muted-foreground block mb-1" data-en="Organization Name">Razão Social / Organização</label>
                <input id="saas-tnt-name" type="text" required placeholder="Acme FinTech S.A." class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs">
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label for="saas-tnt-maxsys" class="text-[11px] font-bold text-muted-foreground block mb-1" data-en="Max Systems">Máx. Sistemas</label>
                  <input id="saas-tnt-maxsys" type="number" min="1" max="500" value="20" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs font-mono">
                </div>
                <div>
                  <label for="saas-tnt-domains" class="text-[11px] font-bold text-muted-foreground block mb-1" data-en="SSO Domain">Domínio E-mail</label>
                  <input id="saas-tnt-domains" type="text" placeholder="acme.com.br" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs font-mono">
                </div>
              </div>
              <button type="submit" class="w-full py-2 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-bold cursor-pointer">
                <i class="fa-solid fa-plus mr-1"></i>
                <span data-en="Provision Tenant &amp; Contract">Provisionar Tenant &amp; Contrato</span>
              </button>
            </form>

            <!-- Generate Closed /signup Invitation Link -->
            <form id="form-saas-create-invite" class="glass-card rounded-2xl p-5 space-y-3">
              <h3 class="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-2">
                <i class="fa-solid fa-envelope-open-text text-clinical-500"></i>
                <span data-en="Generate B2B /signup Invite">Gerar Convite B2B (/signup)</span>
              </h3>
              <div>
                <label for="saas-inv-tenant" class="text-[11px] font-bold text-muted-foreground block mb-1">Workspace Destino</label>
                <select id="saas-inv-tenant" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs"></select>
              </div>
              <div>
                <label for="saas-inv-email" class="text-[11px] font-bold text-muted-foreground block mb-1" data-en="Invited Corporate E-mail">E-mail Corporativo Convidado</label>
                <input id="saas-inv-email" type="email" required placeholder="cto@cliente.com.br" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs">
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label for="saas-inv-name" class="text-[11px] font-bold text-muted-foreground block mb-1" data-en="Contact Name">Nome</label>
                  <input id="saas-inv-name" type="text" placeholder="Responsável Técnico" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs">
                </div>
                <div>
                  <label for="saas-inv-role" class="text-[11px] font-bold text-muted-foreground block mb-1" data-en="RBAC Role">Papel RBAC</label>
                  <select id="saas-inv-role" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs">
                    <option value="cto_ops">CTO / Head Ops</option>
                    <option value="cpo_product">CPO / Product</option>
                    <option value="dev">Developer / SRE</option>
                    <option value="viewer">Executive Viewer</option>
                  </select>
                </div>
              </div>
              <button type="submit" class="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">
                <i class="fa-solid fa-link mr-1"></i>
                <span data-en="Issue Signed Invitation Link">Emitir Link de Convite Assinado</span>
              </button>
            </form>
          </div>
        </div>

        <!-- 2. Dynamic Per-Tenant Systems Catalog (SaaS-2) -->
        <div class="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <div class="xl:col-span-2 glass-card rounded-2xl p-5 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <h3 class="text-sm font-black uppercase tracking-wider text-foreground flex items-center gap-2">
                <i class="fa-solid fa-sitemap text-clinical-500"></i>
                <span data-en="Dynamic Workspace Systems Catalog (SaaS-2)">Catálogo Dinâmico de Sistemas do Workspace (SaaS-2)</span>
              </h3>
              <span id="saas-catalog-count" class="text-[11px] font-mono text-muted-foreground">0 sistemas</span>
            </div>
            <div id="saas-catalog-table" class="overflow-x-auto text-xs"></div>
          </div>

          <form id="form-saas-upsert-system" class="glass-card rounded-2xl p-5 space-y-3">
            <h3 class="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-2">
              <i class="fa-solid fa-cubes-stacked text-clinical-500"></i>
              <span data-en="Register / Update System">Cadastrar / Atualizar Sistema</span>
            </h3>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label for="saas-sys-slug" class="text-[11px] font-bold text-muted-foreground block mb-1">Slug</label>
                <input id="saas-sys-slug" type="text" required pattern="[a-z0-9-]{2,64}" placeholder="payments-api" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs font-mono">
              </div>
              <div>
                <label for="saas-sys-cat" class="text-[11px] font-bold text-muted-foreground block mb-1" data-en="Category">Categoria</label>
                <select id="saas-sys-cat" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs">
                  <option value="platform">Platform</option>
                  <option value="core">Core</option>
                  <option value="ai">AI / LLM</option>
                  <option value="infra">Infra</option>
                </select>
              </div>
            </div>
            <div>
              <label for="saas-sys-name" class="text-[11px] font-bold text-muted-foreground block mb-1" data-en="Display Name">Nome do Sistema</label>
              <input id="saas-sys-name" type="text" required placeholder="Payments Core Gateway" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs">
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label for="saas-sys-tier" class="text-[11px] font-bold text-muted-foreground block mb-1" data-en="Criticality">Criticidade</label>
                <select id="saas-sys-tier" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs">
                  <option value="tier0">Tier-0 (Missão Crítica)</option>
                  <option value="tier1" selected>Tier-1 (Produção)</option>
                  <option value="tier2">Tier-2 (Suporte)</option>
                  <option value="tier3">Tier-3 (Interno)</option>
                </select>
              </div>
              <div>
                <label for="saas-sys-llm" class="text-[11px] font-bold text-muted-foreground block mb-1" data-en="LLM Egress Policy">Política LLM</label>
                <select id="saas-sys-llm" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs">
                  <option value="external_allowed">External + Scrubber</option>
                  <option value="local_only">Local Only (Zero Egress)</option>
                </select>
              </div>
            </div>
            <div>
              <label for="saas-sys-regex" class="text-[11px] font-bold text-muted-foreground block mb-1" data-en="Container / Loki Regex">Regex Containers / Loki</label>
              <input id="saas-sys-regex" type="text" placeholder="^payments-.*" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs font-mono">
            </div>
            <div>
              <label for="saas-sys-desc" class="text-[11px] font-bold text-muted-foreground block mb-1" data-en="Description">Descrição Operacional</label>
              <input id="saas-sys-desc" type="text" placeholder="Gateway PIX, cartões e antifraude" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs">
            </div>
            <button type="submit" class="w-full py-2 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-bold cursor-pointer">
              <i class="fa-solid fa-floppy-disk mr-1"></i>
              <span data-en="Save to Workspace Catalog">Salvar no Catálogo do Workspace</span>
            </button>
          </form>
        </div>

        <!-- 3. Scoped SHA-256 API Keys & Corporate MFA / SSO (SaaS-3) -->
        <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <!-- Scoped API Keys -->
          <div class="glass-card rounded-2xl p-5 space-y-4">
            <h3 class="text-sm font-black uppercase tracking-wider text-foreground flex items-center gap-2">
              <i class="fa-solid fa-key text-amber-500"></i>
              <span data-en="Scoped SHA-256 Ingest &amp; CLI API Keys">Chaves de API SHA-256 com Escopo (OTLP / CLI / RUM)</span>
            </h3>
            <form id="form-saas-create-apikey" class="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
              <div>
                <label for="saas-key-name" class="text-[11px] font-bold text-muted-foreground block mb-1" data-en="Key Label">Identificação</label>
                <input id="saas-key-name" type="text" required placeholder="OTel Collector Prod" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs">
              </div>
              <div>
                <label for="saas-key-scope" class="text-[11px] font-bold text-muted-foreground block mb-1" data-en="Least-Privilege Scope">Escopo Mínimo</label>
                <select id="saas-key-scope" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs font-mono">
                  <option value="ingest:otlp">ingest:otlp</option>
                  <option value="cli:releases">cli:releases</option>
                  <option value="ingest:edge_agent">ingest:edge_agent</option>
                  <option value="api:read">api:read</option>
                </select>
              </div>
              <button type="submit" class="py-1.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer">
                <i class="fa-solid fa-wand-magic-sparkles mr-1"></i>
                <span data-en="Generate Key">Gerar Chave</span>
              </button>
            </form>
            <div id="saas-apikey-reveal" class="hidden p-3 rounded-xl bg-status-warning/10 border border-status-warning/40 text-xs space-y-1"></div>
            <div id="saas-apikeys-table" class="overflow-x-auto text-xs"></div>
          </div>

          <!-- TOTP MFA & Cloudflare Access / OIDC SSO -->
          <div class="glass-card rounded-2xl p-5 space-y-4">
            <h3 class="text-sm font-black uppercase tracking-wider text-foreground flex items-center gap-2">
              <i class="fa-solid fa-shield-keyhole text-status-success"></i>
              <span data-en="Cloudflare Zero Trust SSO &amp; Native TOTP 2FA">SSO Cloudflare Zero Trust &amp; TOTP 2FA Nativo</span>
            </h3>

            <div class="p-3.5 rounded-xl bg-muted/50 border border-border space-y-2.5 text-xs">
              <div class="flex items-center justify-between gap-2">
                <div>
                  <div class="font-bold text-foreground" data-en="Your TOTP 2FA Authenticator (RFC 6238)">Seu Autenticador TOTP 2FA (RFC 6238)</div>
                  <div id="saas-mfa-status-text" class="text-[11px] text-muted-foreground">Verificando status MFA…</div>
                </div>
                <button id="btn-saas-mfa-prepare" type="button" class="px-3 py-1.5 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-bold cursor-pointer">
                  <span data-en="Configure 2FA">Configurar 2FA</span>
                </button>
              </div>
              <div id="saas-mfa-enroll-box" class="hidden space-y-2 pt-2 border-t border-border/70">
                <div class="text-[11px] text-muted-foreground" data-en="Secret Base32 (Google Authenticator / Authy / 1Password):">Chave Base32 (Google Authenticator / Authy / 1Password):</div>
                <div id="saas-mfa-secret-val" class="p-2 rounded bg-card border border-border font-mono text-[11px] select-all break-all"></div>
                <div class="flex gap-2">
                  <input id="saas-mfa-code-input" type="text" maxlength="6" placeholder="000000" class="w-32 px-2.5 py-1.5 rounded-lg border border-border bg-card font-mono text-xs text-center tracking-widest">
                  <button id="btn-saas-mfa-confirm" type="button" class="px-3 py-1.5 rounded-lg bg-status-success text-white text-xs font-bold cursor-pointer">
                    <span data-en="Activate 2FA">Ativar 2FA</span>
                  </button>
                </div>
              </div>
            </div>

            <form id="form-saas-sso-provider" class="space-y-2.5 pt-2 border-t border-border/70">
              <div class="text-xs font-bold text-foreground" data-en="Corporate Cloudflare Access / OIDC Domain Binding">Vínculo de Domínio Corporativo Cloudflare Access / OIDC</div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select id="saas-sso-type" class="px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs">
                  <option value="cloudflare_access">Cloudflare Access</option>
                  <option value="oidc_entra">Microsoft Entra OIDC</option>
                  <option value="oidc_google">Google Workspace OIDC</option>
                  <option value="oidc_okta">Okta OIDC</option>
                </select>
                <input id="saas-sso-domain" type="text" required placeholder="empresa.com.br" class="px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs font-mono">
                <input id="saas-sso-aud" type="text" required placeholder="Application AUD Tag" class="px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs font-mono">
              </div>
              <button type="submit" class="px-3 py-1.5 rounded-xl border border-clinical-500/40 bg-clinical-500/12 hover:bg-clinical-500/20 text-clinical-600 dark:text-clinical-400 text-xs font-bold cursor-pointer">
                <i class="fa-solid fa-plug-circle-check mr-1"></i>
                <span data-en="Bind Corporate SSO Domain">Vincular Domínio SSO</span>
              </button>
            </form>
            <div id="saas-sso-table" class="overflow-x-auto text-xs"></div>
          </div>
        </div>

        <!-- 4. Outbound Edge Agents & Pull Command Queue (SaaS-4) -->
        <div class="glass-card rounded-2xl p-5 space-y-4">
          <div class="flex flex-col md:flex-row md:items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-black uppercase tracking-wider text-foreground flex items-center gap-2">
                <i class="fa-solid fa-satellite-dish text-clinical-500"></i>
                <span data-en="Outbound Edge Agents (SaaS-4 · Zero Inbound Ports)">Edge Agents 100% Outbound (SaaS-4 · Sem Portas Abertas)</span>
              </h3>
              <p class="text-[11px] text-muted-foreground mt-0.5" data-en="Install in 1 command on any client host with an ingest:edge_agent API key. Telemetry &amp; HMAC-signed commands flow strictly outbound over HTTPS.">
                Instale em 1 comando em qualquer servidor cliente com uma chave <span class="font-mono">ingest:edge_agent</span>. Telemetria e comandos assinados via HMAC trafegam de dentro para fora em HTTPS.
              </p>
            </div>
            <span id="saas-edge-count" class="text-[11px] font-mono text-muted-foreground">0 agentes</span>
          </div>

          <div class="p-3 rounded-xl bg-muted/50 border border-border space-y-1.5 text-xs">
            <div class="font-bold text-foreground" data-en="1-Command Outbound Docker Installer">Instalador Docker Outbound em 1 Comando</div>
            <div id="saas-edge-install-cmd" class="p-2 rounded-lg bg-card border border-border font-mono text-[11px] break-all select-all text-foreground"></div>
          </div>

          <div class="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <div class="xl:col-span-2 space-y-3">
              <div id="saas-edge-agents-table" class="overflow-x-auto text-xs"></div>
              <div id="saas-edge-commands-table" class="overflow-x-auto text-xs"></div>
            </div>
            <form id="form-saas-edge-command" class="p-4 rounded-xl border border-border bg-background/60 space-y-3 h-fit">
              <h4 class="text-xs font-black uppercase tracking-wider text-foreground" data-en="Enqueue Signed Remote Command">Enfileirar Comando Remoto Assinado</h4>
              <div>
                <label for="saas-edge-agent-id" class="text-[11px] font-bold text-muted-foreground block mb-1">Edge Agent</label>
                <select id="saas-edge-agent-id" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs font-mono"></select>
              </div>
              <div>
                <label for="saas-edge-cmd-type" class="text-[11px] font-bold text-muted-foreground block mb-1" data-en="Command">Comando</label>
                <select id="saas-edge-cmd-type" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs font-mono">
                  <option value="ping">ping (Healthcheck)</option>
                  <option value="host_df">host_df (Disco Raiz)</option>
                  <option value="container_inspect">container_inspect</option>
                  <option value="container_logs">container_logs (tail 60)</option>
                </select>
              </div>
              <div>
                <label for="saas-edge-cmd-target" class="text-[11px] font-bold text-muted-foreground block mb-1" data-en="Target Container (optional)">Container Alvo (opcional)</label>
                <input id="saas-edge-cmd-target" type="text" placeholder="payments-api" class="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs font-mono">
              </div>
              <button type="submit" class="w-full py-2 rounded-xl bg-clinical-btn hover:bg-clinical-btn-hover text-white text-xs font-bold cursor-pointer">
                <i class="fa-solid fa-terminal mr-1"></i>
                <span data-en="Sign &amp; Enqueue (TTL 60s)">Assinar &amp; Enfileirar (TTL 60s)</span>
              </button>
            </form>
          </div>
        </div>
      </section>
`;
}

export const SAAS_B2B_CLIENT_SCRIPT = `
    const saasState = {
      workspaces: [],
      activeTenantId: '',
      activeWorkspace: null,
      currentUser: null,
      overview: null,
      pendingMfaSecret: ''
    };

    function showSaasFeedback(msg) {
      const box = byId('saas-feedback');
      if (!box) return;
      if (!msg) {
        box.classList.add('hidden');
        box.textContent = '';
        return;
      }
      box.textContent = msg;
      box.classList.remove('hidden');
    }

    async function hydrateTopbarWorkspaces() {
      if (!hasDomLists) return;
      try {
        const data = await getJson('/api/v1/saas/workspaces');
        if (!data) return;
        saasState.workspaces = data.workspaces || [];
        saasState.activeTenantId = data.activeTenantId || '';
        saasState.activeWorkspace = data.activeWorkspace || null;
        saasState.currentUser = data.currentUser || null;

        const sel = byId('tenant-workspace-select');
        if (sel && saasState.workspaces.length > 0) {
          sel.replaceChildren(...saasState.workspaces.map((w) => {
            const opt = document.createElement('option');
            opt.value = w.tenantId;
            opt.textContent = w.name + ' (' + String(w.planTier || '').toUpperCase() + ')';
            opt.selected = w.tenantId === saasState.activeTenantId;
            return opt;
          }));
          byId('tenant-workspace-wrap')?.classList.remove('hidden');
        }
      } catch {
        // Non-fatal
      }
    }

    async function switchActiveWorkspace(targetTenantId) {
      if (!targetTenantId || targetTenantId === saasState.activeTenantId) return;
      try {
        const res = await postJson('/api/v1/saas/workspaces/switch', { tenantId: targetTenantId });
        if (res && res.ok) {
          // Purge all tenant-scoped client caches on workspace switch to guarantee zero cross-tenant DOM bleed
          lastOverview = null;
          lastMetrics = null;
          lastSystemDetail = null;
          lastSecLive = null;
          lastOpsLive = null;
          lastLogs = null;
          try { sessionStorage.clear(); } catch {}
          await hydrateTopbarWorkspaces();
          if (currentTab === 'saas-b2b') {
            await loadSaasB2bPanel();
          } else {
            await refresh(true);
          }
        }
      } catch (err) {
        showSaasFeedback(t('Falha ao alternar workspace: ', 'Failed to switch workspace: ') + (err?.message || 'error'));
      }
    }

    function renderSaasB2bPanel() {
      if (!hasDomLists || !saasState.overview) return;
      const d = saasState.overview;
      const ws = saasState.activeWorkspace || { name: 'Ars Data Science', planTier: 'enterprise_internal', slug: 'ars-data-science' };
      const usr = saasState.currentUser || {};

      byId('saas-kpis')?.replaceChildren(
        kpiCard(t('Workspace Ativo', 'Active Workspace'), ws.name, 'Slug: ' + ws.slug + ' · ' + String(ws.planTier || '').toUpperCase(), 'text-clinical-600 dark:text-clinical-400'),
        kpiCard(t('Tenants & Contratos B2B', 'B2B Tenants & Contracts'), String((d.tenants || []).length || 1), t('Convites emitidos: ', 'Issued invites: ') + (d.invitations || []).length, 'text-status-success'),
        kpiCard(t('Sistemas no Catálogo', 'Catalog Systems'), String((d.systems || []).length), t('Descoberta dinâmica PostgreSQL', 'Dynamic PostgreSQL discovery'), 'text-clinical-600 dark:text-clinical-400'),
        kpiCard(t('API Keys & 2FA', 'API Keys & 2FA'), String((d.apiKeys || []).filter((k) => !k.revokedAt).length) + ' keys', usr.mfaEnabled ? 'TOTP 2FA: ATIVO' : (usr.isRootToken ? 'Token Operador Root' : 'SSO Cloudflare Access'), 'text-amber-500')
      );

      const adminBlock = byId('saas-b2b-admin-block');
      if (adminBlock) {
        adminBlock.classList.toggle('hidden', !d.canManageAll);
      }

      if (byId('saas-tenants-count')) {
        byId('saas-tenants-count').textContent = (d.tenants || []).length + ' tenants';
      }

      const invSelect = byId('saas-inv-tenant');
      if (invSelect && (d.tenants || []).length > 0) {
        invSelect.replaceChildren(...d.tenants.map((tnt) => {
          const opt = document.createElement('option');
          opt.value = tnt.tenantId;
          opt.textContent = tnt.name + ' [' + (tnt.contractCode || tnt.planTier) + ']';
          opt.selected = tnt.tenantId === d.activeTenantId;
          return opt;
        }));
      }

      byId('saas-tenants-table')?.replaceChildren(simpleTable(
        [t('Organização', 'Organization'), t('Contrato / Plano', 'Contract / Tier'), t('Quotas', 'Quotas'), t('Uso', 'Usage'), t('Ação', 'Action')],
        (d.tenants || []).map((tnt) => {
          const switchBtn = actionButton(
            tnt.tenantId === d.activeTenantId ? t('Ativo', 'Active') : t('Abrir Workspace', 'Switch'),
            'px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ' + (tnt.tenantId === d.activeTenantId ? 'bg-status-success/15 text-status-success' : 'bg-clinical-btn text-white'),
            () => switchActiveWorkspace(tnt.tenantId)
          );
          return [
            tnt.name + ' (' + tnt.slug + ')',
            (tnt.contractCode || '—') + ' · ' + String(tnt.planTier).toUpperCase(),
            tnt.maxSystems + ' sys / ' + tnt.maxContainers + ' ctr',
            tnt.systemsCount + ' sys · ' + tnt.membersCount + ' usr · ' + tnt.activeApiKeysCount + ' keys',
            switchBtn
          ];
        })
      ));

      byId('saas-invites-table')?.replaceChildren(simpleTable(
        ['E-mail', 'Workspace', t('Papel', 'Role'), 'Status', t('Expira em', 'Expires')],
        (d.invitations || []).slice(0, 12).map((inv) => [
          inv.email,
          inv.tenantName,
          inv.roleSlug,
          badge(Boolean(inv.acceptedAt), t('Ativado', 'Accepted'), t('Pendente', 'Pending')),
          String(inv.expiresAt || '').slice(0, 16).replace('T', ' ')
        ])
      ));

      if (byId('saas-catalog-count')) {
        byId('saas-catalog-count').textContent = (d.systems || []).length + t(' sistemas ativos', ' active systems');
      }

      byId('saas-catalog-table')?.replaceChildren(simpleTable(
        ['Slug', t('Nome', 'Name'), t('Categoria / Tier', 'Category / Tier'), 'LLM Policy', 'Regex Loki / Containers', t('Ações', 'Actions')],
        (d.systems || []).map((s) => {
          const editBtn = actionButton(t('Editar', 'Edit'), 'px-2 py-0.5 rounded bg-muted hover:bg-muted/80 border border-border text-[10px] font-semibold cursor-pointer', () => {
            if (byId('saas-sys-slug')) byId('saas-sys-slug').value = s.slug;
            if (byId('saas-sys-name')) byId('saas-sys-name').value = s.name;
            if (byId('saas-sys-cat')) byId('saas-sys-cat').value = s.category;
            if (byId('saas-sys-tier')) byId('saas-sys-tier').value = s.criticality || 'tier1';
            if (byId('saas-sys-llm')) byId('saas-sys-llm').value = s.llmDataPolicy || 'external_allowed';
            if (byId('saas-sys-regex')) byId('saas-sys-regex').value = s.extraContainerRegex || s.lokiProjectRegex || '';
            if (byId('saas-sys-desc')) byId('saas-sys-desc').value = s.description || '';
          });
          return [
            s.slug,
            s.name,
            s.category + ' · ' + String(s.criticality || 'tier1').toUpperCase(),
            s.llmDataPolicy === 'local_only' ? 'LOCAL_ONLY' : 'SCRUBBED_EXT',
            s.extraContainerRegex || s.lokiProjectRegex || s.slug,
            editBtn
          ];
        })
      ));

      byId('saas-apikeys-table')?.replaceChildren(simpleTable(
        [t('Nome', 'Label'), t('Prefixo', 'Prefix'), t('Escopos', 'Scopes'), 'Status', t('Ação', 'Action')],
        (d.apiKeys || []).map((k) => {
          const active = !k.revokedAt;
          const revBtn = active
            ? actionButton(t('Revogar', 'Revoke'), 'px-2 py-0.5 rounded bg-status-danger/15 hover:bg-status-danger/25 text-status-danger text-[10px] font-bold cursor-pointer', async () => {
                await postJson('/api/v1/saas/api-keys/revoke', { keyId: k.id });
                await loadSaasB2bPanel();
              })
            : el('span', 'text-[10px] text-muted-foreground', '—');
          return [
            k.name,
            k.keyPrefix + '…' + k.keyLast4,
            (k.scopes || []).join(', '),
            badge(active, t('Ativa', 'Active'), t('Revogada', 'Revoked')),
            revBtn
          ];
        })
      ));

      const mfaTxt = byId('saas-mfa-status-text');
      if (mfaTxt) {
        mfaTxt.textContent = usr.mfaEnabled
          ? t('TOTP 2FA ativo e criptografado via AES-256-GCM.', 'TOTP 2FA enabled and encrypted via AES-256-GCM.')
          : (usr.id ? t('TOTP 2FA ainda não ativado nesta conta nominal.', 'TOTP 2FA not yet enabled on this user account.') : t('Sessão via Token Operador Root (use login por e-mail/SSO para vincular 2FA pessoal).', 'Root Operator Token session (sign in via email/SSO to bind personal 2FA).'));
      }

      byId('saas-sso-table')?.replaceChildren(simpleTable(
        ['Provider', t('Domínio', 'Domain'), 'Issuer', 'AUD Tag'],
        (d.ssoProviders || []).map((p) => [
          p.provider_type,
          '@' + p.email_domain,
          p.issuer_url,
          String(p.audience_tag || '').slice(0, 18) + '…'
        ])
      ));

      const edge = saasState.edge || { installCommand: '', agents: [], commands: [] };
      if (byId('saas-edge-install-cmd')) byId('saas-edge-install-cmd').textContent = edge.installCommand || '';
      if (byId('saas-edge-count')) byId('saas-edge-count').textContent = (edge.agents || []).length + t(' agentes', ' agents');
      const agentSel = byId('saas-edge-agent-id');
      if (agentSel) {
        agentSel.replaceChildren(...(edge.agents || []).map((ag) => {
          const opt = document.createElement('option');
          opt.value = ag.id;
          opt.textContent = ag.hostname + ' (' + ag.status + ' · ' + ag.containersCount + ' ctrs)';
          return opt;
        }));
      }
      byId('saas-edge-agents-table')?.replaceChildren(simpleTable(
        ['Hostname', 'SO / Versão', 'Containers', 'Métricas', 'Status'],
        (edge.agents || []).map((ag) => [
          ag.hostname,
          (ag.osInfo || 'Linux') + ' · v' + (ag.agentVersion || '1.0.0'),
          String(ag.containersCount || 0),
          'RAM ' + Number(ag.hostMetrics?.memUsedPercent || 0) + '% · Load ' + Number(ag.hostMetrics?.load1m || 0),
          badge(ag.status === 'online', 'online', ag.status)
        ])
      ));
      byId('saas-edge-commands-table')?.replaceChildren(simpleTable(
        ['Agent', t('Comando', 'Command'), 'Target', 'Status', t('Expira', 'Expires')],
        (edge.commands || []).slice(0, 10).map((cmd) => [
          cmd.hostname || cmd.agentId.slice(0, 8),
          cmd.commandType,
          cmd.targetContainer || '—',
          badge(cmd.status === 'completed', cmd.status, cmd.status),
          String(cmd.expiresAt || '').slice(11, 19)
        ])
      ));
    }

    async function loadSaasB2bPanel() {
      if (!hasDomLists) return;
      await hydrateTopbarWorkspaces();
      try {
        const [overview, edge] = await Promise.all([
          getJson('/api/v1/saas/b2b/overview'),
          getJson('/api/v1/edge/agents').catch(() => null)
        ]);
        if (overview) {
          saasState.overview = overview;
          saasState.edge = edge;
          renderSaasB2bPanel();
        }
      } catch (err) {
        showSaasFeedback(t('Erro ao carregar governança SaaS: ', 'Failed to load SaaS governance: ') + (err?.message || 'error'));
      }
    }

    if (hasDomLists) {
      byId('tenant-workspace-select')?.addEventListener('change', (e) => {
        switchActiveWorkspace(e.target.value);
      });

      byId('btn-saas-refresh')?.addEventListener('click', () => {
        loadSaasB2bPanel();
      });

      byId('form-saas-create-tenant')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const slug = (byId('saas-tnt-slug')?.value || '').trim();
        const name = (byId('saas-tnt-name')?.value || '').trim();
        const planTier = byId('saas-tnt-tier')?.value || 'enterprise';
        const maxSystems = Number(byId('saas-tnt-maxsys')?.value || 20);
        const domRaw = (byId('saas-tnt-domains')?.value || '').trim();
        const allowedEmailDomains = domRaw ? domRaw.split(',').map((s) => s.trim()).filter(Boolean) : [];
        const res = await postJson('/api/v1/saas/b2b/tenants', { slug, name, planTier, maxSystems, allowedEmailDomains });
        if (res && res.ok) {
          showSaasFeedback(t('Organização B2B provisionada: ', 'B2B organization provisioned: ') + res.tenant.slug + ' · Contrato ' + res.tenant.contractCode);
          byId('form-saas-create-tenant')?.reset();
          await loadSaasB2bPanel();
        } else {
          showSaasFeedback(res?.error || 'Erro ao criar tenant B2B');
        }
      });

      byId('form-saas-create-invite')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const tenantId = byId('saas-inv-tenant')?.value || saasState.activeTenantId;
        const email = (byId('saas-inv-email')?.value || '').trim();
        const invitedName = (byId('saas-inv-name')?.value || '').trim();
        const roleSlug = byId('saas-inv-role')?.value || 'cto_ops';
        const res = await postJson('/api/v1/saas/b2b/invitations', { tenantId, email, invitedName, roleSlug });
        if (res && res.ok && res.invitation) {
          const link = res.invitation.signupUrl;
          try { await navigator.clipboard.writeText(link); } catch {}
          showSaasFeedback(t('Link de convite B2B gerado (copiado para a área de transferência): ', 'B2B invitation link issued (copied to clipboard): ') + link);
          byId('form-saas-create-invite')?.reset();
          await loadSaasB2bPanel();
        } else {
          showSaasFeedback(res?.error || 'Erro ao gerar convite B2B');
        }
      });

      byId('form-saas-upsert-system')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const slug = (byId('saas-sys-slug')?.value || '').trim();
        const name = (byId('saas-sys-name')?.value || '').trim();
        const category = byId('saas-sys-cat')?.value || 'platform';
        const criticality = byId('saas-sys-tier')?.value || 'tier1';
        const llmDataPolicy = byId('saas-sys-llm')?.value || 'external_allowed';
        const regex = (byId('saas-sys-regex')?.value || '').trim();
        const description = (byId('saas-sys-desc')?.value || '').trim();
        const res = await postJson('/api/v1/saas/catalog/systems', {
          slug,
          name,
          category,
          criticality,
          llmDataPolicy,
          extraContainerRegex: regex.startsWith('^') ? regex : '',
          lokiProjectRegex: !regex.startsWith('^') && regex ? regex : slug,
          description
        });
        if (res && res.ok) {
          showSaasFeedback(t('Sistema salvo no catálogo dinâmico: ', 'System saved to dynamic catalog: ') + res.system.slug);
          await loadSaasB2bPanel();
        } else {
          showSaasFeedback(res?.error || 'Erro ao salvar sistema');
        }
      });

      byId('form-saas-create-apikey')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = (byId('saas-key-name')?.value || '').trim();
        const scope = byId('saas-key-scope')?.value || 'ingest:otlp';
        const res = await postJson('/api/v1/saas/api-keys', { name, scopes: [scope] });
        const box = byId('saas-apikey-reveal');
        if (res && res.ok && res.apiKey && box) {
          try { await navigator.clipboard.writeText(res.apiKey.rawKey); } catch {}
          box.replaceChildren(
            el('div', 'font-bold text-status-warning', t('Copie agora — esta chave SHA-256 não será exibida novamente:', 'Copy now — this SHA-256 key will never be shown again:')),
            el('div', 'font-mono text-[11px] p-2 rounded bg-card border border-border break-all select-all', res.apiKey.rawKey)
          );
          box.classList.remove('hidden');
          byId('form-saas-create-apikey')?.reset();
          await loadSaasB2bPanel();
        } else {
          showSaasFeedback(res?.error || 'Erro ao criar chave de API');
        }
      });

      byId('btn-saas-mfa-prepare')?.addEventListener('click', async () => {
        const res = await postJson('/api/v1/saas/mfa/prepare', {});
        if (res && res.ok) {
          saasState.pendingMfaSecret = res.secretBase32;
          if (byId('saas-mfa-secret-val')) byId('saas-mfa-secret-val').textContent = res.secretBase32;
          byId('saas-mfa-enroll-box')?.classList.remove('hidden');
        } else {
          showSaasFeedback(res?.error || 'Autentique-se com conta nominal para configurar TOTP 2FA.');
        }
      });

      byId('btn-saas-mfa-confirm')?.addEventListener('click', async () => {
        const code = (byId('saas-mfa-code-input')?.value || '').trim();
        const res = await postJson('/api/v1/saas/mfa/confirm', {
          secretBase32: saasState.pendingMfaSecret,
          totpCode: code
        });
        if (res && res.ok) {
          byId('saas-mfa-enroll-box')?.classList.add('hidden');
          showSaasFeedback(t('TOTP 2FA ativado! Códigos de recuperação: ', 'TOTP 2FA activated! Recovery codes: ') + (res.recoveryCodes || []).join(' · '));
          await loadSaasB2bPanel();
        } else {
          showSaasFeedback(res?.error || 'Código TOTP inválido.');
        }
      });

      byId('form-saas-sso-provider')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const providerType = byId('saas-sso-type')?.value || 'cloudflare_access';
        const emailDomain = (byId('saas-sso-domain')?.value || '').trim();
        const audienceTag = (byId('saas-sso-aud')?.value || '').trim();
        const res = await postJson('/api/v1/saas/b2b/sso-providers', { providerType, emailDomain, audienceTag });
        if (res && res.ok) {
          showSaasFeedback(t('Domínio SSO vinculado ao workspace: @', 'SSO domain bound to workspace: @') + emailDomain);
          byId('form-saas-sso-provider')?.reset();
          await loadSaasB2bPanel();
        } else {
          showSaasFeedback(res?.error || 'Falha ao vincular domínio SSO');
        }
      });

      byId('form-saas-edge-command')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const agentId = byId('saas-edge-agent-id')?.value || '';
        const commandType = byId('saas-edge-cmd-type')?.value || 'ping';
        const targetContainer = (byId('saas-edge-cmd-target')?.value || '').trim();
        if (!agentId) {
          showSaasFeedback(t('Nenhum edge agent conectado neste workspace.', 'No edge agent connected in this workspace.'));
          return;
        }
        const res = await postJson('/api/v1/edge/commands', { agentId, commandType, targetContainer: targetContainer || undefined });
        if (res && res.ok) {
          showSaasFeedback(t('Comando assinado enfileirado (TTL 60s): ', 'Signed command queued (TTL 60s): ') + commandType + ' [' + res.command.id + ']');
          await loadSaasB2bPanel();
        } else {
          showSaasFeedback(res?.error || 'Falha ao enfileirar comando');
        }
      });

      void hydrateTopbarWorkspaces();
    }
`;
