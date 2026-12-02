// Builds src/data/lists.json: the Songs tab's picked lists. Each song resolved to its Apple Music id (catalog search),
// ISRC, and a Cover Art Archive cover (MusicBrainz by ISRC -> release group -> CAA front). Run: node scripts/build-lists.mjs
// Needs .dev.vars (MusicKit key). MusicBrainz: 1 request a second.
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const LISTS = {
  'riffs-everyone-learns': ['Riffs everyone learns', ['Smoke on the Water|Deep Purple', 'Seven Nation Army|The White Stripes', 'Back in Black|AC/DC', 'Iron Man|Black Sabbath', 'Enter Sandman|Metallica', "Sweet Child O' Mine|Guns N' Roses", 'Smells Like Teen Spirit|Nirvana', 'Come As You Are|Nirvana', 'Day Tripper|The Beatles', 'Sunshine of Your Love|Cream', 'Purple Haze|Jimi Hendrix', 'Layla|Derek & The Dominos', 'Crazy Train|Ozzy Osbourne', 'Paranoid|Black Sabbath', "(I Can't Get No) Satisfaction|The Rolling Stones", 'Money for Nothing|Dire Straits', 'Walk This Way|Aerosmith', 'Barracuda|Heart', 'Black Dog|Led Zeppelin', 'Whole Lotta Love|Led Zeppelin']],
  'classic-rock': ['Classic rock', ['Hotel California|Eagles', 'Stairway to Heaven|Led Zeppelin', 'Comfortably Numb|Pink Floyd', 'Free Bird|Lynyrd Skynyrd', 'Highway to Hell|AC/DC', 'More Than a Feeling|Boston', 'Dream On|Aerosmith', 'Rock and Roll|Led Zeppelin', 'Gimme Shelter|The Rolling Stones', 'All Along the Watchtower|Jimi Hendrix', "Baba O'Riley|The Who", 'You Really Got Me|The Kinks', 'La Grange|ZZ Top', 'Sultans of Swing|Dire Straits', "(Don't Fear) The Reaper|Blue Öyster Cult", 'Panama|Van Halen', "Runnin' with the Devil|Van Halen", 'Born to Be Wild|Steppenwolf', 'Takin\' Care of Business|Bachman-Turner Overdrive', 'Rock You Like a Hurricane|Scorpions']],
  'metal': ['Metal', ['Master of Puppets|Metallica', 'One|Metallica', 'Raining Blood|Slayer', 'Ace of Spades|Motörhead', 'The Trooper|Iron Maiden', 'Hallowed Be Thy Name|Iron Maiden', 'Holy Wars... The Punishment Due|Megadeth', 'Symphony of Destruction|Megadeth', 'Hangar 18|Megadeth', 'Walk|Pantera', 'Cowboys from Hell|Pantera', 'Chop Suey!|System of a Down', 'Toxicity|System of a Down', 'Duality|Slipknot', 'Painkiller|Judas Priest', 'Breaking the Law|Judas Priest', 'Mr. Crowley|Ozzy Osbourne', 'War Pigs|Black Sabbath', 'Peace Sells|Megadeth', 'Fade to Black|Metallica']],
  'blues': ['Blues', ['Pride and Joy|Stevie Ray Vaughan', 'Texas Flood|Stevie Ray Vaughan', "Couldn't Stand the Weather|Stevie Ray Vaughan", 'The Thrill Is Gone|B.B. King', 'Red House|Jimi Hendrix', 'Little Wing|Jimi Hendrix', 'Crossroads|Cream', 'Born Under a Bad Sign|Albert King', 'Statesboro Blues|The Allman Brothers Band', 'Still Got the Blues|Gary Moore', 'Gravity|John Mayer', 'Slow Dancing in a Burning Room|John Mayer', 'Mannish Boy|Muddy Waters', 'Boom Boom|John Lee Hooker', 'Sweet Home Chicago|Robert Johnson', 'Further On Up the Road|Eric Clapton', 'Lenny|Stevie Ray Vaughan', 'Hide Away|Freddie King', 'I Can\'t Quit You Baby|Led Zeppelin', 'Jessica|The Allman Brothers Band']],
  'alternative': ['90s and 2000s alternative', ['Everlong|Foo Fighters', 'Black Hole Sun|Soundgarden', 'Plush|Stone Temple Pilots', 'Zombie|The Cranberries', 'Under the Bridge|Red Hot Chili Peppers', 'Californication|Red Hot Chili Peppers', 'Song 2|Blur', 'Creep|Radiohead', 'Mr. Brightside|The Killers', 'Last Nite|The Strokes', 'Wonderwall|Oasis', 'Basket Case|Green Day', 'Killing in the Name|Rage Against the Machine', 'Bulls on Parade|Rage Against the Machine', 'Today|The Smashing Pumpkins', 'Cherub Rock|The Smashing Pumpkins', 'Alive|Pearl Jam', 'Even Flow|Pearl Jam', 'Learn to Fly|Foo Fighters', 'Fell in Love with a Girl|The White Stripes']],
  'acoustic': ['Acoustic', ['Wish You Were Here|Pink Floyd', 'Blackbird|The Beatles', 'Dust in the Wind|Kansas', 'Tears in Heaven|Eric Clapton', 'Hallelujah|Jeff Buckley', 'Fast Car|Tracy Chapman', "Free Fallin'|Tom Petty", 'Landslide|Fleetwood Mac', "Patience|Guns N' Roses", 'More Than Words|Extreme', 'Good Riddance (Time of Your Life)|Green Day', 'Here Comes the Sun|The Beatles', 'Redemption Song|Bob Marley & The Wailers', 'Hey There Delilah|Plain White T\'s', 'Iris|Goo Goo Dolls', 'Name|Goo Goo Dolls', 'Babe I\'m Gonna Leave You|Led Zeppelin', 'Space Oddity|David Bowie', 'Wild World|Cat Stevens', 'The Sound of Silence|Simon & Garfunkel']],
};

