#!/usr/bin/env bash
# Corrige a escolha do snapshot no teste de restauracao e o reinicia em segundo plano.
set -euo pipefail
REV=${1:?commit}
curl -fsSL https://raw.githubusercontent.com/arsdatascience/ars-factory/$REV/infrastructure/ops/restore-test-pg.sh -o /tmp/restore-test-pg.sh
bash -n /tmp/restore-test-pg.sh
install -m 755 /tmp/restore-test-pg.sh /usr/local/bin/restore-test-pg.sh
systemctl start --no-block restore-test-pg.service
sleep 90
echo "== andamento:"; cat /var/lib/hermes-telemetry/restore-tests/*.txt 2>/dev/null
echo "== estado: $(systemctl is-active restore-test-pg.service)"
