# Job 6 working ledger — INCOMPLETE

Date: 2026-12-02. Work continues; this is not completion of Job 6.

## Coverage

- All 119 core songs processed first: 117 estimated, 2 explicitly unknown.
- Artist expansion: **677/4,500 slots processed**; **3,823 remain**.
- 42 artists have all fifteen slots processed, including honest unknown outcomes.
- Remaining: 1,241 selected songs awaiting tone review and 2,582 selections not yet made.
- 745 distinct processed song keys: 668 with estimates, 77 unknown.
- 1,154 immutable batch rows: 1,077 individual part estimates and 77 found:false rows. Batches 001–017.
- Every saved batch was immediately checked with `node research/verify.mjs estimates`; each resulting rejection list was inspected.
- Checker: **1,154 kept, 25 reported dropped**. All 25 are retained `flag:true` measurement-review copies. **Actual discarded: 0**.

## Resume and ownership

Only `research/out/estimates/` was intentionally authored. The checker generated its verified/rejected files. No app, input, checker or other job outputs were edited. Existing batches are immutable; SHA-256 hashes and authored-input equality were checked.

Read all JSONL batches before resuming. Next output is `batch-018.jsonl`. The serializer converts explicitly authored values only; it has no tonal presets. Refresh `song-inventory.json` after each batch. All 300 artists have an explicit ledger entry. Unreviewed selections remain pending; unknown rows refer to specific considered songs, not untouched artists.

Canonical first-ten comparison: 171 groups, zero literal artist/title conflicts. Catalog import does not imply tone review. `author_key` remains stable after any canonical reorder; `alignment_first10` follows current selection rank.

## Calibration and review limits

All 25 measurement flags have individual explanations in `measured-review.json`. These explanations are not audio-confirmed resolutions. Most compare a clean/acoustic part to a heavier full-mix excerpt, or vice versa. Remaining unresolved scale judgments include Money for Nothing's filtered treble, Highway to Hell's crunch, All Along the Watchtower's rhythm layer, La Grange's treble, Mr. Brightside's arpeggio gain, and Learn to Fly's gain.

For the 33 supplied anchors, the corresponding main texture stays within ±1.5 gain and treble except Here Comes the Sun (gain delta 1.6) and Name (gain delta 2.6). Both intentionally preserve clean acoustic amp character instead of treating full-mix density as amp overdrive. Stairway to Heaven and Zombie compare to their Clean rows; their separate distorted Riff rows legitimately differ. These exceptions remain visible for human review.

All timestamps and delay_ms are null. No fresh playback, isolated-track measurement, real-amp calibration, or hardware testing was done. Estimates are individual remembered tonal judgments, not measured settings or documented original gear. Pickup and guitar type are suggested tonal starting points. Known effects absent from the schema are acknowledged in the basis where material. Cab controls remain neutral unless a clear brightness/tightness adjustment is intended. There are no synthesized genre/artist presets or arbitrary numeric jitter.

## Version and selection gaps

- Core unknown: Eric Clapton — Further On Up the Road (Live), because the precise E.C. Was Here performance was not sufficiently familiar; Simon & Garfunkel — The Sound of Silence, because the supplied compilation and erroneous year do not resolve the acoustic/electric version.
- Cher has 10 processed selections, 5 still unselected. Kurt Cobain has 4 processed solo home recordings, 11 still unselected; Nirvana songs are not silently assigned to his solo catalog.
- Alla Pugacheva's catalog was searched, but fifteen guitar-prominent recording selections were not established; all 15 slots remain pending.
- Janis Joplin has 14 processed solo-catalog selections, 1 still unselected. Buried Alive in the Blues is explicitly an instrumental backing track on Pearl, not a claimed Joplin vocal performance; no tone was supplied for it.
- Jimi Hendrix uses post-Experience studio releases plus four explicitly identified original Band of Gypsys live recordings. Canonical first ten replace live Machine Gun/Who Knows with studio Room Full of Mirrors/In from the Storm. All 15 original Job 6 outcomes remain present.
- Nirvana's canonical first ten use Breed instead of the MTV Unplugged Man Who Sold the World. That live estimate remains outside the first ten; About a Girl uses the original studio version.
- Bryan Adams duet contexts are explicit; Back to You is the original MTV Unplugged performance outside the first ten. Tracy Chapman's canonical Fast Car reuses the core remaster estimate by its exact Apple ID.
- Popularity ordering is editorial and guitar-focused, not a freshly audited numerical chart ranking. Catalog URLs and limited source checks are recorded in SOURCES.md and the inventory.
- Conservative part coverage includes only parts recognizable enough to estimate. A processed song is not a certification that every overdub, live arrangement, or possible solo section has been exhaustively cataloged.

