# ToneHub research jobs

You are collecting facts for tonehub.app, a free guitar site: song tunings, the original guitar rigs behind songs,
documented amp settings, guitar gear specs, and photos of artists. Everything you write must be **checkable**:
every fact comes with the URL of a public page and a **verbatim quote** from that page that states it. A checker
script fetches each page and drops any fact whose quote is not on it, so a made-up or paraphrased source is wasted
work.

## How to run

- **"Complete the full instructions"** = do every job below. Start with **Job 6** (the site needs it most), then 1–5 in order. Each job file is self-contained.
- **One job** = read that job's file and complete it.
- Work in batches. After each batch, save it and run the checker (below), then continue. Stop when the job's input
  list is finished or when you run out of time; the next run resumes where you stopped.

| # | Job | File | Writes to |
|---|---|---|---|
| 1 | Song tunings | `jobs/01-tunings.md` | `out/tunings/` |
| 2 | Original rigs per song | `jobs/02-rigs.md` | `out/rigs/` |
| 3 | Documented amp settings | `jobs/03-settings.md` | `out/settings/` |
| 4 | Gear specs (amps, pedals, multi-FX) | `jobs/04-gear.md` | `out/gear/` |
| 5 | Artist photos (Wikimedia Commons) | `jobs/05-photos.md` | `out/photos/` |
| 6 | Estimated amp settings per part (riff, solo, clean) | `jobs/06-estimates.md` | `out/estimates/` |

All paths are relative to this folder, `research/` in the tonehub-site repo.

## Rules for every job

1. **Never invent.** If you can't find a public page that states a fact, leave that field out (or `null`). A short,
   true answer beats a full, guessed one. "Unknown" is a valid result.
2. **Quote exactly.** `quote` must be copied character for character from the page (4 to 40 words), from the visible
   text, not from your memory of it. Pick the sentence that actually states the fact.
3. **Good sources:** interviews, rig rundowns, manufacturer pages and manuals, Guitar World / Premier Guitar /
   Guitarist / MusicRadar / Ultimate Guitar news, official artist sites, Wikipedia (cite the article URL), Equipboard
   only when it links a source. **Not allowed:** your own memory, AI-generated sites, forum posts without a primary
   source, tab sites' unsourced "tuning" fields, YouTube without a timestamped quote you can copy from its
   description or transcript page.
4. **One JSON object per line** (JSONL) in the job's output folder, files named `batch-001.jsonl`, `batch-002.jsonl`
   and so on. Never edit a batch once written; add a new one. UTF-8, no comments, no trailing commas.
5. **Resume:** before starting, read every existing `out/<job>/*.jsonl` and skip inputs already done (match on the
   job's key). Inputs you tried and found nothing for still get a line with `"found": false`, so they aren't retried.
6. **Check your work:** after each batch run `node verify.mjs <job>` from this folder (Node 18+). It writes
   `verified/<job>.jsonl` and `rejected/<job>.jsonl`. Read the rejected reasons; if many are "quote not found on
   page", you're paraphrasing: fix the habit, don't re-submit the same claims.
7. **Only write inside `out/`.** Don't edit inputs, the checker, or anything outside `research/`.

## When you finish

Write `out/<job>/NOTES.md` with: inputs covered, rows written, the checker's kept/dropped counts, the most common
rejection reasons, and anything a person should look at (conflicting sources, ambiguous songs).
