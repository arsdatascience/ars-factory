-- 017-remove-false-slo-data.sql
-- The first SLO/RCA engine read fields that do not exist in the observability overview, so every SLI
-- evaluated to 0% (or was never evaluated) and 12 SEV1 "slo_burn" incidents were auto-opened.
-- Those rows are artifacts of that defect, not real events: remove them (events cascade).

DELETE FROM aiops_rca_analyses WHERE incident_id IN (SELECT id FROM incidents WHERE source = 'slo_burn');
DELETE FROM incidents WHERE source = 'slo_burn';
DELETE FROM slo_evaluations;
DELETE FROM aiops_rca_analyses;
DELETE FROM synthetic_runs;

-- Seeded synthetic URLs for these two systems were guesses; use the real Blackbox probe endpoints.
UPDATE synthetic_monitors SET url = 'https://api-insight.arsdatascience.com/health' WHERE system_slug = 'sistema-insight' AND name = 'Insight Cl' || E'\u00ed' || 'nico Edge';
UPDATE synthetic_monitors SET url = 'https://contabilidade360.arsdatascience.com/' WHERE system_slug = 'contdigital' AND name = 'ContDigital API Edge';