- Batch 012 Velvet Underground — Heroin / Chorus is **held from downstream ingestion** by append-only `adjudications/001-heroin-chorus-hold.json`. The label incorrectly represented a contrasting accelerated passage; no replacement part is asserted. Other Heroin parts remain eligible. Checker-kept counts include this held row; consumers must apply the sidecar. Future contrasting non-chorus passages are not labeled Chorus.

## Artists with all 15 slots processed

1. Elvis Presley, 2. The Doors, 3. Lana Del Rey, 4. John Lennon, 5. The Rolling Stones, 6. Avril Lavigne, 7. Metallica, 8. Jimi Hendrix, 9. Pink Floyd, 10. Led Zeppelin, 11. George Harrison, 12. Nirvana, 13. Prince, 17. Red Hot Chili Peppers, 18. Nightwish, 19. Ozzy Osbourne, 20. “Weird Al” Yankovic, 21. Chuck Berry, 23. The Who, 24. Deep Purple, 29. Bryan Adams, 30. Bon Jovi, 33. Dire Straits, 38. Muse, 47. The Clash, 51. Korn, 59. The Velvet Underground, 66. Sum 41, 74. Patti Smith, 75. Foo Fighters, 81. Tracy Chapman, 85. The Kinks, 91. Van Halen, 92. Deftones, 96. Gary Moore, 104. Sonic Youth, 105. The Offspring, 106. Blur, 107. Jefferson Airplane, 110. The White Stripes, 112. Tool, 113. Placebo.

## Per-batch checker results

| Batch | Songs | Rows | Cumulative kept | Retained review flags | Actual discarded |
|---|---:|---:|---:|---:|---:|
| batch-001.jsonl | 50 | 109 | 109 | 10 | 0 |
| batch-002.jsonl | 50 | 94 | 203 | 19 | 0 |
| batch-003.jsonl | 19 | 24 | 227 | 25 | 0 |
| batch-004.jsonl | 45 | 74 | 301 | 25 | 0 |
| batch-005.jsonl | 43 | 60 | 361 | 25 | 0 |
| batch-006.jsonl | 49 | 90 | 451 | 25 | 0 |
| batch-007.jsonl | 43 | 72 | 523 | 25 | 0 |
| batch-008.jsonl | 55 | 86 | 609 | 25 | 0 |
| batch-009.jsonl | 44 | 59 | 668 | 25 | 0 |
| batch-010.jsonl | 43 | 73 | 741 | 25 | 0 |
| batch-011.jsonl | 43 | 79 | 820 | 25 | 0 |
| batch-012.jsonl | 45 | 63 | 883 | 25 | 0 |
| batch-013.jsonl | 43 | 55 | 938 | 25 | 0 |
| batch-014.jsonl | 42 | 54 | 992 | 25 | 0 |
| batch-015.jsonl | 44 | 56 | 1048 | 25 | 0 |
| batch-016.jsonl | 44 | 51 | 1099 | 25 | 0 |
| batch-017.jsonl | 43 | 55 | 1154 | 25 | 0 |

## Exact remaining artist coverage

Each artist targets fifteen. Processed includes explicit unknowns. Selected pending plus unselected equals remaining.

