#!/usr/bin/env bash
# Mantem o coolify-proxy (Traefik) fora da rede do sandbox do AIOS/LegalPro.
# O Coolify religa o Traefik a rede do recurso a cada deploy; o sandbox nao tem dominio publico,
# entao o Traefik nao precisa dessa rede e, ligado a ela, vira um caminho dos runners para as
# rotas HTTP publicadas no servidor. Nao altera mais nada.
set -uo pipefail
NET="zype3jsaubq6nyntychk91ge"
PROXY="coolify-proxy"
docker network inspect "$NET" >/dev/null 2>&1 || exit 0
if docker network inspect "$NET" -f '{{range .Containers}}{{.Name}} {{end}}' | tr ' ' '\n' | grep -qx "$PROXY"; then
    if docker network disconnect "$NET" "$PROXY" 2>/dev/null; then
        logger -t aios-sandbox-netguard "coolify-proxy desconectado da rede $NET"
    else
        logger -t aios-sandbox-netguard "FALHA ao desconectar coolify-proxy da rede $NET"
        exit 1
    fi
fi
exit 0
