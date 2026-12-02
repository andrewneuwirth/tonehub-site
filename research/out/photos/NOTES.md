# Job 5 — active research, incomplete

Counts from `audit.py` (rerun only after the checker finishes):

```json
{
  "input_artists": 1113,
  "immutable_batches": 7,
  "raw_rows": 605,
  "unique_published_artists": 586,
  "checker_kept_rows": 605,
  "effective_eligible_artists": 584,
  "superseded_rows": 19,
  "coverage_status": {
    "eligible_reviewed_and_checker_accepted": 584,
    "candidate_identity_or_visual_review_pending": 296,
    "published_but_held_or_checker_pending": 2,
    "reviewed_ready_unpublished": 231
  }
}
```

All 1,113 input artists have an individual Wikidata/Commons source attempt recorded in `attempt-manifest.json`; 231 received an additional Commons search in `second-pass-searches.json`. This is attempt coverage, not 1,113 usable photographs. No inaccessible lookup has been labeled not found. No found:false rows have been published.

The checker confirms existence and licence, but does not check identity or image quality. `effective-eligible.json` applies newest batch by MBID and requires both manual identity/image review and checker acceptance. Raw `research/verified/photos.jsonl` is NOT ingestion ready: it contains superseded and held older rows. `corrections.json` documents replacements. All batches are immutable.

`manual-holds.json` records incorrect media, isolated band members, composites, or distant/obscured performers. A hold is not evidence that Commons lacks a suitable replacement. `eligible-evidence.json` preserves Commons descriptions, categories, URLs and exact short description snippets where the description has at least four words. Short descriptions have no invented expanded quotation.

Thumbnail CDN HTTP 429 responses were access failures. Sequential requests with a two-second interval are recovering them; `thumbnail-manifest.json`, `thumbnail-retry.log` record their state. Commons API searches remain available. No external photo host is used.

## Resume

1. Finish `retry_thumbnails.py`, then regenerate contact sheets for downloaded files and inspect each image. Do not approve blank cells.
2. Continue metadata/image review using `screened-candidates.json` stable indices and `second-pass-searches.json` for exceptions. Store manual alternatives in `manual-selections.json`; published corrections also go in `corrections.json`.
3. Append using `python3 research/out/photos/publish.py 100`; it runs the repository checker. Inspect its log and rejections before the next batch. Never run two photo checkers concurrently.
4. Run `python3 research/out/photos/audit.py` after checker completion. Remaining artists and exact states are in `coverage-manifest.json`.

No app/site changes or ingestion were performed by this worker. Source identity uses the input Wikidata item, MusicBrainz identity where available, and Commons description/categories; source dates may be null where uncertain.
