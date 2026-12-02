#!/usr/bin/env bash
# Deterministic Check Script - LegalPro / AIOS Sandbox (Coolify service zype3jsaubq6nyntychk91ge)
# Garante que o sandbox (codigo gerado por LLM) continua isolado da rede do LegalPro.
set -uo pipefail

SVC="zype3jsaubq6nyntychk91ge"
LEGALPRO_NET="legalpro-eveo-production"
SANDBOX_NET="aios-sandbox-internal"
# Rede do recurso recriada com --internal em 2/12/2026 (sem internet).
EXPECT_RESOURCE_NET_INTERNAL="${EXPECT_RESOURCE_NET_INTERNAL:-1}"

ANOMALIES=()

nets_of() { docker inspect "$1" -f '{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}' 2>/dev/null; }

# 1. Containers de pe e saudaveis (pega tambem "running + unhealthy")
for c in "runner-$SVC" "runner2-$SVC" "proxy-$SVC"; do
    st=$(docker inspect "$c" -f '{{.State.Status}}/{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' 2>/dev/null || echo "ausente/none")
    case "$st" in
        running/healthy|running/none) ;;
        *) ANOMALIES+=("$c em estado $st") ;;
    esac
done

# 2. Runners NUNCA podem estar na rede do LegalPro e devem estar na rede interna
for r in "runner-$SVC" "runner2-$SVC"; do
    n=$(nets_of "$r")
    [[ -z "$n" ]] && continue
    grep -qw "$LEGALPRO_NET" <<<"$n" && ANOMALIES+=("CRITICO: $r voltou para a rede $LEGALPRO_NET (sandbox alcanca banco de producao)")
    grep -qw "$SANDBOX_NET" <<<"$n" || ANOMALIES+=("$r fora da rede $SANDBOX_NET (proxy nao alcanca)")
done

# 3. Rede do sandbox precisa existir como interna
si=$(docker network inspect "$SANDBOX_NET" -f '{{.Internal}}' 2>/dev/null || echo "ausente")
[[ "$si" == "true" ]] || ANOMALIES+=("CRITICO: rede $SANDBOX_NET internal=$si")

# 4. Rede do recurso sem saida para internet (apos o bloqueio)
if [[ "$EXPECT_RESOURCE_NET_INTERNAL" == "1" ]]; then
    ri=$(docker network inspect "$SVC" -f '{{.Internal}}' 2>/dev/null || echo "ausente")
    [[ "$ri" == "true" ]] || ANOMALIES+=("CRITICO: rede $SVC internal=$ri (sandbox com internet)")
fi

# 5. Traefik nao pode ficar na rede do recurso (o aios-sandbox-netguard.timer o remove a cada minuto)
if docker network inspect "$SVC" -f '{{range .Containers}}{{.Name}} {{end}}' 2>/dev/null | tr ' ' '\n' | grep -qx coolify-proxy; then
    ANOMALIES+=("coolify-proxy ligado a rede $SVC (runners alcancam rotas do Traefik; verificar aios-sandbox-netguard.timer)")
fi

# 6. Proxy precisa alcancar os dois runners
for h in aios-sandbox-node1.internal aios-sandbox-node2.internal; do
    docker exec "proxy-$SVC" nc -z -w3 "$h" 8090 >/dev/null 2>&1 || ANOMALIES+=("proxy nao alcanca $h:8090")
done

if [[ ${#ANOMALIES[@]} -gt 0 ]]; then
    echo "ANOMALY: $(IFS='; '; echo "${ANOMALIES[*]}")"
    exit 1
fi
echo "OK"
exit 0
