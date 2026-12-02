#!/usr/bin/env python3
# Insere no hermes-wake-gate.sh um mascaramento de IPs e usuarios aplicado sobre o sanitize_log existente,
# antes de qualquer dado ir para OpenAI/Gemini. Idempotente; backup; desfaz se a sintaxe quebrar.
import re,sys,shutil,subprocess,time
f=sys.argv[1]; s=open(f).read()
if '_sanitize_log_orig' in s: print("  ja aplicado"); sys.exit(0)
m=re.search(r'^(?:function\s+)?sanitize_log\s*(?:\(\))?\s*\{',s,re.M)
if not m: print("  PULADO: funcao sanitize_log nao encontrada"); sys.exit(0)
# acha o fechamento da funcao: primeira linha '}' na coluna 0 depois da definicao
end=re.compile(r'^\}\s*$',re.M).search(s,m.end())
if not end: print("  PULADO: fim da funcao nao encontrado"); sys.exit(0)
block='''
# --- Mascaramento LGPD (2/12/2026): IPs e usuarios nao vao para provedores de LLM ---
eval "$(declare -f sanitize_log | sed '1s/^sanitize_log/_sanitize_log_orig/')"
sanitize_log() {
    _sanitize_log_orig "$@" | sed -E \\
        -e 's/\\b([0-9]{1,3}\\.[0-9]{1,3})\\.[0-9]{1,3}\\.[0-9]{1,3}\\b/\\1.x.x/g' \\
        -e 's/(invalid user|user|for) [^ ]+ from/\\1 <usuario> from/g' \\
        -e 's/([0-9A-Fa-f]{1,4}:){5,7}[0-9A-Fa-f]{1,4}/<ipv6>/g' \\
        -e 's/([0-9A-Fa-f]{1,4}:)*[0-9A-Fa-f]{0,4}::([0-9A-Fa-f]{1,4}:?)*/<ipv6>/g'
}
'''
new=s[:end.end()]+block+s[end.end():]
bk=f+'.bak-'+time.strftime('%Y%m%dT%H%M%S'); shutil.copy2(f,bk)
open(f,'w').write(new)
if subprocess.run(['bash','-n',f]).returncode!=0:
    shutil.copy2(bk,f); print("  DESFEITO: sintaxe quebrou"); sys.exit(1)
# teste funcional: carrega so a funcao original + bloco e passa uma linha de exemplo
test=s[m.start():end.end()]+block+'\necho "Dec 2 sshd[1]: Failed password for invalid user admin from 203.0.113.45 port 22; Accepted publickey for root from 2001:db8::1 at 19:31:44 fe80:0:0:0:200:f8ff:fe21:67cf" | sanitize_log\n'
out=subprocess.run(['bash','-c',test],capture_output=True,text=True).stdout.strip()
print("  teste:", out)
if '203.0.113.45' in out or 'admin from' in out or 'root from' in out or '2001' in out or '19:31:44' not in out:
    shutil.copy2(bk,f); print("  DESFEITO: mascaramento nao funcionou"); sys.exit(1)
print("  aplicado (backup em "+bk+")")
