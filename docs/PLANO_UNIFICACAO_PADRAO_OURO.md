# Plano Mestre de Unificação & Arquitetura Padrão Ouro — Ars Factory 360° + Observability-V2

Este documento é o contrato arquitetural oficial do repositório `ars-factory` para:
1. Elevar 100% da estrutura de banco de dados, serviços e container ao Padrão Ouro da indústria;
2. Unificar nativamente todas as capacidades do pacote `Observability-V2` dentro do **Ars Factory 360°**, eliminando duplicidades e sem criar plataforma paralela.

---

## 1. Regras Inegociáveis de Implementação para o Agente

1. **Zero Plataforma Paralela (Stack Única):**
   - Proibido subir FastAPI, ClickHouse ou Redis Streams paralelo. Toda funcionalidade entra como módulo nativo TypeScript estrito (`ESM`, Node.js 24, Hono, Zod) neste repositório.
2. **Separação Estrita Control Plane vs. Data Plane:**
   - PostgreSQL armazena exclusivamente o Control Plane (`systems`, incidentes, deploy markers, evidências hashadas, ledger de budget LLM, metadados de source maps, políticas e auditoria). Métricas, logs e traces brutos permanecem em Prometheus, Loki e Tempo; histórico frio vai para o Cloudflare R2.
3. **Leis de Modelagem Relacional (3NF, Integridade, Índices & Migrations):**
   - Toda tabela exige `PRIMARY KEY`, `FOREIGN KEY` com índice B-Tree explícito, `CHECK` constraints de domínio/intervalo e colunas `TIMESTAMPTZ` em UTC.
   - Todo `system_slug` referencia `systems(slug) ON UPDATE CASCADE`.
   - Migrations são estritamente incrementais (`023-*.sql` a `027-*.sql`), idempotentes e registradas em `src/db/migrate.ts` sob `pg_advisory_xact_lock`, sem editar migrations já aplicadas.
4. **Segurança Frontend (CSP Nonce), Rede (SSRF) e Criptografia:**
   - Frontend: zero `innerHTML`, `outerHTML`, `document.write`, `eval` ou `style=` inline; todo DOM dinâmico usa `document.createElement` + `textContent`; manter atributos `data-en`.
   - Rede: guarda SSRF obrigatória (`https:` público ou clientes internos tipados para Prometheus/Loki/Qdrant/Colibri), `redirect: "error"` e `AbortSignal.timeout`.
   - Privacidade & Segredos: `privacy-scrubber.ts` obrigatório antes de logs, CLI, alertas Omnichannel e prompts LLM; segredos em repouso (`secret_token`) cifrados com AES-256-GCM.
5. **Agentes Somente-Leitura, Anti-Alucinação e Abstenção (`inconclusive`):**
   - Agentes operam somente em leitura; dados externos entram apenas dentro de `UNTRUSTED_DATA`.
   - Toda `RootCauseClaim` exige `cited_evidence_ids` reais do mesmo `incident_id` com `payload_hash` SHA-256; mesma origem conta uma única vez.
   - Evidência única limita confiança a `<= 84%` (`0.84`); ausência de provas suficientes grava `verdict_status = 'inconclusive'` (proibido score fixo de `45%`).
6. **Governança de Custos LLM (Reserva Atômica):**
   - Toda tentativa de chamada LLM exige validação prévia de `egress-mcp-guard.ts` e reserva transacional idempotente (`SELECT ... FOR UPDATE`) no Postgres, reconciliada com `finops_llm_usage`.
7. **Protocolo TDD, Gate de Build e Deploy Verificado:**
   - Testes reais em `test/` por etapa; gate `npm run typecheck` + `npm test` com `0` falhas; deploy no Coolify (`zljexo7sc9usyw6zorj6l2ja`) confirmado até `finished` + `running:healthy` + HTTP `200` em `/login` e `/health`.

---

## 2. Etapas Sequenciais de Execução

### Etapa 0 · Fundação Padrão Ouro & Escala Horizontal (`023-gold-standard-foundation.sql`)
- Tabela canônica `systems` (incluindo `egress_policy DEFAULT 'external_allowed'`) com os 12 sistemas + normalização `'host'` -> `'coolify-core'` e FKs `REFERENCES systems(slug) ON UPDATE CASCADE`.
- Criação dos 23 índices B-Tree ausentes em Foreign Keys do schema `public`.
- Desbloqueio completo de Escala Horizontal (`2 a N` réplicas):
  1. Leader Election via tabela `scheduler_leader_leases` (100% compatível com PgBouncer Transaction Pooling) + `FACTORY_ROLE=all|web|worker`;
  2. Rate-limit distribuído de autenticação em `auth_rate_limits` (`src/auth.ts`);
  3. Zero estado de sessão no pool Postgres (`set_config(..., true)` e `pg_advisory_xact_lock` transacionais, `DB_POOL_MAX` / `DATABASE_POOL_URL`).
