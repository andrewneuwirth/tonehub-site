/**
 * Artist and guitarist photos mirrored to img.tonehub.app (catalog/images, Wikimedia Commons, free licenses only).
 * shortcut: a JSON index built from catalog/images/out/photos.tsv; moves to the database with the catalog import.
 */
import data from '@/data/photos.json';

const PHOTOS = data as Record<string, { credit: string; source: string }>;
export const photoOf = (mbid: string | null | undefined, px: 160 | 512 = 160) =>
  mbid && PHOTOS[mbid] ? { src: `https://img.tonehub.app/people/${mbid}-${px}.webp`, ...PHOTOS[mbid] } : null;
