#!/usr/bin/env bash
# SO LEITURA: segunda rodada de provas para liberar disco. Nada e alterado.
set -uo pipefail
Q() { local c=$1 db=$2; docker exec -i $c sh -c "psql -U \"\${POSTGRES_USER:-postgres}\" -d $db -At -F ' | '" 2>&1 | sed 's/^/    /'; }
GB() { awk '{printf "    %8.1f GB  %s\n",$1/1e9,$2}'; }
TA=euugx1qb7ubgu5iejpwsteb7
echo "  disco: $(df -h / | awk 'NR==2{print $3" de "$2" ("$5")"}')"

echo "== 0) Bancos do Sistema Insight: onde estao os pacientes"
for x in "irudk2qrr5uwyaem2kwdrp4k INSIGHT-TIMESCALE-DB(producao)" "x2cdsnxppl42hsmxeemayns0 Backup-TimescaleDB(producao)" "lcy6xe4vfqlt9dmtappoeycj VALIDATION-PETTER-DB(staging)" "vzwvw97tjovwirdxi10tqdzr VALIDATION-TIMESCALE-DB(staging)"; do set -- $x
  for db in $(docker exec $1 sh -c 'psql -U "${POSTGRES_USER:-postgres}" -d postgres -Atc "select datname from pg_database where not datistemplate and datname<>'"'"'postgres'"'"'"' 2>/dev/null); do
    echo "  -- $2 / banco $db"
    Q $1 $db <<'SQL'
select 'tamanho='||pg_size_pretty(pg_database_size(current_database()))||' tabelas='||(select count(*) from information_schema.tables where table_schema not in ('pg_catalog','information_schema') and table_schema not like '\_timescaledb%')||' conexoes agora='||(select count(*) from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid())||' (de: '||coalesce((select string_agg(distinct coalesce(nullif(application_name,''),host(client_addr)),', ') from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid()),'-')||')';
select '  schema '||n.nspname||': tabelas='||count(*)||' tamanho='||pg_size_pretty(sum(pg_total_relation_size(c.oid)))||' maior tabela ~'||max(greatest(c.reltuples,0))::bigint||' linhas' from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and n.nspname not in ('pg_catalog','information_schema','pg_toast') and n.nspname not like '\_timescaledb%' group by n.nspname order by sum(pg_total_relation_size(c.oid)) desc limit 40;
select '    pacientes? '||n.nspname||'.'||c.relname||' ~'||greatest(c.reltuples,0)::bigint||' linhas' from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and c.relname ~* '(pacient|patient|pessoa|beneficiar|usuario_saude|cidadao)' order by c.reltuples desc limit 30;
SQL
  done
done

echo "== 1) Tempo Agro (330 GB): compressao TimescaleDB e linhas mortas"
Q $TA agrointel <<'SQL'
select 'timescaledb versao '||extversion from pg_extension where extname='timescaledb';
select 'hypertable '||hypertable_schema||'.'||hypertable_name||' chunks='||num_chunks||' compressao='||compression_enabled from timescaledb_information.hypertables order by 1 limit 30;
select 'chunks comprimidos: '||count(*) filter (where is_compressed)||' de '||count(*) from timescaledb_information.chunks;
select 'politicas: '||string_agg(proc_name||'('||hypertable_name||')',', ') from timescaledb_information.jobs where hypertable_name is not null;
SQL
echo "  -- maiores tabelas (com chunks somados por hypertable):"
Q $TA agrointel <<'SQL'
select pg_size_pretty(hypertable_size(format('%I.%I',hypertable_schema,hypertable_name)::regclass))||'  '||hypertable_schema||'.'||hypertable_name from timescaledb_information.hypertables order by hypertable_size(format('%I.%I',hypertable_schema,hypertable_name)::regclass) desc limit 10;
select pg_size_pretty(pg_total_relation_size(c.oid))||'  '||n.nspname||'.'||c.relname||' (tabela comum) mortas='||coalesce(s.n_dead_tup,0)||' vivas='||coalesce(s.n_live_tup,0) from pg_class c join pg_namespace n on n.oid=c.relnamespace left join pg_stat_user_tables s on s.relid=c.oid where c.relkind='r' and n.nspname not in ('_timescaledb_internal','pg_catalog','information_schema','_timescaledb_catalog') order by pg_total_relation_size(c.oid) desc limit 8;
select 'linhas mortas nos chunks: '||sum(n_dead_tup)||' de '||sum(n_live_tup)||' vivas' from pg_stat_user_tables where schemaname='_timescaledb_internal';
SQL

