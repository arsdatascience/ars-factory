#!/usr/bin/env bash
# Verificação de segurança da EVEO — SOMENTE LEITURA (não altera, não reinicia, não apaga nada).
# Cruza: alertas do Grafana e do Prometheus, logs do Loki, autenticação SSH/sudo do host e estado do host
# (usuários, chaves, portas, contêineres, processos, conexões). Janela: DIAS (padrão 7).
# Uso: sudo bash check-seguranca.sh [dias]   -> relatório na tela e em /tmp/seguranca-<data>.txt
# Senhas e tokens não são impressos: a consulta ao Grafana usa a variável do próprio contêiner, lá dentro.
set -u
DIAS=${1:-7}
OUT=/tmp/seguranca-$(date -u +%Y%m%dT%H%M).txt
NS=uenauovgxblihpw9qyn2juln
exec > >(tee "$OUT") 2>&1
c() { docker ps --format '{{.Names}}' | grep -m1 -E "^$1-$NS" ; }
sec() { echo; echo "################ $* ################"; }
DESDE="$DIAS days ago"
AGORA=$(date +%s); INI=$((AGORA - DIAS * 86400))

sec "0. Host"
hostname; uptime; who -b; df -h / | tail -1
echo "kernel: $(uname -r)"

ip() { docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' "$1" 2>/dev/null | awk '{print $1}'; }
enc() { python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1]))' "$1"; }

sec "1. Alertas do Grafana (estado atual e mudanças de estado em $DIAS dias)"
G=$(c grafana)
if [ -n "$G" ]; then
  GU=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$G" | sed -n 's/^GF_SECURITY_ADMIN_USER=//p'); GU=${GU:-admin}
  GP=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$G" | sed -n 's/^GF_SECURITY_ADMIN_PASSWORD=//p')
  GH="http://$(ip "$G"):3000"
  echo "-- alertas ativos agora:"
  curl -s -m 30 -u "$GU:$GP" "$GH/api/prometheus/grafana/api/v1/alerts" | python3 -c '
import sys, json
try:
    al = json.load(sys.stdin).get("data", {}).get("alerts", [])
    print("  total:", len(al))
    for a in al:
        lb = a.get("labels", {})
        print("  ", a.get("state"), lb.get("alertname"), lb.get("severity", ""), a.get("activeAt", ""))
except Exception as e:
    print("  não consegui ler:", e)'
  echo "-- mudanças de estado de alerta em $DIAS dias:"
  curl -s -m 30 -u "$GU:$GP" "$GH/api/annotations?type=alert&limit=1000&from=$((INI*1000))" | python3 -c '
import sys, json, collections
try:
    an = json.load(sys.stdin)
    cont = collections.Counter(((x.get("alertName") or x.get("text") or "")[:70], x.get("newState")) for x in an)
    print("  total:", len(an))
    for (n, s), k in cont.most_common(40):
        print("  %5d  %-10s %s" % (k, s, n))
except Exception as e:
    print("  não consegui ler:", e)'
  unset GP
else echo "contêiner do Grafana não encontrado"; fi

