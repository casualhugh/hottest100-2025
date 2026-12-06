import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { api, errorText } from './api';
import { searchSongs } from './core';
import { useClock, usePoll } from './hooks';
import type { Song } from './types';

interface SuggestionsState { year: number; open: boolean; closes_at: string | null; server_time: string }

export default function RuleSuggestions({ songs, catalogueError, year }: { songs: Song[]; catalogueError: string; year: number }) {
  const state = usePoll<SuggestionsState>('rule-suggestions', signal => api('/rule-suggestions', undefined, 'GET', signal), 30000);
  const now = useClock();
  const [query, setQuery] = useState(''), [song, setSong] = useState<Song>();
  const [rule, setRule] = useState(''), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [status, setStatus] = useState('');
  const data = state.data;
  if (!data || data.year !== year) return null;
  // Advance from the server clock, even when the phone's clock is incorrect.
  const serverNow = Date.parse(data.server_time) + Math.max(0, now - state.updated);
  const open = data.open && !!data.closes_at && serverNow < Date.parse(data.closes_at);
  if (!open) return <p className="fine">Rule suggestions are closed for this countdown.</p>;
  const matches = searchSongs(songs.filter(item => item.year === year), query);
  return <details className="rule-suggestions">
    <summary>Suggest a song rule<ChevronDown aria-hidden="true" /></summary>
    <p className="fine">Choose a song from the official list and send us a rule to consider.</p>
    <p className="fine">Closes {new Date(data.closes_at!).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' })} — one week before the countdown.</p>
    <form onSubmit={e => {
      e.preventDefault(); if (!song || busy) return;
      setBusy(true); setError(''); setStatus('');
      void api('/rule-suggestions', { song: song.id, rule }).then(() => {
        setStatus('Thanks! Your rule has been sent for review.'); setRule(''); setSong(undefined); setQuery('');
      }).catch(e => { setError(errorText(e)); state.refresh(); }).finally(() => setBusy(false));
    }}>
      <fieldset disabled={busy || !!state.error || state.stale}>
        <label htmlFor="suggestion-song">Song or artist</label>
        <input id="suggestion-song" autoComplete="off" value={query} onChange={e => { setQuery(e.target.value); setSong(undefined); setStatus(''); }} placeholder="Search the official song list" />
        {song ? <p className="suggestion-selected">{song.artist} — {song.name}</p> : query.trim() && <ul className="suggestion-results" aria-label="Matching songs">{matches.map(item => <li key={item.id}><button type="button" className="secondary" onClick={() => { setSong(item); setQuery(`${item.artist} — ${item.name}`); }}>{item.name}<span>{item.artist}</span></button></li>)}</ul>}
        {!song && !!query.trim() && !matches.length && <p className="fine">{catalogueError || (songs.length ? 'No matching songs.' : 'Loading the song list…')}</p>}
        <label htmlFor="suggestion-rule">Your rule</label>
        <textarea id="suggestion-rule" required maxLength={500} rows={3} value={rule} onChange={e => setRule(e.target.value)} />
        <button disabled={!song || !rule.trim() || busy}>{busy ? 'Sending…' : 'Send suggestion'}</button>
      </fieldset>
      {(error || state.error) && <p className="error" role="alert">{error || state.error}</p>}
      {status && <p role="status">{status}</p>}
    </form>
  </details>;
}
