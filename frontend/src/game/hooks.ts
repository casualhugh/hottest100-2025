import { useCallback, useEffect, useRef, useState } from 'react';
import { api, API_URL, ApiError, errorText, pb, publicApi } from './api';
import { requestJson } from './request';
import { loadCatalogue } from './catalogue-loader';
import { readTransfer, writeTransfer } from './transfer';
import type { PendingTransfer } from './transfer';
import type { EventConfig, Identity, Song } from './types';
import { identityFromAuthStore } from './session';

export function useGuestTransfer() {
  const key = `pending-guest-transfer:${API_URL}`;
  const [pending, setPending] = useState<PendingTransfer | undefined>(() => {
    try { return readTransfer(localStorage, key); } catch { return undefined; }
  });
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const running = useRef(false);
  useEffect(() => {
    const sync = (event: StorageEvent) => { if (event.key === key || event.key === null) setPending(readTransfer(localStorage, key)); };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [key]);
  function prepare(user: Identity) {
    if (!user.guest) return;
    const proof = { guestToken: pb.authStore.token, guestId: user.id };
    try { writeTransfer(localStorage, key, proof); }
    catch { throw new Error('Allow browser storage before signing in so your guest votes can be recovered.'); }
    setPending(proof);
  }
  async function complete(accountId: string) {
    if (running.current) throw new Error('Your guest votes are already being moved.');
    const proof = readTransfer(localStorage, key);
    if (!proof) { setPending(undefined); return; }
    if (proof.accountId && proof.accountId !== accountId) throw new Error('Sign in with the account you used when moving these guest votes.');
    running.current = true; setBusy(true); setError('');
    try {
      const bound = { ...proof, accountId };
      writeTransfer(localStorage, key, bound); setPending(bound);
      await api('/transfer', { guest_token: proof.guestToken });
      // Recover unsaved guest drafts too, without overwriting existing account drafts.
      for (let i = 0; i < localStorage.length; i++) {
        const draft = localStorage.key(i);
        if (!draft?.startsWith('votes:') || !draft.endsWith(`:${proof.guestId}`)) continue;
        const target = draft.slice(0, -proof.guestId.length) + accountId;
        if (localStorage.getItem(target) === null) localStorage.setItem(target, localStorage.getItem(draft)!);
      }
      localStorage.removeItem(key); setPending(undefined);
    } catch (e) { setError(errorText(e)); throw e; }
    finally { running.current = false; setBusy(false); }
  }
  return { pending, prepare, complete, busy, error };
}

export function usePoll<T>(key: string, loader: (signal?: AbortSignal) => Promise<T>, interval = 10000) {
  const loaderRef = useRef(loader); loaderRef.current = loader;
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [failure, setFailure] = useState<unknown>();
  const [now, setNow] = useState(Date.now());
  const [updated, setUpdated] = useState(0);
  const [revision, setRevision] = useState(0);
  const [activeKey, setActiveKey] = useState(key);
  const refresh = useCallback(() => setRevision(n => n + 1), []);
  useEffect(() => { setData(undefined); setUpdated(0); setError(''); setFailure(undefined); setActiveKey(key); }, [key]);
  useEffect(() => {
    if (!key) return;
    let stopped = false; let busy = false;
    const controller = typeof AbortController === 'function' ? new AbortController() : undefined;
    const load = async () => {
      if (busy) return; busy = true;
      try { const result = await loaderRef.current(controller?.signal); if (!stopped) { setData(result); setError(''); setFailure(undefined); setUpdated(Date.now()); setNow(Date.now()); } }
      catch (e) { if (!stopped) { setError(errorText(e)); setFailure(e); } }
      finally { busy = false; }
    };
    void load(); const timer = window.setInterval(() => { setNow(Date.now()); void load(); }, interval);
    window.addEventListener('online', load);
    return () => { stopped = true; controller?.abort(); clearInterval(timer); window.removeEventListener('online', load); };
  }, [key, revision, interval]);
  const current = activeKey === key;
  return { data: current ? data : undefined, error: current ? error : '', failure: current ? failure : undefined, updated: current ? updated : 0, stale: current && !!updated && now - updated >= Math.max(15000, interval * 3), refresh };
}
export function useIdentity() {
  const [user, setUser] = useState<Identity | undefined>(() => pb.authStore.isValid ? identityFromAuthStore(pb.authStore.model) : undefined);
  const [ready, setReady] = useState(false);
  const [adminId, setAdminId] = useState<string>();
  const forgetRuleAccess = useCallback(() => setAdminId(undefined), []);
  const updateIdentity = useCallback((identity: Identity) => {
    pb.authStore.save(pb.authStore.token, identity);
    setUser(identity);
  }, []);
  useEffect(() => {
    let live = true;
    let revision = 0;
    const load = () => {
      const current = ++revision;
      if (!pb.authStore.isValid) { if (live) { setUser(undefined); setAdminId(undefined); setReady(true); } return; }
      const stored = identityFromAuthStore(pb.authStore.model);
      if (live && stored) setUser(stored);
      if (live) setAdminId(previous => previous === stored?.id ? previous : undefined);
      if (live) setReady(false);
      api<Identity>('/me').then(u => {
        if (!live || current !== revision) return;
        const saved = identityFromAuthStore(pb.authStore.model);
        if (!saved) { pb.authStore.save(pb.authStore.token, u); return; }
        setUser(u); setAdminId(u.rule_admin === true && !u.guest ? u.id : undefined); setReady(true);
      }).catch(e => {
        if (live && current === revision) { if (e instanceof ApiError && e.status === 401) pb.authStore.clear(); else setReady(true); }
      });
    };
    load(); const unsubscribe = pb.authStore.onChange(load);
    const timer = setInterval(() => {
      if (pb.authStore.isValid) void pb.collection('users').authRefresh().catch(e => {
        // Network/server failures keep the last valid account or guest. Only an
        // explicit authentication rejection makes the saved session unusable.
        if (e && typeof e === 'object' && 'status' in e && e.status === 401) pb.authStore.clear();
      });
    }, 30 * 60000);
    return () => { live = false; unsubscribe(); clearInterval(timer); };
  }, []);
  return { user, ready, updateIdentity, canEditRules: !!user && user.id === adminId, forgetRuleAccess };
}
export function useEvent() {
  const fallback = usePoll<EventConfig>('static-event', signal => requestJson('/event-config.json', { signal }), 300000);
  // Availability is deliberately anonymous. An invalid account token must not
  // make a healthy public backend look offline, and a simple GET avoids a CORS
  // preflight on older TV browsers. Failed checks retry automatically.
  const live = usePoll<{ event: EventConfig; local: boolean; server_time: string }>('event', signal => publicApi('/config', undefined, 'GET', signal), 5000);
  return { event: live.data?.event || fallback.data, online: !!live.data && !live.error && !live.stale,
    local: !!live.data?.local, error: live.error, refresh: live.refresh };
}
export function useCatalogue(year?: number) {
  return usePoll<Song[]>(year ? `catalogue-${year}` : '', signal => loadCatalogue(year!, API_URL, signal), 300000);
}
export function useClock() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  return now;
}
export function useRealtime(gameId: string | undefined, refresh: () => void) {
  useEffect(() => {
    if (!gameId) return;
    let gone = false; const subscriptions: (() => void)[] = [];
    for (const [collection, topic] of [['games', gameId], ['votes', '*'], ['played', '*'], ['events', '*']]) {
      void pb.collection(collection).subscribe(topic, refresh).then(unsubscribe => {
        if (gone) unsubscribe(); else subscriptions.push(unsubscribe);
      }).catch(() => { /* Polling remains available when SSE is interrupted. */ });
    }
    return () => { gone = true; subscriptions.forEach(unsubscribe => unsubscribe()); };
  }, [gameId, refresh]);
}
