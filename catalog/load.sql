-- Load data/out/*.tsv into the part-2 catalog tables (schema.sql). Run from catalog/ after part 1 is loaded:
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f load.sql
-- Never touches catalog.artists rows; on catalog.release_groups it only sets release_mbid, official and secondary_types. Every recording's
-- release group must already be in catalog.release_groups (the foreign keys check it).
-- One transaction: all or nothing. Replaces every part-2 row (TRUNCATE), so a rerun with the same files gives the same tables.
\set ON_ERROR_STOP 1
set statement_timeout = 0;
set maintenance_work_mem = '256MB';  -- Guitars has ~1 GB RAM; 1GB here could starve it
begin;
truncate catalog.credits, catalog.recording_isrcs, catalog.recording_release_groups, catalog.recordings, catalog.release_credits;

create temp table rg_stage (mbid uuid, title text, type text, first_release text, artist_credit text, artist_mbid uuid, release_mbid uuid,
  official boolean, secondary_types text[]) on commit drop;
\copy rg_stage from 'data/out/release_groups.tsv'
update catalog.release_groups g set release_mbid = s.release_mbid, official = s.official, secondary_types = s.secondary_types from rg_stage s
  where g.mbid = s.mbid and (g.release_mbid, g.official, g.secondary_types) is distinct from (s.release_mbid, s.official, s.secondary_types);

create temp table tracks_stage (mbid uuid, title text, length_ms integer, isrcs text, rg uuid, rel uuid, disc smallint, position smallint,
  artist_credit text, artist_mbid uuid) on commit drop;
\copy tracks_stage from 'data/out/tracks.tsv'
insert into catalog.recordings (mbid, title, length_ms, artist_credit, artist_mbid, release_group_mbid, release_mbid, disc, position)
  select mbid, title, length_ms, artist_credit, artist_mbid, rg, rel, disc, position from tracks_stage;
insert into catalog.recording_isrcs (isrc, recording_mbid)
  select distinct i, mbid from tracks_stage, unnest(string_to_array(isrcs, ',')) i where i ~ '^[A-Z0-9]{12}$';

\copy catalog.recording_release_groups (recording_mbid, release_group_mbid, release_mbid, disc, position) from 'data/out/recording_release_groups.tsv'
\copy catalog.credits (recording_mbid, artist_mbid, artist_name, type, attributes) from 'data/out/credits.tsv'
\copy catalog.release_credits (release_mbid, artist_mbid, artist_name, type, attributes) from 'data/out/release_credits.tsv'
commit;
analyze catalog.release_groups, catalog.recordings, catalog.recording_release_groups, catalog.recording_isrcs, catalog.credits, catalog.release_credits;
