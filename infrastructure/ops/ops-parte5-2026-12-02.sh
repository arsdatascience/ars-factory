#!/usr/bin/env bash
# Parte 5 (2026-12-02), validada com provas (check-limpeza.sh):
#  1) mostra onde estao os dumps de banco no Restic (backup v2) - so leitura
#  2) ContDigital: apaga os 4 slots de replicacao parados ha 21-27 dias (0 conexoes, sistema em desenvolvimento)
#  3) apaga imagens de build do Coolify sem uso, mantendo 1 versao anterior por app (rollback)
#  4) corrige e reinicia o teste de restauracao
set -uo pipefail
REV=${1:?commit}
R() { ( set -a; . /etc/restic/env; set +a; restic --retry-lock 30m "$@" ); }
DF() { df -h / | awk 'NR==2{print $3" de "$2" ("$5")"}'; }
echo "  disco antes: $(DF)"

echo "== 1) Dumps de banco no Restic (ultimas 24h)"
R snapshots --tag pqc-enterprise --json > /tmp/snaps.json
python3 - <<'P'
import json
s=sorted(json.load(open('/tmp/snaps.json')),key=lambda x:x["time"],reverse=True)
seen=set()
for x in s[:60]:
    for p in x.get("paths",[]):
        if p in seen: continue
        seen.add(p); print(f"  {x['time'][:16]} {x['id'][:8]} {p}")
P
for C in irudk2qrr5uwyaem2kwdrp4k x2cdsnxppl42hsmxeemayns0 lcy6xe4vfqlt9dmtappoeycj dtxp5g8el5gllrzvmk6r1s8f euugx1qb7ubgu5iejpwsteb7 6imgkypmu2f5hzkc0ignk6xe; do
  S=$(python3 -c 'import json,sys; c=sys.argv[1]; s=sorted(json.load(open("/tmp/snaps.json")),key=lambda x:x["time"],reverse=True); print(next((x["id"]+" "+x["time"][:16] for x in s if any(c in p for p in x.get("paths",[]))),""))' $C)
  if [[ -n "$S" ]]; then echo "  $C: snapshot ${S:0:8} de ${S#* } -> $(R ls -l ${S%% *} | grep "$C" | grep -vE '/$' | awk '{printf "%.2f GB %s",$4/1e9,$NF}' | head -1)"
  else echo "  $C: SEM DUMP NO RESTIC"; fi
done

echo "== 2) ContDigital: slots de replicacao parados"
CD=6imgkypmu2f5hzkc0ignk6xe
P() { docker exec -i $CD sh -c 'psql -U "${POSTGRES_USER:-postgres}" -d postgres -At'; }
echo "  pg_wal antes: $(du -sh $(docker volume inspect -f '{{.Mountpoint}}' postgres-data-$CD)/pg_wal | cut -f1)"
if [[ $(echo "select count(*) from pg_stat_replication;" | P) != 0 ]]; then echo "  ABORTADO: ha replicacao conectada agora"; else
  for sl in contdigital_railway_backup_v3 contdigital_railway_backup_v2 contdigital_hostinger_physical contdigital_railway_backup_slot; do
    echo "  $sl: $(echo "select case when active then 'ATIVO, mantido' else (select 'apagado' from (select pg_drop_replication_slot('$sl')) d) end from pg_replication_slots where slot_name='$sl';" | P)"
  done
  echo "checkpoint;" | P >/dev/null; sleep 5; echo "checkpoint;" | P >/dev/null
  echo "  slots restantes: $(echo "select count(*) from pg_replication_slots;" | P)"
  echo "  pg_wal depois: $(du -sh $(docker volume inspect -f '{{.Mountpoint}}' postgres-data-$CD)/pg_wal | cut -f1)"
fi

echo "== 3) Imagens de build do Coolify sem uso (mantem a mais nova sem uso de cada app)"
USED=$(docker ps -a --format '{{.Image}}' | xargs -r docker image inspect -f '{{.Id}}' 2>/dev/null | sort -u)
N=0
while read -r name id; do
  docker rmi "$name" >/dev/null 2>&1 && N=$((N+1))
done < <(docker images --no-trunc --format '{{.Repository}} {{.Tag}} {{.ID}} {{.CreatedAt}}' | awk '$1 ~ /^[a-z0-9]{24}$/' | sort -k1,1 -k4,5r |
  while read -r r t id rest; do grep -q "$id" <<<"$USED" && continue; echo "$r $t $id"; done | awk '{n[$1]++; if(n[$1]>1) print $1":"$2, $3}')
echo "  tags removidas: $N"
docker image prune -f >/dev/null 2>&1

echo "== 4) Teste de restauracao (acha o dump pelo caminho do snapshot)"
curl -fsSL https://raw.githubusercontent.com/arsdatascience/ars-factory/$REV/infrastructure/ops/restore-test-pg.sh -o /tmp/rt.sh && bash -n /tmp/rt.sh \
  && install -m 755 /tmp/rt.sh /usr/local/bin/restore-test-pg.sh && systemctl stop restore-test-pg 2>/dev/null; docker rm -f -v restore-test-dtxp5g8el5gllrzvmk6r1s8f restore-test-x2cdsnxppl42hsmxeemayns0 >/dev/null 2>&1
systemctl start --no-block restore-test-pg && sleep 60 && cat /var/lib/hermes-telemetry/restore-tests/*.txt | sed 's/^/  /'
echo "  disco depois: $(DF)"
echo "== FIM"
