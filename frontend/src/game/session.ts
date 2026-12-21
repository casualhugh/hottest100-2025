import type { Identity } from './types';

const AUTH_STORAGE_KEY = 'pocketbase_auth';

type StorageLike = Pick<Storage, 'getItem' | 'removeItem'>;

function tokenExpiresAt(token: string): number | undefined {
  const encoded = token.split('.')[1];
  if (!encoded) return undefined;
  try {
    const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(encoded.length / 4) * 4, '=');
    const payload = JSON.parse(atob(base64));
    return typeof payload?.exp === 'number' ? payload.exp * 1000 : undefined;
  } catch { return undefined; }
}

/**
 * Removes only PocketBase's unusable auth entry. Other local preferences, guest
 * transfer proofs and vote drafts belong to separate recovery paths.
 */
export function recoverStoredSession(storage: StorageLike, now = Date.now()): 'missing' | 'valid' | 'removed' | 'unavailable' {
  let raw: string | null;
  try { raw = storage.getItem(AUTH_STORAGE_KEY); }
  catch { return 'unavailable'; }
  if (raw === null) return 'missing';

  try {
    const value = JSON.parse(raw);
    const token = value && !Array.isArray(value) && typeof value.token === 'string' ? value.token : '';
    const expiresAt = tokenExpiresAt(token);
    if (token && expiresAt !== undefined && expiresAt > now) return 'valid';
  } catch { /* Remove only the malformed auth record below. */ }

  try { storage.removeItem(AUTH_STORAGE_KEY); }
  catch { return 'unavailable'; }
  return 'removed';
}

export function identityFromAuthStore(value: unknown): Identity | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.id !== 'string' || typeof candidate.name !== 'string' || typeof candidate.guest !== 'boolean') return undefined;
  return value as Identity;
}

