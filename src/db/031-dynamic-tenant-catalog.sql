-- 031-dynamic-tenant-catalog.sql
-- SaaS-2: Dynamic Per-Tenant System Discovery Rules & Metadata Catalog (Eliminating Hardcoded Code Constants)

ALTER TABLE systems
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS description_en TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS projects JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS extra_container_regex VARCHAR(240) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS exclude_container_regex VARCHAR(240) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS loki_project_regex VARCHAR(240) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS backup_hint JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS grafana_path VARCHAR(200) NOT NULL DEFAULT '';

-- Backfill Founder Tenant #1's 12 canonical systems with their exact operational discovery rules
UPDATE systems SET
  description = 'Plataforma agrícola, ingestão climática, satélite GOES, TimescaleDB 291 GB e agentes.',
  description_en = 'Agricultural platform, climate ingestion, GOES satellite imagery, 291 GB TimescaleDB, and AI agents.',
  projects = '["tempo-agro"]'::jsonb,
  extra_container_regex = '^agro-goes-.*',
  loki_project_regex = 'tempo-agro',
  backup_hint = '["euugx1qb7ubgu5iejpwsteb7","a25cpkaxdtpt4lxw8il9bsrz"]'::jsonb,
  grafana_path = '/d/agrointel-platform-360/'
WHERE tenant_id = '00000000-0000-4000-a000-000000000001'::uuid AND slug = 'tempo-agro';

UPDATE systems SET
  description = 'Ecossistema jurídico (produção, staging, tunnel frontend, OCR edital, TimescaleDB e workers).',
  description_en = 'Legal platform ecosystem (production, staging, frontend tunnel, gazette OCR, TimescaleDB, and workers).',
  projects = '["legalpro-360","legalpro-eveo-production","legalpro-eveo-staging"]'::jsonb,
  extra_container_regex = '^legalpro-.*',
  loki_project_regex = 'legalpro-360|legalpro-eveo-production|legalpro-eveo-staging',
  backup_hint = '["dtxp5g8el5gllrzvmk6r1s8f","zazepwplvrniyg9m83mpdu83","o6hc08lhgeomtomtzw8z4wuw","tjd4aymxqewyxpkharrtvogm"]'::jsonb,
  grafana_path = '/d/legalpro-platform-360/'
WHERE tenant_id = '00000000-0000-4000-a000-000000000001'::uuid AND slug = 'legalpro-360';

UPDATE systems SET
  description = 'Plataforma contábil (microsserviços, BaaS, fiscal, gestão, Postgres lógico, Neo4j e Blackbox).',
  description_en = 'Accounting platform (microservices, BaaS, tax, management, logical Postgres, Neo4j, and Blackbox probes).',
  projects = '["contdigital"]'::jsonb,
  extra_container_regex = '^contdigital-(production|staging)-.*',
  loki_project_regex = 'contdigital',
  backup_hint = '["s4mjtjtj9xrvhfnvllrjo4u2","6imgkypmu2f5hzkc0ignk6xe","contdigital"]'::jsonb,
  grafana_path = '/d/contdigital-platform-360/'
WHERE tenant_id = '00000000-0000-4000-a000-000000000001'::uuid AND slug = 'contdigital';

UPDATE systems SET
  description = 'Análise clínica, genômica, Research Ext, MinIO KMS e bancos TimescaleDB (150 GB + 40 GB).',
  description_en = 'Clinical analysis, genomics, Research Ext, MinIO KMS, and TimescaleDB clusters (150 GB + 40 GB).',
  projects = '["sistema-insight"]'::jsonb,
  extra_container_regex = '^(insight-|research-ext-|validation-|server-|clinicas-).*',
  loki_project_regex = 'sistema-insight',
  backup_hint = '["irudk2qrr5uwyaem2kwdrp4k","x2cdsnxppl42hsmxeemayns0","lcy6xe4vfqlt9dmtappoeycj","vzwvw97tjovwirdxi10tqdzr","insight-analitico","insight-neo4j","research-ext-"]'::jsonb,
  grafana_path = '/d/insight-platform-360/'
WHERE tenant_id = '00000000-0000-4000-a000-000000000001'::uuid AND slug = 'sistema-insight';

UPDATE systems SET
  description = 'Orquestração agêntica, MatrAIx Core/Operator, Hermes, REA Engine, Qdrant, Neo4j e Sandbox.',
  description_en = 'Agentic orchestration, MatrAIx Core/Operator, Hermes, REA Engine, Qdrant, Neo4j, and Sandbox.',
  projects = '["aios-ars-matraix"]'::jsonb,
  extra_container_regex = '^aios-preview.*',
  loki_project_regex = 'aios-ars-matraix',
  backup_hint = '["casv4rh5nreeirfe4rfpg3qp","lllekahecjw8ntdpwihd0105"]'::jsonb,
  grafana_path = '/d/aios-matraix-platform-360/'
