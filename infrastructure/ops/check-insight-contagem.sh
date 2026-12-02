#!/usr/bin/env bash
# SO LEITURA: contagem EXATA (count(*)) das tabelas em que a producao tem menos linhas que as copias (pela estimativa).
set -uo pipefail
T="patients.patients research.patient_clinical_profiles diagnostics.patient_diseases diagnostics.patient_diseases_rejected diagnostics.evolutions diagnostics.drug_exposures diagnostics.llm_extraction_log research.eligibility_decisions vector_store.clinical_embeddings_v3 public.evolution_embeddings_v2 vector_store.embeddings_clinicos omop.concept_relationship omop.concept_ancestor"
C="irudk2qrr5uwyaem2kwdrp4k:railway:PROD x2cdsnxppl42hsmxeemayns0:railway:BKP x2cdsnxppl42hsmxeemayns0:railway_ate_20261008:BKP_0810 lcy6xe4vfqlt9dmtappoeycj:railway:VAL lcy6xe4vfqlt9dmtappoeycj:railway_novo:VAL_NOVO"
printf "%-45s" "tabela"; for x in $C; do printf "%13s" "${x##*:}"; done; echo
for t in $T; do printf "%-45s" "$t"
  for x in $C; do IFS=: read -r ct db lb <<<"$x"
    n=$(docker exec $ct sh -c "psql -U \"\${POSTGRES_USER:-postgres}\" -d $db -Atc \"set statement_timeout='10min'; select count(*) from $t\"" 2>/dev/null | tail -1)
    printf "%13s" "${n:--}"
  done; echo
done
echo "== ultima atividade (maior data em colunas de criacao/atualizacao) em patients.patients:"
for x in $C; do IFS=: read -r ct db lb <<<"$x"
  col=$(docker exec $ct sh -c "psql -U \"\${POSTGRES_USER:-postgres}\" -d $db -Atc \"select column_name from information_schema.columns where table_schema='patients' and table_name='patients' and column_name in ('updated_at','created_at') order by column_name desc limit 1\"" 2>/dev/null)
  [[ -n "$col" ]] && echo "  $lb: max($col) = $(docker exec $ct sh -c "psql -U \"\${POSTGRES_USER:-postgres}\" -d $db -Atc \"select max($col) from patients.patients\"" 2>/dev/null)"
done
echo "== FIM (nada foi alterado)"
