# Job 2: The original rig behind each song

Read `../README.md` first. Then do this job.

**Goal:** what was actually used on the recording, per guitar part: player, guitar, pickup, amp, cabinet, pedals
and effects, each fact with its own quoted source. This is the data behind "<Artist>'s guitar tone" pages.

**Inputs:** the same song list as Job 1 (list songs first, then each top artist's 10 best-known guitar songs). If
Job 1 has run, reuse its song list from `../out/tunings/` so the two match.

**Output:** `../out/rigs/batch-NNN.jsonl`, about 25 songs per batch. One line per song **part** (a song can have
several: "Main riff", "Solo", "Clean intro"):

```json
{"apple_id": "574050602", "artist": "AC/DC", "title": "Back in Black", "found": true,
 "part": "Main riff",
 "player": {"name": "Malcolm Young", "url": "https://...", "quote": "..."},
 "guitar": {"name": "Gretsch Jet Firebird", "url": "https://...", "quote": "..."},
 "pickup": {"position": "bridge", "type": "humbucker", "url": "https://...", "quote": "..."},
 "amp": {"name": "Marshall Super Lead 100", "url": "https://...", "quote": "..."},
 "cab": null,
 "effects": [{"name": "...", "kind": "overdrive|fuzz|distortion|boost|delay|reverb|chorus|phaser|flanger|wah|compressor|other", "url": "https://...", "quote": "..."}],
 "studio": {"name": "Compass Point Studios", "url": "https://...", "quote": "..."},
 "notes": "optional"}
```

- Every object with a name must have its own `url` + `quote`. A field you can't source is `null` (or `[]`) — never
  guess "probably a Marshall".
- Studio recordings only, unless you mark `"part": "Live (<year>)"`.
- Prefer era-specific sources (an interview about that album) over general "X's gear" lists.
- Nothing found for a song: `{"artist": "...", "title": "...", "found": false}`.

**Key for resume:** `apple_id` (or `artist|title`) + `part`.
