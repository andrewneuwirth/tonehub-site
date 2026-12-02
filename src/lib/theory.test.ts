import { describe, expect, it } from 'vitest';
import { chordsFor, fretMidi, scaleRun, voicing, degreeLabel, fretNotes, noteName, positions, sameNotes, scaleSlug, scaleTitle, soloShapes, spelled, STANDARD, tuningShift, type ShapeId } from './theory';

const names = (shape: ShapeId, root: number) => spelled(shape, root).map(noteName).join(' ');
const frets = (ids: number[], string: number) => ids.filter((id) => Math.floor(id / 100) === string).map((id) => id % 100);

describe('scale notes and spelling', () => {
  it('spells by letter like the app', () => {
    expect(names('minorPentatonic', 4)).toBe('E G A B D');
    expect(names('naturalMinor', 2)).toBe('D E F G A B♭ C');
    expect(names('major', 6)).toBe('G♭ A♭ B♭ C♭ D♭ E♭ F');
    expect(names('blues', 9)).toBe('A C D E♭ E G');
    expect(names('dorian', 6)).toBe('F♯ G♯ A B C♯ D♯ E');
    expect(names('mixolydian', 0)).toBe('C D E F G A B♭');
    expect(names('majorPentatonic', 1)).toBe('D♭ E♭ F A♭ B♭');
  });
  it('picks sharps or flats for the root like prefersFlats', () => {
    expect(scaleTitle('minorPentatonic', 6)).toBe('F♯ minor pentatonic');
    expect(scaleTitle('major', 6)).toBe('G♭ major');
    expect(scaleTitle('naturalMinor', 1)).toBe('C♯ natural minor');
    expect(scaleTitle('major', 10)).toBe('B♭ major');
    expect(scaleTitle('naturalMinor', 3)).toBe('E♭ natural minor');
  });
  it('labels degrees by letter', () => {
    expect(degreeLabel('blues', 6)).toBe('♭5');
    expect(degreeLabel('minorPentatonic', 3)).toBe('♭3');
    expect(degreeLabel('mixolydian', 10)).toBe('♭7');
    expect(degreeLabel('major', 0)).toBe('R');
  });
});

describe('slugs', () => {
  it('spells the root in the slug', () => {
    expect(scaleSlug('minorPentatonic', 4)).toBe('e-minor-pentatonic');
    expect(scaleSlug('major', 6)).toBe('g-flat-major');
    expect(scaleSlug('naturalMinor', 6)).toBe('f-sharp-natural-minor');
  });
});

describe('fretboard', () => {
  it('finds every note in 15 frets', () => {
    const e = fretNotes('minorPentatonic', 4);
    expect(frets(e.map((n) => n.id), 0)).toEqual([0, 3, 5, 7, 10, 12, 15]);
    expect(e.filter((n) => n.root).map((n) => n.id)).toEqual([0, 12, 107, 202, 214, 309, 405, 500, 512]);
    expect(e.find((n) => n.string === 1 && n.fret === 7)).toMatchObject({ name: 'E', degree: 'R', root: true });
  });
  it('builds the five pentatonic boxes, Position 1 on the root', () => {
    const a = positions('minorPentatonic', 9);
    expect(a).toHaveLength(5);
    expect(frets(a[0], 0)).toEqual([5, 8]);
    expect(frets(a[0], 1)).toEqual([5, 7]);
    expect(frets(a[0], 4)).toEqual([5, 8]);
    expect(frets(a[1], 0)).toEqual([8, 10]);
    const e = positions('minorPentatonic', 4);
    expect(frets(e[0], 0)).toEqual([0, 3]);
    expect(frets(e[0], 4)).toEqual([0, 3]);
    for (const box of e) expect(box.length).toBe(12);
  });
  it('adds the ♭5 to blues boxes and makes 3-per-string patterns for 7-note scales', () => {
    const blues = positions('blues', 9);
    expect(frets(blues[0], 1)).toEqual([5, 6, 7]);
    const g = positions('major', 7);
    expect(g).toHaveLength(7);
    for (const box of g) expect(box.length).toBe(18);
    expect(frets(g[0], 0)).toEqual([3, 5, 7]);
  });
});

