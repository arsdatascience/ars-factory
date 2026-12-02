#!/usr/bin/env bash
# Parte 4 (2026-12-02):
#  1) confere o sandbox do LegalPro (check do Hermes)
#  2) remove os dumps do Insight dos snapshots anteriores a 23/11 (o guard do final.sh olhava o snapshot errado)
#  3) investiga o que ocupa o disco (SO LEITURA)
set -uo pipefail
R() { ( set -a; . /etc/restic/env; set +a; restic --retry-lock 30m "$@" ); }
INS='apps-db/(pg_(x2cdsnxppl42hsmxeemayns0|irudk2qrr5uwyaem2kwdrp4k|lcy6xe4vfqlt9dmtappoeycj|vzwvw97tjovwirdxi10tqdzr)|neo4j_insight-)'
GB() { awk '{printf "    %8.1f GB  %s\n",$1/1e9,$2}'; }

echo "== 1) Sandbox do LegalPro"
echo "  $(bash /etc/hermes-observability/projects/legalpro-sandbox/checks.sh 2>&1 | head -3)"

echo "== 2) Dumps do Insight nos snapshots anteriores a 23/11"
ALL=$(R snapshots --json)
OLD=$(python3 -c 'import json,sys; print(" ".join(x["id"] for x in json.load(sys.stdin) if x["time"]<"2026-11-23"))' <<<"$ALL")
# backup recente = o snapshot mais novo (desde 23/11) que contem os dois bancos de producao do Insight
NEWS=""; NEWINS=""
for s in $(python3 -c 'import json,sys; s=sorted([x for x in json.load(sys.stdin) if x["time"]>="2026-11-23" and "pqc-enterprise" in x.get("tags",[])],key=lambda x:x["time"],reverse=True); print(" ".join(x["id"] for x in s[:15]))' <<<"$ALL"); do
  L=$(R ls -l "$s" 2>/dev/null | grep -E "$INS" | awk '{print $NF" "$4}')
  if [[ $(grep -c 'pg_x2cdsnxppl42hsmxeemayns0\|pg_irudk2qrr5uwyaem2kwdrp4k' <<<"$L") -ge 2 ]]; then NEWS=$s; NEWINS=$L; break; fi
done
echo "  backup recente do Insight (snapshot ${NEWS:0:8}):"; echo "${NEWINS:-    NENHUM}" | sed 's#^/var/backups/pqc-stage/#    #'
TARGET=""; for s in $OLD; do R ls "$s" 2>/dev/null | grep -qE "$INS" && TARGET="$TARGET $s"; done
echo "  snapshots antigos com dumps do Insight: $(wc -w <<<"$TARGET") de $(wc -w <<<"$OLD")"
# exige dumps recentes com tamanho real (> 1 GB cada) antes de apagar os antigos
BIG=$(awk '$2>1000000000' <<<"$NEWINS" | grep -c 'pg_x2cdsnxppl42hsmxeemayns0\|pg_irudk2qrr5uwyaem2kwdrp4k')
if [[ -z "$TARGET" ]]; then echo "  nada a remover"
elif [[ "$BIG" -lt 2 ]]; then echo "  ABORTADO: nao ha backup recente valido dos bancos de producao do Insight; nada foi apagado"
else
  R rewrite --forget \
    --exclude '/var/backups/pqc-stage/apps-db/pg_x2cdsnxppl42hsmxeemayns0*' --exclude '/var/backups/pqc-stage/apps-db/pg_irudk2qrr5uwyaem2kwdrp4k*' \
    --exclude '/var/backups/pqc-stage/apps-db/pg_lcy6xe4vfqlt9dmtappoeycj*' --exclude '/var/backups/pqc-stage/apps-db/pg_vzwvw97tjovwirdxi10tqdzr*' \
    --exclude '/var/backups/pqc-stage/apps-db/neo4j_insight-*' $TARGET | tail -3 | sed 's/^/    /'
  OLD2=$(R snapshots --json | python3 -c 'import json,sys; print(" ".join(x["id"] for x in json.load(sys.stdin) if x["time"]<"2026-11-23"))')
  LEFT=0; for s in $OLD2; do R ls "$s" 2>/dev/null | grep -qE "$INS" && LEFT=$((LEFT+1)); done
  echo "  RESULTADO: snapshots antigos ainda com Insight: $LEFT (esperado 0); snapshots antigos mantidos: $(wc -w <<<"$OLD2")"
  R check -q >/dev/null 2>&1 && echo "  restic check: OK" || echo "  restic check: verificar"
