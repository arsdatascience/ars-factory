#!/usr/bin/env bash
# Corrige o backup do Colibri, roda e verifica; limpa cache de build sem uso; simula a limpeza do Insight.
set -uo pipefail
NEW="$1"; RAW="https://raw.githubusercontent.com/arsdatascience/ars-factory/$NEW/infrastructure/ops"
curl -fsSL "$RAW/backup-colibri-pg.sh" -o /tmp/backup-colibri-pg.sh && bash -n /tmp/backup-colibri-pg.sh && install -m 755 /tmp/backup-colibri-pg.sh /usr/local/bin/backup-colibri-pg.sh || { echo "ERRO download"; exit 1; }
curl -fsSL "$RAW/insight-snapshots.sh" -o /root/insight-snapshots.sh && chmod 700 /root/insight-snapshots.sh
echo "== A) Backup do Colibri"
systemctl reset-failed backup-colibri-pg.service 2>/dev/null
if systemctl start backup-colibri-pg.service; then echo "  RESULTADO: OK"; else echo "  RESULTADO: FALHOU"; fi
journalctl -u backup-colibri-pg -n 6 --no-pager -o cat | sed 's/^/    /'
( set -a; . /etc/restic/env; restic snapshots --tag colibri-pg --compact 2>/dev/null | tail -3 | sed 's/^/    /' )
echo "  check Hermes colibri: $(bash /etc/hermes-observability/projects/colibri/checks.sh)"
echo "== B) Disco: cache de build sem uso (so deixa builds mais lentos na proxima vez)"
echo "  antes:  $(df -h / | awk 'NR==2{print $3" de "$2" ("$5")"}')"
docker builder prune -f 2>/dev/null | tail -1 | sed 's/^/  /'
echo "  depois: $(df -h / | awk 'NR==2{print $3" de "$2" ("$5")"}')"
echo "  imagens sem container (nao removidas; incluem versoes para rollback): $(docker system df --format '{{.Type}} {{.Reclaimable}}' | grep Images)"
echo "== C) Insight nos snapshots antigos (SIMULACAO)"
bash /root/insight-snapshots.sh