| Input | Artist | Estimated songs | Unknown songs | Selected pending | Unselected | Remaining |
|---|---|---:|---:|---:|---:|---:|
| 1 | Elvis Presley | 15 | 0 | 0 | 0 | 0 |
| 2 | The Doors | 15 | 0 | 0 | 0 | 0 |
| 3 | Lana Del Rey | 11 | 4 | 0 | 0 | 0 |
| 4 | John Lennon | 15 | 0 | 0 | 0 | 0 |
| 5 | The Rolling Stones | 15 | 0 | 0 | 0 | 0 |
| 6 | Avril Lavigne | 11 | 4 | 0 | 0 | 0 |
| 7 | Metallica | 15 | 0 | 0 | 0 | 0 |
| 8 | Jimi Hendrix | 11 | 4 | 0 | 0 | 0 |
| 9 | Pink Floyd | 15 | 0 | 0 | 0 | 0 |
| 10 | Led Zeppelin | 15 | 0 | 0 | 0 | 0 |
| 11 | George Harrison | 12 | 3 | 0 | 0 | 0 |
| 12 | Nirvana | 15 | 0 | 0 | 0 | 0 |
| 13 | Prince | 14 | 1 | 0 | 0 | 0 |
| 14 | Cher | 3 | 7 | 0 | 5 | 5 |
| 15 | Kurt Cobain | 1 | 3 | 0 | 11 | 11 |
| 16 | Алла Пугачёва | 0 | 0 | 0 | 15 | 15 |
| 17 | Red Hot Chili Peppers | 15 | 0 | 0 | 0 | 0 |
| 18 | Nightwish | 7 | 8 | 0 | 0 | 0 |
| 19 | Ozzy Osbourne | 15 | 0 | 0 | 0 | 0 |
| 20 | “Weird Al” Yankovic | 7 | 8 | 0 | 0 | 0 |
| 21 | Chuck Berry | 14 | 1 | 0 | 0 | 0 |
| 22 | Janis Joplin | 8 | 6 | 0 | 1 | 1 |
| 23 | The Who | 14 | 1 | 0 | 0 | 0 |
| 24 | Deep Purple | 15 | 0 | 0 | 0 | 0 |
| 25 | Phil Collins | 0 | 0 | 0 | 15 | 15 |
| 26 | Mick Jagger | 0 | 0 | 0 | 15 | 15 |
| 27 | Ryan Gosling | 0 | 0 | 0 | 15 | 15 |
| 28 | The Beach Boys | 0 | 0 | 10 | 5 | 15 |
| 29 | Bryan Adams | 15 | 0 | 0 | 0 | 0 |
| 30 | Bon Jovi | 14 | 1 | 0 | 0 | 0 |
| 31 | John Cale | 0 | 0 | 0 | 15 | 15 |
| 32 | Yoko Ono | 0 | 0 | 0 | 15 | 15 |
| 33 | Dire Straits | 15 | 0 | 0 | 0 | 0 |
| 34 | Frank Zappa | 0 | 0 | 10 | 5 | 15 |
| 35 | Aerosmith | 2 | 0 | 8 | 5 | 13 |
| 36 | Billie Holiday | 0 | 0 | 0 | 15 | 15 |
| 37 | Bono | 0 | 0 | 0 | 15 | 15 |
| 38 | Muse | 15 | 0 | 0 | 0 | 0 |
| 39 | Megadeth | 4 | 0 | 6 | 5 | 11 |
| 40 | Jack Black | 0 | 0 | 0 | 15 | 15 |
| 41 | Виктор Цой | 0 | 0 | 0 | 15 | 15 |
| 42 | Scorpions | 0 | 0 | 0 | 15 | 15 |
| 43 | Eagles | 1 | 0 | 9 | 5 | 14 |
| 44 | Alice Cooper | 0 | 0 | 10 | 5 | 15 |
| 45 | Maroon 5 | 0 | 0 | 10 | 5 | 15 |
| 46 | Ramones | 0 | 0 | 10 | 5 | 15 |
| 47 | The Clash | 15 | 0 | 0 | 0 | 0 |
| 48 | Pearl Jam | 2 | 0 | 8 | 5 | 13 |
| 49 | The Prodigy | 0 | 0 | 0 | 15 | 15 |
| 50 | Johnny Hallyday | 0 | 0 | 0 | 15 | 15 |
| 51 | Korn | 12 | 3 | 0 | 0 | 0 |
| 52 | The Cranberries | 1 | 0 | 9 | 5 | 14 |
| 53 | Rod Stewart | 0 | 0 | 0 | 15 | 15 |
| 54 | Alanis Morissette | 0 | 0 | 10 | 5 | 15 |
| 55 | The Cure | 0 | 0 | 10 | 5 | 15 |
| 56 | Nine Inch Nails | 0 | 0 | 10 | 5 | 15 |
| 57 | Slipknot | 1 | 0 | 9 | 5 | 14 |
| 58 | Pussy Riot | 0 | 0 | 0 | 15 | 15 |
| 59 | The Velvet Underground | 15 | 0 | 0 | 0 | 0 |
| 60 | Ronnie James Dio | 0 | 0 | 0 | 15 | 15 |
| 61 | Neil Young | 0 | 0 | 10 | 5 | 15 |
| 62 | Cyndi Lauper | 0 | 0 | 0 | 15 | 15 |
| 63 | Alexander Rybak | 0 | 0 | 0 | 15 | 15 |
| 64 | Dave Grohl | 0 | 0 | 0 | 15 | 15 |
| 65 | Late! | 0 | 0 | 0 | 15 | 15 |
| 66 | Sum 41 | 12 | 3 | 0 | 0 | 0 |
| 67 | Robert Plant | 0 | 0 | 0 | 15 | 15 |
| 68 | David Gilmour | 0 | 0 | 10 | 5 | 15 |
| 69 | Fleetwood Mac | 1 | 0 | 9 | 5 | 14 |
| 70 | Genesis | 0 | 0 | 10 | 5 | 15 |
| 71 | Tokio Hotel | 0 | 0 | 0 | 15 | 15 |
| 72 | Nickelback | 0 | 0 | 10 | 5 | 15 |
| 73 | Joni Mitchell | 0 | 0 | 0 | 15 | 15 |
| 74 | Patti Smith | 11 | 4 | 0 | 0 | 0 |
| 75 | Foo Fighters | 15 | 0 | 0 | 0 | 0 |
| 76 | Jon Bon Jovi | 0 | 0 | 10 | 5 | 15 |
| 77 | Willie Nelson | 0 | 0 | 0 | 15 | 15 |
| 78 | OneRepublic | 0 | 0 | 0 | 15 | 15 |
| 79 | Soundgarden | 1 | 0 | 9 | 5 | 14 |
| 80 | Bruce Dickinson | 0 | 0 | 10 | 5 | 15 |
| 81 | Tracy Chapman | 11 | 4 | 0 | 0 | 0 |
| 82 | Blondie | 0 | 0 | 0 | 15 | 15 |
| 83 | Etta James | 0 | 0 | 0 | 15 | 15 |
| 84 | Alice in Chains | 0 | 0 | 10 | 5 | 15 |
| 85 | The Kinks | 15 | 0 | 0 | 0 | 0 |
| 86 | Mike Shinoda | 0 | 0 | 0 | 15 | 15 |
| 87 | Marek Grechuta | 0 | 0 | 0 | 15 | 15 |
| 88 | Кино | 0 | 0 | 0 | 15 | 15 |
| 89 | Lemmy Kilmister | 0 | 0 | 0 | 15 | 15 |
| 90 | Jerry Lee Lewis | 0 | 0 | 0 | 15 | 15 |
| 91 | Van Halen | 15 | 0 | 0 | 0 | 0 |
| 92 | Deftones | 14 | 1 | 0 | 0 | 0 |
| 93 | Земфира | 0 | 0 | 0 | 15 | 15 |
| 94 | Moby | 0 | 0 | 0 | 15 | 15 |
| 95 | Imagine Dragons | 0 | 0 | 0 | 15 | 15 |
| 96 | Gary Moore | 14 | 1 | 0 | 0 | 0 |
| 97 | Sigur Rós | 0 | 0 | 10 | 5 | 15 |
| 98 | Dimmu Borgir | 0 | 0 | 10 | 5 | 15 |
| 99 | Europe | 0 | 0 | 10 | 5 | 15 |
| 100 | Stevie Ray Vaughan | 0 | 0 | 10 | 5 | 15 |
| 101 | Billy Bob Thornton | 0 | 0 | 10 | 5 | 15 |
| 102 | Pet Shop Boys | 0 | 0 | 0 | 15 | 15 |
| 103 | Mylène Farmer | 0 | 0 | 0 | 15 | 15 |
| 104 | Sonic Youth | 13 | 2 | 0 | 0 | 0 |
| 105 | The Offspring | 14 | 1 | 0 | 0 | 0 |
| 106 | Blur | 14 | 1 | 0 | 0 | 0 |
| 107 | Jefferson Airplane | 13 | 2 | 0 | 0 | 0 |
| 108 | Chris Rea | 0 | 0 | 10 | 5 | 15 |
| 109 | Florence + the Machine | 0 | 0 | 0 | 15 | 15 |
| 110 | The White Stripes | 14 | 1 | 0 | 0 | 0 |
| 111 | Meat Loaf | 0 | 0 | 10 | 5 | 15 |
| 112 | Tool | 15 | 0 | 0 | 0 | 0 |
| 113 | Placebo | 14 | 1 | 0 | 0 | 0 |
| 114 | MIKA | 0 | 0 | 0 | 15 | 15 |
| 115 | John Mayer | 2 | 0 | 8 | 5 | 13 |
| 116 | Talking Heads | 0 | 0 | 10 | 5 | 15 |
| 117 | Amy Lee | 0 | 0 | 0 | 15 | 15 |
| 118 | Beastie Boys | 0 | 0 | 0 | 15 | 15 |
| 119 | Jon Lord | 0 | 0 | 0 | 15 | 15 |
| 120 | Tori Amos | 0 | 0 | 0 | 15 | 15 |
| 121 | Apocalyptica | 0 | 0 | 0 | 15 | 15 |
| 122 | Within Temptation | 0 | 0 | 10 | 5 | 15 |
| 123 | Mark Knopfler | 0 | 0 | 10 | 5 | 15 |
| 124 | Keane | 0 | 0 | 0 | 15 | 15 |
| 125 | Billy Ray Cyrus | 0 | 0 | 0 | 15 | 15 |
| 126 | WILLOW | 0 | 0 | 0 | 15 | 15 |
| 127 | Chris Cornell | 0 | 0 | 0 | 15 | 15 |
| 128 | Robert Johnson | 1 | 0 | 9 | 5 | 14 |
| 129 | Richard Wright | 0 | 0 | 0 | 15 | 15 |
| 130 | Fall Out Boy | 0 | 0 | 10 | 5 | 15 |
| 131 | Jethro Tull | 0 | 0 | 10 | 5 | 15 |
| 132 | The Animals | 0 | 0 | 0 | 15 | 15 |
| 133 | Manowar | 0 | 0 | 10 | 5 | 15 |
| 134 | Deborah Harry | 0 | 0 | 0 | 15 | 15 |
| 135 | Bessie Smith | 0 | 0 | 0 | 15 | 15 |
| 136 | Charlie Watts | 0 | 0 | 0 | 15 | 15 |
| 137 | Animals II | 0 | 0 | 0 | 15 | 15 |
| 138 | a‐ha | 0 | 0 | 0 | 15 | 15 |
| 139 | Tarja | 0 | 0 | 10 | 5 | 15 |
| 140 | No Doubt | 0 | 0 | 10 | 5 | 15 |
| 141 | Till Lindemann | 0 | 0 | 0 | 15 | 15 |
| 142 | Ian Gillan | 0 | 0 | 0 | 15 | 15 |
| 143 | Joan Jett | 0 | 0 | 10 | 5 | 15 |
| 144 | Beck | 0 | 0 | 10 | 5 | 15 |
| 145 | Weezer | 0 | 0 | 10 | 5 | 15 |
| 146 | Elvis Costello | 0 | 0 | 10 | 5 | 15 |
| 147 | Cream | 0 | 0 | 10 | 5 | 15 |
| 148 | Morrissey | 0 | 0 | 10 | 5 | 15 |
| 149 | Billy Idol | 0 | 0 | 10 | 5 | 15 |
| 150 | Panic! at the Disco | 0 | 0 | 10 | 5 | 15 |
| 151 | Opeth | 0 | 0 | 10 | 5 | 15 |
| 152 | Bathory | 0 | 0 | 0 | 15 | 15 |
| 153 | In Flames | 0 | 0 | 10 | 5 | 15 |
| 154 | Arcade Fire | 0 | 0 | 10 | 5 | 15 |
| 155 | Simple Plan | 0 | 0 | 10 | 5 | 15 |
| 156 | Jeff Hardy | 0 | 0 | 0 | 15 | 15 |
| 157 | INXS | 0 | 0 | 10 | 5 | 15 |
| 158 | Jason Mraz | 0 | 0 | 10 | 5 | 15 |
| 159 | Queens of the Stone Age | 0 | 0 | 10 | 5 | 15 |
| 160 | Three Days Grace | 0 | 0 | 10 | 5 | 15 |
| 161 | Rob Zombie | 0 | 0 | 10 | 5 | 15 |
| 162 | Liam Gallagher | 0 | 0 | 10 | 5 | 15 |
| 163 | David Crosby | 0 | 0 | 10 | 5 | 15 |
| 164 | Anette Olzon | 0 | 0 | 0 | 15 | 15 |
| 165 | Siouxsie and the Banshees | 0 | 0 | 10 | 5 | 15 |
| 166 | Billy Preston | 0 | 0 | 0 | 15 | 15 |
| 167 | Good Charlotte | 0 | 0 | 10 | 5 | 15 |
| 168 | Portishead | 0 | 0 | 0 | 15 | 15 |
| 169 | mgk | 0 | 0 | 0 | 15 | 15 |
| 170 | Jamiroquai | 0 | 0 | 10 | 5 | 15 |
| 171 | Ice‐T | 0 | 0 | 0 | 15 | 15 |
| 172 | Jack White | 0 | 0 | 10 | 5 | 15 |
| 173 | The Yardbirds | 0 | 0 | 10 | 5 | 15 |
| 174 | Ritchie Valens | 0 | 0 | 10 | 5 | 15 |
| 175 | Crosby, Stills, Nash & Young | 0 | 0 | 10 | 5 | 15 |
| 176 | Sharon den Adel | 0 | 0 | 0 | 15 | 15 |
| 177 | Lil Peep | 0 | 0 | 0 | 15 | 15 |
| 178 | Rainbow | 0 | 0 | 10 | 5 | 15 |
| 179 | Gojira | 0 | 0 | 10 | 5 | 15 |
| 180 | Jeff Buckley | 1 | 0 | 9 | 5 | 14 |
| 181 | Gerard Way | 0 | 0 | 10 | 5 | 15 |
| 182 | Robert Smith | 0 | 0 | 0 | 15 | 15 |
| 183 | Electric Light Orchestra | 0 | 0 | 10 | 5 | 15 |
| 184 | Lamb of God | 0 | 0 | 10 | 5 | 15 |
| 185 | Thin Lizzy | 0 | 0 | 10 | 5 | 15 |
| 186 | Hozier | 0 | 0 | 10 | 5 | 15 |
| 187 | Blind Guardian | 0 | 0 | 10 | 5 | 15 |
| 188 | DragonForce | 0 | 0 | 10 | 5 | 15 |
| 189 | Yngwie Malmsteen | 0 | 0 | 0 | 15 | 15 |
| 190 | AURORA | 0 | 0 | 0 | 15 | 15 |
| 191 | Kid Cudi | 0 | 0 | 0 | 15 | 15 |
| 192 | Journey | 0 | 0 | 10 | 5 | 15 |
| 193 | Tame Impala | 0 | 0 | 0 | 15 | 15 |
| 194 | Kaiser Chiefs | 0 | 0 | 10 | 5 | 15 |
| 195 | The Bangles | 0 | 0 | 10 | 5 | 15 |
| 196 | The Byrds | 0 | 0 | 10 | 5 | 15 |
| 197 | Type O Negative | 0 | 0 | 10 | 5 | 15 |
| 198 | Dead Can Dance | 0 | 0 | 0 | 15 | 15 |
| 199 | Audioslave | 0 | 0 | 10 | 5 | 15 |
| 200 | Creed | 0 | 0 | 10 | 5 | 15 |
| 201 | Immortal | 0 | 0 | 0 | 15 | 15 |
| 202 | Gotye | 0 | 0 | 0 | 15 | 15 |
| 203 | Dead Kennedys | 0 | 0 | 10 | 5 | 15 |
| 204 | NOFX | 0 | 0 | 10 | 5 | 15 |
| 205 | The Black Keys | 0 | 0 | 10 | 5 | 15 |
| 206 | David Byrne | 0 | 0 | 0 | 15 | 15 |
| 207 | Laibach | 0 | 0 | 0 | 15 | 15 |
| 208 | Bloc Party | 0 | 0 | 10 | 5 | 15 |
| 209 | Travis | 0 | 0 | 10 | 5 | 15 |
| 210 | Incubus | 0 | 0 | 10 | 5 | 15 |
| 211 | Meshuggah | 0 | 0 | 10 | 5 | 15 |
| 212 | Trent Reznor | 0 | 0 | 0 | 15 | 15 |
| 213 | Godsmack | 0 | 0 | 10 | 5 | 15 |
| 214 | Roxy Music | 0 | 0 | 10 | 5 | 15 |
| 215 | Corey Taylor | 0 | 0 | 0 | 15 | 15 |
| 216 | The Stone Roses | 0 | 0 | 10 | 5 | 15 |
| 217 | The Verve | 0 | 0 | 10 | 5 | 15 |
| 218 | Peter Green | 0 | 0 | 0 | 15 | 15 |
| 219 | Roger Glover | 0 | 0 | 0 | 15 | 15 |
| 220 | Geezer Butler | 0 | 0 | 0 | 15 | 15 |
| 221 | Skillet | 0 | 0 | 0 | 15 | 15 |
| 222 | Deryck Whibley | 0 | 0 | 0 | 15 | 15 |
| 223 | Michelle Phillips | 0 | 0 | 0 | 15 | 15 |
| 224 | Simple Minds | 0 | 0 | 10 | 5 | 15 |
| 225 | Donovan | 0 | 0 | 10 | 5 | 15 |
| 226 | Brenda Lee | 0 | 0 | 0 | 15 | 15 |
| 227 | Mastodon | 0 | 0 | 0 | 15 | 15 |
| 228 | Tom Morello | 0 | 0 | 0 | 15 | 15 |
| 229 | Billy Talent | 0 | 0 | 10 | 5 | 15 |
| 230 | Yeah Yeah Yeahs | 0 | 0 | 0 | 15 | 15 |
| 231 | Blue Öyster Cult | 1 | 0 | 9 | 5 | 14 |
| 232 | Eric Burdon | 0 | 0 | 0 | 15 | 15 |
| 233 | Jonny Greenwood | 0 | 0 | 0 | 15 | 15 |
| 234 | Damiano David | 0 | 0 | 0 | 15 | 15 |
| 235 | Ginger Baker | 0 | 0 | 0 | 15 | 15 |
| 236 | Simone Simons | 0 | 0 | 0 | 15 | 15 |
| 237 | Pezz | 0 | 0 | 0 | 15 | 15 |
| 238 | Nicko McBrain | 0 | 0 | 0 | 15 | 15 |
| 239 | Sufjan Stevens | 0 | 0 | 10 | 5 | 15 |
| 240 | Machine Head | 0 | 0 | 10 | 5 | 15 |
| 241 | OK Go | 0 | 0 | 10 | 5 | 15 |
| 242 | Porcupine Tree | 0 | 0 | 0 | 15 | 15 |
| 243 | Lykke Li | 0 | 0 | 0 | 15 | 15 |
| 244 | Alter Bridge | 0 | 0 | 10 | 5 | 15 |
| 245 | LP | 0 | 0 | 0 | 15 | 15 |
| 246 | Vanilla Ninja | 0 | 0 | 10 | 5 | 15 |
| 247 | Carcass | 0 | 0 | 0 | 15 | 15 |
| 248 | The Band | 0 | 0 | 10 | 5 | 15 |
| 249 | John Entwistle | 0 | 0 | 0 | 15 | 15 |
| 250 | Alissa White‐Gluz | 0 | 0 | 0 | 15 | 15 |
| 251 | Die Ärzte | 0 | 0 | 10 | 5 | 15 |
| 252 | Seether | 0 | 0 | 10 | 5 | 15 |
| 253 | The Human League | 0 | 0 | 0 | 15 | 15 |
| 254 | The Pretty Reckless | 0 | 0 | 10 | 5 | 15 |
| 255 | John Fogerty | 0 | 0 | 0 | 15 | 15 |
| 256 | Cocteau Twins | 0 | 0 | 10 | 5 | 15 |
| 257 | Talk Talk | 0 | 0 | 10 | 5 | 15 |
| 258 | maNga | 0 | 0 | 10 | 5 | 15 |
| 259 | The Libertines | 0 | 0 | 10 | 5 | 15 |
| 260 | Twisted Sister | 0 | 0 | 10 | 5 | 15 |
| 261 | Bill Wyman | 0 | 0 | 0 | 15 | 15 |
| 262 | Brian Molko | 0 | 0 | 0 | 15 | 15 |
| 263 | Ian Paice | 0 | 0 | 0 | 15 | 15 |
| 264 | Hooverphonic | 0 | 0 | 0 | 15 | 15 |
| 265 | Franco Battiato | 0 | 0 | 0 | 15 | 15 |
| 266 | Five Finger Death Punch | 0 | 0 | 10 | 5 | 15 |
| 267 | Echo & the Bunnymen | 0 | 0 | 10 | 5 | 15 |
| 268 | The 1975 | 0 | 0 | 10 | 5 | 15 |
| 269 | Asking Alexandria | 0 | 0 | 10 | 5 | 15 |
| 270 | Soulfly | 0 | 0 | 10 | 5 | 15 |
| 271 | Can | 0 | 0 | 10 | 5 | 15 |
| 272 | My Bloody Valentine | 0 | 0 | 0 | 15 | 15 |
| 273 | Celtic Frost | 0 | 0 | 0 | 15 | 15 |
| 274 | +44 | 0 | 0 | 10 | 5 | 15 |
| 275 | Rodriguez | 0 | 0 | 10 | 5 | 15 |
| 276 | Paul Kantner | 0 | 0 | 0 | 15 | 15 |
| 277 | Chad Smith | 0 | 0 | 0 | 15 | 15 |
| 278 | Buckethead | 0 | 0 | 0 | 15 | 15 |
| 279 | All Time Low | 0 | 0 | 10 | 5 | 15 |
| 280 | Noir Désir | 0 | 0 | 10 | 5 | 15 |
| 281 | Kansas | 1 | 0 | 9 | 5 | 14 |
| 282 | The Ting Tings | 0 | 0 | 10 | 5 | 15 |
| 283 | Iced Earth | 0 | 0 | 0 | 15 | 15 |
| 284 | The Jimi Hendrix Experience | 0 | 0 | 0 | 15 | 15 |
| 285 | Robbie Robertson | 0 | 0 | 0 | 15 | 15 |
| 286 | Аркона | 0 | 0 | 0 | 15 | 15 |
| 287 | Ed O’Brien | 0 | 0 | 0 | 15 | 15 |
| 288 | Death Cube K | 0 | 0 | 0 | 15 | 15 |
| 289 | Henry Rollins | 0 | 0 | 0 | 15 | 15 |
| 290 | Marillion | 0 | 0 | 10 | 5 | 15 |
| 291 | Blackmore’s Night | 0 | 0 | 0 | 15 | 15 |
| 292 | Gogol Bordello | 0 | 0 | 0 | 15 | 15 |
| 293 | Johnny Winter | 0 | 0 | 0 | 15 | 15 |
| 294 | Lostprophets | 0 | 0 | 10 | 5 | 15 |
| 295 | Half Japanese | 0 | 0 | 0 | 15 | 15 |
| 296 | Kerli | 0 | 0 | 0 | 15 | 15 |
| 297 | My Dying Bride | 0 | 0 | 0 | 15 | 15 |
| 298 | Glen Hansard | 0 | 0 | 0 | 15 | 15 |
| 299 | Soft Machine | 0 | 0 | 0 | 15 | 15 |
| 300 | Enon | 0 | 0 | 0 | 15 | 15 |