fi

echo "== 3) Disco (so leitura)"
echo "  -- volumes grandes de Postgres:"
for v in postgres-data-euugx1qb7ubgu5iejpwsteb7 postgres-data-lcy6xe4vfqlt9dmtappoeycj postgres-data-irudk2qrr5uwyaem2kwdrp4k postgres-data-x2cdsnxppl42hsmxeemayns0 postgres-data-6imgkypmu2f5hzkc0ignk6xe; do
  c=$(docker ps --filter volume=$v --format '{{.Names}}' | head -1); [[ -z "$c" ]] && { echo "  $v: sem container"; continue; }
  echo "  [$c] projeto=$(docker inspect -f '{{index .Config.Labels "coolify.projectName"}}/{{index .Config.Labels "coolify.resourceName"}}' $c 2>/dev/null) imagem=$(docker inspect -f '{{.Config.Image}}' $c)"
  m=$(docker volume inspect -f '{{.Mountpoint}}' $v)
  for d in base pg_wal pg_wal/archive_status pg_replslot pg_logical; do [[ -e $m/$d || -e $m/pgdata/$d ]] && echo "     $d: $(du -sh $m/$d $m/pgdata/$d 2>/dev/null | head -1 | cut -f1)"; done
  echo "     outras pastas: $(du -xsh --exclude=base --exclude=pg_wal $m 2>/dev/null | cut -f1)"
  docker exec $c sh -c 'psql -U "${POSTGRES_USER:-postgres}" -d postgres -Atc "select '"'"'banco '"'"'||datname||'"'"': '"'"'||pg_size_pretty(pg_database_size(datname)) from pg_database where not datistemplate order by pg_database_size(datname) desc" ;
    psql -U "${POSTGRES_USER:-postgres}" -d postgres -Atc "select '"'"'slot '"'"'||slot_name||'"'"' ativo='"'"'||active||'"'"' wal retido='"'"'||coalesce(pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(),restart_lsn)),'"'"'?'"'"') from pg_replication_slots" ;
    psql -U "${POSTGRES_USER:-postgres}" -d postgres -Atc "select '"'"'archive_mode='"'"'||current_setting('"'"'archive_mode'"'"')||'"'"' wal_keep_size='"'"'||current_setting('"'"'wal_keep_size'"'"')||'"'"' max_wal_size='"'"'||current_setting('"'"'max_wal_size'"'"')"' 2>&1 | head -12 | sed 's/^/     /'
done
echo "  -- volumes sem container:"
for v in $(docker volume ls -qf dangling=true); do echo "$(du -sb $(docker volume inspect -f '{{.Mountpoint}}' $v) 2>/dev/null | cut -f1) $v"; done | GB
echo "  -- imagens sem nenhum container usando (top 20):"
USED=$(docker ps -a --format '{{.Image}}' | xargs -r docker image inspect -f '{{.Id}}' 2>/dev/null | sort -u)
docker images --no-trunc --format '{{.ID}} {{.Size}} {{.Repository}}:{{.Tag}} {{.CreatedSince}}' | while read -r id sz name rest; do grep -q "$id" <<<"$USED" || echo "$sz $name ($rest)"; done | sort -hr | head -20 | sed 's/^/    /'
for d in /data /srv /var/log /home /opt; do
  echo "  -- $d (top 10, 2 niveis):"; timeout 600 du -xb --max-depth=2 $d 2>/dev/null | sort -rn | sed 1d | head -10 | GB
done
echo "== FIM (so os snapshots antigos do Insight foram alterados; o resto foi so leitura)"
