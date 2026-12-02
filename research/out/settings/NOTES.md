# Documented amp settings — progress notes

Updated: 2026-12-02. This job is **in progress**, not complete.

## Scope and coverage

- All **119 supplied songs** received an explicit artist/title search for recording-specific amplifier settings.
- The first **130 expansion song slots** are covered: ten each for artist inputs 1–13. **115** required new searches; **15** reuse exact matches from the core list. That is **234 distinct song searches** in total.
- The remaining **287 artist lists** are pending settings coverage. Their song selection and identity resolution are coordinated with Jobs 1–2 and 6; the presence of an artist placeholder does not count as ten songs researched.
- `search-log.json` records the 119 input searches. `expansion-search-001.json` through `expansion-search-003.json` record the expansion searches and core-reuse references. Their candidate URLs are search discovery, not claims that every page was read.
- `source-screening.json` and `expansion-screening-001.json` through `expansion-screening-003.json` record **39 detailed candidate-page reviews** and exclusion reasons.
- All **130** expansion slots were reconciled against the current canonical manifest by stable author key, artist and title; there were **zero mismatches or search errors**. The earlier provisional selections in search log 002 now match canonical selections.
- Hendrix's Room Full of Mirrors and In from the Storm and Nirvana's Breed follow the explicit studio replacements in the shared manifest. The excluded live alternatives were not searched as substitutes for those recordings.

## Output and checker

- Accepted settings rows written: **0**.
- Immutable settings batches: **0**. No empty or fabricated batches were added.
- Latest command: `node research/verify.mjs settings`.
- Result: **0 rows, 0 kept, 0 dropped**. With no submitted claims, this does not establish completion of the research.
- No `found: false` rows are required by Job 3; unsuccessful searches are retained in the sidecar logs instead.
- Most common research exclusion: gear is identified, but the source does not state numerical song-specific amp controls. Other exclusions include third-party tone recipes, general touring settings, bass or guitar controls instead of amp controls, and a different recording.

## Evidence boundaries

- Numeric recipes by magazine writers and tone-setting websites were not treated as artist/tech recommendations.
- General artist or live-rig settings were not assigned to an original studio recording without song-specific support.
- A producer's tentative recollection was not converted into a definite setting.
- Flemming Rasmussen's original Metallica session notes exist as images on his site. The current checker only searches page text; numbers were not invented as text quotes or transferred from Battery to Master of Puppets.
- Corgan's Gish settings and microphone-placement procedure were not assigned to Siamese Dream tracks.
- Lemmy's bass controls and Clapton's guitar controls were not relabeled as guitar-amplifier controls.
- Repeated model numbers, amplifier wattage, track timings, and dates do not count as knob settings.

## Resume

1. Read immutable settings batches, if any, before adding data.
2. Continue with selected first-ten songs in the canonical manifest that are absent from the settings search logs.
3. Follow up promising signature manuals or artist-created preset banks only when visible source text supplies actual numbers and identifies the song or recommendation.
4. Add only qualifying rows to the next unused `batch-NNN.jsonl`; run the supplied checker after each batch and inspect rejected reasons.
5. Update these coverage counts when further artist selections have actually been searched. Do not mark the entire 300-artist expansion complete from a broad artist query or a pending placeholder.

Only research output files were authored for this job; the checker generated its own verified/rejected files. No application implementation changes were made.

