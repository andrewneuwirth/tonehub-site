# Job 1: Song tunings

Read `../README.md` first (rules for sources, quotes, batches, resume, checking). Then do this job.

**Goal:** for each song, the tuning it was recorded in (and capo, if any), proven by a quoted source.

**Inputs, in this order:**
1. `../inputs/list-songs.jsonl`: 119 songs with `apple_id`, `title`, `artist`.
2. `../inputs/top-artists.jsonl`: 300 guitar artists, most famous first. For each, take their **10 best-known songs
   with prominent guitar** (singles and fan favourites; skip ballads with no guitar, live versions and remixes).

**Output:** `../out/tunings/batch-NNN.jsonl`, about 50 songs per batch. One line per song:

```json
{"apple_id": "574050602", "artist": "AC/DC", "title": "Back in Black",
 "found": true,
 "tuning": {"name": "Standard", "notes": "E A D G B E", "url": "https://...", "quote": "exact words from the page"},
 "capo": null,
 "half_step_down_on_record": false,
 "notes": "optional: e.g. 'live versions in Eb', or two sources disagree"}
```

- `apple_id`: copy it when the input has one; otherwise omit it (key = `artist` + `title`).
- `tuning.name`: one of "Standard", "Half step down (Eb)", "Whole step down (D)", "Drop D", "Drop C#", "Drop C",
  "Drop B", "Open G", "Open D", "Open E", "Open A", "DADGAD", "C standard", "B standard", or "Other" (then put the
  six notes, low to high, in `notes`).
- `capo`: `{"fret": 2, "url": "...", "quote": "..."}` or `null`.
- No source found: `{"artist": "...", "title": "...", "found": false}`.
- Songs where the recording was sped up or slowed down (e.g. a song in Eb because the tape was slowed) belong in
  `notes`, with their own source if you have one.

**Key for resume:** `apple_id` if present, else `artist|title` lowercased.
