import Fuse from 'fuse.js';
import type { AdminSong } from './admin-api';

export type Lexicon = Record<string, [string[], string[]]>;
export type Term = { text: string; kind: 'Original' | 'Synonym' | 'Related' | 'Added'; enabled: boolean };
export type RelatedMatch = { song: AdminSong; score: number; reason: string };

const filler = new Set('everyone drink drinks drinking must someone take sip rule before after there their your with while from when until this that then have each every make next song place thing people person'.split(' '));
const aussieConcepts = [
  ['arvo', 'afternoon', 'daytime'], ['servo', 'petrol station', 'fuel', 'gas station'],
  ['bottle-o', 'bottlo', 'bottle shop', 'liquor store'], ['brekkie', 'breakfast', 'morning'],
  ['barbie', 'barbecue', 'bbq', 'grill'], ['snag', 'sausage', 'barbecue'],
  ['mate', 'matey', 'friend', 'buddy', 'mateship'], ['stoked', 'excited', 'thrilled', 'pumped'],
  ['flat out', 'busy', 'hectic', 'rush'], ['bogan', 'yobbo', 'larrikin'],
  ['sunnies', 'sunglasses', 'shades'], ['thongs', 'flip flops', 'sandals'],
  ['esky', 'cooler', 'icebox'], ['tinnie', 'tinny', 'beer', 'can'],
  ['schooner', 'pint', 'beer', 'pub'], ['chook', 'chicken', 'hen'],
  ['ute', 'pickup', 'truck'], ['sanga', 'sanger', 'sandwich'],
  ['grog', 'booze', 'alcohol'], ['munted', 'wrecked', 'smashed', 'drunk'],
  ['cold', 'ice', 'freeze', 'frozen', 'frost', 'chill', 'winter', 'stand still'],
  ['late', 'lateness', 'delay', 'tardy', 'overdue', 'running late', 'wait', 'time'],
  ['dance', 'groove', 'boogie', 'shuffle', 'disco'], ['sing', 'karaoke', 'chorus', 'voice'],
];

