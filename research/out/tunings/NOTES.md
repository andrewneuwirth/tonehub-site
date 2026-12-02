# Tunings research checkpoint

Work remains in progress. Source and search provenance is under `provenance/`; immutable `batch-*.jsonl` files are never rewritten. `coverage.json` enumerates every remaining core input, selected expansion song, unselected artist, and partial-list deficit.

- Core: all119 inputs have actual per-input search attempts. 119 distinct songs have saved batch results; 0 core songs await batch disposition. Search attempts alone do not establish evidence or completed review.
- Batches: 119 rows; checker kept50, dropped69. Drops are inspected; found:false rows are rejected by the stock checker because they contain no sourced claims. They record unsuccessful selection after an actual search, not proof that no source exists.
- Shared canonical expansion: 1484/3000 slots, 148 complete artist lists plus Kurt Cobain four. All300 artist catalog searches exist, but only selected song lists count as scope definition.
- Selected expansion songs still awaiting this job's batch result: 1445 slots (core overlaps reused by ID). Per-song expansion searches remain pending unless separately logged.
- Network: Apple catalog fallback had46 HTTP429 failures among92 attempts. These are pending, not negative findings; all responses and identities are in tunings/provenance/itunes-catalog-search-001.json. No rate-limit error markers were found in the saved initial web-search logs.
- No site/app code, input files, or checker code edited. Owned-folder research helpers include small assert-based checks.

## Adjudication required before ingestion

The checker verifies quote presence, not original-recording scope. Apply `adjudication-*.json` in lexical order after loading immutable batches, matching by apple_id or lowercase artist|title. `adjudication-001.json` holds24 tutorial-only rows, leaving26 currently eligible of50 mechanically kept. It also scopes Hotel California capo to acoustic, preserves Free Bird and Dust in the Wind additional tunings, and supplies the Black Hole Sun recording-specific source replacement. The stock checker does not apply these sidecars. The replacement quote was checked against fetched visible text; batch quote verification remains separate.

The core119 were preserved exactly, including the live input. Expansion lists target studio recordings and record attribution/edition qualifications in the canonical manifest.
