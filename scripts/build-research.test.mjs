// Matching research rows to Apple songs (scripts/build-research.mjs).
import { describe, expect, it } from 'vitest';
import { keyOf, norm, pickSong } from './build-research.mjs';

describe('norm', () => {
  it('drops remaster tags, brackets, a leading "the", accents and punctuation', () => {
    expect(norm("Sweet Child O' Mine (Remastered 2011)")).toBe('sweetchildomine');
    expect(norm('Smoke On the Water - Remastered 2012')).toBe('smokeonthewater');
    expect(norm('The Jimi Hendrix Experience')).toBe('jimihendrixexperience');
    expect(norm('Motörhead')).toBe('motorhead');
    expect(norm('Another Brick in the Wall, Part 2')).toBe(norm('Another Brick In the Wall, Pt. 2'));
    expect(norm('Guns N’ Roses')).toBe(norm("Guns N' Roses"));
  });
});

describe('pickSong', () => {
  const R = (id, name, artist, album = 'Album') => ({ id, name, artist, album });
  it('same title and artist, studio version first', () => {
    const results = [R('1', 'Hound Dog (Live)', 'Elvis Presley'), R('2', 'Hound Dog', 'Elvis Presley', 'Elvis Live'), R('3', 'Hound Dog', 'Elvis Presley', 'Elvis 30 #1 Hits'), R('4', 'Hound Dog', 'Big Mama Thornton')];
    expect(pickSong(results, 'Elvis Presley', 'Hound Dog').id).toBe('3');
  });
  it('accepts "Artist & Band" credits and remaster suffixes', () => {
    expect(pickSong([R('9', 'Paranoid - 2012 Remaster', 'Black Sabbath')], 'Black Sabbath', 'Paranoid').id).toBe('9');
    expect(pickSong([R('8', 'Born to Run', 'Bruce Springsteen & The E Street Band')], 'Bruce Springsteen', 'Born to Run').id).toBe('8');
  });
  it('no match: a different song or a cover band', () => {
    expect(pickSong([R('5', 'Hound Dog Blues', 'Elvis Presley'), R('6', 'Hound Dog', 'Karaoke Kings')], 'Elvis Presley', 'Hound Dog')).toBeNull();
  });
  it('cache key', () => expect(keyOf('AC/DC', 'Back in Black')).toBe('ac/dc|back in black'));
});