- `src/services/crypto-vault.ts` (AES-256-GCM) para `omnichannel_channels.secret_token`.
- Role `factory_app` (`NOSUPERUSER NOBYPASSRLS NOCREATEDB`) + políticas RLS transacionais (`app.system_scopes`) com ativação controlada por `FACTORY_ENFORCE_RLS`.
- Hardening do `Dockerfile` (healthcheck via `node -e` sem `curl`/`apt`) e `docker-compose.yml` (`pids_limit: 256`, `read_only: true`, `tmpfs: /tmp`).

### Etapa 1 · Privacidade Global, Deploy Markers, Source Maps & CLI (`024-releases-sourcemaps-rum-errors.sql`)
- `src/services/privacy-scrubber.ts` integrado ao RUM, Omnichannel e futuros prompts LLM.
- Extensão de `dora_deployment_events` com `branch`, `author`, `repo_url`, `changed_files JSONB` e `POST /api/v1/releases/deploy-marker`.
- Tabelas `release_sourcemaps` e `rum_error_events` + `POST /api/v1/releases/sourcemaps` (anti-path-traversal, anti-zip-bomb, SHA-256) e simbolicação de stack traces.
- `src/cli/ars-obs-cli.ts` (`npm run obs-cli`): `test-scrub [--fail-on-pii]`, `deploy-marker` e `upload-sourcemaps [--dry-run]`.

### Etapa 2 · BubbleUp Estatístico & RCA por DAG de Evidências (`025-bubbleup-and-evidence-dag.sql`)
- `src/services/query-guard.ts`: planos determinísticos e limitados para Prometheus, Loki e Postgres.
- `src/services/bubbleup.ts`: comparação baseline vs. coorte afetada por taxa relativa (*lift*, suporte mínimo e Benjamini-Hochberg).
- `src/services/rca-dag.ts` + consolidação em `src/services/p1-intelligence.ts`: tabela `incident_evidence_artifacts`, checkpoints do DAG, validação estrita de `cited_evidence_ids`, teto `84%` para prova única e veredito `confirmed | probable | inconclusive`.

### Etapa 3 · Model Router Multi-LLM, Budget Ledger, Egress Guard & Drift Qdrant (`026-llm-budget-ledger-and-genai-drift.sql`)
- `llm_budget_reservations` com reserva transacional idempotente integrada a `finops_llm_usage`.
- `src/services/model-router.ts`: tiers `tier_1_fast` e `tier_2_reasoning` (Gemini, Anthropic, OpenAI, DeepSeek e Colibri/vLLM local), circuit breaker, backoff, `UNTRUSTED_DATA` e validação `Zod`.
- `src/services/egress-mcp-guard.ts`: política padrão `external_allowed` com `privacy-scrubber.ts` obrigatório em todos os sistemas (editável por sistema para `local_only` na tabela `systems`) + conector GitHub diff *read-only*.
- `src/services/genai-quality-agents.ts`: `TelemetryInvestigator`, `CodeArchaeologist` e `GenAIQualityAgent` + detecção de drift semântico no Qdrant (`genai_drift_evaluations`).

### Etapa 4 · Cold Archive Verificado em R2 & Modularização Final da UI (`027-cold-archive-manifests.sql`)
- `src/services/cold-archiver.ts` + `cold_archive_manifests`: exportação `.ndjson.gz` para Cloudflare R2 validando `row_count` e `sha256_hex` antes de permitir expurgo local.
- Extração modular dos scripts cliente legados de `src/ui.ts` para `src/views/client-*.ts` e entrega visual integrada de BubbleUp + Evidências + GenAI Drift.

### Etapa 5 · Gate DevSecOps, Chaos-to-Eval, SBOM & Homologação
- `test/chaos-evals.test.ts` e `test/rls-foundation.test.ts` (prompt injection, citações inválidas, concorrência de budget, isolamento RLS real e operação degradada sem LLM).
- Evolução de `.github/workflows/ci.yml` com Semgrep SAST, Trivy image scan (`CRITICAL,HIGH`), SBOM CycloneDX e `docs/RUNBOOK_RECOVERY_SLO.md`.

### Fase Futura Pós-Core · Expansão Comercial SaaS Multi-Tenant
- Executada somente após a estabilização 100% Padrão Ouro e Stateless das Etapas 0 a 5: adição de `tenants` + `tenant_id`, Edge Agent Push OTLP, Data Plane multi-tenant (`X-Scope-OrgID`), Sign-Up/SSO Multi-Org e Metering/Billing (Stripe).
