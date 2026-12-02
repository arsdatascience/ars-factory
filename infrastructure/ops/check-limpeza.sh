#!/usr/bin/env bash
# SO LEITURA: provas de uso de cada candidato a limpeza. Nada e alterado.
set -uo pipefail
Q() { local c=$1 db=$2; docker exec -i $c sh -c "psql -U \"\${POSTGRES_USER:-postgres}\" -d $db -At -F ' | '" 2>&1 | sed 's/^/    /'; }
CD=6imgkypmu2f5hzkc0ignk6xe; VP=lcy6xe4vfqlt9dmtappoeycj; BK=x2cdsnxppl42hsmxeemayns0

echo "== A) Slots de replicacao do ContDigital"
Q $CD postgres <<'SQL'
select 'conexoes de replicacao agora: '||count(*) from pg_stat_replication;
select 'slot '||slot_name||' tipo='||slot_type||' ativo='||active||' wal_status='||coalesce(wal_status,'-')||' retido='||coalesce(pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(),restart_lsn)),'?') from pg_replication_slots;
select 'eh standby? '||pg_is_in_recovery();
SQL
L1=$(docker exec $CD sh -c 'psql -U "${POSTGRES_USER:-postgres}" -d postgres -Atc "select pg_current_wal_lsn()"'); sleep 120
docker exec -i $CD sh -c 'psql -U "${POSTGRES_USER:-postgres}" -d postgres -At' <<SQL | sed 's/^/    /'
select 'WAL gerado por dia (estimado): '||pg_size_pretty((pg_wal_lsn_diff(pg_current_wal_lsn(),'$L1')*720)::bigint);
select 'slot '||slot_name||' parado ha ~'||round(pg_wal_lsn_diff(pg_current_wal_lsn(),restart_lsn)/greatest(pg_wal_lsn_diff(pg_current_wal_lsn(),'$L1')*720,1)::numeric,1)||' dias' from pg_replication_slots where restart_lsn is not null;
SQL
echo "  conexoes de replicacao no log do Postgres (7 dias): $(docker logs --since 168h $CD 2>&1 | grep -ciE 'replication|walsender|START_REPLICATION')"
docker logs --since 168h $CD 2>&1 | grep -iE 'replication|walsender' | tail -3 | sed 's/^/    /'
echo "  quem usa replica-contabilidade360:"; grep -rl 'replica-contabilidade360' /data/coolify/proxy/dynamic 2>/dev/null | sed 's/^/    /'
docker ps --format '{{.Names}} {{.Image}}' | grep -iE 'replica|standby|receivewal|walg|pgbackrest' | sed 's/^/    container: /'

echo "== B) Logs de auditoria do MinIO"
M=/var/log/minio-audit
echo "  arquivos: $(find $M -type f | wc -l) | mais antigo: $(find $M -type f -printf '%TY-%Tm-%Td\n' | sort | head -1) | mais novo: $(find $M -type f -printf '%TY-%Tm-%Td\n' | sort | tail -1)"
echo "  por mes:"; find $M -type f -printf '%TY-%Tm %s\n' | awk '{a[$1]+=$2} END{for(k in a) printf "    %s %6.1f GB\n",k,a[k]/1e9}' | sort
echo "  ja compactados: $(find $M -type f -name '*.gz' | wc -l)"
echo "  quem escreve: $(fuser -v $M/* 2>&1 | awk 'NR>1{print $NF}' | sort -u | tr '\n' ' ') $(grep -rl minio-audit /etc/systemd /etc/cron* /etc/logrotate.d 2>/dev/null | tr '\n' ' ')"
ls -la $M | head -8 | sed 's/^/    /'

echo "== C1) Insight validation-petter-db: railway x railway_novo"
for db in railway railway_novo; do echo "  -- $db"; Q $VP $db <<'SQL'
select 'tamanho='||pg_size_pretty(pg_database_size(current_database()))||' conexoes agora='||(select count(*) from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid());
select 'escritas desde reset: ins='||sum(n_tup_ins)||' upd='||sum(n_tup_upd)||' del='||sum(n_tup_del)||' | ultimo autovacuum/analyze='||coalesce(max(greatest(last_autovacuum,last_autoanalyze,last_vacuum,last_analyze))::text,'nunca') from pg_stat_user_tables;
select 'stats desde '||coalesce(stats_reset::text,'inicio')||' commits='||xact_commit from pg_stat_database where datname=current_database();
SQL
done
echo "  apps que citam o banco (nome do banco nas variaveis, sem valores):"
for c in $(docker ps --format '{{.Names}}'); do docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' $c 2>/dev/null | grep -qE '/railway_novo([?"]|$)' && echo "    railway_novo <- $c"; done
for c in $(docker ps --format '{{.Names}}'); do docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' $c 2>/dev/null | grep -E "$VP" | grep -qE '/railway([?"]|$)' && echo "    railway <- $c"; done

echo "== C2) Insight backup-timescaledb: railway_ate_20261008"
Q $BK railway_ate_20261008 <<'SQL'
select 'tamanho='||pg_size_pretty(pg_database_size(current_database()))||' conexoes agora='||(select count(*) from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid());
select 'escritas: ins='||sum(n_tup_ins)||' upd='||sum(n_tup_upd)||' del='||sum(n_tup_del)||' ultimo vacuum/analyze='||coalesce(max(greatest(last_autovacuum,last_autoanalyze))::text,'nunca') from pg_stat_user_tables;
SQL
for c in $(docker ps --format '{{.Names}}'); do docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' $c 2>/dev/null | grep -q 'railway_ate_20261008' && echo "    citado por $c"; done

echo "== C3) Pastas"
for d in /home/securityroot/copia-insight /data/genomica-validacao/1000g; do
  echo "  -- $d: $(du -sh $d | cut -f1) | ultima alteracao: $(find $d -type f -printf '%TY-%Tm-%Td\n' | sort | tail -1) | ultimo acesso: $(find $d -type f -printf '%AY-%Am-%Ad\n' | sort | tail -1)"
  echo "     montada em container: $(docker ps -a --format '{{.Names}}' | while read c; do docker inspect -f '{{range .Mounts}}{{.Source}} {{end}}' $c | grep -q "${d%/*}" && echo -n "$c "; done)"
  echo "     citada em cron/systemd/scripts: $(grep -rl "$d" /etc/cron* /etc/systemd/system /usr/local/bin 2>/dev/null | tr '\n' ' ')"
  ls -la $d | head -6 | sed 's/^/     /'
done

echo "== D) Imagens sem uso: mantendo 1 anterior por app, liberaria:"
USED=$(docker ps -a --format '{{.Image}}' | xargs -r docker image inspect -f '{{.Id}}' 2>/dev/null | sort -u)
docker images --no-trunc --format '{{.Repository}} {{.ID}} {{.Size}} {{.CreatedAt}}' | sort -k1,1 -k4r | awk '{print $1,$2,$3}' | while read r id sz; do
  grep -q "$id" <<<"$USED" && continue; echo "$r $id $sz"; done | awk '{n[$1]++; if(n[$1]>1) print $3}' | numfmt --from=auto --suffix=B 2>/dev/null | awk '{gsub(/B/,"");s+=$1} END{printf "    %.1f GB\n",s/1e9}'
echo "== FIM (nada foi alterado)"
