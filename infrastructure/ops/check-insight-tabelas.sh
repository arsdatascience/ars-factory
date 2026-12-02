#!/usr/bin/env bash
# SO LEITURA: Sistema Insight tabela por tabela, comparando as copias (producao, backup, validacao).
# Linhas = estimativa do Postgres (hypertables via approximate_row_count). Nao faz count(*) pesado.
set -uo pipefail
OUT=/var/lib/hermes-telemetry/insight-tabelas; mkdir -p $OUT; rm -f $OUT/*.tsv
SQLT="select n.nspname||'.'||c.relname, case when h.hypertable_name is not null then approximate_row_count(c.oid) else greatest(c.reltuples,0)::bigint end, case when h.hypertable_name is not null then hypertable_size(c.oid) else pg_total_relation_size(c.oid) end, coalesce(s.n_tup_ins+s.n_tup_upd+s.n_tup_del,0), coalesce(greatest(s.last_autoanalyze,s.last_analyze,s.last_autovacuum)::date::text,'-') from pg_class c join pg_namespace n on n.oid=c.relnamespace left join timescaledb_information.hypertables h on h.hypertable_schema=n.nspname and h.hypertable_name=c.relname left join pg_stat_user_tables s on s.relid=c.oid where c.relkind in ('r','p') and n.nspname not in ('pg_catalog','information_schema','pg_toast') and n.nspname not like '\\_timescaledb%'"
SQLP="select n.nspname||'.'||c.relname, greatest(c.reltuples,0)::bigint, pg_total_relation_size(c.oid), coalesce(s.n_tup_ins+s.n_tup_upd+s.n_tup_del,0), coalesce(greatest(s.last_autoanalyze,s.last_analyze,s.last_autovacuum)::date::text,'-') from pg_class c join pg_namespace n on n.oid=c.relnamespace left join pg_stat_user_tables s on s.relid=c.oid where c.relkind in ('r','p') and n.nspname not in ('pg_catalog','information_schema','pg_toast') and n.nspname not like '\\_timescaledb%'"
for x in "irudk2qrr5uwyaem2kwdrp4k PROD" "x2cdsnxppl42hsmxeemayns0 BKP" "lcy6xe4vfqlt9dmtappoeycj VAL" "vzwvw97tjovwirdxi10tqdzr VALTS"; do set -- $x
  for db in $(docker exec $1 sh -c 'psql -U "${POSTGRES_USER:-postgres}" -d postgres -Atc "select datname from pg_database where not datistemplate and datname<>'"'"'postgres'"'"'"' 2>/dev/null); do
    F=$OUT/${2}_${db}.tsv
    docker exec -i $1 sh -c "psql -U \"\${POSTGRES_USER:-postgres}\" -d $db -At -F '	' -v ON_ERROR_STOP=1" <<<"$SQLT;" > $F 2>/dev/null \
      || docker exec -i $1 sh -c "psql -U \"\${POSTGRES_USER:-postgres}\" -d $db -At -F '	' -v ON_ERROR_STOP=1" <<<"$SQLP;" > $F 2>&1
  done
done
python3 - "$OUT" <<'P'
import sys,glob,os
out=sys.argv[1]; D={}
for f in sorted(glob.glob(out+'/*.tsv')):
    k=os.path.basename(f)[:-4]; D[k]={}
    for l in open(f):
        p=l.rstrip('\n').split('\t')
        if len(p)==5 and p[1].lstrip('-').isdigit(): D[k][p[0]]=(int(p[1]),int(p[2]),int(p[3]),p[4])
cols=list(D)
print("== Resumo por copia")
for k in cols:
    t=D[k]; print(f"  {k:28s} tabelas={len(t):5d}  linhas~{sum(v[0] for v in t.values()):>14,}  tamanho={sum(v[1] for v in t.values())/1e9:7.1f} GB")
allt=set().union(*[set(D[k]) for k in cols]) if cols else set()
def fmt(n): return f"{n:>12,}" if n is not None else f"{'-':>12}"
print("\n== Tabelas de pacientes (qualquer schema)")
import re
pat=re.compile(r'pacient|patient|pessoa|beneficiar|cidadao|usuario_saude',re.I)
hdr="  "+f"{'schema.tabela':60s}"+"".join(f"{k[:12]:>13s}" for k in cols); print(hdr)
for t in sorted([t for t in allt if pat.search(t)],key=lambda t:-max(D[k].get(t,(0,))[0] for k in cols))[:40]:
    print("  "+f"{t[:60]:60s}"+"".join(" "+fmt(D[k][t][0] if t in D[k] else None) for k in cols))
print("\n== 60 maiores tabelas (linhas por copia)")
print(hdr)
for t in sorted(allt,key=lambda t:-max(D[k].get(t,(0,))[0] for k in cols))[:60]:
    print("  "+f"{t[:60]:60s}"+"".join(" "+fmt(D[k][t][0] if t in D[k] else None) for k in cols))
print("\n== Tabelas com escrita registrada (ins+upd+del desde o inicio das estatisticas), por copia")
for k in cols:
    w=sorted([(v[2],t,v[3]) for t,v in D[k].items() if v[2]>0],reverse=True)
    print(f"  {k}: {len(w)} tabelas com escrita; ultimas atividades: "+", ".join(f"{t}({d})" for _,t,d in sorted(w,key=lambda x:x[2],reverse=True)[:5]))
if 'PROD_railway' in D:
    p=set(D['PROD_railway'])
    for k in cols:
        if k=='PROD_railway': continue
        print(f"\n  {k}: {len(p-set(D[k]))} tabelas da PROD_railway que nao existem aqui; {len(set(D[k])-p)} que so existem aqui")
print(f"\nListas completas (todas as tabelas): {out}/*.tsv  (colunas: tabela, linhas, bytes, escritas, ultima atividade)")
P
echo "== FIM (nada foi alterado)"
