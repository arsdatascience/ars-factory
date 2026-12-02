#!/usr/bin/env bash
# Teste de restauracao de um Postgres a partir do ultimo backup Restic (tag pqc-enterprise).
# Restaura em container temporario SEM REDE, com a mesma imagem do banco vivo, e compara tabelas por banco.
# Uso: restore-test-pg.sh <nome-do-container-postgres> [<nome-do-container> ...]
set -uo pipefail
set -a; . /etc/restic/env; set +a
OUTD=/var/lib/hermes-telemetry/restore-tests; mkdir -p $OUTD
for C in "$@"; do
  T=restore-test-$C; OUT=$OUTD/$C.txt
  log(){ echo "[$(date -u +%FT%TZ)] $*" | tee -a $OUT; logger -t restore-test-pg "$C: $*"; }
  : > $OUT
  IMG=$(docker inspect -f '{{.Config.Image}}' $C 2>/dev/null) || { log "ERRO: container nao existe"; continue; }
  # O backup v2 grava cada dump direto no Restic, em snapshot proprio: acha o mais novo cujo caminho cita o container.
  SNAP=$(restic --retry-lock 30m snapshots --tag pqc-enterprise --json | python3 -c 'import json,sys; c=sys.argv[1]; s=sorted(json.load(sys.stdin),key=lambda x:x["time"],reverse=True); print(next((x["id"] for x in s if any(c in p for p in x.get("paths",[]))),""))' "$C")
  P=""; [[ -n "$SNAP" ]] && P=$(restic --retry-lock 30m ls "$SNAP" | grep "$C" | grep -E '\.sql(\.gz)?$' | head -1)
  [[ -n "$P" ]] || { log "ERRO: nenhum snapshot com dump de $C"; continue; }
  log "snapshot ${SNAP:0:8} arquivo $P imagem $IMG"
  docker rm -f -v $T >/dev/null 2>&1
  docker run -d --name $T --network none -e POSTGRES_PASSWORD=teste -e POSTGRES_USER=postgres "$IMG" >/dev/null || { log "ERRO: container de teste nao subiu"; continue; }
  # algumas imagens (ex.: Railway com SSL) reiniciam o Postgres no primeiro boot: exige 3 respostas seguidas
  ok=0; for i in $(seq 1 120); do if docker exec $T psql -U postgres -d postgres -Atc 'select 1' >/dev/null 2>&1; then ok=$((ok+1)); [[ $ok -ge 3 ]] && break; else ok=0; fi; sleep 5; done
  [[ $ok -ge 3 ]] || { log "ERRO: Postgres de teste nao ficou estavel"; docker logs --tail 5 $T 2>&1 | sed 's/^/    /' >> $OUT; docker rm -f -v $T >/dev/null 2>&1; continue; }
  START=$(date +%s)
  restic --retry-lock 30m dump "$SNAP" "$P" | { [[ $P == *.gz ]] && zcat || cat; } | nice -n 19 ionice -c 3 docker exec -i $T psql -U postgres -q -v ON_ERROR_STOP=0 >/dev/null 2>$OUTD/$C.erros
  head -5 $OUTD/$C.erros | sed 's/^/    erro psql: /' | cut -c1-200 >> $OUT
  log "restauracao levou $(( ($(date +%s)-START)/60 )) min; linhas de erro do psql: $(wc -l < $OUTD/$C.erros)"
  LU=$(docker exec $C printenv POSTGRES_USER 2>/dev/null); LU=${LU:-postgres}
  QE="select count(*) from information_schema.tables where table_schema not in ('pg_catalog','information_schema','_timescaledb_internal','_timescaledb_catalog','_timescaledb_config','_timescaledb_cache','timescaledb_information','timescaledb_experimental')"
  FAIL=0
  for db in $(docker exec $C psql -U "$LU" -d postgres -Atc "select datname from pg_database where not datistemplate and datname<>'postgres'"); do
    tv=$(docker exec $C psql -U "$LU" -d "$db" -Atc "$QE"); tr=$(docker exec $T psql -U postgres -d "$db" -Atc "$QE" 2>/dev/null || echo 0)
    log "banco $db: tabelas vivo=$tv restaurado=$tr"; [[ "$tv" == "$tr" ]] || FAIL=1
  done
  [[ $FAIL == 0 ]] && log "RESULTADO: OK" || log "RESULTADO: DIVERGENCIA (ver $OUTD/$C.erros)"
  docker rm -f -v $T >/dev/null 2>&1
done