WHERE tenant_id = '00000000-0000-4000-a000-000000000001'::uuid AND slug = 'aios-ars-matraix';

UPDATE systems SET
  description = 'Gateway, ingestão, edge, modelos locais (GLM-5.3 / Qwen-3.6) e Postgres/Redis dedicados.',
  description_en = 'Gateway, ingestion, edge, local LLM models (GLM-5.3 / Qwen-3.6), and dedicated Postgres/Redis.',
  projects = '["colibri-hub"]'::jsonb,
  loki_project_regex = 'colibri-hub',
  backup_hint = '["colibri-postgres"]'::jsonb,
  grafana_path = '/d/colibri-platform-360/'
WHERE tenant_id = '00000000-0000-4000-a000-000000000001'::uuid AND slug = 'colibri-hub';

UPDATE systems SET
  description = 'Mission Control, Prometheus, Grafana, Loki, Tempo, OTel Collector, cAdvisor, Node Exporter e Uptime Kuma.',
  description_en = 'Mission Control, Prometheus, Grafana, Loki, Tempo, OTel Collector, cAdvisor, Node Exporter, and Uptime Kuma.',
  projects = '["ars-factory"]'::jsonb,
  extra_container_regex = '^contdigital-web-blackbox$',
  loki_project_regex = 'ars-factory',
  backup_hint = '["twsokwifhat66vhk477zcw9r"]'::jsonb,
  grafana_path = '/d/ars-factory-platform-360/'
WHERE tenant_id = '00000000-0000-4000-a000-000000000001'::uuid AND slug = 'ars-factory';

UPDATE systems SET
  description = 'Plataforma IoT LoRaWAN, EMQX MQTT, Neo4j e TimescaleDB.',
  description_en = 'LoRaWAN IoT platform, EMQX MQTT, Neo4j, and TimescaleDB.',
  projects = '["Cidade do Agro","cidade-do-agro"]'::jsonb,
  loki_project_regex = 'Cidade do Agro|cidade-do-agro',
  backup_hint = '["6tgg8emdqhtgf4ac4etemimw","cidade_agro_neo4j"]'::jsonb,
  grafana_path = '/d/cidade-do-agro-platform-360/'
WHERE tenant_id = '00000000-0000-4000-a000-000000000001'::uuid AND slug = 'cidade-do-agro';

UPDATE systems SET
  description = 'Gestão de projetos com TimescaleDB, Neo4j e Qdrant.',
  description_en = 'Project management platform backed by TimescaleDB, Neo4j, and Qdrant.',
  projects = '["nadia-project-manager"]'::jsonb,
  loki_project_regex = 'nadia-project-manager',
  backup_hint = '["4ikjersp4ihorgprqbwcplra"]'::jsonb,
  grafana_path = '/d/nadia-platform-360/'
WHERE tenant_id = '00000000-0000-4000-a000-000000000001'::uuid AND slug = 'nadia-project-manager';

UPDATE systems SET
  description = 'Automação de marketing, Neo4j, Postgres e Redis.',
  description_en = 'Marketing automation powered by Neo4j, Postgres, and Redis.',
  projects = '["gestao-de-marketing"]'::jsonb,
  loki_project_regex = 'gestao-de-marketing',
  backup_hint = '["ai6kltsu13bxjkrdicnavjoa","ph4amneclhutuvimdayxrtl0","l0ne8d22sgqs92dzw51s6tjx"]'::jsonb,
  grafana_path = '/d/marketing-platform-360/'
WHERE tenant_id = '00000000-0000-4000-a000-000000000001'::uuid AND slug = 'gestao-de-marketing';

UPDATE systems SET
  description = 'Leitura e extração automatizada de editais.',
  description_en = 'Automated public tender reading and structured extraction.',
  projects = '["edital-reader"]'::jsonb,
  loki_project_regex = 'edital-reader',
  grafana_path = '/d/edital-reader-platform-360/'
WHERE tenant_id = '00000000-0000-4000-a000-000000000001'::uuid AND slug = 'edital-reader';

UPDATE systems SET
  description = 'Orquestrador Coolify, Traefik Proxy, túnel PQC e serviços de infraestrutura standalone do host EVEO.',
  description_en = 'Coolify orchestrator, Traefik Proxy, PQC tunnel, and standalone EVEO host infrastructure services.',
  projects = '[""]'::jsonb,
  exclude_container_regex = '^(agro-goes-|legalpro-|insight-|research-ext-|validation-|server-|clinicas-|contdigital-|aios-preview|contdigital-web-blackbox).*',
  loki_project_regex = 'coolify|proxy',
  backup_hint = '["coolify-db"]'::jsonb,
  grafana_path = '/d/eveo-infra-platform-360/'
WHERE tenant_id = '00000000-0000-4000-a000-000000000001'::uuid AND slug = 'coolify-core';
