# Instala hooks post-checkout e post-commit (bash/Git for Windows) para enviar telemetria Git ao Painel 360
$gitDir = (git rev-parse --git-dir 2>$null)
if (-not $gitDir) { Write-Error "Execute dentro de um repositorio Git."; exit 1 }

$hookScript = @'
#!/usr/bin/env bash
set +e
URL="${ARS_FACTORY_URL:-https://factory.arsdatascience.com}"
TOKEN="${ARS_API_TOKEN:-}"
[ -z "$TOKEN" ] && exit 0

REPO=$(git remote get-url origin 2>/dev/null | sed -E "s#.*github\.com[:/]([^/]+/[^/.]+)(\.git)?#\1#")
ACTOR=$(git config user.email 2>/dev/null || git config user.name 2>/dev/null || whoami)
BRANCH=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "main")
SHA=$(git rev-parse HEAD 2>/dev/null || echo "")
DIRTY=$(git status --porcelain 2>/dev/null | wc -l | tr -d " ")
COUNTS=$(git rev-list --left-right --count origin/main...HEAD 2>/dev/null || echo "0 0")
BEHIND=$(echo "$COUNTS" | awk "{print \$1}")
AHEAD=$(echo "$COUNTS" | awk "{print \$2}")

curl -fsS -m 3 -X POST "$URL/api/v1/ops/git-heartbeat" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  ${CF_ACCESS_CLIENT_ID:+-H "CF-Access-Client-Id: $CF_ACCESS_CLIENT_ID"} \
  ${CF_ACCESS_CLIENT_SECRET:+-H "CF-Access-Client-Secret: $CF_ACCESS_CLIENT_SECRET"} \
  -d "{\"repoFullName\":\"$REPO\",\"actorHandle\":\"$ACTOR\",\"branchName\":\"$BRANCH\",\"commitSha\":\"$SHA\",\"aheadBy\":${AHEAD:-0},\"behindBy\":${BEHIND:-0},\"dirtyFiles\":${DIRTY:-0}}" >/dev/null 2>&1 || true
'@ -replace "`r", ""

foreach ($h in @("post-checkout", "post-commit")) {
  $target = Join-Path $gitDir "hooks/$h"
  [System.IO.File]::WriteAllText($target, $hookScript)
}
Write-Host "Hooks post-checkout e post-commit instalados em $gitDir/hooks/"
