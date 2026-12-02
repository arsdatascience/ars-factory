#!/usr/bin/env bash
# Backup diario do Postgres do Colibri para o mesmo repositorio Restic (R2), com tag propria.
# Nao altera o backup principal: espera o lock dele, usa tag colibri-pg e retencao so dessa tag.
set -euo pipefail
C=colibri-postgres-wqvnurr2todmysvm1fqpq6vm
STAGE=/var/backups/colibri-pg
F=$STAGE/colibri-pg.sql.gz
OK=/var/lib/hermes-telemetry/colibri-pg-backup.ok
log(){ echo "[$(date -u +%FT%TZ)] $*"; logger -t backup-colibri-pg "$*"; }
exec 9>/var/run/backup-pqc.lock
flock -w 10800 9 || { log "ERRO: lock do backup principal ocupado ha 3h"; exit 1; }
set -a; . /etc/restic/env; set +a
mkdir -p "$STAGE" "$(dirname $OK)"; chmod 700 "$STAGE"
trap 'rm -f "$F" "$F.tail"' EXIT
U=$(docker exec "$C" printenv POSTGRES_USER 2>/dev/null || true); U=${U:-postgres}
SZ=$(docker exec "$C" psql -U "$U" -d postgres -Atc "select sum(pg_database_size(datname)) from pg_database" 2>/dev/null || echo 0)
AV=$(df --output=avail -B1 "$STAGE" | tail -1 | tr -d " ")
log "tamanho dos bancos: $((SZ/1024/1024)) MB | livre em $STAGE: $((AV/1024/1024/1024)) GB"
[[ "$SZ" -gt 0 && "$AV" -gt $((SZ*2)) ]] || { log "ERRO: espaco insuficiente ou tamanho desconhecido"; exit 1; }
docker exec "$C" pg_dumpall -U "$U" --clean | nice -n 19 gzip -1 --rsyncable > "$F"
gzip -t "$F"
zcat "$F" | tail -n 20 | grep -q "PostgreSQL database cluster dump complete" || { log "ERRO: dump incompleto"; exit 1; }
log "dump ok: $(du -h "$F" | cut -f1) sha256=$(sha256sum "$F" | cut -c1-16)"
restic backup "$F" --tag colibri-pg -q --retry-lock 30m
# verificacao: le de volta do R2 e confere o fim do dump
restic dump --retry-lock 20m --tag colibri-pg latest "$F" | zcat | tail -n 20 | grep -q "PostgreSQL database cluster dump complete" \
  || { log "ERRO: restore de verificacao falhou"; exit 1; }
date -u +%FT%TZ > "$OK"
# retencao: precisa de lock exclusivo; se o repositorio estiver ocupado, so avisa (o backup ja esta salvo e verificado)
restic forget --tag colibri-pg --keep-daily 7 --keep-weekly 4 --keep-monthly 3 -q --retry-lock 20m \
  || log "AVISO: retencao adiada (repositorio ocupado); sera feita na proxima execucao"
log "backup colibri-pg concluido e verificado por restore"
