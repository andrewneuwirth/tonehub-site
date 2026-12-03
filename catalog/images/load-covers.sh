#!/bin/sh
# Load the cover mirror's results (out/covers-db.tsv: rgid, 1|0) into catalog.release_groups.has_cover (small chunked
# updates, light). Pages show covers straight from R2 either way; --rebuild also reruns catalog.build_songs so lists
# prefer releases with covers. That rebuild saturates the 1 GB database for ~17 min and Songs browsing times out
# meanwhile, so run it only when you accept that.
#   ./load-covers.sh [--rebuild]          now
#   ./load-covers.sh --wait [--rebuild]   after the running mirror (out/run.pid) exits
# Needs the Supabase CLI linked in ~/Developer/tonehub-app.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
APP="$HOME/Developer/tonehub-app"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
log() { echo "[$(date +%H:%M)] $*"; }
case " $* " in *" --rebuild "*) REBUILD=1 ;; *) REBUILD= ;; esac
if [ "${1:-}" = --wait ]; then
  pid=$(cat "$HERE/out/run.pid"); log "waiting for mirror (pid $pid)"
  while kill -0 "$pid" 2>/dev/null; do sleep 300; done
fi
log "loading cover flags"
awk -F'\t' -v T="$TMP" 'NF==2 && $1 ~ /^[0-9a-f-]{36}$/ {c=int(n/8000); f=T"/cov-"c".sql"; if(!(c in seen)){seen[c]=1; printf "update catalog.release_groups g set has_cover = v.c from (values " > f; first[c]=1} printf "%s(%s::uuid,%s)", (first[c]?"":","), "\x27"$1"\x27", ($2=="1"?"true":"false") >> f; first[c]=0; n++} END{for(c in seen){f=T"/cov-"c".sql"; print ") v(m,c) where g.mbid = v.m and g.has_cover is distinct from v.c;" >> f}}' "$HERE/out/covers-db.tsv"
cd "$APP"
for f in "$TMP"/cov-*.sql; do supabase db query --remote --yes -f "$f" 2>&1 | grep -i '"message"' || true; done
if [ -n "$REBUILD" ]; then
  log "rebuilding songs (server keeps going if the CLI times out)"
  echo "set statement_timeout = '30min'; select catalog.build_songs();" > "$TMP/rebuild.sql"
  supabase db query --remote --yes -f "$TMP/rebuild.sql" >/dev/null 2>&1 || true
fi
log "done"
