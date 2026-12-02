#!/usr/bin/env bash
# Testa se /usr/local/bin/hermes-containers-anomalos.sh detecta container "rodando + unhealthy".
# Se nao detectar: preserva o original (.orig), instala um wrapper que soma unhealthy/restarting, testa de novo,
# e restaura o original se o teste continuar falhando. Remove o container de teste no final.
set -uo pipefail
H=/usr/local/bin/hermes-containers-anomalos.sh
P=hermes-unhealthy-probe
IMG=nginx:stable-alpine
cleanup() { docker rm -f "$P" >/dev/null 2>&1 || true; }
trap cleanup EXIT
[[ -x "$H" ]] || { echo "ERRO: $H nao existe ou nao e executavel"; exit 1; }
docker image inspect "$IMG" >/dev/null 2>&1 || { echo "ERRO: imagem $IMG nao esta no servidor; nada feito"; exit 1; }

cleanup
docker run -d --name "$P" --network none --health-cmd false --health-interval 2s --health-retries 1 \
  --health-start-period 0s --entrypoint sleep "$IMG" 300 >/dev/null || { echo "ERRO ao criar container de teste"; exit 1; }
for i in $(seq 1 20); do [[ "$(docker inspect -f '{{.State.Health.Status}}' $P)" == unhealthy ]] && break; sleep 2; done
echo "== container de teste: $(docker inspect -f '{{.State.Status}}/{{.State.Health.Status}}' $P)"

detecta() { "$H" 2>/dev/null | grep -q "$P"; }
if detecta; then
  echo "== RESULTADO: o detector atual JA pega container rodando + unhealthy. Nada alterado."
  exit 0
fi
echo "== detector atual NAO pegou o container unhealthy. Corrigindo..."
TS=$(date +%Y%m%dT%H%M%S)
cp -a "$H" "$H.bak-$TS"
[[ -f "$H.orig" ]] || cp -a "$H" "$H.orig"
cat > "$H.new" <<'W'
#!/usr/bin/env bash
# Wrapper: saida do detector original + containers rodando-unhealthy e reiniciando (docker ps combina filtros com E).
{
  /usr/local/bin/hermes-containers-anomalos.sh.orig 2>/dev/null || true
  docker ps --filter "health=unhealthy" --format '{{.Names}} (Status: {{.Status}})' 2>/dev/null || true
  docker ps -a --filter "status=restarting" --format '{{.Names}} (Status: {{.Status}})' 2>/dev/null || true
} | grep -v '^$' | awk '{n=$1} !seen[n]++'
exit 0
W
if ! bash -n "$H.new"; then rm -f "$H.new"; echo "ERRO de sintaxe no wrapper; nada alterado"; exit 1; fi
install -m 755 "$H.new" "$H" && rm -f "$H.new"
if detecta; then
  echo "== RESULTADO: CORRIGIDO. O detector agora pega container rodando + unhealthy."
  echo "   original preservado em $H.orig | backup $H.bak-$TS"
  echo "   saida atual do detector (sem o teste):"; "$H" | grep -v "$P" | sed 's/^/     /' | head -20
  echo "   rollback: sudo cp -a $H.bak-$TS $H"
else
  cp -a "$H.bak-$TS" "$H"; echo "== RESULTADO: correcao nao funcionou; original RESTAURADO. Nada alterado."
fi
