#!/usr/bin/env bash
# Aplica as correcoes do Hermes editando os arquivos do servidor como estao (sem substituir).
# 1) inclui "legalpro-sandbox" no PROJECTS do hermes-projects-gate.sh
# 2) nos checks, soma "rodando + unhealthy" e "reiniciando" a consulta de containers com falha
# So edita quando encontra exatamente 1 trecho esperado; backup + bash -n; desfaz se a sintaxe quebrar.
set -euo pipefail
TS=$(date +%Y%m%dT%H%M%S); BK="/root/backup-hermes-inplace-$TS"; mkdir -p "$BK"
python3 - "$BK" <<'PY'
import re,sys,shutil,subprocess,os
bk=sys.argv[1]
def save(f):
    d=bk+f; os.makedirs(os.path.dirname(d),exist_ok=True); shutil.copy2(f,d)
def finish(f,new,old,label):
    if new==old: print(f"  sem mudanca  {f} ({label})"); return
    save(f); open(f,'w').write(new)
    if subprocess.run(['bash','-n',f]).returncode!=0:
        open(f,'w').write(old); print(f"  DESFEITO     {f} (sintaxe quebrou)")
    else: print(f"  corrigido    {f} ({label})")
# 1) gate
g='/usr/local/bin/hermes-projects-gate.sh'
s=open(g).read()
m=re.findall(r'^PROJECTS=\((.*)\)\s*$',s,re.M)
if len(m)!=1: print(f"  PULADO       {g} (PROJECTS= encontrado {len(m)} vezes)")
elif '"legalpro-sandbox"' in m[0]: print(f"  ja tinha     {g} (legalpro-sandbox)")
else:
    finish(g,re.sub(r'^PROJECTS=\((.*)\)\s*$',lambda x:'PROJECTS=('+x.group(1).rstrip()+' "legalpro-sandbox")',s,count=1,flags=re.M),s,'inclui legalpro-sandbox')
# 2) checks
for f in ['/usr/local/bin/hermes-wake-gate.sh']+sorted(
    os.path.join('/etc/hermes-observability/projects',p,'checks.sh') for p in os.listdir('/etc/hermes-observability/projects')):
    if not os.path.isfile(f) or 'legalpro-sandbox' in f: continue
    s=open(f).read()
    if '_EXTRA=$(' in s: print(f"  ja tinha     {f}"); continue
    hits=list(re.finditer(r'^(\s*)([A-Z_]+)=\$\(docker ps -a ([^\n]*?)--filter "health=unhealthy"[^\n]*$',s,re.M))
    hits=[h for h in hits if 'status=exited' in h.group(0)]
    if len(hits)!=1: print(f"  PULADO       {f} (consulta exited+unhealthy encontrada {len(hits)} vezes)"); continue
    h=hits[0]; ind,var=h.group(1),h.group(2)
    sel=' '.join(re.findall(r'--filter "(?:name|label)=[^"]+"',h.group(0)))
    sp=(' '+sel) if sel else ''
    add=(f'\n{ind}# docker ps combina filtros de chaves diferentes com E: a consulta acima nao pega "rodando + unhealthy" nem "reiniciando".\n'
         f'{ind}_EXTRA=$( {{ docker ps{sp} --filter "health=unhealthy" --format \'{{{{.Names}}}} ({{{{.Status}}}})\'; docker ps -a{sp} --filter "status=restarting" --format \'{{{{.Names}}}} ({{{{.Status}}}})\'; }} 2>/dev/null || true)\n'
         f'{ind}{var}=$(printf \'%s\\n%s\\n\' "${var}" "$_EXTRA" | grep -v \'^$\' | sort -u || true)')
    finish(f,s[:h.end()]+add+s[h.end():],s,var)
PY
echo "== Execucao dos checks"
for p in /etc/hermes-observability/projects/*/checks.sh; do echo "  $(basename $(dirname $p)): $(bash $p 2>&1 | head -c 300)"; done
echo "  projetos no gate: $(grep -E '^PROJECTS=' /usr/local/bin/hermes-projects-gate.sh)"
echo "  timers: $(systemctl is-active hermes-projects-gate.timer hermes-wake-gate.timer aios-sandbox-netguard.timer | tr '\n' ' ')"
echo "== Backup: $BK | Rollback: cp -a $BK/. /"
