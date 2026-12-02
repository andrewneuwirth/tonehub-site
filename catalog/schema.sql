-- tonehub.app catalog, part 2: recordings (songs), album track lists, ISRCs and credits. Additive: needs part 1
-- (tonehub-app supabase/migrations/20261202000001_catalog_core.sql: catalog.artists, catalog.release_groups) and never
-- drops or recreates those tables. Suggested name: 20261202000002_catalog_recordings.sql.
-- Source: the MusicBrainz JSON release dump (CC0 core data only; tags/genres/ratings/annotations never read), built by
-- ~/Developer/tonehub-site/catalog (scripts/musicbrainz.mjs), loaded by catalog/load.sql.
-- Security as part 1: catalog is not exposed by PostgREST; RLS on, no policies; the site reads via SECURITY DEFINER functions.

create extension if not exists pg_trgm with schema extensions;   -- title search

-- The one release each group's tracks come from: Official first, then earliest date, then US/GB/XW/XE, then most tracks.
alter table catalog.release_groups add column if not exists release_mbid uuid;

-- One row per recording (song). release_group_mbid is its primary group: Album, then EP, then Single; earliest first.
create table catalog.recordings (
  mbid               uuid primary key,
  title              text not null,
  length_ms          integer,
  artist_credit      text not null,
  artist_mbid        uuid not null,     -- first credited catalog artist, else the release group's main artist
  release_group_mbid uuid not null references catalog.release_groups,
  release_mbid       uuid not null,
  disc               smallint not null,
  position           smallint not null
);
create index recordings_artist on catalog.recordings (artist_mbid);
create index recordings_release_group on catalog.recordings (release_group_mbid);
create index recordings_title_trgm on catalog.recordings using gin (lower(title) extensions.gin_trgm_ops);

-- Every kept release group a recording appears on (album page: tracks by disc, position).
create table catalog.recording_release_groups (
  release_group_mbid uuid not null references catalog.release_groups,
  disc               smallint not null,
  position           smallint not null,
  recording_mbid     uuid not null references catalog.recordings,
  release_mbid       uuid not null,
  primary key (release_group_mbid, disc, position)
);
create index recording_release_groups_recording on catalog.recording_release_groups (recording_mbid);

create table catalog.recording_isrcs (
  isrc           text not null check (isrc ~ '^[A-Z0-9]{12}$'),
  recording_mbid uuid not null references catalog.recordings,
  primary key (isrc, recording_mbid)
);
create index recording_isrcs_recording on catalog.recording_isrcs (recording_mbid);

-- Recording-level artist relationships as MusicBrainz types them (instrument, vocal, producer, engineer, mix, recording, ...).
-- attributes e.g. {"electric guitar","lead"}. Guitar parts: type = 'instrument' and attributes::text ilike '%guitar%'.
create table catalog.credits (
  recording_mbid uuid not null references catalog.recordings,
  artist_mbid    uuid not null,         -- any MusicBrainz artist (session players are not in catalog.artists)
  artist_name    text not null,
  type           text not null,
  attributes     text[] not null default '{}'
);
create index credits_recording on catalog.credits (recording_mbid);
create index credits_artist on catalog.credits (artist_mbid);

-- The same relationships set on the chosen release as a whole (many albums credit their players only there).
create table catalog.release_credits (
  release_mbid uuid not null,
  artist_mbid  uuid not null,
  artist_name  text not null,
  type         text not null,
  attributes   text[] not null default '{}'
);
create index release_credits_release on catalog.release_credits (release_mbid);
create index release_credits_artist on catalog.release_credits (artist_mbid);

alter table catalog.recordings enable row level security;
alter table catalog.recording_release_groups enable row level security;
alter table catalog.recording_isrcs enable row level security;
alter table catalog.credits enable row level security;
alter table catalog.release_credits enable row level security;
