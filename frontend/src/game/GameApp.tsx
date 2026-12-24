import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, Copy as CopyIcon, Expand, Eye, EyeOff, Headphones, LogOut, Minimize, Pause, Pencil, Play as PlayIcon, Settings, Sparkles, Users, X } from 'lucide-react';
import QRCode from 'qrcode';
import { api, API_URL, ApiError, errorText, guest, pb, publicApi } from './api';
import { eventPhase, matchVotes, playedIds, searchSongs, visiblePlay } from './core';
import { useCatalogue, useClock, useEvent, useGuestTransfer, useIdentity, usePoll, useRealtime } from './hooks';
import { count_msg, group, individual, no_match } from './rules';
import type { EventConfig, Game, GameSummary, Identity, Match, Play, Song } from './types';
import { useLiveHlsAudio } from '../hooks/useLiveHlsAudio';
import { APP_BASE_PATH, appUrl } from './deployment';
import { isAppPath, launchedPreviewRedirect } from './routing';
import LegalPage, { LegalLinks } from './LegalPages';
import RuleSuggestions from './RuleSuggestions';
import { canFullscreen, fullscreenElement, toggleFullscreen } from './browser-compat';
import './game.css';

const OcrImport = lazy(() => import('./OcrImport'));
const RulesEditor = lazy(() => import('./admin/RulesEditor'));
type AppState = ReturnType<typeof useEvent> & ReturnType<typeof useIdentity> & { catalogue: Song[]; catalogueError: string; transfer: ReturnType<typeof useGuestTransfer>; radio: ReturnType<typeof useLiveHlsAudio> };
const Context = createContext<AppState | null>(null);
function useApp() { const c = useContext(Context); if (!c) throw new Error('Missing app context.'); return c; }
function Notice({ text }: { text?: string }) { return text ? <p role="alert" className="error">{text}</p> : null; }
function ConnectionCheck() {
  return <a className="subtle" href={`/connection-check.html?api=${encodeURIComponent(API_URL)}`}>Check this device's connection</a>;
}
function RadioButton({ compact = false }: { compact?: boolean }) {
  const { radio } = useApp();
  return <button className={compact ? 'icon-button' : 'radio-button'} onClick={radio.toggle} aria-label={radio.isPlaying ? 'Pause radio' : 'Play radio'}>
    {radio.isPlaying ? <Pause aria-hidden="true" /> : <PlayIcon aria-hidden="true" />}
  </button>;
}
function RadioError() {
  const { radio } = useApp();
  return radio.error ? <p className="audio-error" role="alert">{radio.error}</p> : null;
}
function SignOutButton({ compact = false }: { compact?: boolean }) {
  const { user } = useApp(); const [confirming, setConfirming] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current; if (!element) return;
    if (confirming) {
      if (typeof element.showModal === 'function') element.showModal(); else element.setAttribute('open', '');
    } else if (typeof element.close === 'function') element.close(); else element.removeAttribute('open');
  }, [confirming]);
  if (!user) return null;
  return <>
    <button className="subtle" aria-label={`Sign out ${user.name}`} onClick={() => { if (user.guest) setConfirming(true); else pb.authStore.clear(); }}>{compact ? 'Sign out' : `Sign out ${user.name}`}</button>
    <dialog ref={dialog} className="confirmation-dialog" aria-labelledby="guest-signout-title" onCancel={e => { e.preventDefault(); setConfirming(false); }}>
      <h2 id="guest-signout-title">Sign out as a guest?</h2>
      <p>You haven't linked an account. Signing out may lose your access to your games and votes on this device.</p>
      <p>Sign in first if you'd like to keep them and come back later.</p>
      <Link className="button" to="/login?next=%2F" onClick={() => setConfirming(false)}>Sign in to keep my games</Link>
      <button className="secondary" autoFocus onClick={() => setConfirming(false)}>Stay signed in</button>
      <button className="subtle" onClick={() => { pb.authStore.clear(); setConfirming(false); }}>Sign out anyway</button>
    </dialog>
  </>;
}
function DisplayNameEditor({ onSaved }: { onSaved: () => void }) {
  const { user, updateIdentity } = useApp();
  const [editing, setEditing] = useState(false), [name, setName] = useState(''), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [status, setStatus] = useState('');
  const saving = useRef(false);
  if (!user) return null;
  return <>
    {!editing && <button className="subtle name-edit-button" aria-label="Change display name" onClick={() => { setName(user.name); setError(''); setStatus(''); setEditing(true); }}><Pencil aria-hidden="true" />Change name</button>}
    {editing && <form className="display-name-form" aria-label="Change display name" onSubmit={e => {
      e.preventDefault(); if (saving.current) return;
      const trimmed = name.trim();
      if (!trimmed || trimmed.length > 60) { setError('Enter a name of 1-60 characters.'); return; }
      if (trimmed === user.name) { setEditing(false); return; }
      saving.current = true; setBusy(true); setError('');
      void api<Identity>('/me', { name: trimmed }, 'PATCH').then(identity => {
        updateIdentity(identity); onSaved(); setEditing(false); setStatus('Your name has been updated.');
      }).catch(e => setError(e instanceof ApiError && e.status === 404
        ? import.meta.env.DEV ? 'Restart the local game server to enable name changes, then try again.' : 'Name changes are temporarily unavailable. Your current name has been kept.'
        : errorText(e))).finally(() => { saving.current = false; setBusy(false); });
    }}>
      <label>Display name<input autoFocus disabled={busy} required maxLength={60} value={name} onChange={e => setName(e.target.value)} autoComplete="nickname" /></label>
      <p className="fine">This changes your name in all your games.</p>
      <div className="name-edit-actions"><button disabled={busy || !name.trim()}>{busy ? 'Saving name...' : 'Save name'}</button><button className="secondary" type="button" disabled={busy} onClick={() => { setEditing(false); setError(''); }}>Cancel</button></div>
      <Notice text={error} />
    </form>}
    {status && <p className="name-save-status" role="status">{status}</p>}
  </>;
}
function QR({ value, label = 'Scan to join', caption = true }: { value: string; label?: string; caption?: boolean }) {
  const [src, setSrc] = useState('');
  useEffect(() => { let live = true; QRCode.toDataURL(value, { width: 180, margin: 2, errorCorrectionLevel: 'M' }).then(s => { if (live) setSrc(s); }).catch(() => {}); return () => { live = false; }; }, [value]);
  return src ? <figure className="qr"><img src={src} alt={label} />{caption && <figcaption>{label}</figcaption>}</figure> : null;
}
function Copy({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false), [error, setError] = useState('');
  return <><button className="secondary" onClick={() => { void navigator.clipboard.writeText(text).then(() => { setCopied(true); setError(''); }).catch(() => setError('Copy is unavailable. Select the invite link below.')); }}>{copied ? <Check aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}{copied ? 'Copied!' : label}</button>{error && <><Notice text={error} /><input aria-label="Invite link" readOnly value={text} onFocus={e => e.target.select()} /></>}</>;
}
function Frame({ children, title, backTo = '/', backLabel, className = '' }: { children: React.ReactNode; title: string; backTo?: string; backLabel?: string; className?: string }) {
  return <main className={`panel ${className}`}><div className="panel-toolbar"><Link className="back" to={backTo}><ArrowLeft aria-hidden="true" />{backLabel ?? (backTo === '/' ? 'Home' : 'Back to game')}</Link><RadioButton /></div><RadioError /><h1>{title}</h1>{children}</main>;
}
function Countdown({ startsAt }: { startsAt: string }) {
  const now = useClock();
  const left = Math.max(0, Date.parse(startsAt) - now);
  const units = [
    { label: 'days', value: Math.floor(left / 86400000) },
    { label: 'hours', value: Math.floor(left / 3600000) % 24 },
    { label: 'mins', value: Math.floor(left / 60000) % 60 },
    { label: 'secs', value: Math.floor(left / 1000) % 60 },
  ];
  const first = left >= 86400000 ? 0 : 1;
  return <div className="countdown" aria-label="Time until countdown">
    {units.slice(first, first + 3).map(({ label, value }, index) => <span key={label}>
      <strong>{String(value).padStart(index ? 2 : 1, '0')}</strong>{label}
    </span>)}
  </div>;
}
function EventMessage({ event }: { event: EventConfig }) {
  const now = useClock(); const phase = eventPhase(event, now);
  if (phase === 'finished') return <div className="event-message"><h2>{event.finished_message}</h2></div>;
  if (phase === 'unavailable') return <p>The game is taking a break. Check back soon.</p>;
  if (phase === 'live') return <p className="live-pill">Hottest 100 live</p>;
  return <div className="event-message"><Countdown startsAt={event.starts_at} />
    <p>{new Date(event.starts_at).toLocaleString('en-AU', { dateStyle: 'full', timeStyle: 'short' })}</p></div>;
}
function Home() {
  const { event, online, user, canEditRules, catalogue, catalogueError } = useApp(); const [code, setCode] = useState('');
  const [gamesOpen, setGamesOpen] = useState(false);
  const location = useLocation();
  const memberships = usePoll<GameSummary[]>(user ? `my-games:${user.id}` : '', signal => api('/my-games', undefined, 'GET', signal), 15000);
  const myGames = user && !memberships.error && !memberships.stale ? memberships.data || [] : [];
  const hosted = myGames.find(game => game.owner === user?.id);
  const rejoining = myGames.some(game => game.game_code === code.trim().toLowerCase());
  const navigate = useNavigate(); const phase = event && eventPhase(event);
  const canPlay = online && phase !== 'finished' && phase !== 'unavailable';
  return <main className="panel home"><div className="home-radio"><RadioButton /></div><RadioError /><h1>Hottest 100<br /><span>The Game</span></h1>
    {event && <EventMessage event={event} />}
    {location.state?.notice && <p className="home-notice" role="status">{location.state.notice}</p>}
    {canPlay && <>
      <form onSubmit={e => { e.preventDefault(); if (code.trim()) navigate(`/${rejoining ? 'game' : 'join'}/${encodeURIComponent(code.trim().toLowerCase())}`); }}>
        <div className="inline">
          <div className="home-code-field" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setGamesOpen(false); }} onKeyDown={e => { if (e.key === 'Escape') setGamesOpen(false); }}>
            <input id="game-code" aria-label="Game code" autoComplete="off" autoCapitalize="none" autoCorrect="off" maxLength={30} placeholder={myGames.length ? 'Enter code or choose a game' : 'Enter code'} value={code} onFocus={() => { if (myGames.length) setGamesOpen(true); }} onChange={e => { setCode(e.target.value); setGamesOpen(false); }} required />
            {!!myGames.length && <button className="home-games-toggle" type="button" aria-label="Choose one of your games" aria-expanded={gamesOpen} aria-controls="home-member-games" onClick={() => setGamesOpen(value => !value)}><ChevronDown aria-hidden="true" /></button>}
            {gamesOpen && !!myGames.length && <ul className="home-member-games" id="home-member-games" aria-label="Your games">{myGames.map(game => <li key={game.id}><button type="button" onClick={() => { setCode(game.game_code); setGamesOpen(false); }}>{game.game_code}<span>{game.owner === user?.id ? 'Hosting' : 'Joined'}</span></button></li>)}</ul>}
          </div>
          <button>{rejoining ? 'Rejoin game' : 'Join game'}<ArrowRight aria-hidden="true" /></button>
        </div>
      </form>
      <div className="home-actions">
        <Link className="button secondary" to="/play"><PlayIcon aria-hidden="true" />Just the drinking rules</Link>
        <Link className="button" to={hosted ? `/game/${hosted.game_code}` : user && !user.guest ? '/new' : '/login?next=/new'}><Users aria-hidden="true" />{hosted ? 'Resume hosting' : 'Host a game'}</Link>
      </div>
    </>}
    {!online && phase !== 'finished' && <p role="status" className="muted">{phase === 'live' ? 'The game server is unavailable. Reconnecting…' : 'Party setup will be available when the game server is online.'}</p>}
    {event && online && <RuleSuggestions songs={catalogue} catalogueError={catalogueError} year={event.year} />}
    {!online && <ConnectionCheck />}
    <nav className="home-links" aria-label="More options">
      <div className="home-auth">
        {canPlay && (!user || user.guest) && <Link className="subtle" to="/login?next=%2F" aria-label={user?.guest ? 'Sign in to keep your games' : 'Sign in to find your games'}>Sign in</Link>}
        <SignOutButton compact />
      </div>
      <Link className="subtle" to="/how-to-play">How to play</Link>
      {canEditRules && <Link className="subtle" to="/admin/rules">Edit game rules</Link>}
      {canPlay && <Link className="subtle" to="/pair">TV mode</Link>}
    </nav>
    <LegalLinks />
  </main>;
}
function AdminRulesRoute() {
  const { user, ready, canEditRules, forgetRuleAccess, event } = useApp();
  if (canEditRules && user) {
    return <Suspense fallback={<main className="panel" role="status">Loading rules editor…</main>}>
      <RulesEditor key={user.id} userId={user.id} eventConfig={event} onDenied={forgetRuleAccess} />
    </Suspense>;
  }
  if (!ready) return <main className="panel" role="status">Checking access…</main>;
  if (!user || user.guest) return <Navigate to="/login?next=%2Fadmin%2Frules" replace />;
  return <Navigate to="/" state={{ notice: 'This account does not have access to edit game rules.' }} replace />;
}
function HowToPlay() {
  const location = useLocation();
  const from = location.state?.from;
  const backTo = typeof from === 'string' && (/^\/(game|display)\/[^/]+$/.test(from) || from === '/play') ? from : '/';
  return <Frame title="How to play" backTo={backTo} className="how-to-play"><HowToPlayCopy /></Frame>;
}
function HowToPlayCopy() {
  const [example, setExample] = useState(0);
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => setExample(value => (value + 1) % 2), 7500);
    return () => window.clearInterval(timer);
  }, [paused]);
  const examples = [
    { label: 'Your votes', rule: 'Alex can only whisper until the next song.', extra: 'Forget? Take a sip.', explanation: 'Alex voted for this song, so Alex gets an extra challenge.' },
    { label: 'Song rule', rule: 'Drink if you own airpods', extra: '', explanation: 'This song rule applies to everyone, whether they voted for the song or not.' },
  ];
  const active = examples[example];
  return <>
    <p className="how-intro">A drinking game for triple j's Hottest 100.</p>
    <figure className="how-demo">
      <div className="how-demo-screen" role="img" aria-label={`Example game: party code winter. ${active.label}: ${active.rule} ${active.extra} Headphones On by Addison Rae is playing. Alex, Sam and Jess are in the party.`}>
        <div className="how-demo-header" aria-hidden="true"><div><span>Game code</span><strong>winter</strong></div><div className="how-demo-controls"><PlayIcon /><Settings /></div></div>
        <div className="how-demo-stage" aria-hidden="true"><div className="how-demo-rule" key={example}><span className="eyebrow">{active.label}</span><p>{active.rule}</p><span className="how-demo-extra">{active.extra || '\u00a0'}</span></div></div>
        <div className="how-demo-footer" aria-hidden="true"><strong>Headphones On</strong><span>Addison Rae</span><div>Alex <b>1/10</b><span>Sam <b>0/10</b></span>Jess <b>0/10</b></div></div>
      </div>
      <figcaption><p className="how-demo-caption">{active.explanation}</p><div className="how-demo-switcher" role="group" aria-label="Example rules">
        {examples.map((item, index) => <button key={item.label} className="secondary" aria-pressed={example === index} onClick={() => { setExample(index); setPaused(true); }}>{item.label}</button>)}
        <button className="secondary how-demo-pause" aria-label={paused ? 'Play example rotation' : 'Pause example rotation'} onClick={() => setPaused(value => !value)}>{paused ? <PlayIcon aria-hidden="true" /> : <Pause aria-hidden="true" />}</button>
      </div></figcaption>
    </figure>
    <ol className="how-steps">
      <li><span className="how-icon"><Headphones aria-hidden="true" /></span><div><h2>Listen together</h2><p>Get your mates together, put the game on the TV and get listening in.</p></div></li>
      <li><span className="how-icon"><BookOpen aria-hidden="true" /></span><div><h2>Follow the rules</h2><p>As each song plays, a rule or challenge appears for the group.</p></div></li>
      <li><span className="how-icon"><Sparkles aria-hidden="true" /></span><div><h2>Your pick, your challenge</h2><p>If you voted for the song, you get an extra challenge.</p></div></li>
    </ol>
    <p className="how-footnote">Didn't vote? *cough* bitch I guess you can still play along.</p>
  </>;
}
function SignIn() {
  const { local, user, transfer } = useApp(); const [query] = useSearchParams(); const navigate = useNavigate();
  const [providers, setProviders] = useState<string[]>([]), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [providersReady, setProvidersReady] = useState(false);
  const [otpEnabled, setOtpEnabled] = useState(false), [email, setEmail] = useState(''), [code, setCode] = useState('');
  const [otp, setOtp] = useState<{ id: string; email: string; sentAt: number }>();
  const [emailStatus, setEmailStatus] = useState('');
  const [emailExpanded, setEmailExpanded] = useState(false);
  const now = useClock();
  const resendSeconds = otp ? Math.max(0, Math.ceil((otp.sentAt + 60000 - now) / 1000)) : 0;
  const requested = query.get('next') || '/'; const next = requested.startsWith('/') && !requested.startsWith('//') ? requested : '/';
  const hosting = next.startsWith('/new');
  const returnToParty = next.startsWith('/settings/') || next.startsWith('/game/');
  useEffect(() => { void pb.collection('users').listAuthMethods().then(m => {
    const available = m.oauth2?.providers.map(p => p.name).filter(name => name === 'google') || [];
    setProviders(available);
    setOtpEnabled(m.otp?.enabled === true);
    if (m.otp?.enabled && !available.includes('google')) setEmailExpanded(true);
  }).catch(e => setError(errorText(e))).finally(() => setProvidersReady(true)); }, []);
  async function sendCode() {
    if (busy || resendSeconds > 0) return;
    const address = email.trim();
    if (!address) return;
    setBusy(true); setError(''); setEmailStatus('');
    try {
      const result = await pb.collection('users').requestOTP(address);
      setOtp({ id: result.otpId, email: address, sentAt: Date.now() }); setCode('');
      setEmailExpanded(true);
      setEmailStatus('Code requested. Check your inbox and your junk or spam folder.');
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }
  async function verifyCode() {
    if (busy || !otp || !/^\d{8}$/.test(code)) return;
    setBusy(true); setError('');
    try {
      if (user?.guest) transfer.prepare(user);
      const auth = await pb.collection('users').authWithOTP(otp.id, code);
      await transfer.complete(auth.record.id); navigate(next);
    } catch (e) {
      setError(typeof e === 'object' && e !== null && 'status' in e && e.status === 400
        ? 'That code is invalid or expired. Check the code or request a new one.' : errorText(e));
    } finally { setBusy(false); }
  }
  function login(provider: string) {
    setBusy(true); setError('');
    try { if (user?.guest) transfer.prepare(user); }
    catch (e) { setBusy(false); setError(errorText(e)); return; }
    // Invoke directly in the click handler to preserve Safari popup permission.
    void pb.collection('users').authWithOAuth2({ provider }).then(async auth => {
      await transfer.complete(auth.record.id); navigate(next);
    }).catch(e => setError(errorText(e))).finally(() => setBusy(false));
  }
  return <Frame title={hosting ? 'Sign in to host' : 'Sign in'} backTo={returnToParty ? next : '/'} backLabel={returnToParty ? 'Back to party' : 'Home'}><p>{hosting ? 'Friends can join your game without signing in.' : 'Sign in to return to your games and votes, including on another device.'}</p>
    {user && !user.guest && !transfer.pending && <Link className="button" to={next}>{hosting ? 'Continue hosting' : 'Continue'}<ArrowRight aria-hidden="true" /></Link>}
    {(!providersReady || providers.includes('google') || !otpEnabled) && <button disabled={busy || !providers.includes('google')} onClick={() => login('google')}>Continue with Google</button>}
    {otpEnabled && <details className="email-signin" open={emailExpanded} onToggle={e => setEmailExpanded(e.currentTarget.open)}>
      <summary>{providers.includes('google') ? 'Use email instead' : 'Sign in with email'}<ChevronDown aria-hidden="true" /></summary>
      {!otp ? <form onSubmit={e => { e.preventDefault(); void sendCode(); }}>
        <label>Email address<input type="email" autoComplete="email" required maxLength={254} value={email} disabled={busy} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" /></label>
        <button disabled={busy || !email.trim()}>{busy ? 'Requesting code...' : 'Email me a sign-in code'}</button>
      </form> : <>
        <p>Check your email at <strong>{otp.email}</strong>.</p>
        <p className="fine">Can't find it? Check your junk or spam folder. Codes expire after 10 minutes.</p>
        <form onSubmit={e => { e.preventDefault(); void verifyCode(); }}>
          <label>Sign-in code<input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" maxLength={8} required autoFocus value={code} disabled={busy} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))} placeholder="8-digit code" /></label>
          <button disabled={busy || code.length !== 8}>{busy ? 'Signing in...' : 'Sign in with code'}</button>
        </form>
        <button className="secondary" disabled={busy || resendSeconds > 0} onClick={() => void sendCode()}>{resendSeconds > 0 ? `Resend code in ${resendSeconds}s` : 'Resend code'}</button>
        <button className="subtle" disabled={busy} onClick={() => { setOtp(undefined); setCode(''); setError(''); setEmailStatus(''); }}>Use a different email</button>
      </>}
      {emailStatus && <p role="status" className="fine">{emailStatus}</p>}
    </details>}
    {!providersReady && <p className="muted" role="status">Loading sign-in options...</p>}
    {providersReady && !providers.length && !otpEnabled && !error && <p className="muted">Sign-in hasn't been configured on this server yet.</p>}
    {user?.guest && <p className="fine">Your guest memberships will move with you. If your signed-in account already has votes in a game, those votes are kept.</p>}
    {local && import.meta.env.DEV && <button className="secondary" disabled={busy} onClick={() => {
      setBusy(true); setError('');
      try { if (user?.guest) transfer.prepare(user); } catch (e) { setError(errorText(e)); setBusy(false); return; }
      void api<{ token: string; record: Identity }>('/local/host', { name: 'Local host' }).then(async a => {
        pb.authStore.save(a.token, a.record); await transfer.complete(a.record.id); navigate(next);
      }).catch(e => setError(errorText(e))).finally(() => setBusy(false));
    }}>Use local rehearsal host</button>}
    <Notice text={error} />{hosting && <Link className="subtle" to="/play">Just play instead</Link>}
    <LegalLinks />
  </Frame>;
}
function NewGame() {
  const { user, ready } = useApp(); const navigate = useNavigate(); const [query] = useSearchParams(); const pair = query.get('pair'); const [error, setError] = useState(''); const started = useRef(false);
  useEffect(() => {
    if (!ready || started.current || !user || user.guest) return;
    started.current = true; void api<Game>('/games', {}).then(g => navigate(`/control/${g.game_code}${pair ? '?pair=' + encodeURIComponent(pair) : ''}`, { replace: true })).catch(e => { started.current = false; setError(errorText(e)); });
  }, [ready, user, navigate, pair]);
  if (ready && (!user || user.guest)) return <Navigate to={`/login?next=${encodeURIComponent('/new' + (pair ? '?pair=' + pair : ''))}`} replace />;
  return <Frame title="Starting your party"><p role="status">Creating your game…</p><Notice text={error} />{error && <button onClick={() => window.location.reload()}>Try again</button>}</Frame>;
}
function Join() {
  const { code = '' } = useParams();
  return <JoinFlow key={code} />;
}
function JoinFlow() {
  const { code = '' } = useParams(); const { user, ready } = useApp(); const navigate = useNavigate();
  const [name, setName] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const attempted = useRef(false), running = useRef(false);
  const join = useCallback(async () => {
    if (running.current) return;
    attempted.current = true; running.current = true; setBusy(true); setError('');
    try {
      const identity = user || await guest(name);
      const joined = await api<Game>(`/games/${encodeURIComponent(code)}/join`, {});
      const hasVotes = !!joined.players.find(player => player.id === identity.id)?.songs.length;
      navigate(hasVotes ? `/game/${code}` : `/votes/${code}?joining=1`, { replace: true });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) navigate('/', { replace: true, state: { notice: 'That game has closed or the code is incorrect. Check the code and try again.' } });
      else if (e instanceof ApiError && e.status === 401) {
        pb.authStore.clear(); setError('Your saved session has expired. Enter your name to join again.');
      } else setError(errorText(e));
    } finally { running.current = false; setBusy(false); }
  }, [code, user, name, navigate]);
  useEffect(() => { if (ready && user && !attempted.current) void join(); }, [ready, user, join]);
  if (!ready || user) return <Frame title="Joining the game">
    <p role="status">{!ready ? 'Checking your saved session...' : busy || !error ? 'Joining...' : 'The game could not be joined.'}</p>
    <Notice text={error} />{error && <button disabled={busy || !ready} onClick={() => void join()}>Try again</button>}
  </Frame>;
  return <Frame title="Join your mates"><p>Game code: <strong>{code}</strong></p>
    <form onSubmit={e => { e.preventDefault(); void join(); }}>
      <label>Your name<input disabled={busy} required maxLength={60} value={name} onChange={e => setName(e.target.value)} autoComplete="given-name" /></label>
      <button disabled={busy}>{busy ? 'Joining...' : 'Join game'}</button>
    </form><Notice text={error} />
  </Frame>;
}
function useRoom(code: string, displayKey?: string) {
  const { user } = useApp();
  const navigate = useNavigate();
  const state = usePoll<Game>(!code ? '' : displayKey ? `display:${code}` : user ? `room:${code}:${user.id}` : '',
    signal => displayKey ? publicApi(`/display/${encodeURIComponent(code)}`, { key: displayKey }, 'POST', signal) : api(`/games/${encodeURIComponent(code)}`, undefined, 'GET', signal));
  useEffect(() => {
    if (!displayKey && state.data?.game_code) {
      try { localStorage.setItem(`current-game:${API_URL}`, state.data.game_code); }
      catch { /* Pairing still works; the current game just cannot be prioritised. */ }
    }
  }, [displayKey, state.data?.game_code]);
  useEffect(() => {
    if (!code || !(state.failure instanceof ApiError) || ![401, 403, 404].includes(state.failure.status)) return;
    const status = state.failure.status;
    if (displayKey) sessionStorage.removeItem(`display:${code}`);
    if (status === 401) pb.authStore.clear();
    const notice = status === 404 ? 'That game has closed or no longer exists.' : status === 403 ? (displayKey ? 'This screen needs to be paired again.' : 'You are no longer in that game. Ask the host if you need to rejoin.') : 'Your session has expired. Please sign in or join again.';
    navigate('/', { replace: true, state: { notice } });
  }, [state.failure, code, displayKey, navigate]);
  useRealtime(displayKey ? undefined : state.data?.id, state.refresh);
  return state;
}
function GameRadioSync({ game, onSaved }: { game: Game; onSaved: () => void }) {
  const [delay, setDelay] = useState(game.delay), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [status, setStatus] = useState('');
  const saving = useRef(false);
  const savedDelay = useRef(game.delay);
  useEffect(() => { setDelay(game.delay); savedDelay.current = game.delay; }, [game.delay]);
  async function save() {
    if (saving.current || delay === savedDelay.current) return;
    saving.current = true; setBusy(true); setError(''); setStatus('Saving...');
    try {
      await api(`/games/${game.game_code}`, { delay }, 'PATCH');
      savedDelay.current = delay; setStatus('Saved for everyone.'); onSaved();
    } catch (e) { setStatus(''); setError(`Rules delay was not saved. ${errorText(e)}`); }
    finally { saving.current = false; setBusy(false); }
  }
  return <div className="radio-sync">
    <label>Rules delay: {delay} seconds<input disabled={busy} type="range" min="0" max="120" value={delay} onChange={e => { setDelay(Number(e.target.value)); setStatus(''); }} onPointerUp={() => void save()} onKeyUp={e => { if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) void save(); }} onBlur={() => void save()} /></label>
    <p className="muted">Delays the rules, not the radio audio. Increase it if rules appear before you hear the song; decrease it if they appear too late. Applies to everyone in this game.</p>
    {status && <p role="status">{status}</p>}<Notice text={error} />
    {error && <button className="secondary" disabled={busy} onClick={() => void save()}>Retry saving</button>}
  </div>;
}
function DisplaySettings({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const nativeModal = typeof document.createElement('dialog').showModal === 'function';
  const close = () => {
    // Blurring first commits the radio slider before the panel is hidden.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    onClose();
  };
  useEffect(() => {
    const element = dialog.current; if (!element) return;
    if (open) {
      if (typeof element.showModal === 'function') element.showModal(); else element.setAttribute('open', '');
    } else if (typeof element.close === 'function') element.close(); else element.removeAttribute('open');
  }, [open]);
  return <>{open && !nativeModal && <div className="display-settings-backdrop" onClick={close} aria-hidden="true" />}<dialog ref={dialog} className="display-settings" role="dialog" aria-modal="true" aria-label="Display settings" onCancel={e => { e.preventDefault(); close(); }} onClick={e => {
    if (e.target !== e.currentTarget) return;
    const box = e.currentTarget.getBoundingClientRect();
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) close();
  }}>
    <div className="display-settings-heading"><button className="icon-button" aria-label="Close display settings" onClick={close}><X aria-hidden="true" /></button></div>
    {children}
  </dialog></>;
}
function RuleDisplay({ game, history, connected, error, controls = true, refreshGame }: { game?: Game; history: Play[]; connected: boolean; error?: string; controls?: boolean; refreshGame: () => void }) {
  const { event, user } = useApp(); const now = useClock(); const [rotation, setRotation] = useState(0);
  const [localDelay, setLocalDelay] = useState(() => Number(localStorage.getItem('standalone-delay') || 30));
  const [settings, setSettings] = useState(false);
  const [showGameCode, setShowGameCode] = useState(() => localStorage.getItem('hide-game-code') !== 'true');
  const [fullscreen, setFullscreen] = useState(() => !!fullscreenElement());
  const [fullscreenError, setFullscreenError] = useState(false);
  const supportsFullscreen = canFullscreen();
  useEffect(() => {
    const update = () => { setFullscreen(!!fullscreenElement()); setFullscreenError(false); };
    const failed = () => setFullscreenError(true);
    const changes = ['fullscreenchange', 'webkitfullscreenchange'];
    const errors = ['fullscreenerror', 'webkitfullscreenerror'];
    changes.forEach(name => document.addEventListener(name, update));
    errors.forEach(name => document.addEventListener(name, failed));
    return () => {
      changes.forEach(name => document.removeEventListener(name, update));
      errors.forEach(name => document.removeEventListener(name, failed));
    };
  }, []);
  const delay = game?.delay ?? localDelay; const phase = event && eventPhase(event, now);
  const play = visiblePlay(history, phase === 'upcoming' ? 0 : delay, now);
  const hits = playedIds(history, delay, now); const affected = game?.players.filter(p => p.songs.includes(play?.song || '')) || [];
  const hash = (s: string, max: number) => [...s].reduce((total, c) => total + c.charCodeAt(0), 0) % max;
  const rules = play && play.position > 0 ? [
    { label: 'Song rule', text: play.rule || no_match[hash(play.title, no_match.length)] },
    ...(affected.length ? [{ label: 'Your votes', text: affected.map(p => p.name).join(', ') + ' ' + (affected.length > 1 ? group[hash(play.title, group.length)] : individual[hash(play.title, individual.length)]) }] : []),
    ...(count_msg[play.position] ? [{ label: 'Countdown challenge', text: count_msg[play.position] }] : [])
  ] : [];
  useEffect(() => { setRotation(0); const timer = setInterval(() => setRotation(n => n + 1), 7500); return () => clearInterval(timer); }, [play?.id]);
  // One 7.5-second slot on #95, #85, …, #5, after the first round of rules.
  const tagTrack = phase === 'live' && play && play.position % 10 === 5;
  const ruleIndex = tagTrack && rotation > 4 ? rotation - 1 : rotation;
  const active = tagTrack && rotation === 4
    ? { label: 'Your party', text: 'Having fun? Tag @hughs.clues in your story!' }
    : rules[ruleIndex % Math.max(1, rules.length)];
  const joinURL = game ? appUrl(`/join/${game.game_code}`) : '';
  return <main className="display">
    <header className="display-header"><div className="game-invite">{game && showGameCode ? <>
      <div className="display-qr"><QR value={joinURL} caption={false} /></div>
      <div className="invite-text"><span className="eyebrow">Join the party</span><strong>{game.game_code}</strong></div>
    </> : <span>Hottest 100 The Game</span>}</div>
      <div className="display-buttons"><RadioButton compact />
        {supportsFullscreen && <button className="icon-button" aria-label={fullscreen ? 'Exit full screen' : 'Full screen'} title={fullscreen ? 'Exit full screen' : 'Full screen'} onClick={() => {
          setFullscreenError(false);
          void toggleFullscreen().catch(() => setFullscreenError(true));
        }}>{fullscreen ? <Minimize aria-hidden="true" /> : <Expand aria-hidden="true" />}</button>}
        <button className="icon-button" aria-label="Display settings" onClick={() => setSettings(v => !v)}><Settings aria-hidden="true" /></button></div>
    </header>
    {(!connected || error) && <div className="connection" role="status">Reconnecting to the game. Showing the last received update.{error && <span> {error}</span>}</div>}
    <RadioError />
    {fullscreenError && <p className="audio-error" role="status">This browser could not enter or exit full screen. Try its own full-screen option if available.</p>}
    <DisplaySettings open={settings} onClose={() => setSettings(false)}>
      {game && controls && <Link className="button secondary" to={`/settings/${game.game_code}`}><Users aria-hidden="true" />{game.owner === user?.id ? 'Manage party' : 'Players & votes'}</Link>}
      {game && <button className="secondary" onClick={() => {
        const visible = !showGameCode;
        setShowGameCode(visible);
        try { localStorage.setItem('hide-game-code', String(!visible)); } catch { /* Keep the toggle usable if storage is unavailable. */ }
      }}>{showGameCode ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}{showGameCode ? 'Hide game code' : 'Show game code'}</button>}
      <Link className="button secondary" to="/how-to-play" state={{ from: game ? `/${controls ? 'game' : 'display'}/${game.game_code}` : '/play' }}><BookOpen aria-hidden="true" />How to play</Link>
      <Link className="button secondary" to="/"><LogOut aria-hidden="true" />Exit to home</Link>
      {game && controls && game.owner === user?.id && <GameRadioSync game={game} onSaved={refreshGame} />}
      {!game && <div className="radio-sync"><label>Rules delay: {localDelay} seconds<input type="range" min="0" max="120" value={localDelay} onChange={e => { setLocalDelay(Number(e.target.value)); localStorage.setItem('standalone-delay', e.target.value); }} /></label>
        <p className="muted">Delays the rules, not the radio audio. Increase it if rules appear before you hear the song; decrease it if they appear too late. Only affects this browser.</p>
      </div>}
    </DisplaySettings>
    <section className="rule-stage" aria-live="polite">
      {phase === 'live' && active ? <><p className="rule-label">{active.label}</p><FitRule text={active.text} /></> : phase === 'live' ? <><p className="rule-label">Ready when the music is</p><FitRule text={history.length ? 'Syncing with your radio…' : 'Waiting for the next countdown song…'} /></> : event ? <EventMessage event={event} /> : <p>Loading event…</p>}
    </section>
    <footer className="song-footer">
      {play && (phase === 'live' || phase === 'upcoming') && <>
        <div className="song-title">{phase === 'live' && play.position > 0 && <span>#{play.position} </span>}{play.title}</div>
        <div className="song-artist">{play.artist}</div>
        {(phase === 'upcoming' || !play.position) && <div className="fine">(Not part of countdown)</div>}
      </>}
      {game && <div className="players-strip">{game.players.map(p => <span key={p.id}><strong>{p.name}</strong> {p.songs.filter(id => hits.has(id)).length}/{p.songs.length}</span>)}</div>}
    </footer>
  </main>;
}
function FitRule({ text }: { text: string }) {
  const area = useRef<HTMLDivElement>(null), content = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const fit = () => { if (!area.current || !content.current) return;
      let low = 18, high = Math.min(180, area.current.clientWidth / 5); let best = low;
      for (let i = 0; i < 10; i++) { const mid = (low + high) / 2; content.current.style.fontSize = `${mid}px`;
        if (content.current.scrollHeight <= area.current.clientHeight && content.current.scrollWidth <= area.current.clientWidth) { best = mid; low = mid; } else high = mid;
      } content.current.style.fontSize = `${best}px`;
    };
    if (typeof ResizeObserver !== 'function') {
      window.addEventListener('resize', fit); fit(); return () => window.removeEventListener('resize', fit);
    }
    const observer = new ResizeObserver(fit); if (area.current) observer.observe(area.current); fit(); return () => observer.disconnect();
  }, [text]);
  return <div className="rule-fit" ref={area}><p ref={content}>{text}</p></div>;
}
function GamePage({ standalone = false, display = false }: { standalone?: boolean; display?: boolean }) {
  const { code = '' } = useParams(); const { user, ready } = useApp();
  const displayKey = display ? sessionStorage.getItem(`display:${code}`) || '' : undefined;
  const room = useRoom(standalone ? '' : code, displayKey);
  const history = usePoll<Play[]>('history', signal => publicApi('/history', undefined, 'GET', signal), 10000);
  if (display && !displayKey) return <Navigate to="/pair" replace />;
  if (!standalone && !display && ready && !user) return <Navigate to={`/join/${code}`} replace />;
  if (!standalone && !room.data) return <Frame title="Connecting to your party"><p>Loading game…</p><Notice text={room.error} /><Link to={`/join/${code}`}>Join this game</Link></Frame>;
  return <RuleDisplay game={standalone ? undefined : room.data} history={history.data || []} connected={!!history.updated && !history.error && !history.stale && (standalone || (!!room.updated && !room.error && !room.stale))} error={history.error || (!standalone ? room.error : '')} controls={!display} refreshGame={room.refresh} />;
}
function PairScreen() {
  const { online } = useApp(); const navigate = useNavigate(); const [pair, setPair] = useState<{ code: string; secret: string; expires_at: string }>(); const [error, setError] = useState('');
  useEffect(() => { let live = true; void publicApi<{ code: string; secret: string; expires_at: string }>('/pair', {}).then(p => { if (live) setPair(p); }).catch(e => setError(errorText(e))); return () => { live = false; }; }, []);
  useEffect(() => {
    if (!pair) return; let busy = false, stopped = false;
    const timer = setInterval(() => { if (busy) return; if (Date.now() >= Date.parse(pair.expires_at)) { clearInterval(timer); setError('This code expired. Refresh for a new code.'); return; }
      busy = true; void publicApi<{ waiting?: boolean; code?: string; key?: string }>('/pair/status', pair).then(s => {
        if (!stopped && s.code && s.key) { sessionStorage.setItem(`display:${s.code}`, s.key); navigate(`/display/${s.code}`); }
      }).catch(e => { if (!stopped) setError(errorText(e)); }).finally(() => { busy = false; });
    }, 2500); return () => { stopped = true; clearInterval(timer); };
  }, [pair, navigate]);
  return <Frame title="Connect this screen"><p>Scan with a phone that's joined your party, or enter this code under Connect a TV on your party page. Anyone in the party can connect this screen. It gets display access only.</p>
    {(!online || error) && <ConnectionCheck />}
    {pair && <><strong className="pair-code">{pair.code}</strong><QR value={appUrl(`/connect?pair=${encodeURIComponent(pair.code)}`)} label="Connect this TV from your phone" /><p className="fine">Code expires in ten minutes.</p></>}
    {!online && <p>Waiting for the game server…</p>}<Notice text={error} /><button className="secondary" onClick={() => location.reload()}>Get a new code</button>
  </Frame>;
}
function ConnectTV() {
  const { user, ready } = useApp(); const [query] = useSearchParams(); const navigate = useNavigate();
  const [code, setCode] = useState(''), [pairCode, setPairCode] = useState(query.get('pair') || '');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const games = usePoll<GameSummary[]>(user ? `my-games:${user.id}` : '', signal => api('/my-games', undefined, 'GET', signal), 15000);
  const currentCode = (() => { try { return localStorage.getItem(`current-game:${API_URL}`) || ''; } catch { return ''; } })();
  const choices = [...(games.data || [])].sort((a, b) => Number(b.game_code === currentCode) - Number(a.game_code === currentCode));
  useEffect(() => {
    if (!code && choices.length) setCode(choices[0].game_code);
  }, [code, choices]);
  function connect(selectedCode: string) {
    const normalized = selectedCode.trim().toLowerCase();
    if (busy || !normalized || !pairCode.trim()) return;
    setBusy(true); setError('');
    void api(`/games/${encodeURIComponent(normalized)}/pair`, { code: pairCode.trim().toUpperCase() })
      .then(() => navigate(`/game/${encodeURIComponent(normalized)}`))
      .catch(e => setError(errorText(e))).finally(() => setBusy(false));
  }
  return <Frame title="Connect a TV">
    {!ready ? <p>Loading your party.</p> : !user ? <><p>Join your party on this phone, then scan the TV code again.</p><Link className="button" to="/">Find your party</Link></> : <>
      <p>The TV will show the selected party's rules and players, with no editing access.</p>
      {!games.data && !games.error && <p role="status">Finding your active games…</p>}
      {!!choices.length && <form className="pair-game-choice" onSubmit={e => { e.preventDefault(); connect(code); }}>
        {choices.length === 1 ? <div className="pair-game-card"><span className="eyebrow">Your active game</span><strong>{choices[0].game_code}</strong><span>{choices[0].owner === user.id ? 'Hosting' : 'Joined'}</span></div> : <fieldset>
          <legend>Choose an active game</legend>
          {choices.map(game => <label className="pair-game-option" key={game.id}>
            <input type="radio" name="pair-game" value={game.game_code} checked={code === game.game_code} onChange={() => setCode(game.game_code)} />
            <span><strong>{game.game_code}</strong><small>{game.game_code === currentCode ? 'Currently viewing · ' : ''}{game.owner === user.id ? 'Hosting' : 'Joined'}</small></span>
          </label>)}
        </fieldset>}
        {!query.get('pair') && <label>TV pairing code<input disabled={busy} value={pairCode} onChange={e => setPairCode(e.target.value.toUpperCase())} required maxLength={6} /></label>}
        <button disabled={busy || !code || !pairCode.trim()}>{busy ? 'Connecting...' : `Connect TV to ${code || 'game'}`}</button>
      </form>}
      <details className="manual-pair" open={!games.data || (!!games.data && !choices.length) || undefined}>
        <summary>Enter a game code instead</summary>
        <form onSubmit={e => { e.preventDefault(); connect(code); }}>
          <label>Game code<input disabled={busy} placeholder="Enter your party's code" value={code} onChange={e => setCode(e.target.value)} autoCapitalize="none" autoCorrect="off" required maxLength={30} /></label>
          <label>TV pairing code<input disabled={busy} value={pairCode} onChange={e => setPairCode(e.target.value.toUpperCase())} required maxLength={6} /></label>
          <button disabled={busy}>{busy ? 'Connecting...' : 'Connect TV'}</button>
        </form>
      </details>
      {!user.guest && <Link className="subtle" to={`/new?pair=${encodeURIComponent(pairCode)}`}>Host a new party instead</Link>}
      <Notice text={error || games.error} />
    </>}
  </Frame>;
}
function Control() {
  const { code = '' } = useParams(); const { user } = useApp(); const room = useRoom(code); const [query] = useSearchParams();
  const [name, setName] = useState(''), [pairCode, setPairCode] = useState(query.get('pair') || ''), [error, setError] = useState(''), [status, setStatus] = useState(''), [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const host = room.data?.owner === user?.id;
  async function action(path: string, body: unknown, method = 'POST') {
    setBusy(true); setError(''); setStatus('');
    try { await api(path, body, method); room.refresh(); setStatus('Saved.'); return true; }
    catch (e) { setError(errorText(e)); return false; } finally { setBusy(false); }
  }
  if (!room.data) return <Frame title="Your party" backTo={`/game/${code}`}><Notice text={room.error} /><p>Loading.</p><Link to={`/join/${code}`}>Join game</Link></Frame>;
  const joinURL = appUrl(`/join/${code}`);
  const players = [...room.data.players].sort((a, b) => Number(b.id === user?.id) - Number(a.id === user?.id));
  return <Frame title={host ? 'Manage party' : 'Players & votes'} backTo={`/game/${code}`}>
    {user?.guest && <section className="account-save">
      <h2>Keep your games</h2><p>Sign in to get back to this party and your votes on another device. Playing as a guest only remembers you in this browser.</p>
      <Link className="button secondary" to={`/login?next=${encodeURIComponent('/settings/' + code)}`}>Sign in to save your place<ArrowRight aria-hidden="true" /></Link>
    </section>}
    <section className="party-players">
      <h2>{host ? 'Players & votes' : 'Players'}</h2>
      {players.map(p => <div className="player-row" key={p.id}>
        <div><strong>{p.name}{p.id === user?.id ? ' (you)' : ''}</strong><span className="player-vote-status">{p.songs.length}/10 votes added</span></div>
        <Link to={`/votes/${code}${p.id === user?.id ? '' : '?user=' + p.id}`}>{p.id === user?.id ? 'Edit my votes' : host ? 'Edit votes' : 'View votes'}</Link>
        {p.id === user?.id && <DisplayNameEditor onSaved={room.refresh} />}
        {host && p.id !== user?.id && <button className="subtle" disabled={busy} onClick={() => {
          if (confirm(`Remove ${p.name} from this game?`)) void action(`/games/${code}`, { remove: p.id }, 'PATCH');
        }}>Remove</button>}
      </div>)}
      {host && <form className="inline" onSubmit={e => {
        e.preventDefault(); void action(`/games/${code}/player`, { name }).then(saved => { if (saved) setName(''); });
      }}><input aria-label="New player name" placeholder="Add a player without a phone" required maxLength={60} value={name} onChange={e => setName(e.target.value)} /><button disabled={busy}>Add player</button></form>}
      <Link className="button secondary" to={`/players/${code}`}>View everyone's votes</Link>
    </section>
      <section className="party-invite"><h2>Invite your mates</h2>
        <div className="party-invite-content"><QR value={joinURL} caption={false} /><div><span className="eyebrow">Game code</span><strong className="party-code">{code}</strong><Copy text={joinURL} label="Copy invite link" /></div></div>
      </section>
      <section className="party-tv"><details open={query.has('pair') || undefined}><summary>Connect a TV</summary>
        <p>Open <strong>{appUrl('/pair').replace(/^https?:\/\//, '')}</strong> on the TV or laptop, then enter its code here.</p>
        <form className="inline" onSubmit={e => { e.preventDefault(); void action(`/games/${code}/pair`, { code: pairCode }); }}><input aria-label="TV pairing code" placeholder="TV code" value={pairCode} onChange={e => setPairCode(e.target.value.toUpperCase())} maxLength={6} required /><button disabled={busy}>Connect</button></form>
      </details></section>
    {status && <p role="status">{status}</p>}<Notice text={error || room.error} />
    <section className="party-exit"><div className="party-actions">
      <Link className="subtle" to={`/feedback?game=${code}`}>Report a problem</Link>
      <Link className="subtle" to="/">Exit to home</Link>
      <button className="subtle" aria-label={host ? 'Close game for everyone' : 'Leave game'} disabled={busy} onClick={() => {
        if (host && !confirm('Close this game for everyone? This cannot be undone.')) return;
        void api(`/games/${code}${host ? '' : '/leave'}`, host ? undefined : {}, host ? 'DELETE' : 'POST').then(() => navigate('/')).catch(e => setError(errorText(e)));
      }}>{host ? 'Close game' : 'Leave game'}</button>
    </div></section>
  </Frame>;
}
function Players() {
  const { code = '' } = useParams(); const { catalogue } = useApp(); const room = useRoom(code);
  const byId = new Map(catalogue.map(s => [s.id, s]));
  return <Frame title="Everyone's votes" backTo={`/settings/${code}`} backLabel="Back to party"><Notice text={room.error} />
    {room.data?.players.map(p => <section key={p.id}><h2>{p.name} <span className="muted">{p.songs.length}/10</span></h2>{p.songs.length ? <ul className="vote-list">{p.songs.map(id => <li key={id}>{byId.get(id)?.name || 'Loading song…'} <span className="muted">{byId.get(id)?.artist}</span></li>)}</ul> : <p className="muted">No votes added yet.</p>}</section>)}
  </Frame>;
}
function Votes() {
  const { code = '' } = useParams(); const [query] = useSearchParams(); const { user, event } = useApp();
  return <VoteEditor key={`${event?.year}:${code}:${query.get('user') || user?.id}`} />;
}
function VoteEditor() {
  const { code = '' } = useParams(); const [query] = useSearchParams(); const { catalogue, catalogueError, user, event } = useApp(); const room = useRoom(code);
  const navigate = useNavigate();
  const target = query.get('user') || user?.id || ''; const player = room.data?.players.find(p => p.id === target);
  const joining = query.get('joining') === '1' && target === user?.id;
  const canEdit = !!user && (target === user.id || room.data?.owner === user.id);
  const [selected, setSelected] = useState<string[]>([]), [search, setSearch] = useState(''), [paste, setPaste] = useState(''), [matches, setMatches] = useState<Match[]>([]);
  const [mode, setMode] = useState<'search' | 'paste' | 'image'>('image'), [error, setError] = useState(''), [status, setStatus] = useState(''), [busy, setBusy] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false); const saving = useRef(false);
  const [initialised, setInitialised] = useState(false); const draftKey = `votes:${event?.year}:${code}:${target}`;
  useEffect(() => {
    if (!player || initialised) return;
    let initial = player.songs;
    try { const draft = JSON.parse(localStorage.getItem(draftKey) || 'null'); if (Array.isArray(draft) && draft.every(id => typeof id === 'string')) { initial = draft; setStatus('Restored your unsaved draft.'); } } catch { /* Ignore damaged browser storage. */ }
    setSelected(initial); setInitialised(true);
  }, [player, initialised, draftKey]);
  const byId = new Map(catalogue.map(s => [s.id, s]));
  const change = (ids: string[]) => {
    if (saving.current) return;
    setSelected(ids); setStatus('Unsaved changes');
    try { localStorage.setItem(draftKey, JSON.stringify(ids)); } catch { setStatus('Unsaved changes. Browser draft storage is unavailable.'); }
  };
  const recognise = (text: string) => {
    if (saving.current) return;
    const rows = matchVotes(text, catalogue); setMatches(rows);
    setStatus(rows.length ? 'Review the proposed matches. Nothing has been saved.' : 'No songs were recognised. Search for your songs manually instead.');
  };
  async function save() {
    if (saving.current || ocrBusy) return;
    saving.current = true; setBusy(true); setError(''); setStatus('Saving votes...');
    try {
      await api(`/games/${code}/votes/${target}`, { songs: selected }, 'PUT');
      // The server write has succeeded even if this browser refuses draft cleanup.
      try { localStorage.removeItem(draftKey); } catch { /* Do not misreport a successful server save. */ }
      setStatus(`${selected.length} votes saved`); room.refresh();
      if (joining) navigate(`/game/${code}`, { replace: true });
    } catch (e) { setError(errorText(e)); setStatus('Not saved. Your selections are kept here for retry.'); }
    finally { saving.current = false; setBusy(false); }
  }
  if (!player) return <Frame title="Your votes" backTo={`/settings/${code}`} backLabel="Back to party"><p>Loading player.</p><Notice text={room.error} /></Frame>;
  return <Frame title={joining ? 'Add your votes' : target === user?.id ? 'Your votes' : `${player.name}'s votes`} backTo={joining ? `/game/${code}` : `/settings/${code}`} backLabel={joining ? 'Go to the game' : 'Back to party'}>
    <p>Add up to ten songs. You can save fewer and finish later.</p><Notice text={error || catalogueError} />
    {joining && <Link className="subtle" to={`/game/${code}`}>Skip for now</Link>}
    <fieldset className="vote-editor-fields" disabled={busy} aria-busy={busy}>
      {!canEdit ? <p>You can view this player's votes, but only they or the host can edit them.</p> : <>
        <div className="tabs" role="group" aria-label="Vote entry method">{(['search', 'paste', 'image'] as const).map(m => <button disabled={ocrBusy} className={m === mode ? '' : 'secondary'} aria-pressed={m === mode} key={m} onClick={() => setMode(m)}>{m === 'image' ? 'Screenshot' : m === 'paste' ? 'Paste list' : 'Search'}</button>)}</div>
        {mode === 'search' && <><label>Song or artist<input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search this year's songs" /></label><ul className="search-results">{searchSongs(catalogue, search, selected).map(s => <li key={s.id}><button className="song-option" disabled={selected.length >= 10} onClick={() => { change([...selected, s.id]); setSearch(''); }}><strong>{s.name}</strong><span>{s.artist}</span></button></li>)}</ul>{search && !searchSongs(catalogue, search, selected).length && <p>No matches. Try a shorter title or the artist's name.</p>}</>}
        {mode === 'paste' && <section><label>Artist - song, one per line<textarea rows={6} value={paste} maxLength={10000} onChange={e => setPaste(e.target.value)} placeholder={'Ball Park Music - Please Don\u0027t Move To Melbourne'} /></label><button disabled={!catalogue.length || !paste.trim()} onClick={() => recognise(paste)}>Find songs</button></section>}
        {mode === 'image' && <Suspense fallback={<p>Loading image importer.</p>}><OcrImport onText={recognise} onBusyChange={setOcrBusy} onManual={() => { setMode('search'); setStatus('Search for your songs below. Your existing selections are kept.'); }} /></Suspense>}
        {!!matches.length && <section><h2>Review {matches.length} recognised rows</h2><p className="muted">Check every selection. Uncertain rows need your choice; unmatched rows can be searched manually.</p>
          {matches.map((m, i) => <div className="match-row" key={i}><p className="fine">{m.raw}</p><label>{m.certain ? 'Matched' : 'Check this match'}<select aria-label={`Match for row ${i + 1}`} value={m.song?.id || ''} onChange={e => setMatches(prev => prev.map((r, n) => n === i ? { ...r, song: byId.get(e.target.value), certain: !!e.target.value } : r))}>
            <option value="">Skip this row</option>{m.candidates.map(s => <option key={s.id} value={s.id}>{s.artist} - {s.name}</option>)}</select></label></div>)}
          <button onClick={() => {
            const additions = matches.filter(m => m.certain && m.song).map(m => m.song!.id); const ids = [...new Set([...selected, ...additions])];
            if (ids.length > 10) { setError('That would exceed ten votes. Remove some selections first.'); return; }
            change(ids); setMatches([]); setError('');
          }}>Add confirmed matches to my list</button><button className="subtle" onClick={() => setMatches([])}>Discard import</button>
        </section>}
      </>}
      <h2>{selected.length}/10 selected</h2><ol className="vote-list">{selected.map(id => <li key={id}><div><strong>{byId.get(id)?.name || 'Song missing from this catalogue'}</strong><span className="muted">{byId.get(id)?.artist}</span></div>{canEdit && <button className="subtle" aria-label={`Remove ${byId.get(id)?.name}`} onClick={() => change(selected.filter(s => s !== id))}>Remove</button>}</li>)}</ol>
    </fieldset>
    {canEdit && <div className="save-bar"><p role="status">{status || 'No changes yet'}</p><button disabled={busy || ocrBusy || !initialised || !catalogue.length} onClick={() => void save()}>{busy ? 'Saving votes...' : ocrBusy ? 'Reading screenshot...' : joining ? 'Save and play' : 'Save votes'}</button></div>}
  </Frame>;
}
function Feedback() {
  const { online, user } = useApp(); const [category, setCategory] = useState('problem'), [message, setMessage] = useState(''), [status, setStatus] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  return <Frame title="Help improve the game">{!online ? <p>Feedback is available while the game server is online. Nothing has been sent.</p> : <form onSubmit={e => {
    e.preventDefault(); setBusy(true); setError(''); void (async () => { if (!user) await guest('Feedback guest'); await api('/feedback', { category, message, version: '2026.1' }); setStatus('Thanks! Your feedback has been sent.'); setMessage(''); })().catch(e => setError(errorText(e))).finally(() => setBusy(false));
  }}><label>Type<select value={category} onChange={e => setCategory(e.target.value)}><option value="problem">Report a problem</option><option value="suggestion">Suggest something</option></select></label><label>What happened?<textarea rows={6} required minLength={3} maxLength={2000} value={message} onChange={e => setMessage(e.target.value)} /></label><p className="fine">Only the game organiser can read this. Please don’t include passwords or private information.</p><button disabled={busy}>{busy ? 'Sending…' : 'Send feedback'}</button></form>}<p role="status">{status}</p><Notice text={error} /></Frame>;
}
function Simulator() {
  const { local, user, catalogue, refresh } = useApp(); const [index, setIndex] = useState(0), [position, setPosition] = useState(100), [auto, setAuto] = useState(false), [error, setError] = useState('');
  const next = useCallback(async () => { if (!catalogue[index]) return; await api('/local/simulate', { song: catalogue[index].id, position, phase: 'live' }); setIndex(i => (i + 1) % catalogue.length); setPosition(p => Math.max(1, p - 1)); refresh(); }, [catalogue, index, position, refresh]);
  useEffect(() => { if (!auto) return; const timer = setInterval(() => { void next().catch(e => { setError(errorText(e)); setAuto(false); }); }, 12000); return () => clearInterval(timer); }, [auto, next]);
  if (!local || !import.meta.env.DEV) return <Navigate to="/" />;
  return <Frame title="Local rehearsal"><p>Writes only to this local test backend. Open the display in another tab.</p>{!user || user.guest ? <Link to="/login?next=/simulator">Use a local rehearsal host first</Link> : <>
    <label>Next song<select value={index} onChange={e => setIndex(Number(e.target.value))}>{catalogue.map((s, i) => <option key={s.id} value={i}>{s.artist} — {s.name}</option>)}</select></label><label>Position<input type="number" min="1" max="100" value={position} onChange={e => setPosition(Number(e.target.value))} /></label>
    <button onClick={() => void next().catch(e => setError(errorText(e)))}>Play next song</button><button className="secondary" onClick={() => setAuto(v => !v)}>{auto ? 'Pause' : 'Auto-play every 12 seconds'}</button>
    <div className="tabs">{['upcoming', 'live', 'finished'].map(phase => <button key={phase} className="secondary" onClick={() => void api('/local/simulate', { phase }).then(refresh).catch(e => setError(errorText(e)))}>{phase}</button>)}</div>
    <button className="subtle" onClick={() => { setAuto(false); void api('/local/simulate', { reset: true, phase: 'upcoming' }).then(() => { setIndex(0); setPosition(100); refresh(); }).catch(e => setError(errorText(e))); }}>Reset local playback</button></>}<Notice text={error} /></Frame>;
}
function AppContent() {
  const eventState = useEvent(), identity = useIdentity(); const catalogue = useCatalogue(eventState.event?.year);
  const transfer = useGuestTransfer();
  const radio = useLiveHlsAudio();
  return <Context.Provider value={{ ...eventState, ...identity, transfer, radio, catalogue: catalogue.data || [], catalogueError: catalogue.error }}><div className="game-app">
    <audio ref={radio.audioRef} aria-label="triple j live radio" />
    <TransferRecovery />
    <Routes><Route path="/" element={<Home />} /><Route path="/how-to-play" element={<HowToPlay />} /><Route path="/login" element={<SignIn />} /><Route path="/new" element={<NewGame />} />
      <Route path="/admin/rules" element={<AdminRulesRoute />} />
      <Route path="/join/:code" element={<Join />} /><Route path="/name/:code" element={<Join />} /><Route path="/play" element={<GamePage standalone />} />
      <Route path="/game/:code" element={<GamePage />} /><Route path="/display/:code" element={<GamePage display />} /><Route path="/pair" element={<PairScreen />} /><Route path="/connect" element={<ConnectTV />} />
      <Route path="/control/:code" element={<Control />} /><Route path="/settings/:code" element={<Control />} /><Route path="/manage/:code" element={<Control />} />
      <Route path="/votes/:code" element={<Votes />} /><Route path="/players/:code" element={<Players />} /><Route path="/feedback" element={<Feedback />} /><Route path="/simulator" element={<Simulator />} />
      <Route path="*" element={<Navigate to="/" replace />} /></Routes>
    {eventState.local && import.meta.env.DEV && <Link className="rehearsal-link" to="/simulator">Local rehearsal</Link>}
  </div></Context.Provider>;
}
function TransferRecovery() {
  const { transfer, user } = useApp(); const [error, setError] = useState('');
  if (!transfer.pending || !user || user.guest) return null;
  return <aside className="transfer-recovery" aria-label="Guest vote recovery">
    <p>Your guest votes still need to be linked to this account.</p>
    <button disabled={transfer.busy} onClick={() => { setError(''); void transfer.complete(user.id).catch(e => setError(errorText(e))); }}>{transfer.busy ? 'Moving your votes...' : 'Finish moving my votes'}</button>
    <Notice text={error || transfer.error} />
  </aside>;
}
function PublicHoldingPage() {
  const now = useClock();
  // AEST is UTC+10, including when southern states observe daylight saving.
  const startsAt = '2027-01-23T12:00:00+10:00';
  return <div className="game-app"><main className="panel home holding-page">
    <h1>Hottest 100<br /><span>The Game</span></h1>
    <div className="event-message">
      {now < Date.parse(startsAt) ? <Countdown startsAt={startsAt} /> : <p>Hottest 100 live</p>}
      <p><time dateTime={startsAt}>23 January 2027 · Midday AEST</time></p>
    </div>
    <p className="fine">An unofficial party game for triple j's Hottest 100. Join friends, add your songs and follow the countdown challenges together.</p>
    <a className="subtle" href="/how-to-play">How to play</a>
    <LegalLinks />
  </main></div>;
}
function AppEntry() {
  const location = useLocation();
  const destination = launchedPreviewRedirect(location.pathname, location.search, location.hash, APP_BASE_PATH);
  return destination ? <Navigate to={destination} replace /> : <AppContent />;
}
export default function GameApp() {
  const publicPath = window.location.pathname.replace(/\/+$/, '');
  if (publicPath === '/privacy-policy') return <LegalPage document="privacy" />;
  if (publicPath === '/terms-of-service') return <LegalPage document="terms" />;
  if (APP_BASE_PATH === '/_' && /^\/how-to-play\/?$/.test(window.location.pathname)) return <div className="game-app"><main className="panel how-to-play">
    <a className="back" href="/"><ArrowLeft aria-hidden="true" />Home</a><h1>How to play</h1><HowToPlayCopy />
  </main></div>;
  if (!isAppPath(window.location.pathname, APP_BASE_PATH)) return <PublicHoldingPage />;
  return <BrowserRouter basename={APP_BASE_PATH}><AppEntry /></BrowserRouter>;
}