export function normalize(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

function forms(word: string) {
  return [...new Set([
    word,
    word.replace(/ies$/, 'y'),
    word.replace(/(?:es|s)$/, ''),
    word.replace(/(?:ing|ed)$/, ''),
    word.replace(/(?:ing|ed)$/, 'e'),
    word.replace(/([b-df-hj-np-tv-z])\1(?:ing|ed)$/, '$1'),
  ])];
}

export function expandTerms(text: string, lexicon: Lexicon, source = false): Term[] {
  const phrase = normalize(text);
  const content = [...new Set(phrase.split(' ').filter(word => word.length >= 3 && !filler.has(word)))];
  const originals = !source && phrase ? [phrase, ...content] : content;
  const terms = new Map<string, Term>();
  const add = (value: string, kind: Term['kind'], enabled = true) => {
    const word = normalize(value);
    if (word && !terms.has(word)) terms.set(word, { text: value, kind, enabled });
  };
  originals.forEach(word => add(word, 'Original'));
  const concepts = new Set<string>();
  const related: string[] = [];
  for (const group of aussieConcepts) {
    if (group.some(term => ` ${phrase} `.includes(` ${normalize(term)} `) ||
      content.some(word => forms(word).includes(normalize(term))))) {
      group.forEach(term => concepts.add(term));
    }
  }
  for (const word of new Set([phrase, ...content.slice(0, 5)])) {
    if (word === phrase && source && phrase.includes(' ')) continue;
    const variants = forms(word);
    const entry = variants.map(variant => Object.prototype.hasOwnProperty.call(lexicon, variant) ? lexicon[variant] : undefined).find(Boolean);
    entry?.[0].slice(0, 3).forEach(term => add(term, 'Synonym'));
    related.push(...(entry?.[1].slice(0, 2) || []));
  }
  [...concepts, ...related].forEach(term => {
    // Broader dictionary relations often belong to a different sense of a word.
    if (terms.size < originals.length + 24) add(term, 'Related', concepts.has(term));
  });
  return [...terms.values()];
}

type Entry = { song: AdminSong; title: string; artist: string; aliases: string[]; rule: string };
const flat = (s: string) => s.replace(/ /g, '');
const contains = (value: string, query: string) => value.includes(query) || flat(value).includes(flat(query));

function oneTypo(a: string, b: string) {
  if (a.length > b.length) return oneTypo(b, a);
  if (b.length - a.length > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

export function createRuleSearch(songs: AdminSong[]) {
  const entries: Entry[] = songs.map(song => ({
    song, title: normalize(song.name), artist: normalize(song.artist),
    aliases: (Array.isArray(song.aliases) ? song.aliases : []).filter(a => typeof a === 'string').map(normalize),
    rule: normalize(song.game_rule),
  }));
  const fuzzy = new Fuse(entries, {
    keys: [{ name: 'title', weight: 3 }, { name: 'artist', weight: 2 }, 'aliases', 'rule'],
    ignoreLocation: true, threshold: 0.27, minMatchCharLength: 3,
  });
  const vocabulary = [...new Set(entries.flatMap(({ title, artist, aliases }) => [title, artist, ...aliases].join(' ').split(' ')))].filter(Boolean);
  const fuzzyWords = new Fuse(vocabulary, { threshold: 0.4, ignoreLocation: true });

  return {
    text(query: string) {
      const normalized = normalize(query);
      if (!normalized) return songs;
      const tokens = normalized.split(' ');
      const exact = entries.flatMap(entry => {
        const { title, artist, aliases, rule, song } = entry;
        const fields = [title, artist, ...aliases, rule];
        if (!tokens.every(token => fields.some(field => contains(field, token)))) return [];
        const score = flat(title) === flat(normalized) ? 6 : contains(title, normalized) ? 5
          : contains(artist, normalized) ? 4 : aliases.some(a => contains(a, normalized)) ? 3
          : contains(rule, normalized) ? 2 : 1;
        return [{ song, score }];
      }).sort((a, b) => b.score - a.score || a.song.name.localeCompare(b.song.name));
      const seen = new Set(exact.map(result => result.song.id));
      return [...exact.map(result => result.song), ...(normalized.length < 4 ? [] : fuzzy.search(normalized, { limit: 100 })
        .map(result => result.item.song).filter(song => !seen.has(song.id)))];
    },
    related(terms: Term[], sourceId?: string): RelatedMatch[] {
      const queries = terms.filter(term => term.enabled).map(term => {
        const word = normalize(term.text);
        const variants = forms(word);
        const fuzzy = word.length >= 5 && !word.includes(' ')
          ? fuzzyWords.search(word, { limit: 24 }).map(match => match.item).filter(item => oneTypo(word, item)) : [];
        return { term, variants, fuzzy };
      });
      const results: RelatedMatch[] = [];
      for (const { song, title, artist, aliases } of entries) {
        if (song.id === sourceId) continue;
        const fields = [{ value: title, label: 'title', weight: 30 }, { value: artist, label: 'artist', weight: 16 },
          ...aliases.map(value => ({ value, label: 'alias', weight: 12 }))];
        let best: RelatedMatch | undefined;
        for (const { term, variants, fuzzy } of queries) {
          for (const { value, label, weight } of fields) {
            const padded = ` ${value} `;
            const exact = variants.some(word => padded.includes(` ${word} `));
            const approximate = !exact && fuzzy.some(word => padded.includes(` ${word} `));
            if (!exact && !approximate) continue;
            const score = (exact ? 50 : 0) + weight + (term.kind === 'Related' ? 1 : term.kind === 'Synonym' ? 5 : 10);
            if (!best || score > best.score) best = { song, score, reason: `${term.text} · ${approximate ? 'near ' : ''}${label}` };
          }
        }
        if (best) results.push(best);
      }
      return results.sort((a, b) => b.score - a.score || a.song.name.localeCompare(b.song.name));
    },
  };
}
