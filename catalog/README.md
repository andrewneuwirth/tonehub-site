# catalog

Guitar-song catalog for tonehub.app: every studio song by an artist that Wikidata files under rock, metal, blues or
punk (or a subgenre of one), with its album, ISRCs and recording credits. The scripts are plain Node ESM and use only
built-ins. `musicbrainz.mjs` also needs `curl`, `xz`, `tar`, `shasum` and `sort` on PATH. Everything lands in `data/`,
which is gitignored.

## Run (from `catalog/`)

```sh
node scripts/wikidata.mjs                    # ~37 min  -> data/wikidata/artists.tsv
node scripts/musicbrainz.mjs release-group   # ~2 min   -> data/work/release_groups.tsv (1 GB dump streamed)
node scripts/musicbrainz.mjs release         # ~2 h 5 min, runs finish at the end (22 GB dump streamed) -> data/out/*.tsv
node scripts/musicbrainz.mjs finish          # ~40 s, rebuilds data/out from data/work without the dump
node scripts/wikidata.mjs --self-test && node scripts/musicbrainz.mjs --self-test
```

The dump is `LATEST` unless you pass a dump dir (e.g. `release 20261128-001001`). Each step checks the archive's
SHA-256 against the dump's `SHA256SUMS` and exits 1 on a mismatch. Each step aborts if free disk drops under 10 GB.
Raw dumps and full release JSON never touch disk.

Database: `schema.sql` is **part 2** of the catalog. It adds tables and depends on part 1 (tonehub-app
`supabase/migrations/20261202000001_catalog_core.sql`: `catalog.artists`, `catalog.release_groups`). It never drops
those two tables; it only adds `release_groups.release_mbid`. Ship it as a migration
(suggested `20261202000002_catalog_recordings.sql`), then from `catalog/`:

```sh
psql "$DB_URL" -v ON_ERROR_STOP=1 -f load.sql   # ~2 min on a laptop Postgres 17; one transaction, truncate + reload
```

Part 1 must be loaded from `data/wikidata/artists.tsv` and `data/work/release_groups.tsv` first, because recordings
reference release groups through a foreign key.

## How rows are picked

1. **Artists** (Wikidata, CC0). Genres are every genre under the `ROOTS` in `wikidata.mjs` through subclass-of
   (P279*): rock, heavy metal, blues and punk rock, plus 35 named subgenres (alternative rock, grunge, indie, hard
   rock, country rock, emo, post-hardcore, metal styles and more). Wikidata's subclass graph is patchy (heavy metal's
   closure has only 32 genres), so the subgenres are listed by hand; labels were verified on 2026-12-02. The script
   takes every item with a MusicBrainz artist id (P434) and a genre (P136), 135k items in 100 slices by QID suffix,
   one request every 2 s with Retry-After honoured. It keeps a human (Q5) or a member of a musical-ensemble class
   (P279* Q2088357) that has an in-closure genre. `genres` holds the in-closure Wikidata labels only.
2. **Release groups** (MusicBrainz release-group dump). Kept when the primary type is Album, EP or Single, no
   secondary type is Compilation, Live, Remix, DJ-mix, Mixtape/Street, Demo, Interview, Audiobook or Spokenword, and
   one credited artist is a step-1 artist. The main artist is the first credited step-1 artist.
3. **One release per group** (release dump). Every release of a kept group goes into
   `data/work/candidates.ndjson.gz` in compact form, and the best key per group stays in memory. The key order is:
   status Official, then earliest date (release or any release event), then a US/GB/XW/XE event, then most tracks,
   then id. `finish` reads the candidate file again and writes only the chosen releases. Video recordings are
   dropped.
4. **Dedupe.** A recording on several kept groups (single plus album) gets one row in `tracks.tsv`. Its primary group
   is the Album, else the EP, else the Single, with the earliest first-release-date breaking ties. Every appearance
   is in `recording_release_groups.tsv`, which album pages use. Both dedupes run through `sort`, so memory stays
   flat.
5. **Credits.** Recording-level artist relationships go into `credits.tsv`: instrument, vocal, producer, engineer,
   mix, recording, remixer and the rest, with attributes such as `{guitar}` or `{"lead vocals"}`. The same
   relationships set on the chosen release as a whole go into `release_credits.tsv`. Writer and composer credits are
   missing: the release JSON embeds works without their relationships. They would need a third pass over
   `work.tar.xz` (670 MB).

## Outputs (dump 20261128-001001, run of 2026-12-02)

| File | Rows | Size |
|---|---|---|
| `data/wikidata/artists.tsv` (mbid, qid, label, genres `a\|b`) | 51,648 | 3.4 MB |
| `data/work/release_groups.tsv` (mbid, title, type, first-release-date, artist credit, main artist) | 414,435 (200,409 Album, 49,229 EP, 164,797 Single) | 51 MB |
| `data/out/artists.tsv` (heads >= 1 group, MusicBrainz name, genres as a PG array) | 41,650 | 3.3 MB |
| `data/out/release_groups.tsv` (+ chosen release mbid) | 414,266 | 66 MB |
| `data/out/tracks.tsv` (recording, title, length ms, ISRCs, rg, release, disc, position, artist credit, artist) | 2,821,486 recordings | 556 MB |
| `data/out/recording_release_groups.tsv` | 2,958,702 | 341 MB |
| `data/out/credits.tsv` | 2,926,439 (416,171 guitar incl. bass; 301,520 non-bass guitar) | 313 MB |
| `data/out/release_credits.tsv` | 135,265 (12,751 guitar) | 15 MB |
| ISRCs (distinct isrc/recording pairs) | 852,953 | in tracks.tsv |
| `data/work/candidates.ndjson.gz` (811,940 candidate releases) | | 540 MB |

Postgres (local PG 17, every index from part 1 and part 2): **about 1.9 GB**. recordings 666 MB,
recording_release_groups 505 MB, credits 384 MB, release_groups 158 MB, recording_isrcs 134 MB, release_credits
20 MB, artists 13 MB. A Supabase project needs a plan with more than 500 MB of database space.

The metadata files are `data/wikidata/meta.json`, `data/work/*.meta.json` and `data/out/meta.json`.

Known data quirks:
- 24,013 groups have no Official release. Their best release is Promotion (11,698), no status (8,785) or Bootleg
  (2,987), plus a few Withdrawn or Cancelled. Their ids are in `data/work/non_official_rgs.txt` (e.g. Metallica
  "Damaged Justice 1985").
- One group has the date `????-12-05`.

## Licence

- Wikidata: CC0.
- MusicBrainz core data: CC0. Rows are shaped field by field from named keys, so `tags`, `genres`, `rating(s)` and
  `annotation` (CC BY-NC-SA) are never read, filtered on or stored. The self-test asserts that none of them leak
  into a candidate row.
- Attribute both sources anyway.
