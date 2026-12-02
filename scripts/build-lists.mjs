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
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } }).catch(() => null);
  if (!r || r.status === 503 || r.status === 429) { await sleep(3000); return mb(url); }
  return r.ok ? r.json() : null;
}

// "Iron Man (2012 Remaster)", "Ride the Lightning (Remastered) [2016 Remastered Version]", "Layla - 40th Anniversary Version" -> the plain name.
const VER = /remaster|version|deluxe|edition|\bedit\b|anniversary|expanded|mono|stereo|bonus/i;
const plainName = (s) => s.replace(/\s*[([][^()[\]]*[)\]]/g, (m) => (VER.test(m) ? '' : m)).replace(/\s+-\s+[^-]*$/, (m) => (VER.test(m) ? '' : m)).trim();

// The original album: MusicBrainz release groups for the ISRC (and, when those give no studio album, for the title and
// artist): the earliest plain studio album not more than a year after the song's first album, single or Apple date (a hit single
// later put on an album, or a mis-tagged ISRC, shows as Single). Cover from CAA, that album's first.
const ymd = (r) => r.date || '9999';
const COMPILATION = /complete|collection|greatest|best of|hits|anthology|essential|box set|\d{4}\s*[-–]\s*\d{4}|soundtrack|motion picture|pop hits/i;
async function original(isrc, title, artist, appleYear, appleAlbum) {
  const groups = [];
  const add = (j, sameSong) => { for (const rec of j?.recordings ?? []) if (sameSong(rec)) for (const rel of rec.releases ?? []) {
    const rg = rel['release-group'], g = groups.find((x) => x.id === rg?.id);
    if (g) { if (ymd(rel) < g.date) g.date = ymd(rel); }
    else if (rg?.id) groups.push({ id: rg.id, title: rg.title.replace(/^\[(.*)\]$/, '$1'), type: rg['primary-type'], album: rg['primary-type'] === 'Album' && !(rg['secondary-types'] ?? []).length, date: ymd(rel) });
  } };
  let early = [];
  const choose = () => {
    groups.sort((x, y) => x.date.localeCompare(y.date));
    const own = groups.filter((g) => g.album || g.type === 'Single');
    const first = Math.min(Number(own[0]?.date.slice(0, 4)) || 9999, appleYear || 9999);
    early = own.filter((g) => Number(g.date.slice(0, 4)) <= first + 1);
    return early.find((g) => g.album) ?? early[0];
  };
  if (isrc) add(await mb(`https://musicbrainz.org/ws/2/recording?query=isrc:${isrc}&fmt=json&limit=10`), () => true);
  let pick = choose();
  if (!pick?.album) {
    const q = `recording:"${title.replace(/"/g, '')}" AND artist:"${artist.replace(/"/g, '')}" AND status:official`;
    add(await mb(`https://musicbrainz.org/ws/2/recording?query=${encodeURIComponent(q)}&fmt=json&limit=25`), (r) => r.score >= 90 && norm(plainName(r.title)) === norm(title));
    pick = choose();
  }
  // No album near the song's date: keep Apple's album, unless that is a compilation and MusicBrainz knows a studio album.
  const shown = pick ?? ((COMPILATION.test(appleAlbum) && groups.find((g) => g.album)) || groups.find((g) => g.album && norm(g.title) === norm(plainName(appleAlbum))));
  let cover = null;
  // Covers only from the album shown or around the song's release: a later album that re-records it (Whoosh!) is not its cover.
  for (const g of [shown, ...early.filter((x) => x !== shown)].filter(Boolean).slice(0, 4)) {
    const r = await fetch(`https://coverartarchive.org/release-group/${g.id}/front-250`, { method: 'HEAD', redirect: 'manual' });
    if (r.status >= 200 && r.status < 400) { cover = `https://coverartarchive.org/release-group/${g.id}/front-250`; break; }
  }
  return { cover, album: shown ? (shown.album ? shown.title : 'Single') : plainName(appleAlbum), year: pick && pick.date !== '9999' ? Number(pick.date.slice(0, 4)) : null };
}

let prev = {};
// Songs already resolved by an earlier run are kept (delete one from lists.json to redo it); `orig` marks the original-album pass.
try { for (const l of JSON.parse(readFileSync('src/data/lists.json', 'utf8'))) for (const x of l.songs) if (x.q && x.orig) prev[x.q] = x; } catch {}
const out = [];
for (const [slug, [title, songs]] of Object.entries(LISTS)) {
  const list = { slug, title, songs: [] };
  for (const line of songs) {
    if (prev[line]) { list.songs.push(prev[line]); continue; }
    const [t, a] = line.split('|');
    const s = await apple(t, a).catch((e) => { console.log('  apple error', line, e.message); return null; });
    if (!s) { console.log('  no Apple match:', line); continue; }
    const at = s.attributes;
    const o = await original(at.isrc, t, a, at.releaseDate ? Number(at.releaseDate.slice(0, 4)) : null, at.albumName).catch((e) => { console.log('  musicbrainz error', line, e.message); return null; });
    const appleYear = at.releaseDate ? Number(at.releaseDate.slice(0, 4)) : null;
    // A remaster's ISRC only sits on its reissue (2021 for a 1991 album); Apple's date is often the original one.
    const year = [o?.year, appleYear].filter(Boolean).sort()[0] ?? null;
    const song = { q: line, id: s.id, name: plainName(at.name), artist: at.artistName, album: o?.album ?? plainName(at.albumName), year, isrc: at.isrc ?? null, cover: o?.cover ?? null, orig: true };
    list.songs.push(song);
    console.log(`${slug}: ${song.name} – ${song.artist} (${song.album}, ${year}) ${song.cover ? 'cover' : 'NO COVER'}${o?.year ? '' : ' [no MusicBrainz date]'}`);
  }
  out.push(list);
  writeFileSync('src/data/lists.json', JSON.stringify(out, null, 1) + '\n');
}
console.log('done', out.map((l) => `${l.slug} ${l.songs.length} (${l.songs.filter((s) => s.cover).length} covers)`).join(', '));
