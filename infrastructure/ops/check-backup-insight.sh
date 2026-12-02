#!/usr/bin/env bash
# SO LEITURA: o backup diario esta levando os bancos do Insight? Onde ficam os dumps desde 23/11?
set -uo pipefail
R() { ( set -a; . /etc/restic/env; set +a; restic --retry-lock 30m "$@" ); }
echo "== trechos do backup-pqc.sh sobre bancos/Insight:"
grep -nE 'insight|irudk|x2cds|lcy6|vzwv|exclude|apps-db|pg_dump|SKIP|skip' /usr/local/bin/backup-pqc.sh | head -40 | sed 's/^/  /'
echo "== ultimos logs do backup diario:"
journalctl -t backup-pqc --since "-3 days" --no-pager -o cat 2>/dev/null | grep -iE 'insight|irudk|x2cds|erro|error|fail|skip' | tail -15 | sed 's/^/  /'
echo "== dumps apps-db nos 6 snapshots pqc-enterprise mais novos:"
for s in $(R snapshots --tag pqc-enterprise --json | python3 -c 'import json,sys; s=sorted(json.load(sys.stdin),key=lambda x:x["time"],reverse=True); print(" ".join(x["id"]+"@"+x["time"][:16] for x in s[:6]))'); do
  id=${s%@*}; n=$(R ls "$id" 2>/dev/null | grep -c 'apps-db/'); echo "  ${id:0:8} ${s#*@}: $n arquivos em apps-db"; R ls -l "$id" 2>/dev/null | grep -E 'apps-db/(pg|neo4j)' | awk '{printf "      %6.1f GB %s\n",$4/1e9,$NF}' | sed 's#/var/backups/pqc-stage/apps-db/##' | head -30
done
echo "== snapshot mais novo que tem dump do Insight producao (irudk):"
for s in $(R snapshots --tag pqc-enterprise --json | python3 -c 'import json,sys; s=sorted(json.load(sys.stdin),key=lambda x:x["time"],reverse=True); print(" ".join(x["id"]+"@"+x["time"][:16] for x in s))'); do
  R ls "${s%@*}" 2>/dev/null | grep -q 'pg_irudk2qrr5uwyaem2kwdrp4k' && { echo "  ${s:0:8} em ${s#*@}"; break; }
done
echo "== FIM (nada foi alterado)"
