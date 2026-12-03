#!/bin/sh
# Publish new research results to tonehub.app: check them, rebuild the site data, upload new artist photos, then
# typecheck, test, build, deploy and commit. Stops at the first failure, so nothing half-checked goes live.
#   ./scripts/publish-research.sh
set -eu
cd "$(dirname "$0")/.."
log() { echo "[$(date +%H:%M:%S)] $*"; }

log "check research results"
(cd research && for j in estimates photos tunings; do node verify.mjs "$j" | tail -1; done)
log "rebuild site data"
node scripts/build-research.mjs | tail -3
node scripts/build-tone-lists.mjs | tail -10
log "upload new artist photos"
node catalog/images/images.mjs research 2>&1 | grep -viE "token|secret|key" | tail -2
log "typecheck and tests"
npx astro check 2>&1 | grep -E "^- [0-9]+ errors" | grep -q "^- 0 errors" || { log "astro check failed: not deploying"; exit 1; }
npx vitest run >/dev/null 2>&1 || { log "tests failed: not deploying"; exit 1; }
log "build and deploy"
npx astro build 2>&1 | tail -1
npx wrangler deploy 2>&1 | grep -E "tonehub.app|Version ID"
code=$(curl -s -o /dev/null -w "%{http_code}" "https://tonehub.app/?v=$(date +%s)")
[ "$code" = 200 ] || { log "tonehub.app answered $code after deploy: check it"; exit 1; }
log "commit"
git add research/verified research/rejected research/out src/data scripts/cache
if git diff --cached --quiet; then log "nothing new to commit"; else
  git commit -q -m "Research refresh: $(cd research && wc -l < verified/estimates.jsonl | tr -d ' ') estimates, $(wc -l < research/verified/photos.jsonl | tr -d ' ') photos

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  git push -q origin HEAD && git push -q origin HEAD:main
fi
log "published"
