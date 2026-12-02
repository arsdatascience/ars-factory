#!/usr/bin/env bash
# SO LEITURA: por que a validacao do Insight (petter/oncoprev) da erro 500.
set -uo pipefail
V=lcy6xe4vfqlt9dmtappoeycj
P() { docker exec -i $V sh -c "psql -U \"\${POSTGRES_USER:-postgres}\" -d $1 -At"; }
echo "== containers da validacao (inicio e imagem)"
for c in $(docker ps --format '{{.Names}}' | grep -E '^validation-(api|worker|agente-bio|ml)-'); do
  echo "  $c inicio=$(docker inspect -f '{{.State.StartedAt}}' $c | cut -c1-19) imagem=$(docker inspect -f '{{.Config.Image}}' $c | sed 's/.*@sha256:/sha:/' | cut -c1-16) banco=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' $c | grep -E '^DATABASE_URL=' | sed -E 's#.*/([a-z_0-9]+)(\?.*)?$#\1#')"
done
echo "== o que a nova versao exige, em cada banco da validacao"
for db in railway railway_novo; do
  echo "  -- $db: $(echo "select 'petter_concordance_reviews='||(to_regclass('diagnostics.petter_concordance_reviews') is not null)||' | chat_conversations.tenant_id='||exists(select 1 from information_schema.columns where table_name='chat_conversations' and column_name='tenant_id')||' | pacientes='||(select count(*) from patients.patients)||' | tabelas='||(select count(*) from information_schema.tables where table_schema not in ('pg_catalog','information_schema'))" | P $db)"
done
echo "== erros 500 da validacao nas ultimas 24h (por endpoint)"
docker logs --since 24h $(docker ps --format '{{.Names}}' | grep -m1 '^validation-api-') 2>&1 | grep 'STATUS: 5' | grep -oE '(GET|POST) [^ ]+' | sort | uniq -c | sed 's/^/  /'
echo "  primeiro erro de banco: $(docker logs -t --since 24h $(docker ps --format '{{.Names}}' | grep -m1 '^validation-api-') 2>&1 | grep -m1 'does not exist' | cut -c1-170)"
echo "  ultima resposta 200 de petter-intelligence: $(docker logs -t --since 24h $(docker ps --format '{{.Names}}' | grep -m1 '^validation-api-') 2>&1 | grep 'petter-intelligence' | grep 'STATUS: 200' | tail -1 | cut -c1-30)"
echo "== FIM (nada foi alterado)"
