import PocketBase from 'pocketbase';
import type { Identity } from './types';
import { requestJson } from './request';
import { recoverStoredSession } from './session';
export { ApiError } from './request';

export const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://127.0.0.1:8090' : 'https://api.hottest100game.com');
if (typeof localStorage !== 'undefined') recoverStoredSession(localStorage);
export const pb = new PocketBase(API_URL);
export async function api<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST', signal?: AbortSignal): Promise<T> {
  return requestJson<T>(`${API_URL}/api/hottest${path}`, {
    method, headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(pb.authStore.token ? { Authorization: pb.authStore.token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body), signal,
  });
}
export async function publicApi<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST', signal?: AbortSignal): Promise<T> {
  return requestJson<T>(`${API_URL}/api/hottest${path}`, {
    method, headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body), signal,
  });
}
export async function guest(name: string) {
  const auth = await api<{ token: string; record: Identity }>('/guest', { name });
  pb.authStore.save(auth.token, auth.record);
  return auth.record;
}
export function errorText(e: unknown) {
  if (e instanceof TypeError && /fetch|network/i.test(e.message)) return 'Cannot reach the game server. Check your connection and try again.';
  return e instanceof Error ? e.message : 'Something went wrong. Please try again.';
}
