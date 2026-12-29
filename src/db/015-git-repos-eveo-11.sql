-- 015-git-repos-eveo-11.sql
-- Track the 11 distinct GitHub repositories deployed on EVEO (source: Coolify applications.git_repository)

ALTER TABLE git_repositories ADD COLUMN IF NOT EXISTS deploy_branch VARCHAR(120) NOT NULL DEFAULT '';

-- Remove the placeholder seeds from 014 that do not match real Coolify repositories
DELETE FROM git_repositories WHERE repo_full_name IN (
  'ars-data-science/insight-clinico',
  'ars-data-science/cont-digital',
  'arsdatascience/legalpro360'
);

INSERT INTO git_repositories (repo_full_name, system_slug, default_branch, deploy_branch) VALUES
  ('Ars-Data-Science/AIOS-Ars', 'aios-ars-matraix', 'main', 'main'),
  ('Ars-Data-Science/Agrointel-platform', 'tempo-agro', 'main', 'main'),
  ('Ars-Data-Science/ArsvitA', 'sistema-insight', 'main', 'main'),
  ('Ars-Data-Science/Extracao_Prontuarios_Inside', 'sistema-insight', 'main', 'main'),
  ('Ars-Data-Science/Nad.IA-Project-Manager', 'nadia-project-manager', 'main', 'main'),
  ('Ars-Data-Science/cont-digital', 'contdigital', 'main', 'codex/infra-contdigital-coolify'),
  ('Ars-Data-Science/edital-reader', 'edital-reader', 'main', 'main'),
  ('Ars-Data-Science/legalprov3', 'legalpro-360', 'main', 'deploy/eveo'),
  ('Ars-Data-Science/marketinghubpro', 'gestao-de-marketing', 'main', 'main'),
  ('arsdatascience/ars-factory', 'ars-factory', 'main', 'main'),
  ('arsdatascience/cidade-do-agro', 'cidade-do-agro', 'main', 'main')
ON CONFLICT (repo_full_name) DO UPDATE SET
  system_slug = EXCLUDED.system_slug,
  deploy_branch = EXCLUDED.deploy_branch;
