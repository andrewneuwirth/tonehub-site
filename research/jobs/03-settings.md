# Job 3: Documented amp settings

Read `../README.md` first. Then do this job.

**Goal:** songs where a primary source (the player, their tech, the producer, a manufacturer's artist page, a rig
rundown) states the actual knob settings. These are ground truth for calibrating ToneHub's tone matcher, so only
real numbers count.

**Inputs:** the same song list as Jobs 1–2. Also look for sources that list settings for many songs at once (artist
signature-amp manuals, preset banks made with the artist, rig rundown videos with on-screen settings described in
the page text).

**Output:** `../out/settings/batch-NNN.jsonl`. One line per song part with settings:

```json
{"apple_id": "...", "artist": "...", "title": "...", "part": "Main riff", "found": true,
 "amp": "Marshall JCM800 2203",
 "knobs": {"Presence": 6, "Bass": 4, "Middle": 7, "Treble": 6, "Master": 5, "Preamp": 8},
 "scale": "0-10",
 "pedals": [{"name": "Ibanez TS808", "knobs": {"Drive": 2, "Tone": 6, "Level": 8}}],
 "source": {"url": "https://...", "quote": "exact words that give these numbers"}}
```

- Knob names exactly as on the amp. Clock positions ("2 o'clock") are fine: write them as text, e.g. `"2 o'clock"`.
- Only settings stated by a source. Settings someone "recommends to get close" are allowed only if the source is
  the artist or their tech; mark them `"kind": "recommended"`, otherwise `"kind": "used"`.
- Skip songs with nothing documented (no `found: false` lines needed for this job).