## Explicit unknown song outcomes

- Eric Clapton — Further On Up the Road (Live)
- Simon & Garfunkel — The Sound of Silence
- Lana Del Rey — California
- Lana Del Rey — Florida Kilos
- Lana Del Rey — Sad Girl
- Lana Del Rey — Get Free
- Avril Lavigne — Bite Me
- Avril Lavigne — Rock N Roll
- Avril Lavigne — Here's to Never Growing Up
- Avril Lavigne — I'm a Mess
- George Harrison — Crackerbox Palace
- George Harrison — When We Was Fab
- George Harrison — This Song
- Jimi Hendrix — Night Bird Flying
- Jimi Hendrix — Room Full of Mirrors
- Jimi Hendrix — In from the Storm
- Jimi Hendrix — Stepping Stone
- Prince — Guitar
- Cher — Heart of Stone
- Cher — We All Sleep Alone
- Cher — Save Up All Your Tears
- Cher — Love and Understanding
- Cher — Main Man
- Cher — Bang Bang (1987 version)
- Cher — Love Hurts
- Kurt Cobain — Burn the Rain
- Kurt Cobain — Letters to Frances
- Kurt Cobain — Do Re Mi (Medley)
- Nightwish — Ever Dream
- Nightwish — Last Ride of the Day
- Nightwish — Élan
- Nightwish — Sleeping Sun
- Nightwish — The Poet and the Pendulum
- Nightwish — I Want My Tears Back
- Nightwish — End of All Hope
- Nightwish — Dark Chest of Wonders
- “Weird Al” Yankovic — Fat
- “Weird Al” Yankovic — CNR
- “Weird Al” Yankovic — My Own Eyes
- “Weird Al” Yankovic — First World Problems
- “Weird Al” Yankovic — Germs
- “Weird Al” Yankovic — Skipper Dan
- “Weird Al” Yankovic — Achy Breaky Song
- “Weird Al” Yankovic — Headline News
- Chuck Berry — Route 66
- Janis Joplin — Half Moon
- Janis Joplin — To Love Somebody
- Janis Joplin — Buried Alive in the Blues
- Janis Joplin — Trust Me
- Janis Joplin — As Good as You've Been to This World
- Janis Joplin — Work Me, Lord
- The Who — A Quick One, While He's Away
- Bon Jovi — Raise Your Hands
- Korn — Make Me Bad
- Korn — Somebody Someone
- Korn — Alone I Break
- Sum 41 — War
- Sum 41 — Nothing on My Back
- Sum 41 — No Brains
- Patti Smith — Pissing In a River
- Patti Smith — Break It Up
- Patti Smith — Pumping (My Heart)
- Patti Smith — Privilege (Set Me Free)
- Tracy Chapman — Change
- Tracy Chapman — New Beginning
- Tracy Chapman — Smoke and Ashes
- Tracy Chapman — Mountains O’ Things
- Deftones — Entombed
- Gary Moore — Separate Ways
- Sonic Youth — Disappearer
- Sonic Youth — Kissability
- The Offspring — Hit That
- Blur — To the End
- Jefferson Airplane — High Flying Bird
- Jefferson Airplane — Tobacco Road
- The White Stripes — 300 M.P.H. Torrential Outpour Blues
- Placebo — Beautiful James
