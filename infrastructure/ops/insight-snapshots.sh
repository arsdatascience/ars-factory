#!/usr/bin/env bash
# Remove os dumps do Insight dos snapshots Restic anteriores a 23/11/2026 (chave vazada), sem apagar o resto.
# Uso: sudo bash insight-snapshots.sh            -> SIMULACAO (nada muda)
#      sudo bash insight-snapshots.sh --executar -> reescreve os snapshots sem esses arquivos e faz prune
set -euo pipefail
MODE="${1:-}"
set -a; . /etc/restic/env; set +a
EXCL=(
  --exclude '/var/backups/pqc-stage/apps-db/pg_x2cdsnxppl42hsmxeemayns0*'
  --exclude '/var/backups/pqc-stage/apps-db/pg_irudk2qrr5uwyaem2kwdrp4k*'
  --exclude '/var/backups/pqc-stage/apps-db/pg_lcy6xe4vfqlt9dmtappoeycj*'
  --exclude '/var/backups/pqc-stage/apps-db/pg_vzwvw97tjovwirdxi10tqdzr*'
  --exclude '/var/backups/pqc-stage/apps-db/neo4j_insight-*'
)
IDS=$(restic snapshots --json | python3 -c 'import json,sys; print(" ".join(x["id"] for x in json.load(sys.stdin) if x["time"]<"2026-11-23"))')
N=$(wc -w <<<"$IDS"); echo "== snapshots anteriores a 23/11: $N"
echo "== snapshots que contem dumps do Insight:"
C=0; for s in $IDS; do
  L=$(restic ls -l "$s" 2>/dev/null | grep -E 'apps-db/(pg_(x2cdsnxppl42hsmxeemayns0|irudk2qrr5uwyaem2kwdrp4k|lcy6xe4vfqlt9dmtappoeycj|vzwvw97tjovwirdxi10tqdzr)|neo4j_insight-)' || true)
  if [[ -n "$L" ]]; then C=$((C+1)); echo "  ${s:0:8} $(restic snapshots --json "$s" | python3 -c 'import json,sys;print(json.load(sys.stdin)[0]["time"][:16])') -> $(wc -l <<<"$L") arquivos, $(awk '{t+=$4} END{printf "%.1f GB", t/1e9}' <<<"$L")"; fi
done
echo "  total: $C de $N"
if [[ "$MODE" != "--executar" ]]; then
  echo "== SIMULACAO: nada foi alterado. Para executar: sudo bash $0 --executar"
  exit 0
fi
echo "== EXECUTANDO: reescrevendo snapshots sem os dumps do Insight (os demais arquivos sao mantidos)"
restic rewrite --forget "${EXCL[@]}" $IDS
echo "== prune (libera o espaco no R2)"
restic prune
echo "== verificacao: nenhum snapshot anterior a 23/11 deve conter dumps do Insight"
IDS2=$(restic snapshots --json | python3 -c 'import json,sys; print(" ".join(x["id"] for x in json.load(sys.stdin) if x["time"]<"2026-11-23"))')
R=0; for s in $IDS2; do restic ls "$s" | grep -qE 'apps-db/(pg_(x2cdsnxppl42hsmxeemayns0|irudk2qrr5uwyaem2kwdrp4k|lcy6xe4vfqlt9dmtappoeycj|vzwvw97tjovwirdxi10tqdzr)|neo4j_insight-)' && R=$((R+1)); done
echo "  snapshots antigos ainda com dumps do Insight: $R (esperado 0) | snapshots antigos mantidos: $(wc -w <<<"$IDS2")"
restic check -q && echo "  restic check: OK"
