#!/usr/bin/env bash
# Parte 7 (2026-12-02) - limpeza segura, provada no check-limpeza2:
#  1) Loki: apaga loki-data/wal_corrupted_backup (copia de WAL corrompido, o Loki nao le essa pasta)
#  2) Tempo Agro: comprime os chunks ainda nao comprimidos com mais de 30 dias (hypertables que ja tem compressao ativa).
#     Compressao nao apaga dados e pode ser desfeita (decompress_chunk).
set -uo pipefail
DF() { df -h / | awk 'NR==2{print $3" de "$2" ("$5")"}'; }
echo "  disco antes: $(DF)"

echo "== 1) Loki: backup de WAL corrompido"
W=/opt/ars-factory/monitoring/loki-data/wal_corrupted_backup
L=$(docker ps --format '{{.Names}}' | grep '^loki-uenauovgxblihpw9qyn2juln' | head -1)
if [[ ! -d $W ]]; then echo "  nao existe mais"
elif [[ -n "$L" ]] && docker exec $L sh -c 'cat /etc/loki/*.y*ml 2>/dev/null' | grep -q wal_corrupted_backup; then echo "  ABORTADO: a config do Loki cita essa pasta"
else echo "  $(du -sh $W | cut -f1), arquivos de $(find $W -type f -printf '%TY-%Tm-%Td\n' | sort | head -1) a $(find $W -type f -printf '%TY-%Tm-%Td\n' | sort | tail -1)"
  rm -rf "$W" && echo "  apagado"; echo "  Loki: $(docker inspect -f '{{.State.Status}}' $L 2>/dev/null)"; fi

echo "== 2) Tempo Agro: comprimir chunks antigos ainda sem compressao"
TA=euugx1qb7ubgu5iejpwsteb7
P() { docker exec -i $TA sh -c 'psql -U "${POSTGRES_USER:-postgres}" -d agrointel -At -F " | "'; }
P <<'SQL' | sed 's/^/  antes: /'
select hypertable_name, count(*) filter (where not is_compressed)||' sem compressao', pg_size_pretty(hypertable_size(format('%I.%I',hypertable_schema,hypertable_name)::regclass)) from timescaledb_information.chunks group by hypertable_schema,hypertable_name order by 1;
SQL
P <<'SQL' | sed 's/^/  comprimido: /'
select format('%I.%I',c.chunk_schema,c.chunk_name), (select 'ok' from (select compress_chunk(format('%I.%I',c.chunk_schema,c.chunk_name)::regclass, true)) x)
from timescaledb_information.chunks c join timescaledb_information.hypertables h using (hypertable_schema,hypertable_name)
where h.compression_enabled and not c.is_compressed and c.range_end is not null and c.range_end < now() - interval '30 days'
order by c.range_end;
SQL
P <<'SQL' | sed 's/^/  depois: /'
select hypertable_name, count(*) filter (where not is_compressed)||' sem compressao', pg_size_pretty(hypertable_size(format('%I.%I',hypertable_schema,hypertable_name)::regclass)) from timescaledb_information.chunks group by hypertable_schema,hypertable_name order by 1;
SQL
echo "  disco depois: $(DF)"
echo "== FIM"
