#!/bin/sh
# Load the part-2 catalog (recordings, ISRCs, track lists, credits) into a small Supabase disk without filling it:
# drop the part-2 keys and indexes, load each file in ~300k-row pieces (one transaction each, so the write log can
# recycle between them), pausing whenever the write log passes 2.5 GB, then build keys and indexes once at the end.
# Same end state as load.sql. Run from catalog/:  DB_URL=... ./load-chunked.sh
set -eu
: "${DB_URL:?set DB_URL}"
q() { psql "$DB_URL" -v ON_ERROR_STOP=1 -qAt -c "set statement_timeout = 0; set maintenance_work_mem = '256MB'; $1"; }
log() { echo "[$(date +%H:%M:%S)] $*"; }
wal_wait() {
  while :; do
    w=$(psql "$DB_URL" -qAt -c "select coalesce(sum(size),0) / 1048576 from pg_ls_waldir()" 2>/dev/null || echo 0)
    [ "${w%.*}" -lt 2500 ] && return
    log "write log at ${w} MB, waiting for it to recycle"; sleep 60
  done
}
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT

log "1/5 clear part-2 tables, drop their keys and indexes"
q "begin;
truncate catalog.credits, catalog.recording_isrcs, catalog.recording_release_groups, catalog.recordings, catalog.release_credits;
alter table catalog.credits drop constraint if exists credits_recording_mbid_fkey;
alter table catalog.recording_isrcs drop constraint if exists recording_isrcs_recording_mbid_fkey;
alter table catalog.recording_isrcs drop constraint if exists recording_isrcs_pkey;
alter table catalog.recording_release_groups drop constraint if exists recording_release_groups_recording_mbid_fkey;
alter table catalog.recording_release_groups drop constraint if exists recording_release_groups_release_group_mbid_fkey;
alter table catalog.recording_release_groups drop constraint if exists recording_release_groups_pkey;
alter table catalog.recordings drop constraint if exists recordings_release_group_mbid_fkey;
alter table catalog.recordings drop constraint if exists recordings_pkey;
drop index if exists catalog.recordings_artist, catalog.recordings_release_group, catalog.recordings_title_trgm,
  catalog.recording_release_groups_recording, catalog.recording_isrcs_recording, catalog.credits_recording,
  catalog.credits_artist, catalog.release_credits_release, catalog.release_credits_artist;
commit;"

log "2/5 chosen release per release group"
psql "$DB_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
set statement_timeout = 0;
begin;
create temp table rg_stage (mbid uuid, title text, type text, first_release text, artist_credit text, artist_mbid uuid, release_mbid uuid) on commit drop;
\copy rg_stage from 'data/out/release_groups.tsv'
update catalog.release_groups g set release_mbid = s.release_mbid from rg_stage s where g.mbid = s.mbid and g.release_mbid is distinct from s.release_mbid;
commit;
SQL

log "3/5 recordings + ISRCs"
split -l 300000 data/out/tracks.tsv "$TMP/tracks."
for f in "$TMP"/tracks.*; do
  wal_wait
  psql "$DB_URL" -v ON_ERROR_STOP=1 -q <<SQL
set statement_timeout = 0;
begin;
create temp table tracks_stage (mbid uuid, title text, length_ms integer, isrcs text, rg uuid, rel uuid, disc smallint, position smallint,
  artist_credit text, artist_mbid uuid) on commit drop;
\copy tracks_stage from '$f'
insert into catalog.recordings (mbid, title, length_ms, artist_credit, artist_mbid, release_group_mbid, release_mbid, disc, position)
  select mbid, title, length_ms, artist_credit, artist_mbid, rg, rel, disc, position from tracks_stage;
insert into catalog.recording_isrcs (isrc, recording_mbid)
  select distinct i, mbid from tracks_stage, unnest(string_to_array(isrcs, ',')) i where i ~ '^[A-Z0-9]{12}\$';
commit;
SQL
  log "  $(basename "$f") done"
done

log "4/5 track lists and credits"
for spec in "recording_release_groups:recording_mbid, release_group_mbid, release_mbid, disc, position" \
            "credits:recording_mbid, artist_mbid, artist_name, type, attributes" \
            "release_credits:release_mbid, artist_mbid, artist_name, type, attributes"; do
  t=${spec%%:*}; cols=${spec#*:}
  split -l 500000 "data/out/$t.tsv" "$TMP/$t."
  for f in "$TMP/$t".*; do
    wal_wait
    psql "$DB_URL" -v ON_ERROR_STOP=1 -q -c "\\copy catalog.$t ($cols) from '$f'"
    log "  $t $(basename "$f") done"
  done
done

log "5/5 keys and indexes (one at a time)"
for s in \
  "alter table catalog.recordings add primary key (mbid)" \
  "alter table catalog.recordings add foreign key (release_group_mbid) references catalog.release_groups" \
  "alter table catalog.recording_release_groups add primary key (release_group_mbid, disc, position)" \
  "alter table catalog.recording_release_groups add foreign key (release_group_mbid) references catalog.release_groups" \
  "alter table catalog.recording_release_groups add foreign key (recording_mbid) references catalog.recordings" \
  "alter table catalog.recording_isrcs add primary key (isrc, recording_mbid)" \
  "alter table catalog.recording_isrcs add foreign key (recording_mbid) references catalog.recordings" \
  "alter table catalog.credits add foreign key (recording_mbid) references catalog.recordings" \
  "create index recordings_artist on catalog.recordings (artist_mbid)" \
  "create index recordings_release_group on catalog.recordings (release_group_mbid)" \
  "create index recording_release_groups_recording on catalog.recording_release_groups (recording_mbid)" \
  "create index recording_isrcs_recording on catalog.recording_isrcs (recording_mbid)" \
  "create index credits_recording on catalog.credits (recording_mbid)" \
  "create index credits_artist on catalog.credits (artist_mbid)" \
  "create index release_credits_release on catalog.release_credits (release_mbid)" \
  "create index release_credits_artist on catalog.release_credits (artist_mbid)" \
  "create index recordings_title_trgm on catalog.recordings using gin (lower(title) extensions.gin_trgm_ops)"; do
  wal_wait; q "$s"; log "  $s"
done
q "analyze catalog.release_groups, catalog.recordings, catalog.recording_release_groups, catalog.recording_isrcs, catalog.credits, catalog.release_credits"
log "done: $(q "select (select count(*) from catalog.recordings) || ' recordings, ' || (select count(*) from catalog.recording_isrcs) || ' ISRCs, ' || (select count(*) from catalog.recording_release_groups) || ' track-list rows, ' || (select count(*) from catalog.credits) || ' credits, db ' || pg_size_pretty(pg_database_size('postgres'))")"
