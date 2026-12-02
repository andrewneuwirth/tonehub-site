import { describe, expect, test } from 'vitest';
import { SEG, SR, Stitch, ispec, padded, plan, spec, wav } from './dsp';

describe('separation dsp', () => {
  test('spec -> ispec gives the segment back (a signal with nothing at Nyquist)', () => {
    const x = [0, 1].map((c) => Float32Array.from({ length: SEG }, (_, i) => 0.3 * Math.sin(2 * Math.PI * (220 + 110 * c) * i / SR) + 0.1 * Math.sin(2 * Math.PI * 3000 * i / SR)));
    const y = ispec(spec(x), new Float32Array(2 * SEG));
    // The edges are only half covered by _spec's frames (as in torch), so compare the inside.
    let err = 0;
    for (let c = 0; c < 2; c++) for (let i = 4096; i < SEG - 4096; i++) err = Math.max(err, Math.abs(y[c][i] - x[c][i]));
    expect(err).toBeLessThan(1e-5);
  });

  test("apply_model's split: offsets every 75% of a segment, triangular weight", () => {
    const { offsets, weight } = plan(1_272_768);
    expect(offsets).toEqual([0, 257985, 515970, 773955, 1031940]);
    expect(weight[0]).toBeCloseTo(1 / 171990);
    expect(weight[171989]).toBe(1);
    expect(weight[SEG - 1]).toBeCloseTo(1 / 171990);
  });

  test('a short last segment is padded around its centre with the clip, zeros past the end', () => {
    const x = Float32Array.from({ length: SEG + 1000 }, (_, i) => i + 1);
    const p = padded(x, SEG, 1000);
    const left = Math.floor((SEG - 1000) / 2);
    expect(p[left]).toBe(SEG + 1); // x[SEG] lands at the centre
    expect(p[left - 1]).toBe(SEG); // real samples before it
    expect(p[left + 1000]).toBe(0); // past the clip
  });

  test('overlap-add of a constant gives the constant, and only finished samples are released', () => {
    const n = 700_000, st = new Stitch(n);
    const ones = [new Float32Array(SEG).fill(0.5), new Float32Array(SEG).fill(0.5)];
    st.add(ones);
    const first = st.final();
    expect(first[0].length).toBe(st.offsets[1]);
    st.add(ones); st.add(ones);
    const all = st.final();
    expect(all[0].length).toBe(n);
    expect(all[1].reduce((m, v) => Math.max(m, Math.abs(v - 0.5)), 0)).toBeLessThan(1e-6);
  });

  test('wav: 16-bit stereo header and clipped samples', async () => {
    const b = wav([Float32Array.of(0, 1, -2), Float32Array.of(0.5, 0, 0)], SR);
    const v = new DataView(await b.arrayBuffer());
    expect(b.size).toBe(44 + 3 * 2 * 2);
    expect(v.getUint16(22, true)).toBe(2);
    expect(v.getUint32(24, true)).toBe(SR);
    expect(v.getInt16(44 + 4, true)).toBe(0x7fff); // L[1] = 1
    expect(v.getInt16(44 + 8, true)).toBe(-0x8000); // L[2] = -2, clipped
  });
});
