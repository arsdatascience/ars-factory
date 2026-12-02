#!/usr/bin/env bash
# Instala: correcao de deteccao de containers no Hermes, check do sandbox LegalPro e o netguard do Traefik.
# Uso: sudo bash install-hermes-sandbox-guard.sh <commit-novo> <commit-base>
# Seguranca: so substitui um arquivo se o instalado for identico a versao <commit-base> (ou nao existir).
set -euo pipefail
NEW="$1"; BASE="$2"
RAW="https://raw.githubusercontent.com/arsdatascience/ars-factory"
TS=$(date +%Y%m%dT%H%M%S); BK="/root/backup-hermes-$TS"; mkdir -p "$BK"
TMP=$(mktemp -d)
# origem no repo -> destino no servidor
MAP=(
"hermes-observability/hermes-wake-gate.sh|/usr/local/bin/hermes-wake-gate.sh"
"hermes-observability/hermes-projects-gate.sh|/usr/local/bin/hermes-projects-gate.sh"
"hermes-observability/projects/ars-factory/checks.sh|/etc/hermes-observability/projects/ars-factory/checks.sh"
"hermes-observability/projects/contdigital/checks.sh|/etc/hermes-observability/projects/contdigital/checks.sh"
"hermes-observability/projects/sistema-insight/checks.sh|/etc/hermes-observability/projects/sistema-insight/checks.sh"
"hermes-observability/projects/tempo-agro/checks.sh|/etc/hermes-observability/projects/tempo-agro/checks.sh"
"hermes-observability/projects/legalpro-sandbox/checks.sh|/etc/hermes-observability/projects/legalpro-sandbox/checks.sh"
"hermes-observability/projects/legalpro-sandbox/SOUL.md|/etc/hermes-observability/projects/legalpro-sandbox/SOUL.md"
"hermes-observability/sandbox-netguard/aios-sandbox-netguard.sh|/usr/local/bin/aios-sandbox-netguard.sh"
"hermes-observability/sandbox-netguard/aios-sandbox-netguard.service|/etc/systemd/system/aios-sandbox-netguard.service"
"hermes-observability/sandbox-netguard/aios-sandbox-netguard.timer|/etc/systemd/system/aios-sandbox-netguard.timer"
)
echo "== 1. Arquivos (backup em $BK)"
INSTALLED=(); SKIPPED=()
for m in "${MAP[@]}"; do
  src="${m%%|*}"; dst="${m##*|}"
  curl -fsSL "$RAW/$NEW/$src" -o "$TMP/new" || { echo "ERRO download $src"; exit 1; }
  if [[ -f "$dst" ]]; then
    if cmp -s "$dst" "$TMP/new"; then echo "  igual      $dst"; continue; fi
    if curl -fsSL "$RAW/$BASE/$src" -o "$TMP/base" 2>/dev/null && cmp -s "$dst" "$TMP/base"; then :; else
      echo "  PULADO     $dst (difere da versao do repositorio; nada alterado)"; SKIPPED+=("$dst"); continue; fi
    mkdir -p "$BK$(dirname "$dst")"; cp -a "$dst" "$BK$dst"
  fi
  install -D -m "$([[ "$dst" == *.sh ]] && echo 755 || echo 644)" "$TMP/new" "$dst"
  echo "  instalado  $dst"; INSTALLED+=("$dst")
done
for f in /usr/local/bin/hermes-wake-gate.sh /usr/local/bin/hermes-projects-gate.sh /usr/local/bin/aios-sandbox-netguard.sh /etc/hermes-observability/projects/*/checks.sh; do bash -n "$f" || { echo "ERRO sintaxe $f"; exit 1; }; done

echo "== 2. Netguard do Traefik"
systemctl daemon-reload
systemctl enable --now aios-sandbox-netguard.timer >/dev/null
/usr/local/bin/aios-sandbox-netguard.sh && echo "  netguard executado"
N=zype3jsaubq6nyntychk91ge
echo "  containers na rede $N: $(docker network inspect $N -f '{{range .Containers}}{{.Name}} {{end}}')"
echo "  rede $N internal=$(docker network inspect $N -f '{{.Internal}}')"

echo "== 3. Validacao"
R=runner-$N
docker exec $R node -e "require('net').connect(80,'coolify-proxy').on('connect',()=>{console.log('  runner -> coolify-proxy:80 ABERTO');process.exit()}).on('error',e=>console.log('  runner -> coolify-proxy:80 FECHADO',e.code))"
docker exec $R node -e "require('net').connect(443,'1.1.1.1').on('connect',()=>{console.log('  runner -> internet ABERTO');process.exit()}).on('error',e=>console.log('  runner -> internet FECHADO',e.code))"
APP=$(docker ps --filter name=jxa1zjwbaiji3jfdxhzhesbq --format '{{.Names}}' | head -1)
docker exec "$APP" python3 -c "import urllib.request as u;print('  LegalPro -> sandbox /health: HTTP',u.urlopen('http://aios-sandbox-prod.internal:8090/health',timeout=5).status)" || echo "  LegalPro -> sandbox /health: FALHOU"
echo "  check legalpro-sandbox: $(bash /etc/hermes-observability/projects/legalpro-sandbox/checks.sh)"
for p in ars-factory contdigital sistema-insight tempo-agro; do echo "  check $p: $(bash /etc/hermes-observability/projects/$p/checks.sh 2>&1 | head -c 300)"; done
echo "  wake-gate (sintaxe ok); proxima execucao: $(systemctl list-timers hermes-wake-gate.timer --no-pager | sed -n 2p | awk '{print $1,$2,$3}')"

echo "== Resumo: instalados=${#INSTALLED[@]} pulados=${#SKIPPED[@]} backup=$BK"
echo "== Rollback: systemctl disable --now aios-sandbox-netguard.timer; cp -a $BK/. / ; docker network connect $N coolify-proxy"
rm -rf "$TMP"