echo "== 2) Linhas mortas (inchaco) nos outros bancos grandes"
for x in "lcy6xe4vfqlt9dmtappoeycj railway" "lcy6xe4vfqlt9dmtappoeycj railway_novo" "irudk2qrr5uwyaem2kwdrp4k railway" "x2cdsnxppl42hsmxeemayns0 railway" "6imgkypmu2f5hzkc0ignk6xe contdigital"; do set -- $x; echo "  -- $1/$2"
Q $1 $2 <<'SQL'
select 'mortas='||sum(n_dead_tup)||' vivas='||sum(n_live_tup)||' | maior tabela: '||(select relname||' '||pg_size_pretty(pg_total_relation_size(relid)) from pg_stat_user_tables order by pg_total_relation_size(relid) desc limit 1) from pg_stat_user_tables;
SQL
done

echo "== 3) Pastas grandes, 3 niveis"
for d in /data/insight /data/backups /data/coolify/backups /data/contdigital /srv/colibri/models /opt/ars-factory/monitoring /home/securityroot/nasa_power_br /home/securityroot/nasa_power_atualizacao; do
  [[ -d $d ]] || continue
  echo "  -- $d: $(du -sh $d | cut -f1) | arquivo mais novo: $(find $d -type f -printf '%TY-%Tm-%Td\n' 2>/dev/null | sort | tail -1) | mais antigo: $(find $d -type f -printf '%TY-%Tm-%Td\n' 2>/dev/null | sort | head -1)"
  du -xb --max-depth=2 $d 2>/dev/null | sort -rn | sed 1d | head -8 | GB
  echo "     montada em: $(docker ps -a --format '{{.Names}}' | while read c; do docker inspect -f '{{range .Mounts}}{{.Source}}|{{end}}' $c | tr '|' '\n' | grep -qE "^$d(/|$)|^${d%/*}$" && echo -n "$c "; done)"
  echo "     citada em: $(grep -rlF "$d" /etc/cron* /etc/systemd/system /usr/local/bin /opt/*/docker-compose*.y*ml /data/coolify/services/*/docker-compose.y*ml /data/coolify/applications/*/docker-compose.y*ml 2>/dev/null | head -5 | tr '\n' ' ')"
done
echo "  -- arquivos de modelo do Colibri:"; find /srv/colibri/models -maxdepth 3 -size +1G -printf '%s %TY-%Tm-%Td %p\n' 2>/dev/null | sort -rn | head -15 | awk '{printf "    %6.1f GB %s %s\n",$1/1e9,$2,$3}'
echo "  -- modelos citados na config do Colibri:"; docker ps --format '{{.Names}}' | grep -i colibri | while read c; do docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' $c | grep -iE 'model|gguf|llm' | grep -viE 'key|token|secret|pass' | sed "s/^/    $c: /"; done | head -15
echo "  -- backups locais (por data):"; find /data/backups /data/coolify/backups -type f -printf '%TY-%Tm %s\n' 2>/dev/null | awk '{a[$1]+=$2;n[$1]++} END{for(k in a) printf "    %s %6.1f GB (%d arquivos)\n",k,a[k]/1e9,n[k]}' | sort
echo "  -- monitoramento (retencao):"; docker ps --format '{{.Names}} {{.Image}}' | grep -iE 'prometheus|loki|victoria|grafana' | while read c i; do echo "    $c ($i): $(docker inspect -f '{{join .Args " "}}' $c | grep -oE 'retention[^ ]*' | tr '\n' ' ')"; done

echo "== 4) Logs de auditoria do MinIO: crescimento"
ls -la --time-style=+%F /var/log/minio-audit | awk 'NR>1{printf "    %6.2f GB %s %s\n",$5/1e9,$6,$7}'
cat /etc/logrotate.d/minio-audit | sed 's/^/    /'
echo "== FIM (nada foi alterado)"