describe('chords and related scales', () => {
  it('lists diatonic triads with numerals', () => {
    const c = chordsFor('major', 0);
    expect(c.triads.map((x) => x.name)).toEqual(['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim']);
    expect(c.triads.map((x) => x.numeral)).toEqual(['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°']);
    expect(c.sevenths.map((x) => x.name)).toEqual(['Cmaj7', 'Dm7', 'Em7', 'Fmaj7', 'G7', 'Am7', 'Bm7♭5']);
  });
  it('lists chords inside a pentatonic', () => {
    const names = chordsFor('minorPentatonic', 4).other.map((x) => x.name);
    expect(names).toEqual(expect.arrayContaining(['Em', 'G', 'E5', 'A5', 'Em7', 'Asus2', 'Dsus2']));
    expect(names).not.toContain('E');
  });
  it('finds scales with the same notes', () => {
    expect(sameNotes('minorPentatonic', 4)).toEqual([{ shape: 'majorPentatonic', root: 7 }]);
    expect(sameNotes('dorian', 2)).toEqual(expect.arrayContaining([{ shape: 'major', root: 0 }, { shape: 'naturalMinor', root: 9 }, { shape: 'mixolydian', root: 7 }]));
  });
  it('suggests what to solo with like the app', () => {
    expect(soloShapes({ root: 4, minor: false })).toEqual([{ shape: 'majorPentatonic', root: 4 }, { shape: 'major', root: 4 }, { shape: 'blues', root: 1 }]);
    expect(soloShapes({ root: 9, minor: true }).map((s) => s.shape)).toEqual(['minorPentatonic', 'naturalMinor', 'blues']);
  });
});

describe('pitches to play', () => {
  it('maps frets to MIDI in standard tuning', () => {
    expect(fretMidi(0, 0)).toBe(40);
    expect(fretMidi(5, 0)).toBe(64);
    expect(fretMidi(1, 7)).toBe(52);
  });
  it('runs one octave up and down from a low-middle root', () => {
    expect(scaleRun('minorPentatonic', 9)).toEqual([45, 48, 50, 52, 55, 57, 55, 52, 50, 48, 45]);
    expect(scaleRun('minorPentatonic', 4)[0]).toBe(52);
  });
  it('voices chords low to high from the root', () => {
    expect(voicing(4, [0, 3, 7])).toEqual([40, 43, 47, 52, 55]);
    expect(voicing(9, [0, 7])).toEqual([45, 52, 57, 64]);
  });
});

describe('songs in other tunings', () => {
  it('finds a uniform shift, null when strings move differently', () => {
    expect(tuningShift('Eb Ab Db Gb Bb Eb')).toBe(-1);
    expect(tuningShift('D G C F A D')).toBe(-2);
    expect(tuningShift('C F A# D# G C')).toBe(-4);
    expect(tuningShift('E A D G B E', 2)).toBe(2);
    expect(tuningShift(null)).toBeNull();
    expect(tuningShift('D A D G B E')).toBeNull();
    expect(tuningShift('(x) G D G B D')).toBeNull();
  });
  it('standard shapes on the shifted root land on the same frets as the real tuning', () => {
    // Sweet Child O' Mine: D♭ major, half step down → play D major pentatonic shapes.
    const shift = tuningShift('Eb Ab Db Gb Bb Eb')!;
    const frets = (ns: { string: number; fret: number }[]) => ns.map((n) => n.string * 100 + n.fret);
    expect(frets(fretNotes('majorPentatonic', 1 - shift))).toEqual(frets(fretNotes('majorPentatonic', 1, 15, STANDARD.map((m) => m + shift))));
    expect(1 - shift).toBe(2);
  });
  it('spells the blues ♭5 the way guitarists read it', () => {
    expect(spelled('blues', 3).map(noteName)[3]).toBe('A');
    expect(spelled('blues', 10).map(noteName)[3]).toBe('E');
  });
});
