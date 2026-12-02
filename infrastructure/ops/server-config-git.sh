#!/usr/bin/env bash
# Versiona (git local) os arquivos de operacao que so existem no servidor. Segredos (*.env) ficam de fora.
# O repositorio fica em /etc/hermes-observability/.server-config, que entra no backup diario do Restic.
set -uo pipefail
R=/etc/hermes-observability/.server-config
mkdir -p $R; chmod 700 $R
[[ -d $R/.git ]] || { git -C $R init -q; git -C $R config user.name "eveo-server"; git -C $R config user.email "eveo-server@localhost"; }
cp_tree(){ [[ -e "$1" ]] && rsync -a --delete --exclude '*.env' --exclude '.server-config' --exclude '*.bak*' --exclude '*.orig' "$1" "$R/$2/"; }
mkdir -p $R/bin $R/systemd $R/cron
for f in /usr/local/bin/hermes-* /usr/local/bin/backup-* /usr/local/bin/aios-sandbox-netguard.sh /usr/local/bin/restore-test-pg.sh /usr/local/bin/server-config-git.sh; do
  [[ -f "$f" && "$f" != *.bak* && "$f" != *.orig ]] && cp -a "$f" $R/bin/; done
for f in /etc/systemd/system/{hermes-,backup-,aios-,pqc-,apagar-,ars-factory-restic,insight-commercial-backup,contdigital-backup,restore-test-,server-config-git}*; do [[ -f "$f" ]] && cp -a "$f" $R/systemd/; done
cp -a /etc/cron.d/restic-pqc $R/cron/ 2>/dev/null
cp_tree /etc/hermes-observability/ hermes-observability
cp_tree /data/coolify/local-overrides/ coolify-local-overrides
git -C $R add -A
git -C $R diff --cached --quiet && echo "sem mudancas" || git -C $R commit -qm "snapshot $(date -u +%FT%TZ)" && git -C $R log --oneline -1
