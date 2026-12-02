#!/usr/bin/env bash
# Ajustes finais do plano EVEO (2/12/2026), num unico comando:
#  1) backup do Postgres do Colibri (versao corrigida) + execucao
#  2) TESTE DE RESTAURACAO real do Colibri em container temporario sem rede, comparando com o banco vivo
#  3) remove os dumps do Insight dos snapshots anteriores a 23/11 (so se existir backup do Insight posterior)
#  4) limpa cache de build sem uso
set -uo pipefail
NEW="$1"; RAW="https://raw.githubusercontent.com/arsdatascience/ars-factory/$NEW/infrastructure/ops"
C=colibri-postgres-wqvnurr2todmysvm1fqpq6vm
INS='apps-db/(pg_(x2cdsnxppl42hsmxeemayns0|irudk2qrr5uwyaem2kwdrp4k|lcy6xe4vfqlt9dmtappoeycj|vzwvw97tjovwirdxi10tqdzr)|neo4j_insight-)'
R() { ( set -a; . /etc/restic/env; set +a; restic --retry-lock 30m "$@" ); }

echo "== 1) Backup do Colibri"
curl -fsSL "$RAW/backup-colibri-pg.sh" -o /tmp/bcp.sh && bash -n /tmp/bcp.sh && install -m 755 /tmp/bcp.sh /usr/local/bin/backup-colibri-pg.sh
systemctl reset-failed backup-colibri-pg 2>/dev/null
if systemctl start backup-colibri-pg; then echo "  RESULTADO: OK"; else echo "  RESULTADO: FALHOU"; fi
journalctl -u backup-colibri-pg -n 3 --no-pager -o cat | sed 's/^/    /'
echo "  Hermes colibri: $(bash /etc/hermes-observability/projects/colibri/checks.sh)"

echo "== 2) Teste de restauracao do Colibri (container temporario, sem rede)"
RT=/var/backups/restore-test; mkdir -p $RT; chmod 700 $RT; TC=restore-test-colibri
docker rm -f $TC >/dev/null 2>&1
R dump --tag colibri-pg latest /var/backups/colibri-pg/colibri-pg.sql.gz > $RT/colibri.sql.gz
if [[ -s $RT/colibri.sql.gz ]] && docker run -d --name $TC --network none -e POSTGRES_PASSWORD=teste postgres:16-alpine >/dev/null; then
  for i in $(seq 1 30); do docker exec $TC pg_isready -U postgres -q 2>/dev/null && break; sleep 2; done; sleep 3
  zcat $RT/colibri.sql.gz | docker exec -i $TC psql -U postgres -q -v ON_ERROR_STOP=0 >/dev/null 2>$RT/erros.txt
  LU=$(docker exec $C printenv POSTGRES_USER 2>/dev/null); LU=${LU:-postgres}
  printf "  %-28s %10s %10s %10s %10s\n" banco tabelas_vivo tabelas_rest linhas_vivo linhas_rest
  FAIL=0
  for db in $(docker exec $C psql -U "$LU" -d postgres -Atc "select datname from pg_database where not datistemplate and datname<>'postgres'"); do
    Q="select count(*), coalesce(sum(n_live_tup),0) from pg_stat_user_tables"
    QE="select count(*) from information_schema.tables where table_schema not in ('pg_catalog','information_schema')"
    tv=$(docker exec $C psql -U "$LU" -d "$db" -Atc "$QE"); tr=$(docker exec $TC psql -U postgres -d "$db" -Atc "$QE" 2>/dev/null || echo 0)
    docker exec $TC psql -U postgres -d "$db" -qc "analyze" >/dev/null 2>&1
    lv=$(docker exec $C psql -U "$LU" -d "$db" -Atc "$Q" | cut -d'|' -f2); lr=$(docker exec $TC psql -U postgres -d "$db" -Atc "$Q" 2>/dev/null | cut -d'|' -f2)
    printf "  %-28s %10s %10s %10s %10s\n" "$db" "$tv" "$tr" "$lv" "${lr:-0}"
    [[ "$tv" == "$tr" ]] || FAIL=1
  done
  [[ $FAIL == 0 ]] && echo "  RESULTADO: RESTAURACAO OK (mesmas tabelas; linhas podem diferir pelo que entrou apos o backup)" || echo "  RESULTADO: DIVERGENCIA DE TABELAS - verificar $RT/erros.txt"
  echo "  erros do psql na restauracao: $(grep -vc 'role .* already exists\|cannot drop the currently open database\|current user cannot be dropped' $RT/erros.txt)"
