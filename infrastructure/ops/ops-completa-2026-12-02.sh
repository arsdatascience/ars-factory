#!/usr/bin/env bash
# Itens 3,4,5,6,7,9 do plano EVEO num unico comando. Cada etapa e independente, tem backup e mostra o resultado.
set -uo pipefail
NEW="$1"; RAW="https://raw.githubusercontent.com/arsdatascience/ars-factory/$NEW/infrastructure/ops"
T=$(mktemp -d); trap 'rm -rf $T' EXIT
for f in restore-test-pg.sh restore-test-pg.service restore-test-pg.timer server-config-git.sh server-config-git.service server-config-git.timer hermes-mask-llm.py; do
  curl -fsSL "$RAW/$f" -o "$T/$f" || { echo "ERRO download $f; nada feito"; exit 1; }; done
G=/usr/local/bin/hermes-projects-gate.sh
addproj(){ grep -q "\"$1\"" $G || { cp -a $G $G.bak-$(date +%s); sed -i -E "s/^(PROJECTS=\(.*)\)\s*$/\1 \"$1\")/" $G; bash -n $G || cp -a $(ls -t $G.bak-* | head -1) $G; }; }

echo "== 5) Desligar timer apagar-backup-recifra (ja cumpriu o papel)"
systemctl disable --now apagar-backup-recifra.timer 2>&1 | sed 's/^/  /'; echo "  estado: $(systemctl is-enabled apagar-backup-recifra.timer 2>/dev/null)"

echo "== 9) Hermes cobrindo LegalPro, Marketing, Edital Reader e AIOS/MatrAIx"
SLUGS=$(docker ps -a --format '{{.Label "coolify.projectName"}}' | sort -u | grep -v '^$')
for spec in "legalpro|legalpro|LegalPro 360" "marketing|marketing|Gestao de Marketing" "edital-reader|edital|Edital Reader" "aios-matraix|aios|AIOS-Ars e MatrAIx"; do
  IFS='|' read -r key re nome <<<"$spec"
  slug=$(grep -iE "$re" <<<"$SLUGS" | head -1)
  [[ -n "$slug" ]] || { echo "  $nome: rotulo do projeto nao encontrado nos containers; PULADO"; continue; }
  d=/etc/hermes-observability/projects/$key; mkdir -p $d
  cat > $d/checks.sh <<C
#!/usr/bin/env bash
# Deterministic Check Script - $nome (rotulo coolify.projectName=$slug)
BAD=\$(/usr/local/bin/hermes-containers-anomalos.sh --filter label=coolify.projectName=$slug 2>/dev/null || true)
if [[ -n "\$BAD" ]]; then echo "ANOMALY: Containers anomalos em $nome: \$(echo "\$BAD" | head -5 | tr '\n' ' ')"; exit 1; fi
echo "OK"; exit 0
C
  chmod 755 $d/checks.sh
  [[ -f $d/SOUL.md ]] || printf 'Voce e o HERMES-KEEPER de %s (rotulo Coolify %s).\nMissao: detectar containers parados, reiniciando ou unhealthy do projeto e recomendar acoes seguras.\nNunca execute comandos destrutivos; recomende e aguarde aprovacao humana.\n' "$nome" "$slug" > $d/SOUL.md
  addproj $key
  echo "  $nome ($slug, $(docker ps -a --filter label=coolify.projectName=$slug -q | wc -l) containers): $(bash $d/checks.sh)"
done
echo "  $(grep -E '^PROJECTS=' $G)"

echo "== 7) Mascarar IPs e usuarios antes de enviar ao OpenAI/Gemini"
python3 $T/hermes-mask-llm.py /usr/local/bin/hermes-wake-gate.sh

echo "== 4) Disco: imagens antigas sem uso (mantem as 3 mais recentes de cada imagem e qualquer uma em uso)"
echo "  antes:  $(df -h / | awk 'NR==2{print $3" de "$2" ("$5")"}')"
CUT=$(date -d '-7 days' +%s); N=0
for repo in $(docker images --format '{{.Repository}}' | grep -v '<none>' | sort -u); do
  k=0; seen=""
  while IFS='|' read -r ts id ref; do
    [[ " $seen " == *" $id "* ]] && continue; seen="$seen $id"; k=$((k+1))
    [[ $k -le 3 ]] && continue
    [[ $(date -d "${ts% *}" +%s 2>/dev/null || echo $CUT) -ge $CUT ]] && continue
    [[ -n "$(docker ps -aq --filter ancestor=$id)" ]] && continue
    for r in $(docker images --format '{{.Repository}}:{{.Tag}}|{{.ID}}' | grep "|$id$" | cut -d'|' -f1 | grep -v ':<none>$'); do docker rmi "$r" >/dev/null 2>&1 && N=$((N+1)); done
  done < <(docker images "$repo" --format '{{.CreatedAt}}|{{.ID}}|{{.Repository}}:{{.Tag}}' | sort -r)
done
docker image prune -f >/dev/null 2>&1
echo "  tags removidas: $N"
echo "  depois: $(df -h / | awk 'NR==2{print $3" de "$2" ("$5")"}')"

echo "== 6) Versionar arquivos de operacao do servidor (git local, sem segredos)"
command -v git >/dev/null && command -v rsync >/dev/null || { echo "  ERRO: git ou rsync ausente; PULADO"; }
if command -v git >/dev/null && command -v rsync >/dev/null; then
  install -m 755 $T/server-config-git.sh /usr/local/bin/server-config-git.sh
  install -m 644 $T/server-config-git.service $T/server-config-git.timer /etc/systemd/system/
  systemctl daemon-reload; systemctl enable --now server-config-git.timer >/dev/null
  echo "  primeiro commit: $(/usr/local/bin/server-config-git.sh | tail -1)"
  echo "  arquivos versionados: $(git -C /etc/hermes-observability/.server-config ls-files | wc -l) | segredos .env no repo: $(git -C /etc/hermes-observability/.server-config ls-files | grep -c '\.env$')"
fi

echo "== 3) Teste de restauracao dos bancos grandes (LegalPro e Insight producao)"
install -m 755 $T/restore-test-pg.sh /usr/local/bin/restore-test-pg.sh
install -m 644 $T/restore-test-pg.service $T/restore-test-pg.timer /etc/systemd/system/
systemctl daemon-reload; systemctl enable restore-test-pg.timer >/dev/null
systemctl start --no-block restore-test-pg.service
echo "  iniciado em segundo plano (baixa prioridade; pode levar horas). Depois, semanal aos domingos 10:00."
echo "  resultado: sudo cat /var/lib/hermes-telemetry/restore-tests/*.txt"
echo "== FIM"
