#!/usr/bin/env bash
# Parte 3 (2026-12-02):
#  1) corrige e reinicia o teste de restauracao (LegalPro e Insight)
#  2) confere o resultado do final.sh (Colibri, snapshots antigos do Insight, builder)
#  3) constroi a imagem aios-sandbox-runtime:v1 do sandbox do AIOS (mesmo sandbox-runner.py do controlador)
#  4) levantamento do disco e dos bancos (SO LEITURA, nao apaga nada)
set -uo pipefail
REV=${1:?commit}
set -a; . /etc/restic/env; set +a

echo "== 1) Teste de restauracao (LegalPro e Insight)"
curl -fsSL https://raw.githubusercontent.com/arsdatascience/ars-factory/$REV/infrastructure/ops/restore-test-pg.sh -o /tmp/restore-test-pg.sh \
  && bash -n /tmp/restore-test-pg.sh && install -m 755 /tmp/restore-test-pg.sh /usr/local/bin/restore-test-pg.sh \
  && systemctl start --no-block restore-test-pg.service && echo "  corrigido e iniciado em segundo plano (leva horas)"

echo "== 2) Resultado do final.sh"
OK=/var/lib/hermes-telemetry/colibri-pg-backup.ok
[[ -f $OK ]] && echo "  backup Colibri: ultimo OK em $(date -u -r $OK +%FT%TZ)" || echo "  backup Colibri: SEM arquivo OK"
restic --retry-lock 10m snapshots --json > /tmp/snaps.json 2>/dev/null
python3 - <<'P'
import json
s=json.load(open('/tmp/snaps.json'))
pq=[x for x in s if 'pqc-enterprise' in (x.get('tags') or [])]
old=[x for x in pq if x['time']<'2026-11-23']
rw=[x for x in old if x.get('original')]
print(f"  snapshots: {len(s)} no total | pqc-enterprise: {len(pq)} | anteriores a 23/11: {len(old)} | ja reescritos sem Insight: {len(rw)}")
print(f"  snapshots colibri-pg: {len([x for x in s if 'colibri-pg' in (x.get('tags') or [])])}")
P
echo "  cache do builder: $(docker builder du 2>/dev/null | tail -1)"

echo "== 3) Imagem do sandbox do AIOS (aios-sandbox-runtime:v1)"
CT=$(docker ps --filter name=w9agmhkqsntqhb4pp6p69x80 --format '{{.Names}}' | head -1)
if [[ -z "$CT" ]]; then echo "  ERRO: controlador do aios-sandbox nao esta rodando"; else
  B=$(mktemp -d); mkdir -p $B/scripts
  docker exec "$CT" cat /app/scripts/sandbox-runner.py > $B/scripts/sandbox-runner.py
  cat > $B/Dockerfile <<'D'
FROM node:24-bookworm-slim
RUN apt-get update -qq \
    && apt-get install -y --no-install-recommends python3 libseccomp2 bash ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && install -m 0755 "$(command -v node)" /usr/local/bin/node || true
RUN mkdir -p /opt/aios/runtime /workspace \
    && npm install --prefix /opt/aios/runtime --omit=dev --ignore-scripts tsx@4.20.6 \
    && chown 65534:65534 /workspace \
    && chmod 0700 /workspace
COPY scripts/sandbox-runner.py /opt/aios/sandbox-runner.py
RUN chmod 0444 /opt/aios/sandbox-runner.py
ENV PYTHONUNBUFFERED=1
USER 65534:65534
ENTRYPOINT ["/usr/bin/python3", "/opt/aios/sandbox-runner.py"]
CMD ["--probe"]
D
  echo "  sandbox-runner.py copiado do controlador: $(wc -c < $B/scripts/sandbox-runner.py) bytes"
  if docker build -q -t aios-sandbox-runtime:v1 $B > /tmp/aios-runtime-build.log 2>&1; then
    echo "  imagem construida: $(docker image inspect aios-sandbox-runtime:v1 -f '{{.Id}}' | cut -c1-19)"
    echo "  probe direto: $(docker run --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges:true --user 65534:65534 aios-sandbox-runtime:v1 --probe 2>&1 | head -c 300)"
    sleep 5
    echo "  /health do controlador: $(docker exec "$CT" node -e 'fetch("http://127.0.0.1:8090/health").then(r=>r.text().then(t=>console.log(r.status,t.slice(0,250))))' 2>&1)"
  else echo "  ERRO no build:"; tail -15 /tmp/aios-runtime-build.log | sed 's/^/    /'; fi
  rm -rf $B
fi

echo "== 4) Disco (so leitura)"
df -h / | tail -1 | awk '{print "  uso: "$3" de "$2" ("$5")"}'
echo "  -- Docker:"; docker system df | sed 's/^/    /'
echo "  -- maiores volumes Docker (top 15):"
for v in $(docker volume ls -q); do
  m=$(docker volume inspect -f '{{.Mountpoint}}' $v); s=$(timeout 120 du -sb "$m" 2>/dev/null | cut -f1)
  c=$(docker ps -a --filter volume=$v --format '{{.Names}}|{{.Status}}' | head -1)
  echo "${s:-0} $v ${c:-SEM-CONTAINER}"
done | sort -rn | head -15 | awk '{printf "    %8.1f GB  %s  %s\n",$1/1e9,$2,$3}'
echo "  -- volumes sem nenhum container: $(docker volume ls -qf dangling=true | wc -l)"
echo "  -- pastas grandes fora do Docker:"
for d in /var/backups /root /home /data /opt /srv /var/log /var/lib/postgresql /tmp /var/tmp; do
  [[ -d $d ]] && echo "$(timeout 300 du -sxb $d 2>/dev/null | cut -f1) $d"; done | sort -rn | awk '{printf "    %8.1f GB  %s\n",$1/1e9,$2}'
echo "  -- journal: $(journalctl --disk-usage 2>/dev/null | grep -o '[0-9.]*[KMGT]B*' | head -1)"
echo "  -- tamanho de cada banco Postgres:"
for c in $(docker ps --format '{{.Names}} {{.Image}}' | awk '$2 ~ /postgres|timescale|pgvector|postgis/ {print $1}'); do
  u=$(docker exec $c printenv POSTGRES_USER 2>/dev/null); u=${u:-postgres}
  docker exec $c psql -U "$u" -d postgres -Atc "select datname, pg_database_size(datname) from pg_database where not datistemplate" 2>/dev/null \
   | while IFS='|' read -r db sz; do echo "$sz $c/$db"; done
done | sort -rn | head -20 | awk '{printf "    %8.1f GB  %s\n",$1/1e9,$2}'
echo "== FIM (nada foi apagado)"
