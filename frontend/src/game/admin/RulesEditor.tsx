import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Search, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ApiError, errorText, publicApi } from '../api';
import { eventPhase, visiblePlay } from '../core';
import { useClock, usePoll } from '../hooks';
import type { EventConfig, Play } from '../types';
import { getRules, hasRule, saveRule } from './admin-api';
import type { AdminSong, Catalogue, RuleChange, Suggestion } from './admin-api';
import { createRuleSearch, expandTerms, normalize } from './search';
import type { Lexicon, Term } from './search';
import './rules-editor.css';

type Filter = 'All' | 'Missing rules' | 'Completed' | 'Now playing';
type Source = Pick<AdminSong, 'id' | 'name' | 'artist' | 'game_rule'>;
type Failure = { change: RuleChange; message: string; conflict: boolean };
type Undo = RuleChange & { mode: 'undo' };
const PAGE = 80;
const filters: Filter[] = ['All', 'Missing rules', 'Completed', 'Now playing'];

function loadUndo(key: string): Undo | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    if (value?.mode === 'undo' && typeof value.id === 'string' &&
        typeof value.expected_rule === 'string' && typeof value.rule === 'string') return value;
  } catch { /* Undo still works in memory when storage is unavailable. */ }
}

function RuleDialog({ song, text, setText, close, save, suggestions, busy, failure, reload, conflictRule, loadError }: {
  song: AdminSong; text: string; setText: (value: string) => void; close: () => void;
  save: (change: RuleChange) => void; suggestions: Suggestion[]; busy: boolean;
  failure?: Failure; reload: () => void; conflictRule?: string; loadError: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    const viewport = window.visualViewport;
    const resize = () => {
      if (!viewport || viewport.scale !== 1) return;
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      element.style.setProperty('--rules-keyboard-inset', `${inset}px`);
      element.style.setProperty('--rules-dialog-height', `${viewport.height * 0.9}px`);
    };
    resize();
    viewport?.addEventListener('resize', resize);
    viewport?.addEventListener('scroll', resize);
    return () => {
      element.close();
      viewport?.removeEventListener('resize', resize);
      viewport?.removeEventListener('scroll', resize);
    };
  }, []);
  const dirty = text !== song.game_rule;
  const change = { id: song.id, expected_rule: song.game_rule };
  const cannotSave = busy || !!failure?.conflict;
  return <dialog ref={dialog} className="rules-dialog" aria-labelledby="rule-song-title"
    onCancel={event => { event.preventDefault(); close(); }}>
    <div className="rules-dialog-heading">
      <div><h2 id="rule-song-title">{song.name}</h2><p>{song.artist}</p></div>
      <button type="button" className="secondary rules-icon" aria-label="Close rule editor" autoFocus disabled={busy} onClick={close}><X /></button>
    </div>
    <form onSubmit={event => {
      event.preventDefault();
      if (!cannotSave && dirty && text.trim()) save({ ...change, mode: 'edit', rule: text });
    }}>
      <label htmlFor="admin-rule-input">Song rule</label>
      <textarea id="admin-rule-input" value={text} onChange={event => setText(event.target.value)} rows={4} disabled={busy} />
      {text.length > 1900 && <p className="fine">{[...text].length} / 2,000 characters</p>}
      {conflictRule !== undefined && <p className="fine">Current saved rule: {conflictRule || '(no rule)'}</p>}
      {failure && <p className="error" role="alert">Not saved. {failure.message} {loadError}</p>}
      {busy && <p role="status">Saving…</p>}
      <div className="rules-dialog-actions">
        <button disabled={cannotSave || !dirty || !text.trim() || [...text].length > 2000}>
          {busy ? 'Saving…' : failure?.change.mode === 'edit' && !failure.conflict ? 'Retry save' : 'Save rule'}
        </button>
        <button type="button" className="secondary" disabled={busy} onClick={close}>Cancel</button>
        {hasRule(song) && <button type="button" className="secondary" disabled={cannotSave} onClick={() => {
          if (failure?.change.clear || window.confirm(`Clear the rule for ${song.name}?`)) {
            save({ ...change, mode: 'edit', rule: '', clear: true });
          }
        }}>{failure?.change.clear && !failure.conflict ? 'Retry clear' : 'Clear rule'}</button>}
        {failure?.conflict && <button type="button" className="secondary" disabled={busy} onClick={reload}>Reload saved rule</button>}
      </div>
    </form>
    {!!suggestions.length && <section className="rules-suggestions">
      <h3>Public suggestions ({suggestions.length})</h3>
      {suggestions.map(suggestion => <div key={suggestion.id} className="rules-suggestion">
        <p>{suggestion.rule}</p>
        <button type="button" className="secondary" disabled={cannotSave} onClick={() => {
          const retry = failure?.change.suggestion === suggestion.id;
          if (!retry && (dirty || hasRule(song)) && !window.confirm(dirty
            ? 'Accept this suggestion and discard your unsaved changes?' : 'Replace the saved rule with this suggestion?')) return;
          save({ ...change, mode: 'accept', rule: suggestion.rule, suggestion: suggestion.id });
        }}>{failure?.change.suggestion === suggestion.id && !failure.conflict ? 'Retry accept' : 'Accept'}</button>
      </div>)}
    </section>}
  </dialog>;
}