const env = Object.fromEntries(readFileSync('.dev.vars', 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^"|"$/g, '')]));
const b64 = (b) => Buffer.from(b).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const head = `${b64(JSON.stringify({ alg: 'ES256', kid: env.MUSICKIT_KEY_ID }))}.${b64(JSON.stringify({ iss: env.APPLE_TEAM_ID, iat: now, exp: now + 3600 }))}`;
const jwt = `${head}.${b64(sign('sha256', Buffer.from(head), { key: createPrivateKey(env.MUSICKIT_PRIVATE_KEY.replace(/\\n/g, '\n')), dsaEncoding: 'ieee-p1363' }))}`;
const UA = 'ToneHub/1.0 (https://tonehub.app; support@tonehub.app)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');

async function apple(title, artist, retry = true) {
  let r;
  for (let i = 0; i < 6; i++) {
    await sleep(400);
    r = await fetch(`https://api.music.apple.com/v1/catalog/us/search?types=songs&limit=15&term=${encodeURIComponent(`${title} ${artist}`)}`, { headers: { Authorization: `Bearer ${jwt}` } });
    if (r.status !== 429 && r.status !== 401) break;
    await sleep(3000 * (i + 1));  // Apple throttles with 429, and sometimes 401 on a valid token: back off
  }
  if (!r.ok) throw new Error(`Apple ${r.status}`);
  const all = (await r.json()).results?.songs?.data ?? [];
  const a = norm(artist), t = norm(title);
  const byArtist = all.filter((s) => norm(s.attributes.artistName).includes(a) || a.includes(norm(s.attributes.artistName)));
  // Prefer the plain studio title (no live/remix), then the earliest release.
  const scored = byArtist.map((s) => ({ s, bad: /live|remix|demo|acoustic version|instrumental|karaoke/i.test(s.attributes.name + ' ' + s.attributes.albumName) && !/acoustic/i.test(title), exact: norm(s.attributes.name).startsWith(t) }));
  scored.sort((x, y) => (y.exact - x.exact) || (x.bad - y.bad) || String(x.s.attributes.releaseDate).localeCompare(String(y.s.attributes.releaseDate)));
  return scored[0]?.s ?? (retry ? apple(`${title} ${artist} ${title}`, artist, false) : null);
}

let lastMb = 0;
async function mb(url) {
  const wait = lastMb + 1100 - Date.now(); if (wait > 0) await sleep(wait); lastMb = Date.now();
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (r.status === 503) { await sleep(3000); return mb(url); }
  return r.ok ? r.json() : null;
}

async function cover(isrc) {
  if (!isrc) return null;
  const j = await mb(`https://musicbrainz.org/ws/2/recording?query=isrc:${isrc}&fmt=json&limit=10`);
  const groups = [];
  for (const rec of j?.recordings ?? []) for (const rel of rec.releases ?? []) {
    const rg = rel['release-group'];
    if (rg?.id && !groups.find((g) => g.id === rg.id)) groups.push({ id: rg.id, album: rg['primary-type'] === 'Album' && !(rg['secondary-types'] ?? []).length, date: rel.date ?? '9999' });
  }
  groups.sort((a, b) => (b.album - a.album) || a.date.localeCompare(b.date));
  for (const g of groups.slice(0, 4)) {
    const r = await fetch(`https://coverartarchive.org/release-group/${g.id}/front-250`, { method: 'HEAD', redirect: 'manual' });
    if (r.status >= 200 && r.status < 400) return `https://coverartarchive.org/release-group/${g.id}/front-250`;
  }
  return null;
}

let prev = {};
try { for (const l of JSON.parse(readFileSync('src/data/lists.json', 'utf8'))) for (const x of l.songs) if (x.q && x.cover) prev[x.q] = x; } catch {}
const out = [];
for (const [slug, [title, songs]] of Object.entries(LISTS)) {
  const list = { slug, title, songs: [] };
  for (const line of songs) {
    if (prev[line]) { list.songs.push(prev[line]); continue; }
    const [t, a] = line.split('|');
    const s = await apple(t, a).catch((e) => { console.log('  apple error', line, e.message); return null; });
    if (!s) { console.log('  no Apple match:', line); continue; }
    const at = s.attributes;
    const c = await cover(at.isrc).catch(() => null);
    list.songs.push({ q: line, id: s.id, name: at.name, artist: at.artistName, album: at.albumName, year: at.releaseDate ? Number(at.releaseDate.slice(0, 4)) : null, isrc: at.isrc ?? null, cover: c });
    console.log(`${slug}: ${at.name} – ${at.artistName} (${at.albumName}) ${c ? 'cover' : 'NO COVER'}`);
  }
  out.push(list);
  writeFileSync('src/data/lists.json', JSON.stringify(out, null, 1) + '\n');
}
console.log('done', out.map((l) => `${l.slug} ${l.songs.length} (${l.songs.filter((s) => s.cover).length} covers)`).join(', '));
