import { describe, expect, it, vi } from 'vitest';
vi.mock('astro:env/server', () => ({}));
import { byDisc, mmss, notShown } from './catalog';


describe('catalog songs', () => {
  it('drops Apple songs already shown from our catalog', () => {
    const apple = [
      { name: 'Back In Black (Remastered)', artist: 'AC/DC' },
      { name: 'Back in Black', artist: 'Shakira' },
      { name: 'Shoot to Thrill', artist: 'AC/DC' },
    ];
    expect(notShown(apple, [{ title: 'Back in Black', artist: 'AC/DC' }]).map((s) => s.artist + ':' + s.name))
      .toEqual(['Shakira:Back in Black', 'AC/DC:Shoot to Thrill']);
  });
  it('groups tracks by disc in order', () => {
    const t = (disc: number, position: number) => ({ mbid: `${disc}-${position}`, title: '', disc, position, ms: null, credit: '', guitar: [] });
    expect(byDisc([t(1, 1), t(1, 2), t(2, 1)]).map((d) => [d.disc, d.tracks.length])).toEqual([[1, 2], [2, 1]]);
  });
  it('formats lengths without a 60-second minute', () => {
    expect(mmss(255_000)).toBe('4:15');
    expect(mmss(59_600)).toBe('1:00');
    expect(mmss(null)).toBe('');
  });
});
