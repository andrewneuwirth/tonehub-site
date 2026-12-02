# Gear research checkpoint — incomplete

- Read README, Job 4, schema, examples and all 860 existing input identities. Work is confined to this output folder and checker-generated files.
- `batch-001.jsonl`: 16 new amps. All 16 passed the provided checker; 0 rejected (`verify-batch-001.log`). The checker only verifies URL loading, so this is supplemented by actual manual/PDF panel reading, verbatim 4–25-word quote assertions, product-photo checks, AJV 2020 schema validation and normalized existing-identity exclusion.
- `reviewed-draft.json`: 30 manual transcriptions total. Fourteen are **not published** because manufacturer product-photo/finish verification remains incomplete. `prepare_entries.py` and `validate-draft.cjs` reproduce and validate this draft. Do not treat every draft row as publication-ready.
- `candidate-manifest.json`: 706 amp/multi candidate or exclusion records across all 25 requested manufacturers. 307 existing exclusions; 16 published; 14 manual-read but appearance-pending; 129 manufacturer-text model-name matches needing controls/alias review; 240 model-source-needed hypotheses. These last 240 are explicitly unconfirmed research leads, not researched specifications. The inventory is not claimed exhaustive.
- `manufacturer-attempts.json` records all 25 manufacturers, URLs, status and failures. Some current catalog URLs redirect, return 403/429/404, or expose only navigation. `catalog-discovery-raw.json` retains the uncleaned original discovery; do not publish it (it includes category labels, accessories and aliases).
- `pedal-300-manifest.json`: exactly 300 editorial popular/classic candidates, comprising 229 existing pedals excluded and 71 new product-source attempts. **No new pedal specs have yet been published.** This is not a defensible global sales ranking of 300 pedals; a contemporary ranking source for that exact number was not found. Do not present this queue as one.

## Manual details that matter

- Blackstar Debut 100RH reverses the combo control order; the draft uses the actual head diagram.
- Friedman Runt 20 prints 0–11, outside the schema dial enum. It is recorded as `unknown` with an explicit note, rather than 0–10.
- Printed labels and group headings are separate: e.g. Blackstar LEVEL below VOLUME; Friedman Phil X uses P/B/M/T/V-I/V-II/G.
- AC4TV, AC4TV8 and AC4TVmini use the nearest permitted combo drawing, not a literal 12-inch speaker claim.
- Source PDFs, extracted text and panel renders live in `sources/`. Quote assertions normalize whitespace only. Product-image metadata is in `appearance-sources.json` and `appearance-checks.json`.
- `bogneramp.com` now contains third-party/affiliate content and was **not** accepted as a manufacturer source. The requested Bogner research remains unresolved.

## Resume

1. Read existing batches and skip published normalized brand/model identities (Fractal and Fractal Audio are aliases; brand casing differs for Boss/ENGL).
2. Finish the fourteen draft appearance checks; preserve batch 001 and append a new immutable batch only for completed rows.
3. Work manufacturer order in `manufacturer-attempts.json`, resolve model-source-needed leads and exclude aliases/accessories. Read manuals and actual panels; never infer knob order from paragraph order.
4. Research the 71 new pedal candidates, then expand/rank the candidate inventory if a genuine top-300 source is found. No unverified controls should enter batches.
5. Validate schema excluding the Job 4 `source_quote` extension, assert exact 4–25-word quotes against saved visible text, run `node research/verify.mjs gear` after every new batch, inspect rejections, update this checkpoint.

No app/site/checker/input changes; no commit or push performed.