sec "2. Alertas do Prometheus que dispararam em $DIAS dias"
P=$(c prometheus)
if [ -n "$P" ]; then
  PH="http://$(ip "$P"):9090"
  q() { curl -s -m 60 "$PH/api/v1/query?query=$(enc "$1")"; }
  vals() { python3 -c '
import sys, json
r = json.load(sys.stdin).get("data", {}).get("result", [])
if not r: print("   nenhum")
for x in r: print("  ", sys.argv[1], dict(x["metric"]), round(float(x["value"][1]) * float(sys.argv[2]), 2))' "$1" "$2"; }
  q "count by (alertname,severity) (max_over_time(ALERTS{alertstate=\"firing\"}[${DIAS}d]))" | vals "disparou:" 1
  q "max_over_time((1 - avg(rate(node_cpu_seconds_total{mode=\"idle\"}[5m])))[${DIAS}d:15m])" | vals "CPU máx (%):" 100
  q "max_over_time(sum(rate(node_network_transmit_bytes_total{device!~\"lo|veth.*|docker.*|br-.*\"}[5m]))[${DIAS}d:15m])" | vals "saída de rede máx (MB/s):" 0.000001
  q "topk(10, sum by (name) (changes(container_start_time_seconds{name!=\"\"}[${DIAS}d])) > 0)" | vals "reinícios:" 1
else echo "contêiner do Prometheus não encontrado"; fi

sec "3. Loki: padrões de ataque e falha de autenticação em $DIAS dias (contagem por contêiner)"
L=$(c loki)
if [ -n "$L" ]; then
  LH="http://$(ip "$L"):3100"
  ROTULO=$(curl -s -m 30 "$LH/loki/api/v1/labels" | python3 -c '
import sys, json
l = json.load(sys.stdin).get("data", [])
print(next((x for x in ("container", "container_name", "service", "job") if x in l), l[0] if l else "job"))')
  echo "rótulo usado: $ROTULO"
  for padrao in 'Failed password|authentication failure|Invalid user' \
                ' 401 | 403 |"status":40[13]|status=40[13]|DownstreamStatus":40[13]' \
                '(?i)(union select|/etc/passwd|\.\./\.\./|<script|wp-login|/\.env|phpmyadmin|/\.git/)' \
                '(?i)(too many requests| 429 |rate limit)' '(?i)(unauthorized|forbidden|access denied|permission denied)'; do
    echo "-- padrão: $padrao"
    curl -s -m 120 "$LH/loki/api/v1/query?time=${AGORA}000000000&query=$(enc "topk(10, sum by ($ROTULO) (count_over_time({$ROTULO=~\".+\"} |~ \`$padrao\` [${DIAS}d])))")" | python3 -c '
import sys, json
try:
    r = json.load(sys.stdin)["data"]["result"]
    if not r: print("   nenhum")
    for x in sorted(r, key=lambda x: -float(x["value"][1])):
        print("   %8d  %s" % (int(float(x["value"][1])), list(x["metric"].values())))
except Exception as e:
    print("   erro na consulta (o Loki pode limitar a janela):", e)'
  done
else echo "contêiner do Loki não encontrado"; fi

sec "4. SSH: logins aceitos e tentativas falhas em $DIAS dias"
J="journalctl --no-pager -q --since \"$DESDE\""
eval $J -t sshd -t sshd-session 2>/dev/null > /tmp/.ssh_$$ || true
[ -s /tmp/.ssh_$$ ] || { grep -hE "sshd" /var/log/auth.log* 2>/dev/null > /tmp/.ssh_$$; }
echo "-- logins ACEITOS (usuário, método, IP):"
grep -E "Accepted " /tmp/.ssh_$$ | sed -E 's/.*Accepted ([a-z-]+) for ([^ ]+) from ([^ ]+).*/\2 \1 \3/' | sort | uniq -c | sort -rn | head -30
echo "-- falhas: $(grep -cE 'Failed password|Invalid user|authentication failure' /tmp/.ssh_$$) no total; 15 IPs que mais tentaram:"
grep -E "Failed password|Invalid user" /tmp/.ssh_$$ | grep -oE 'from [0-9a-f.:]+' | sort | uniq -c | sort -rn | head -15
echo "-- logins aceitos de root: $(grep -cE 'Accepted .* for root ' /tmp/.ssh_$$)"
rm -f /tmp/.ssh_$$
echo "-- últimos logins (last):"; last -a -n 20 2>/dev/null | head -22
echo "-- config sshd: $(sshd -T 2>/dev/null | grep -E '^(permitrootlogin|passwordauthentication|pubkeyauthentication|port) ' | tr '\n' ' ')"

sec "5. sudo e mudanças de conta em $DIAS dias"
eval $J -t sudo 2>/dev/null | grep -E "COMMAND=" | sed -E 's/.*sudo\[[0-9]+\]: *([^ ]+) : .*COMMAND=(.{0,90}).*/\1 | \2/' | sort | uniq -c | sort -rn | head -25
eval $J 2>/dev/null | grep -E "useradd|usermod|userdel|groupadd|passwd\[|new user|new group" | tail -20
echo "-- contas com shell e contas com UID 0:"
awk -F: '$7 !~ /(nologin|false|sync|halt|shutdown)$/ {print "  shell:", $1, $3, $7} $3==0 {print "  UID0:", $1}' /etc/passwd
echo "-- arquivos sensíveis alterados em $DIAS dias:"
find /etc/passwd /etc/shadow /etc/group /etc/sudoers /etc/sudoers.d /etc/ssh /root/.ssh /home/*/.ssh /etc/cron* /var/spool/cron \
     /etc/systemd/system /etc/ld.so.preload -newermt "-$DIAS days" -printf '  %TY-%Tm-%Td %TH:%TM  %u  %p\n' 2>/dev/null | sort | tail -40
[ -e /etc/ld.so.preload ] && echo "  ATENÇÃO: /etc/ld.so.preload existe: $(cat /etc/ld.so.preload)"
echo "-- chaves autorizadas (quantidade e comentário, sem a chave):"
for f in /root/.ssh/authorized_keys /home/*/.ssh/authorized_keys; do [ -f "$f" ] && awk -v f="$f" '!/^#/ && NF {print "  " f ": " $1 " ... " $NF}' "$f"; done

sec "6. Portas abertas para fora (exceto loopback)"
ss -tulpnH 2>/dev/null | awk '$5 !~ /^(127\.|\[::1\])/ {print "  " $1, $5, $7}' | sort -u | head -60

sec "7. Agendamentos"
for u in $(cut -d: -f1 /etc/passwd); do crontab -l -u "$u" 2>/dev/null | grep -vE '^\s*(#|$)' | sed "s/^/  $u: /"; done
ls -la /etc/cron.d 2>/dev/null | tail -n +4
systemctl list-timers --all --no-pager 2>/dev/null | head -25

sec "8. Docker: contêineres criados em $DIAS dias, privilegiados e com a raiz do host montada"
docker ps -a --format '{{.CreatedAt}}|{{.Names}}|{{.Image}}|{{.Status}}' | while IFS='|' read -r cr n i s; do
  t=$(date -d "${cr% +*}" +%s 2>/dev/null || echo 0); [ "$t" -ge "$INI" ] && echo "  novo: $cr | $n | $i | $s"; done | head -40
for id in $(docker ps -q); do
  docker inspect -f '{{.Name}} priv={{.HostConfig.Privileged}} pid={{.HostConfig.PidMode}} net={{.HostConfig.NetworkMode}} mounts={{range .Mounts}}{{.Source}}:{{.Destination}} {{end}}' "$id"
done | awk '/priv=true|pid=host| \/:\/| \/var\/run\/docker.sock/ {print "  " $0}' | cut -c1-260
echo "-- eventos docker (exec/criação) em $DIAS dias, por contêiner:"
timeout 20 docker events --since "$((DIAS*24))h" --until 0s --filter event=exec_create --filter event=create --format '{{.Action}} {{.Actor.Attributes.name}}' 2>/dev/null \
  | sed -E 's/exec_create: [^ ]+/exec_create/' | sort | uniq -c | sort -rn | head -25

sec "9. Processos e conexões"
echo "-- maiores consumidores de CPU:"; ps -eo pid,user,%cpu,%mem,etime,comm --sort=-%cpu | head -12
echo "-- nomes típicos de mineradores/backdoors:"
ps -eo pid,user,comm,args | grep -iE 'xmrig|kdevtmpfsi|kinsing|minerd|cryptonight|stratum|\.x86_64|/tmp/\.|/dev/shm/' | grep -v grep || echo "  nenhum"
echo "-- executáveis em /tmp, /var/tmp e /dev/shm:"
find /tmp /var/tmp /dev/shm -xdev -type f -perm -u+x -printf '  %TY-%Tm-%Td %u %s %p\n' 2>/dev/null | head -20
echo "-- conexões estabelecidas para fora, por processo e destino (top 25):"
ss -tnpH state established 2>/dev/null | awk '{print $4, $5}' | grep -vE '(^| )(127\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.|\[::1\]|\[::ffff:127)' \
  | awk '{split($1,a,":"); print a[1]}' | sort | uniq -c | sort -rn | head -25
echo "-- fail2ban / crowdsec:"
command -v fail2ban-client >/dev/null && fail2ban-client status 2>/dev/null || echo "  fail2ban não instalado"
docker ps --format '{{.Names}}' | grep -i crowdsec || echo "  crowdsec não encontrado"

echo; echo "=== FIM $(date -u +%FT%TZ) — relatório em $OUT"
