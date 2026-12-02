#!/usr/bin/env bash
# Ajustes do plano EVEO (2/12/2026), num unico comando:
#  A) backup diario do Postgres do Colibri (novo, separado do principal) + primeira execucao verificada por restore
#  B) Hermes passa a cobrir o Colibri (containers + atraso do backup)
#  C) limpeza segura de disco: so imagens "dangling" e cache de build com mais de 7 dias
#  D) SO LEITURA: lista o que dos dados do Insight existe nos snapshots anteriores a 23/11 (nada e apagado)
set -uo pipefail
NEW="$1"
RAW="https://raw.githubusercontent.com/arsdatascience/ars-factory/$NEW/infrastructure/ops"
T=$(mktemp -d); trap 'rm -rf $T' EXIT
get(){ curl -fsSL "$RAW/$1" -o "$T/$1" || { echo "ERRO download $1"; exit 1; }; }
for f in backup-colibri-pg.sh backup-colibri-pg.service backup-colibri-pg.timer colibri-checks.sh colibri-SOUL.md; do get $f; done
[[ -f /etc/restic/env ]] || { echo "ERRO: /etc/restic/env nao existe; nada feito"; exit 1; }
docker inspect colibri-postgres-wqvnurr2todmysvm1fqpq6vm >/dev/null 2>&1 || { echo "ERRO: container do Postgres do Colibri nao encontrado; nada feito"; exit 1; }

echo "== A) Backup do Postgres do Colibri"
install -m 755 $T/backup-colibri-pg.sh /usr/local/bin/backup-colibri-pg.sh
install -m 644 $T/backup-colibri-pg.service /etc/systemd/system/backup-colibri-pg.service
install -m 644 $T/backup-colibri-pg.timer /etc/systemd/system/backup-colibri-pg.timer
systemctl daemon-reload
echo "  primeira execucao (pode levar alguns minutos)..."
if systemctl start backup-colibri-pg.service; then echo "  RESULTADO: OK"; else echo "  RESULTADO: FALHOU"; fi
journalctl -u backup-colibri-pg -n 8 --no-pager -o cat | sed 's/^/    /'
systemctl enable --now backup-colibri-pg.timer >/dev/null && echo "  timer diario 07:15 ativo"
( set -a; . /etc/restic/env; restic snapshots --tag colibri-pg --compact 2>/dev/null | tail -4 | sed 's/^/    /' )

echo "== B) Hermes cobrindo o Colibri"
P=/etc/hermes-observability/projects/colibri; mkdir -p $P
install -m 755 $T/colibri-checks.sh $P/checks.sh; install -m 644 $T/colibri-SOUL.md $P/SOUL.md
G=/usr/local/bin/hermes-projects-gate.sh
if grep -q '"colibri"' $G; then echo "  gate ja tinha colibri"; else
  cp -a $G $G.bak-$(date +%Y%m%dT%H%M%S)
  sed -i -E 's/^(PROJECTS=\(.*)\)\s*$/\1 "colibri")/' $G
  bash -n $G || { cp -a $(ls -t $G.bak-* | head -1) $G; echo "  ERRO sintaxe; gate restaurado"; }
fi
echo "  $(grep -E '^PROJECTS=' $G)"
echo "  check colibri: $(bash $P/checks.sh)"

echo "== C) Disco (so dangling + cache de build > 7 dias)"
echo "  antes:  $(df -h / | awk 'NR==2{print $3" usados de "$2" ("$5")"}')"
docker image prune -f 2>/dev/null | tail -1 | sed 's/^/  imagens dangling: /'
docker builder prune -f --filter until=168h 2>/dev/null | tail -1 | sed 's/^/  cache de build: /'
echo "  depois: $(df -h / | awk 'NR==2{print $3" usados de "$2" ("$5")"}')"

echo "== D) Insight nos snapshots antigos (SO LEITURA)"
( set -a; . /etc/restic/env; set +a
  restic version | sed 's/^/  /'
  PAT=$(docker ps -a --filter label=coolify.projectName=sistema-insight --format '{{.Names}}' | sed -E 's/-[0-9]{8}T[0-9]{6}$//' | sort -u | paste -sd'|')
  PAT="insight|${PAT}"
  OLD=$(restic snapshots --tag pqc-enterprise --json | python3 -c 'import json,sys; s=[x for x in json.load(sys.stdin) if x["time"]<"2026-11-23"]; print("\n".join(x["short_id"]+" "+x["time"][:10] for x in s))')
  echo "  snapshots anteriores a 23/11: $(echo "$OLD" | grep -c .)"
  FIRST=$(echo "$OLD" | head -1 | cut -d' ' -f1); LAST=$(echo "$OLD" | tail -1 | cut -d' ' -f1)
  for s in $FIRST $LAST; do
    echo "  -- arquivos do Insight no snapshot $s:"
    restic ls -l "$s" 2>/dev/null | grep -iE "$PAT" | awk '{print "     "$NF" ("$4" bytes)"}' | grep -vE '/$' | head -25
  done
  echo "  -- todos os dumps de banco no snapshot $LAST (para conferir o que NAO e Insight):"
  restic ls "$LAST" 2>/dev/null | grep -E 'apps-db/' | sed 's/^/     /' | head -40 )
echo "== FIM. Nada foi apagado dos backups. Rollback A/B: systemctl disable --now backup-colibri-pg.timer; rm -r /etc/hermes-observability/projects/colibri; restaurar $G.bak-*"
