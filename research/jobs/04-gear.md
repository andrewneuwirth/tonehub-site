# Job 4: Gear specs (amps, pedals, multi-FX)

Read `../README.md` first. Then do this job.

**Goal:** add guitar amps, pedals and multi-effects units to ToneHub's gear catalog: the exact control labels in
panel order, dial ranges and switches, from the manufacturer's manual or product page. ToneHub draws each amp and
maps tones onto its real knobs, so labels must match the hardware.

**Inputs:**
- `../inputs/gear-existing.jsonl`: the 860 items already in the catalog. **Don't add these again.**
- `../inputs/gear.schema.json`: the exact format. `../inputs/gear-example-amp.json` and
  `../inputs/gear-example-pedal.json` are complete entries to copy the shape from.
- What to add, in order: current and classic models from Fender, Marshall, Mesa/Boogie, Orange, Vox, Boss,
  Blackstar, Peavey, EVH, Friedman, Bogner, Soldano, Diezel, ENGL, Laney, Line 6, Positive Grid, Fractal, Kemper,
  Neural DSP, Hotone, NUX, Yamaha, Roland, Ampeg (guitar amps first), then the 300 most popular pedals (Ibanez,
  Boss, Electro-Harmonix, MXR, Strymon, TC Electronic, JHS, Walrus, Fulltone, Keeley, Wampler, ProCo, Dunlop, etc.).

**Output:** `../out/gear/batch-NNN.jsonl`, about 30 items per batch. One line per item, in the schema's format,
plus:

```json
{"...": "every field the schema has", "source": "https://manufacturer.com/manual-or-product-page", "source_quote": "a phrase from that page naming the controls"}
```

- `controls.knobs` in left-to-right panel order with the panel's own labels ("Volume I", "Middle", "Presence").
  Dial ranges as printed ("0-10", "1-12", "-5 to +5").
- `illustration` and `finish` from the schema's allowed values, by the product's photos on the manufacturer's site.
- Don't fill `tone` blocks (circuit data); leave them out.
- `verified: true` only when you read the manual itself.

**Key for resume:** `brand|model` lowercased.
