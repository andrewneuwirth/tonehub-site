# Rigs research checkpoint

Work remains in progress. Source and search provenance is under `provenance/`; immutable `batch-*.jsonl` files are never rewritten. `coverage.json` enumerates every remaining core input, selected expansion song, unselected artist, and partial-list deficit.

- Core: all119 inputs have actual per-input search attempts. 25 distinct songs have saved batch results; 94 core songs await batch disposition. Search attempts alone do not establish evidence or completed review.
- Batches: 26 rows; checker kept23, dropped3. Drops are inspected; found:false rows are rejected by the stock checker because they contain no sourced claims. They record unsuccessful selection after an actual search, not proof that no source exists.
- Shared canonical expansion: 1484/3000 slots, 148 complete artist lists plus Kurt Cobain four. All300 artist catalog searches exist, but only selected song lists count as scope definition.
- Selected expansion songs still awaiting this job's batch result: 1472 slots (core overlaps reused by ID). Per-song expansion searches remain pending unless separately logged.
- Network: Apple catalog fallback had46 HTTP429 failures among92 attempts. These are pending, not negative findings; all responses and identities are in tunings/provenance/itunes-catalog-search-001.json. No rate-limit error markers were found in the saved initial web-search logs.
- No site/app code, input files, or checker code edited. Owned-folder research helpers include small assert-based checks.

## Scope of current rig evidence

Batch001 covers input positions1–25, with26 part rows:23 kept and3 dropped, zero failed quotes. Original-recording evidence is part-scoped; unspecified fields remain null. Sunshine of Your Love carries the source's explicit apparently qualification. No reconstructed knob settings, unqualified generic artist gear lists, later live rigs, or uncertain exact models are asserted. Core positions26–119 have search logs but await source review and batch disposition.
