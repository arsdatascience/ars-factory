# Plano Mestre Pós-Core — Transformação em Plataforma Comercial SaaS Multi-Tenant

Este documento especifica a arquitetura e as regras de implementação da Fase Pós-Core (`SaaS-1` a `SaaS-6`) para transformar o **Ars Factory 360°** em uma plataforma comercial SaaS B2B Multi-Tenant, preservando integralmente a operação atual da **Ars Data Science (`eveo`)** como `Tenant #1` (`00000000-0000-4000-a000-000000000001`).

---

## 1. Regras Inegociáveis de Engenharia SaaS

1. **Migração Zero-Downtime do Tenant Fundador (`Tenant #1`):**
   - Estratégia *expand-backfill-enforce*: criar `tenants`, semear `Ars Data Science` (`00000000-0000-4000-a000-000000000001`), popular `tenant_id` em 100% dos registros existentes e só então ativar `NOT NULL` e FKs compostas.
2. **Isolamento Duplo (`tenant_id` Derivado no Servidor + `FORCE RLS` Fail-Closed):**
   - Proibido confiar em `tenant_id` enviado no body/query/header não autenticado. O `tenant_id` vem exclusivamente da sessão (`user_sessions.active_tenant_id` validado contra `tenant_memberships`) ou do hash SHA-256 da API Key (`tenant_api_keys`).
   - Toda transação aplica `set_config('app.current_tenant_id', $1, true)`; ausência de contexto retorna `0` linhas e nega escrita (`WITH CHECK`).
3. **Chaves Compostas por Tenant:**
   - `systems` usa `PRIMARY KEY (tenant_id, slug)` e todas as tabelas filhas usam `FOREIGN KEY (tenant_id, system_slug) REFERENCES systems(tenant_id, slug)`, permitindo slugs idênticos entre clientes distintos.
4. **Topologia Edge 100% Outbound:**
   - O `ars-edge-agent` conecta de dentro para fora via HTTPS/WSS usando API Key `ingest:edge_agent`; comandos remotos (Container Inspector / Self-Healing) usam fila pull/long-poll assinada com TTL curto (`60 s`).
5. **Hard Quotas Anti-Noisy Neighbor:**
   - Rate-limit e validação de cota do plano por `tenant_id` antes da gravação, respondendo `HTTP 429` com `Retry-After` sem impactar outros clientes.
6. **Particionamento no Data Plane & R2:**
   - Injeção server-side de `X-Scope-OrgID: <tenant_uuid>` para métricas/logs/traces, vetores isolados via **`pgvector` nativo no PostgreSQL 16 (`FORCE RLS`)** — zero Qdrant — e prefixo `tenants/<tenant_uuid>/cold-archive/...` no **Cloudflare R2**.
7. **Envelope Encryption por Tenant (LGPD/GDPR):**
   - Cada tenant possui DEK própria cifrada pelo `crypto-vault.ts` para segredos de canais/integrações e crypto-shredding no encerramento de conta.

---

## 2. Etapas Sequenciais (`SaaS-1` a `SaaS-6`)

- **Etapa SaaS-1 (`029` & `030`):** Tabelas `tenants` e `tenant_memberships`, backfill do `Tenant #1`, chaves compostas `(tenant_id, system_slug)` com índices B-Tree e `FORCE RLS` global multi-tenant.
- **Etapa SaaS-2 (`031`):** Catálogo 100% dinâmico de sistemas, regras de descoberta de containers e serviços no banco (fim de arrays hardcoded em código) + Workspace Switcher na UI com isolamento de cache por tenant.
- **Etapa SaaS-3 (`032`):** Onboarding público (`/signup`), verificação de e-mail, convites RBAC, MFA nativo (TOTP), SSO OIDC corporativo e gestão de API Keys (`ars_ing_...`) com hash SHA-256 e escopos granulares.
- **Etapa SaaS-4 (`035`):** `ars-edge-agent` instalável em 1 comando (container/binário outbound) + heartbeat/inventário + fila assinada HMAC de comandos remotos (`edge_agent_commands`).
- **Etapa SaaS-5 (`037`):** Gateway OTLP (`/api/v1/observability/ingest/v1/{traces,logs,metrics}`) com `privacy-scrubber.ts` na borda + injeção server-side de `X-Scope-OrgID` + vetores nativos em **`pgvector` (`rag_vector_samples`, sem Qdrant)** + prefixo `tenants/<tenant_uuid>/cold-archive/...` no **Cloudflare R2**.
- **Etapa SaaS-6 (`034`):** Catálogo de planos (`Starter`, `Pro`, `Enterprise`), ledger horário de metering (`tenant_usage_hourly`), *Hard Quotas* e integração completa de cobrança recorrente com Stripe (Checkout, Portal e Webhooks idempotentes).
