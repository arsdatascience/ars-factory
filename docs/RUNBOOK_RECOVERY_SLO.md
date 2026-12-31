# Runbook Operacional de Homologação, SLOs, Recuperação & Rollback — Ars Factory 360°

## 1. Metas Operacionais (SLOs Internos da Plataforma)
- **Disponibilidade Control Plane (`factory.arsdatascience.com`):** `>= 99.9%` (janela móvel de 30 dias).
- **Latência de Consulta Observabilidade (`/api/v1/observability/overview`, `/api/v1/p1/overview`):** `p95 <= 5 s` (`statement_timeout = 5000 ms` no PostgreSQL e `requestTimeoutMs = 4500 ms` nas fontes Prometheus/Loki/Tempo).
- **Tempo de Investigação Causal (`runCausalRca` / `executeIncidentRcaDag`):** `p95 <= 120 s` (com prazo global do `MultiProviderModelRouter` limitado a `45 s` e fallback determinístico imediato em `0 ms` caso provedores externos estejam indisponíveis).
- **RPO / RTO de Dados:** **RPO `<= 15 min`** (WAL PostgreSQL + snapshots Restic AES-256 em Cloudflare R2) e **RTO `<= 60 min`**.

---

## 2. Operação em Escala Horizontal (`2 a N` Réplicas)
1. **Separação opcional Web vs. Worker:**
   - Réplicas HTTP puras: `FACTORY_ROLE=web`
   - Réplicas de agendamento/coleta: `FACTORY_ROLE=worker`
   - Modo unificado padrão: `FACTORY_ROLE=all` (protegido automaticamente por `scheduler_leader_leases` com `fencing_token` atômico, 100% compatível com **PgBouncer Transaction Pooling** via `DATABASE_POOL_URL`).
2. **Isolamento Row-Level Security (RLS):**
   - Todas as tabelas multi-sistema possuem políticas `FORCE ROW LEVEL SECURITY` (`rls_system_scope_isolation` via `app_scope_allows(system_slug)`).
   - Para ativar o bloqueio estrito por role não-superusuário em produção: apontar `DATABASE_POOL_URL` para um usuário membro da role `factory_app` (`NOBYPASSRLS`) e definir `FACTORY_ENFORCE_RLS=true`.

---

## 3. Degradação Graciosa durante Indisponibilidade de LLMs
- Se **todos** os provedores externos (Gemini, Anthropic, OpenAI, DeepSeek) e o vLLM local estiverem fora do ar ou se o teto de orçamento (`llm_budget_accounts`) for atingido:
  - A ingestão RUM/OTel, avaliação de SLOs, BubbleUp estatístico e o DAG de RCA (`rca-dag.ts`) **continuam operando 100% determinísticos** sem perda de eventos.
  - Incidentes sem provas convergentes recebem `verdict_status = 'inconclusive'` (`0%` de confiança), impedindo falsos alertas ou rollbacks especulativos.

---

## 4. Procedimento de Rollback Seguro (Coolify + Compatibilidade de Banco)
Todas as migrations (`023` a `027`) foram desenhadas como **expand-only** (adição compatível de tabelas, colunas com `DEFAULT`, índices e constraints sem remover colunas legadas), permitindo rollback imediato de código sem downtime de banco:

1. **Rollback de Aplicação (Coolify):**
   - Identificar o commit anterior estável em `git log -n 5 --oneline` ou no painel do Coolify (`zljexo7sc9usyw6zorj6l2ja`).
   - Acionar redeploy da imagem anterior; aguardar status `running:healthy` e validar `GET /health` (`200`) e `GET /ready` (`200`).
2. **Desativação Pontual de Flags sem Redeploy:**
   - Desativar enforcement RLS mantendo catálogo intacto: `FACTORY_ENFORCE_RLS=false`.
   - Forçar sistema específico a nunca chamar LLMs externos:
     ```sql
     UPDATE systems SET egress_policy = 'local_only', updated_at = NOW() WHERE slug = '<system_slug>';
     ```
3. **Restauração de Arquivo Frio (Cloudflare R2):**
   - Consultar manifesto íntegro em `cold_archive_manifests` (`status IN ('verified', 'purged')`), validar `payload_sha256` do objeto `.ndjson.gz` via `readVerifiedColdArchiveRows` e reimportar sob `ON CONFLICT DO NOTHING`.
