-- 016-system-slug-remap.sql
-- Align every stored system_slug with the real SYSTEM_DEFINITIONS slugs
-- (container -> system classification used by the host memory-guard / CVE scanner).
-- Mapping decisions (verified against live container classification):
--   observability  -> ars-factory   (prometheus/loki/grafana/tempo/uptime-kuma run under ars-factory)
--   arsclaw        -> tempo-agro    (openclaw containers are classified under tempo-agro)
--   hermes         -> aios-ars-matraix (owner of the ars-hermes app; no single system hosts all hermes agents)
--   coolify-edge / security-edge / databases -> coolify-core (standalone EVEO infrastructure)

CREATE TEMP TABLE _slug_map (old_slug TEXT PRIMARY KEY, new_slug TEXT NOT NULL) ON COMMIT DROP;
INSERT INTO _slug_map (old_slug, new_slug) VALUES
  ('insight-clinico', 'sistema-insight'),
  ('cont-digital', 'contdigital'),
  ('legalpro', 'legalpro-360'),
  ('arsclaw', 'tempo-agro'),
  ('hermes', 'aios-ars-matraix'),
  ('observability', 'ars-factory'),
  ('coolify-edge', 'coolify-core'),
  ('security-edge', 'coolify-core'),
  ('databases', 'coolify-core');

UPDATE service_slos t SET system_slug = m.new_slug, updated_at = NOW() FROM _slug_map m WHERE t.system_slug = m.old_slug;
UPDATE synthetic_monitors t SET system_slug = m.new_slug FROM _slug_map m WHERE t.system_slug = m.old_slug;
UPDATE incidents t SET system_slug = m.new_slug, updated_at = NOW() FROM _slug_map m WHERE t.system_slug = m.old_slug;
UPDATE aiops_rca_analyses t SET system_slug = m.new_slug FROM _slug_map m WHERE t.system_slug = m.old_slug;
UPDATE safe_release_guards t SET system_slug = m.new_slug FROM _slug_map m WHERE t.system_slug = m.old_slug;
UPDATE ebpf_runtime_events t SET system_slug = m.new_slug FROM _slug_map m WHERE t.system_slug = m.old_slug;
UPDATE dora_deployment_events t SET system_slug = m.new_slug FROM _slug_map m WHERE t.system_slug = m.old_slug;
UPDATE cnapp_posture_findings t SET system_slug = m.new_slug FROM _slug_map m WHERE t.system_slug = m.old_slug;
UPDATE system_component_versions t SET system_slug = m.new_slug FROM _slug_map m WHERE t.system_slug = m.old_slug
  AND NOT EXISTS (
    SELECT 1 FROM system_component_versions x
    WHERE x.system_slug = m.new_slug AND x.container_name = t.container_name
      AND x.component_kind = t.component_kind AND x.component_name = t.component_name
  );

-- /ready returns { ready: boolean, ... } (not "status"); fix the seeded assertion
UPDATE synthetic_monitors SET json_key_assertion = 'ready' WHERE name = 'Factory Ready DB Check';