else echo "  RESULTADO: FALHOU (dump vazio ou container nao subiu)"; fi
docker rm -f $TC >/dev/null 2>&1; rm -f $RT/colibri.sql.gz

echo "== 3) Dumps do Insight nos snapshots anteriores a 23/11"
ALL=$(R snapshots --json)
OLD=$(python3 -c 'import json,sys; print(" ".join(x["id"] for x in json.load(sys.stdin) if x["time"]<"2026-11-23"))' <<<"$ALL")
NEWS=$(python3 -c 'import json,sys; s=sorted([x for x in json.load(sys.stdin) if x["time"]>="2026-11-23" and "pqc-enterprise" in x.get("tags",[])],key=lambda x:x["time"]); print(s[-1]["id"] if s else "")' <<<"$ALL")
TARGET=""; for s in $OLD; do R ls "$s" 2>/dev/null | grep -qE "$INS" && TARGET="$TARGET $s"; done
echo "  snapshots antigos com dumps do Insight: $(wc -w <<<"$TARGET") de $(wc -w <<<"$OLD")"
NEWINS=$( [[ -n "$NEWS" ]] && R ls -l "$NEWS" 2>/dev/null | grep -E "$INS" | awk '{print $NF" "$4}' )
echo "  backup recente do Insight (snapshot ${NEWS:0:8}):"; echo "${NEWINS:-    NENHUM}" | sed 's#^/var/backups/pqc-stage/#    #'
if [[ -z "$TARGET" ]]; then echo "  nada a remover"
elif [[ $(grep -c 'pg_x2cdsnxppl42hsmxeemayns0\|pg_irudk2qrr5uwyaem2kwdrp4k' <<<"$NEWINS") -lt 2 ]]; then
  echo "  ABORTADO: nao ha backup recente dos bancos de producao do Insight; nada foi apagado"
else
  R rewrite --forget \
    --exclude '/var/backups/pqc-stage/apps-db/pg_x2cdsnxppl42hsmxeemayns0*' --exclude '/var/backups/pqc-stage/apps-db/pg_irudk2qrr5uwyaem2kwdrp4k*' \
    --exclude '/var/backups/pqc-stage/apps-db/pg_lcy6xe4vfqlt9dmtappoeycj*' --exclude '/var/backups/pqc-stage/apps-db/pg_vzwvw97tjovwirdxi10tqdzr*' \
    --exclude '/var/backups/pqc-stage/apps-db/neo4j_insight-*' $TARGET | tail -3 | sed 's/^/    /'
  OLD2=$(R snapshots --json | python3 -c 'import json,sys; print(" ".join(x["id"] for x in json.load(sys.stdin) if x["time"]<"2026-11-23"))')
  LEFT=0; for s in $OLD2; do R ls "$s" 2>/dev/null | grep -qE "$INS" && LEFT=$((LEFT+1)); done
  echo "  RESULTADO: snapshots antigos ainda com Insight: $LEFT (esperado 0); snapshots antigos mantidos: $(wc -w <<<"$OLD2")"
  echo "  o espaco no R2 sera liberado pelo prune do backup principal desta madrugada"
  R check -q >/dev/null 2>&1 && echo "  restic check: OK" || echo "  restic check: verificar"
fi

echo "== 4) Disco: cache de build sem uso"
echo "  antes:  $(df -h / | awk 'NR==2{print $3" de "$2" ("$5")"}')"
docker builder prune -f 2>/dev/null | tail -1 | sed 's/^/  /'
echo "  depois: $(df -h / | awk 'NR==2{print $3" de "$2" ("$5")"}')"
echo "== FIM"
