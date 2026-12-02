# Job 5: Artist photos (Wikimedia Commons only)

Read `../README.md` first. Then do this job.

**Goal:** a freely licensed photo for each artist below, from **Wikimedia Commons only** — never from anywhere else
on the web (other photos are copyrighted and can't be used). The checker confirms the file exists on Commons and has
a free licence (CC0, public domain, CC BY, CC BY-SA); everything else is dropped.

**Input:** `../inputs/artists-missing-photos.jsonl`: 1,113 guitar artists with no photo yet, most famous first
(`mbid`, `name`, `wikidata`).

**How:** search Commons for the artist (their Wikidata item's Commons category is the best start:
`https://commons.wikimedia.org/wiki/Category:<Name>`; also search `https://commons.wikimedia.org/w/index.php?search=<name>`).
Pick a clear photo where the artist is identifiable:
- a person: face visible, ideally performing or a portrait; avoid group shots unless the artist is a band;
- a band: the band together on stage or posed; the logo alone doesn't count;
- prefer recent-ish, sharp, landscape or square photos.

**Output:** `../out/photos/batch-NNN.jsonl`, about 100 artists per batch. One line per artist:

```json
{"mbid": "aa82f6eb-ded9-4c0b-951d-2e638ca25c76", "name": "Nathan East", "found": true,
 "commons_file": "NathanEast2.jpg",
 "who_is_in_it": "Nathan East playing bass on stage", "year": 2014}
```

- `commons_file`: the file name exactly as on Commons, without the `File:` prefix.
- Not found on Commons: `{"mbid": "...", "name": "...", "found": false}`.
- Make sure it's the right person (same name, different musician is common): check the file's description or
  category says who it is.

**Key for resume:** `mbid`.
