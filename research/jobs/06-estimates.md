# Job 6: Estimated amp settings per part (riff, solo, clean)

Read `../README.md` first, but note: this job is **estimates**, not quoted facts, so the source/quote rule is replaced
by the scale and honesty rules below. These become the "Amp settings" card on every song page (Solo / Riff tabs),
translated by ToneHub onto any real amp (Boss Katana, Fender Mustang, a Marshall…), so the scale must be consistent
across thousands of songs.

**Inputs, in order:**
1. `../inputs/list-songs.jsonl` (119 songs).
2. `../inputs/top-artists.jsonl`: for each of the 300 artists, their **15 best-known songs with prominent guitar**.
   Then continue down the list with 10 songs each for any further artists you're given later.
3. Calibration: `../inputs/measured-anchors.json` — songs whose tone ToneHub **measured from the recording**
   (high confidence). Your numbers for these songs' main part should land within about ±1.5 of `measured` for gain
   and treble. Use them to stay on scale; don't copy them blindly to other songs. (Measured mids read low on full
   mixes; trust your judgment on mid.)

**The scale (ToneHub reference amp, all 0–10, 5 = noon):**
- **gain** (amount of overdrive at the amp): 0–1 glassy clean (Here Comes the Sun, Tears in Heaven), 2–3 clean
  with body / edge of breakup when hit hard (Hotel California clean, SRV-style clean), 4–5 crunch (Back in Black,
  most classic rock rhythm), 6–7 hard rock (Sweet Child solo, Smells Like Teen Spirit chorus, Purple Haze),
  8–9 high gain / metal (Master of Puppets, Raining Blood), 10 extreme. Include drive pedals in this number: a
  Tube Screamer into a crunch amp reads as the combined result.
- **bass / mid / treble / presence**: EQ as heard on the record. 5 = neutral. Scooped metal = mid 1–3;
  mid-forward blues/classic rock lead = mid 6–8; dark jazz neck tone = treble 3; bright Tele/Strat = treble 7–8.
- **cab_tone** (darker 0 ↔ brighter 10) and **cab_res** (tight 0 ↔ boomy 10): default 5 unless obvious.
- **reverb**, **delay**, **chorus**, **wah** (amount, 0 = off): as heard on that part. `delay_ms` if a clear
  rhythmic delay (e.g. dotted eighths).
- **pickup**: "bridge", "middle", "neck", "bridge+middle", "neck+middle", "both" (two-pickup guitars), plus
  `guitar_type`: "humbucker", "single_coil", "p90", "acoustic", or null if you don't know.

**Output:** `../out/estimates/batch-NNN.jsonl`, about 50 songs per batch. One line per song **part**:

```json
{"apple_id": "1377826892", "artist": "Guns N' Roses", "title": "Sweet Child O' Mine",
 "part": "Solo", "start": "3:15",
 "knobs": {"gain": 7, "bass": 5.5, "mid": 7, "treble": 6.5, "presence": 6, "cab_tone": 5, "cab_res": 5},
 "effects": {"reverb": 3, "delay": 4, "delay_ms": null, "chorus": 0, "wah": 6},
 "pickup": "neck", "guitar_type": "humbucker",
 "confidence": "high", "basis": "Slash's neck-pickup lead with wah; well-documented Marshall crunch pushed by the guitar"}
```

- Parts, in this vocabulary only: "Riff" (main riff/rhythm), "Solo", "Clean" (clean intro/verse), "Chorus" (only
  if its tone differs from the riff), "Outro solo". Most songs: "Riff" + "Solo"; give "Clean" when the song has a
  distinct clean section. A song with no solo just has "Riff".
- `start`: approximate time the part starts on the album version ("m:ss"), or null.
- `confidence`: "high" (famous, distinctive, well-known tone), "medium", "low" (you're unsure, obscure song).
- `basis`: one short factual sentence on what the estimate rests on (known gear, clear audible character). No
  marketing, no filler. Keep it under 25 words.
- Step 0.5 resolution. Don't output every knob at 5 — that's a non-answer; only leave a knob at 5 if it truly is
  neutral.
- Don't know the song well enough to estimate: `{"artist": "...", "title": "...", "found": false}`.

**Check:** `node ../verify.mjs estimates` validates the format and ranges, and compares each song's main part
against ToneHub's measured tone where one exists, listing big disagreements in `../rejected/estimates.jsonl` (they're
flagged for review, not deleted).

**Key for resume:** `apple_id` (or `artist|title`) + `part`.
