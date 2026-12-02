import type { EventConfig, Play, Song, Match } from './types';

export const normalise = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
export function eventPhase(event: EventConfig, now = Date.now()) {
  if (!event.enabled) return 'unavailable';
  if (event.phase !== 'auto') return event.phase;
  if (now >= Date.parse(event.ends_at)) return 'finished';
  return now >= Date.parse(event.starts_at) ? 'live' : 'upcoming';
}
export function visiblePlay(history: Play[], delay: number, now = Date.now()): Play | undefined {
  return [...history].sort((a, b) => Date.parse(b.played_at) - Date.parse(a.played_at))
    .find(p => Date.parse(p.played_at) <= now - delay * 1000);
}
export function playedIds(history: Play[], delay: number, now = Date.now()) {
  return new Set(history.filter(p => Date.parse(p.played_at) <= now - delay * 1000 && p.position > 0 && p.position <= 100).map(p => p.song).filter(Boolean));
}
export function searchSongs(songs: Song[], query: string, excluded: string[] = []) {
  const words = query.trim().split(/\s+/).map(normalise).filter(Boolean);
  if (!words.length) return [];
  return songs.filter(s => !excluded.includes(s.id)).map(s => {
    const title = normalise(s.name), artist = normalise(s.artist + ' ' + (s.aliases || []).join(' '));
    const score = words.every(w => title.includes(w) || artist.includes(w)) ? (title === words.join('') ? 3 : title.startsWith(words.join('')) ? 2 : 1) : 0;
    return { song: s, score };
  }).filter(s => s.score).sort((a, b) => b.score - a.score || a.song.name.localeCompare(b.song.name)).slice(0, 12).map(s => s.song);
}
function similarity(a: string, b: string) {
  if (!a || !b) return 0;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) { const old = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = old; }
  }
  return 1 - row[b.length] / Math.max(a.length, b.length);
}
export function matchVotes(text: string, songs: Song[]): Match[] {
  const lines = text.split(/\r?\n/).map(l => l.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean);
  const rows: string[] = [];
  for (const line of lines) {
    if (/^(my votes|live on|hottest\s*100|triple\s*j|https?:|\d{1,2}:\d{2})/i.test(line)) continue;
    if (/[—–]|\s[-|]\s/.test(line) || !rows.length) rows.push(line);
    else rows[rows.length - 1] += ' ' + line; // wrapped titles
  }
  return rows.slice(0, 30).map(raw => {
    const pair = raw.split(/\s*[—–]\s*|\s[-|]\s/);
    const left = normalise(pair.shift() || ''), right = normalise(pair.join(' '));
    const ranked = songs.map(song => {
      const title = normalise(song.name), artists = [song.artist, ...(song.aliases || [])].map(normalise);
      const compare = (artist: string, name: string) => Math.max(...artists.map(a => 0.4 * similarity(artist, a) + 0.6 * similarity(name, title)));
      const exact = right && ((title === right && artists.includes(left)) || (title === left && artists.includes(right)));
      return { song, score: exact ? 1 : right ? Math.max(compare(left, right), compare(right, left)) : similarity(normalise(raw), normalise(`${song.artist} ${song.name}`)) };
    }).sort((a, b) => b.score - a.score);
    const top = ranked[0], second = ranked[1];
    const certain = !!top && top.score >= 0.88 && (!second || top.score - second.score >= 0.09);
    return { raw, song: top?.score >= 0.65 ? top.song : undefined, candidates: ranked.slice(0, 3).map(r => r.song), certain };
  });
}
