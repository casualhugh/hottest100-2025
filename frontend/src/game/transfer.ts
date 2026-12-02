export interface PendingTransfer { guestToken: string; guestId: string; accountId?: string }
export function readTransfer(storage: Pick<Storage, 'getItem'>, key: string): PendingTransfer | undefined {
  try {
    const value = JSON.parse(storage.getItem(key) || 'null');
    if (value && typeof value.guestToken === 'string' && value.guestToken && typeof value.guestId === 'string' && value.guestId && (value.accountId === undefined || typeof value.accountId === 'string')) return value;
  } catch { /* Invalid or unavailable browser storage. */ }
}
export function writeTransfer(storage: Pick<Storage, 'setItem'>, key: string, proof: PendingTransfer) {
  // If durable recovery is unavailable, stop before OAuth replaces the guest identity.
  storage.setItem(key, JSON.stringify(proof));
}