export default function RulesEditor({ userId, eventConfig, onDenied }: {
  userId: string; eventConfig?: EventConfig; onDenied: () => void;
}) {
  const [catalogue, setCatalogue] = useState<Catalogue>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('All');
  const [sort, setSort] = useState('artist');
  const [limit, setLimit] = useState(PAGE);
  const [draft, setDraft] = useState<{ id: string; text: string }>();
  const [conflictRule, setConflictRule] = useState<string>();
  const [change, setChange] = useState<RuleChange>();
  const saving = useRef(false);
  const [failure, setFailure] = useState<Failure>();
  const [undo, setUndo] = useState<Undo>();
  const [status, setStatus] = useState('');
  const [related, setRelated] = useState(false);
  const tableScroll = useRef(0);
  const [source, setSource] = useState<Source>();
  const [relatedQuery, setRelatedQuery] = useState('');
  const [within, setWithin] = useState('');
  const [relatedFilter, setRelatedFilter] = useState<Filter>('Missing rules');
  const [relatedLimit, setRelatedLimit] = useState(PAGE);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [added, setAdded] = useState<string[]>([]);
  const [newWord, setNewWord] = useState('');
  const [lexicon, setLexicon] = useState<Lexicon>();
  const [lexiconError, setLexiconError] = useState(false);
  const now = useClock();
  const history = usePoll<Play[]>(filter === 'Now playing' && !related ? 'admin-now-playing' : '',
    signal => publicApi('/history', undefined, 'GET', signal), 5000);
  const delay = useMemo(() => {
    try { return Number(localStorage.getItem('standalone-delay') || 30); } catch { return 30; }
  }, []);
  const play = eventConfig && eventPhase(eventConfig, now) === 'live' && !history.error && !history.stale
    ? visiblePlay(history.data || [], delay, now) : undefined;
  const undoKey = (event: string) => `rule-editor-undo:${userId}:${event}`;

  useEffect(() => {
    const controller = new AbortController();
    getRules(controller.signal).then(data => {
      if (controller.signal.aborted) return;
      setCatalogue(data);
      setUndo(loadUndo(`rule-editor-undo:${userId}:${data.event}`));
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && [401, 403].includes(error.status)) onDenied();
      else setLoadError(errorText(error));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [userId, onDenied]);
  useEffect(() => {
    if (!related || lexicon || lexiconError) return;
    const controller = new AbortController();
    fetch('/rules-wordnet-3.1.json', { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error('WordNet unavailable');
      return response.json();
    }).then(data => setLexicon(data.index)).catch(() => {
      if (!controller.signal.aborted) setLexiconError(true);
    });
    return () => controller.abort();
  }, [related, lexicon, lexiconError]);

  const songs = catalogue?.songs;
  const selected = songs?.find(song => song.id === draft?.id);
  const dirty = !!draft && !!selected && draft.text !== selected.game_rule;
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const grouped = useMemo(() => {
    const groups = new Map<string, Suggestion[]>();
    for (const suggestion of catalogue?.suggestions || []) {
      const pending = groups.get(suggestion.song) || [];
      pending.push(suggestion);
      groups.set(suggestion.song, pending);
    }
    return groups;
  }, [catalogue?.suggestions]);
  const search = useMemo(() => createRuleSearch(songs || []), [songs]);
  const deferredQuery = useDeferredValue(query);
  const deferredRelated = useDeferredValue(relatedQuery);
  const matching = useMemo(() => {
    const matches = search.text(deferredQuery);
    if (deferredQuery.trim() && sort === 'relevance') return matches;
    return [...matches].sort((a, b) => sort === 'title'
      ? a.name.localeCompare(b.name) || a.artist.localeCompare(b.artist)
      : a.artist.localeCompare(b.artist) || a.name.localeCompare(b.name));
  }, [search, deferredQuery, sort]);
  const terms = useMemo(() => {
    const expanded = expandTerms(source?.game_rule ?? deferredRelated, lexicon || {}, !!source);
    for (const text of added) {
      if (!expanded.some(term => normalize(term.text) === normalize(text))) expanded.push({ text, kind: 'Added', enabled: true });
    }
    return expanded.map(term => ({ ...term, enabled: overrides[normalize(term.text)] ?? term.enabled }));
  }, [source, deferredRelated, lexicon, added, overrides]);
  const matches = useMemo(() => related ? search.related(terms, source?.id) : [], [related, search, terms, source?.id]);
  const withinIds = useMemo(() => new Set(search.text(within).map(song => song.id)), [search, within]);
  const filtered = matching.filter(song => filter === 'Now playing' ? song.id === play?.song
    : filter === 'Missing rules' ? !hasRule(song) : filter === 'Completed' ? hasRule(song) : true);
  const relatedRows = matches.filter(({ song }) => withinIds.has(song.id) &&
    (relatedFilter === 'Missing rules' ? !hasRule(song) : relatedFilter === 'Completed' ? hasRule(song) : true));
  const completed = songs?.filter(hasRule).length || 0;

  function storeUndo(value?: Undo) {
    setUndo(value);
    if (!catalogue) return;
    try {
      if (value) localStorage.setItem(undoKey(catalogue.event), JSON.stringify(value));
      else localStorage.removeItem(undoKey(catalogue.event));
    } catch { /* The in-memory Undo stays usable. */ }
  }
  async function reload() {
    if (saving.current || loading) return;
    setLoading(true);
    setLoadError('');
    try {
      const data = await getRules();
      setCatalogue(data);
      if (catalogue?.event !== data.event) {
        setDraft(undefined);
        setSource(undefined);
        setUndo(loadUndo(undoKey(data.event)));
      } else if (draft) {
        setConflictRule(data.songs.find(song => song.id === draft.id)?.game_rule);
      }
      if (failure?.conflict && failure.change.mode === 'undo') storeUndo();
      setFailure(undefined);
    } catch (error) {
      if (error instanceof ApiError && [401, 403].includes(error.status)) onDenied();
      else setLoadError(errorText(error));
    } finally { setLoading(false); }
  }
  async function mutate(next: RuleChange) {
    if (!catalogue || saving.current || loading) return;
    saving.current = true;
    setChange(next);
    setStatus('');
    setFailure(undefined);
    try {
      const result = await saveRule(catalogue, next);
      setCatalogue({
        ...catalogue, songs: catalogue.songs.map(song => song.id === result.song.id ? result.song : song),
        suggestions: result.suggestion
          ? [...catalogue.suggestions.filter(item => item.id !== result.suggestion!.id),
            ...(result.suggestion.status === 'pending' ? [result.suggestion] : [])]
          : catalogue.suggestions,
      });
      if (next.mode === 'undo') storeUndo();
      else storeUndo({
        id: next.id, mode: 'undo', rule: next.expected_rule, expected_rule: result.song.game_rule,
        clear: !next.expected_rule.trim(), suggestion: next.suggestion,
      });
      setStatus(`${next.mode === 'copy' ? 'Copied to' : next.mode === 'undo' ? 'Undone for' : 'Saved for'} ${result.song.name}`);
      if (draft?.id === next.id) setDraft(undefined);
    } catch (error) {
      if (error instanceof ApiError && [401, 403].includes(error.status)) onDenied();
      else setFailure({ change: next, message: errorText(error), conflict: error instanceof ApiError && error.status === 409 });
    } finally {
      saving.current = false;
      setChange(undefined);
    }
  }
  function closeEditor() {
    if (saving.current || (dirty && !window.confirm('Discard your unsaved changes?'))) return;
    if (failure?.change.id === draft?.id) setFailure(undefined);
    setDraft(undefined);
  }
  function openEditor(song: AdminSong) {
    setConflictRule(undefined);
    setDraft({ id: song.id, text: song.game_rule });
  }
  function startRelated(song?: AdminSong) {
    if (!related) tableScroll.current = window.scrollY;
    setSource(song);
    setRelatedQuery('');
    setRelatedFilter('Missing rules');
    setWithin('');
    setRelatedLimit(PAGE);
    setOverrides({});
    setAdded([]);
    setRelated(true);
    requestAnimationFrame(() => window.scrollTo(0, 0));
  }
  function backToText() {
    if (!related) return;
    setRelated(false);
    requestAnimationFrame(() => window.scrollTo(0, tableScroll.current));
  }
  function copy(song: AdminSong) {
    if (!source || song.id === source.id) return;
    if (hasRule(song) && !window.confirm(`Replace the existing rule for ${song.name}?\n\n${song.game_rule}`)) return;
    void mutate({ id: song.id, rule: source.game_rule, expected_rule: song.game_rule, mode: 'copy' });
  }
  function renderRow(song: AdminSong, reason?: string) {
    const count = grouped.get(song.id)?.length || 0;
    return <tr key={song.id}>
      <th scope="row">{song.name}<span className="rules-artist-stacked">{song.artist}</span>{reason && <small>Matched {reason}</small>}</th>
      <td className="rules-artist-column">{song.artist}</td>
      <td>
        <button className="rules-cell" onClick={() => openEditor(song)} disabled={!!change}
          aria-label={`${hasRule(song) ? 'Edit' : 'Add'} rule for ${song.name}${count ? `, ${count} pending suggestions` : ''}`}>
          {hasRule(song) ? song.game_rule : '+ Add rule'}
          {!!count && <span className="rules-badge">{count} {count === 1 ? 'suggestion' : 'suggestions'}</span>}
        </button>
        {!related && hasRule(song) && <button className="secondary rules-small" onClick={() => startRelated(song)} aria-label={`Find similar songs for ${song.name}`}>Find similar</button>}
        {related && source && source.game_rule !== song.game_rule && <button className="secondary rules-small" onClick={() => copy(song)}
          disabled={!!change || loading || failure?.change.id === song.id && failure.conflict}
          aria-label={`${hasRule(song) ? 'Replace' : 'Copy'} rule for ${song.name}`}>
          {change?.id === song.id ? 'Saving…' : hasRule(song) ? 'Replace rule' : 'Copy rule'}
        </button>}
      </td>
    </tr>;
  }

  const visibleRows = related ? relatedRows.slice(0, relatedLimit).map(({ song, reason }) => renderRow(song, reason))
    : filtered.slice(0, limit).map(song => renderRow(song));
  const dialogFailure = selected && failure?.change.id === selected.id ? failure : undefined;
  const globalFailure = failure && !dialogFailure ? failure : undefined;
  return <main className="rules-admin">
    <header className="rules-header">
      <Link className="back" to="/"><ArrowLeft aria-hidden="true" /> Home</Link>
      <h1>Edit game rules {catalogue && <small>{catalogue.year}</small>}</h1>
      {songs && <p>{completed} / {songs.length} complete · {songs.length - completed} left</p>}
    </header>
    {loadError && <div className="error" role="alert">{loadError} <button className="secondary rules-small" onClick={() => void reload()} disabled={loading}>Retry catalogue</button></div>}
    {!catalogue ? loading && <p role="status">Loading catalogue…</p> : <>
      <div className="rules-modes" role="group" aria-label="Search mode">
        <button className="secondary" aria-pressed={!related} onClick={backToText}>Text search</button>
        <button className="secondary" aria-pressed={related} onClick={() => { if (!related) startRelated(); }}>Related search</button>
        <button className="secondary" disabled={loading || !!change} onClick={() => void reload()}>{loading ? 'Refreshing…' : 'Refresh'}</button>
      </div>
      {related && <section className="rules-related" aria-label="Related search terms">
        {source ? <div className="rules-source"><strong>{source.name} · {source.artist}</strong><p>{source.game_rule}</p>
          <button className="secondary rules-small" onClick={() => startRelated()}>Start a word search</button>
        </div> : <label>Related word or phrase<input type="search" maxLength={120} value={relatedQuery} onChange={event => {
          setRelatedQuery(event.target.value); setOverrides({}); setRelatedLimit(PAGE);
        }} /></label>}
        {!lexicon && <p className="fine" role="status">{lexiconError
          ? <>WordNet unavailable. Manual terms and the concept map still work. <button className="secondary rules-small" onClick={() => setLexiconError(false)}>Retry WordNet</button></>
          : 'Loading WordNet…'}</p>}
        {!!terms.length && <div className="rules-chips" role="group" aria-label="Related terms">
          {terms.map((term: Term) => <div className="rules-chip" key={normalize(term.text)}>
            <button className="secondary" aria-pressed={term.enabled}
              onClick={() => setOverrides(old => ({ ...old, [normalize(term.text)]: !term.enabled }))}>
              {term.text}<small>{term.kind}</small>
            </button>
            {term.kind === 'Added' && <button className="secondary" aria-label={`Remove ${term.text}`}
              onClick={() => setAdded(old => old.filter(word => word !== term.text))}><X aria-hidden="true" /></button>}
          </div>)}
        </div>}
        <form className="rules-add-term" onSubmit={event => {
          event.preventDefault();
          const word = normalize(newWord);
          if (!word) return;
          if (!terms.some(term => normalize(term.text) === word)) setAdded(old => [...old, newWord.trim()]);
          setOverrides(old => ({ ...old, [word]: true }));
          setNewWord('');
        }}>
          <input aria-label="Add search word" placeholder="Add a search word" value={newWord} maxLength={80} onChange={event => setNewWord(event.target.value)} />
          <button className="secondary" disabled={!normalize(newWord)}>Add</button>
        </form>
      </section>}
      <div className="rules-toolbar">
        <div className="rules-search"><Search aria-hidden="true" /><input type="search" maxLength={120}
          placeholder={related ? 'Search within results' : 'Search song, artist or rule'}
          aria-label={related ? 'Search within results' : 'Search song, artist or rule'}
          value={related ? within : query} onChange={event => {
            if (related) { setWithin(event.target.value); setRelatedLimit(PAGE); }
            else {
              if (!query.trim() && event.target.value.trim()) setSort('relevance');
              setQuery(event.target.value); setLimit(PAGE);
            }
          }} /></div>
        <div className="rules-filters" role="group" aria-label="Filter songs">
          {(related ? filters.slice(0, 3) : filters).map(item => <button className="secondary" key={item}
            aria-pressed={(related ? relatedFilter : filter) === item} onClick={() => {
              if (related) { setRelatedFilter(item); setRelatedLimit(PAGE); }
              else { setFilter(item); setLimit(PAGE); if (item === 'Now playing') setQuery(''); }
            }}>{item}</button>)}
          {!related && <select aria-label="Sort songs" value={sort} onChange={event => setSort(event.target.value)}>
            <option value="artist">Artist A–Z</option><option value="title">Title A–Z</option><option value="relevance">Relevance</option>
          </select>}
        </div>
      </div>
      {!!visibleRows.length && <table className="rules-table"><colgroup><col className="rules-song-column" /><col className="rules-artist-column" /><col /></colgroup>
        <thead><tr><th scope="col">Song<span className="rules-artist-stacked"> / Artist</span></th><th scope="col" className="rules-artist-column">Artist</th><th scope="col">Rule</th></tr></thead>
        <tbody>{visibleRows}</tbody>
      </table>}
      {!visibleRows.length && <p role="status">{!related && filter === 'Now playing'
        ? history.error || (play ? `No catalogue match for ${play.title}` : 'No countdown song is playing yet.')
        : related && !terms.length ? 'Enter a word or phrase to find related songs.' : 'No matching songs.'}</p>}
      {visibleRows.length < (related ? relatedRows.length : filtered.length) && <button className="secondary rules-more"
        onClick={() => related ? setRelatedLimit(n => n + PAGE) : setLimit(n => n + PAGE)}>Show more songs</button>}
    </>}
    {(status || undo || globalFailure || change && !draft) && <aside className="rules-feedback" aria-label="Rule save status">
      {globalFailure ? <p role="alert">Not saved for {songs?.find(song => song.id === globalFailure.change.id)?.name || 'this song'}. {globalFailure.message}</p>
        : <p role="status">{change ? 'Saving…' : status || 'Last change can be undone'}</p>}
      {globalFailure && <button className="secondary rules-small" disabled={loading || !!change} onClick={() => {
        if (globalFailure.conflict) void reload(); else void mutate(globalFailure.change);
      }}>{globalFailure.conflict ? 'Reload catalogue' : 'Retry'}</button>}
      {undo && (!globalFailure || globalFailure.change.mode !== 'undo') && <button className="secondary rules-small"
        disabled={!!change || !!draft || loading} onClick={() => void mutate(undo)}>Undo</button>}
    </aside>}
    {draft && selected && <RuleDialog song={selected} text={draft.text} busy={!!change || loading}
      setText={text => setDraft({ ...draft, text })} close={closeEditor} save={next => void mutate(next)}
      suggestions={grouped.get(selected.id) || []} failure={dialogFailure} reload={() => void reload()} conflictRule={conflictRule} loadError={loadError} />}
  </main>;
}
