#!/usr/bin/env bash
# Deterministic Check Script - Colibri (Coolify service wqvnurr2todmysvm1fqpq6vm)
set -uo pipefail
ANOMALIES=()
BAD=$(/usr/local/bin/hermes-containers-anomalos.sh --filter name=wqvnurr2todmysvm1fqpq6vm 2>/dev/null || true)
[[ -n "$BAD" ]] && ANOMALIES+=("Containers anomalos no Colibri: $(echo "$BAD" | head -5 | tr '\n' ' ')")
OK=/var/lib/hermes-telemetry/colibri-pg-backup.ok
if [[ ! -f "$OK" ]]; then ANOMALIES+=("Backup do Postgres do Colibri nunca concluido")
elif [[ $(( $(date +%s) - $(date -d "$(cat $OK)" +%s) )) -gt 108000 ]]; then ANOMALIES+=("Backup do Postgres do Colibri atrasado (ultimo: $(cat $OK))"); fi
if [[ ${#ANOMALIES[@]} -gt 0 ]]; then echo "ANOMALY: $(IFS='; '; echo "${ANOMALIES[*]}")"; exit 1; fi
echo "OK"; exit 0
