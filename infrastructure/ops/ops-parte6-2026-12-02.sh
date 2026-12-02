#!/usr/bin/env bash
# Parte 6 (2026-12-02):
#  1) mostra o erro do teste de restauracao do LegalPro e roda de novo com espera robusta (LegalPro agora; Insight em segundo plano)
#  2) remove os dumps do Insight dos 2 snapshots anteriores a 23/11 (ja ha dumps de hoje: irudk 33 GB, x2cds 38 GB)
set -uo pipefail
REV=${1:?commit}
R() { ( set -a; . /etc/restic/env; set +a; restic --retry-lock 30m "$@" ); }
OUTD=/var/lib/hermes-telemetry/restore-tests

echo "== 1) Teste de restauracao"
echo "  erro da tentativa anterior:"; head -5 $OUTD/dtxp5g8el5gllrzvmk6r1s8f.erros 2>/dev/null | cut -c1-200 | sed 's/^/    /'
systemctl stop restore-test-pg 2>/dev/null; docker rm -f -v restore-test-dtxp5g8el5gllrzvmk6r1s8f restore-test-x2cdsnxppl42hsmxeemayns0 >/dev/null 2>&1
curl -fsSL https://raw.githubusercontent.com/arsdatascience/ars-factory/$REV/infrastructure/ops/restore-test-pg.sh -o /tmp/rt.sh && bash -n /tmp/rt.sh && install -m 755 /tmp/rt.sh /usr/local/bin/restore-test-pg.sh
echo "  LegalPro (1,9 GB), aguarde alguns minutos..."
/usr/local/bin/restore-test-pg.sh dtxp5g8el5gllrzvmk6r1s8f >/dev/null 2>&1; sed 's/^/  /' $OUTD/dtxp5g8el5gllrzvmk6r1s8f.txt
systemd-run --unit restore-test-insight --nice 19 /usr/local/bin/restore-test-pg.sh x2cdsnxppl42hsmxeemayns0 >/dev/null 2>&1 && echo "  Insight (38 GB) em segundo plano. Resultado: sudo cat $OUTD/x2cdsnxppl42hsmxeemayns0.txt"

echo "== 2) Dumps do Insight nos snapshots anteriores a 23/11"
INS='apps-db/(pg_(x2cdsnxppl42hsmxeemayns0|irudk2qrr5uwyaem2kwdrp4k|lcy6xe4vfqlt9dmtappoeycj|vzwvw97tjovwirdxi10tqdzr)|neo4j_insight-)'
ALL=$(R snapshots --json)
big() { local c=$1; local s=$(python3 -c 'import json,sys; c=sys.argv[1]; s=sorted(json.loads(sys.stdin.read()),key=lambda x:x["time"],reverse=True); print(next((x["id"] for x in s if x["time"]>="2026-11-23" and any(c in p for p in x.get("paths",[]))),""))' $c <<<"$ALL");
  [[ -n "$s" ]] && R ls -l "$s" | grep "^-" | grep "pg_$c" | awk '{print $4}' | head -1; }
I1=$(big irudk2qrr5uwyaem2kwdrp4k); I2=$(big x2cdsnxppl42hsmxeemayns0)
echo "  dumps recentes: irudk=$((${I1:-0}/1000000000)) GB, x2cds=$((${I2:-0}/1000000000)) GB"
OLD=$(python3 -c 'import json,sys; print(" ".join(x["id"] for x in json.load(sys.stdin) if x["time"]<"2026-11-23"))' <<<"$ALL")
TARGET=""; for s in $OLD; do R ls "$s" 2>/dev/null | grep -qE "$INS" && TARGET="$TARGET $s"; done
echo "  snapshots antigos com dumps do Insight: $(wc -w <<<"$TARGET") de $(wc -w <<<"$OLD")"
if [[ -z "$TARGET" ]]; then echo "  nada a remover"
elif [[ ${I1:-0} -lt 1000000000 || ${I2:-0} -lt 1000000000 ]]; then echo "  ABORTADO: dumps recentes do Insight ausentes ou pequenos; nada foi apagado"
else
  R rewrite --forget \
    --exclude '/var/backups/pqc-stage/apps-db/pg_x2cdsnxppl42hsmxeemayns0*' --exclude '/var/backups/pqc-stage/apps-db/pg_irudk2qrr5uwyaem2kwdrp4k*' \
    --exclude '/var/backups/pqc-stage/apps-db/pg_lcy6xe4vfqlt9dmtappoeycj*' --exclude '/var/backups/pqc-stage/apps-db/pg_vzwvw97tjovwirdxi10tqdzr*' \
    --exclude '/var/backups/pqc-stage/apps-db/neo4j_insight-*' $TARGET | tail -3 | sed 's/^/    /'
  OLD2=$(R snapshots --json | python3 -c 'import json,sys; print(" ".join(x["id"] for x in json.load(sys.stdin) if x["time"]<"2026-11-23"))')
  LEFT=0; for s in $OLD2; do R ls "$s" 2>/dev/null | grep -qE "$INS" && LEFT=$((LEFT+1)); done
  echo "  RESULTADO: snapshots antigos ainda com Insight: $LEFT (esperado 0); snapshots antigos mantidos: $(wc -w <<<"$OLD2")"
  echo "  o espaco no R2 sera liberado pelo prune do backup principal desta madrugada"
fi
echo "== FIM"
