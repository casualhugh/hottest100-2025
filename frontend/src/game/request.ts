export class ApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 0, code = '') { super(message); this.name = 'ApiError'; this.status = status; this.code = code; }
}

export async function requestJson<T>(url: string, init: RequestInit = {}, timeoutMs = 10000): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const abort = () => controller.abort(init.signal?.reason);
  if (init.signal?.aborted) abort(); else init.signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const data = await response.json().catch(() => null);
    if (controller.signal.aborted) throw controller.signal.reason;
    if (!response.ok) throw new ApiError(data?.message || `Request failed (${response.status}).`, response.status, data?.data?.code || '');
    if (data === null) throw new ApiError('The server returned an unreadable response. Please retry.');
    return data as T;
  } catch (e) {
    if (timedOut) throw new ApiError('The server took too long to respond. Check your connection and try again.', 0, 'timeout');
    throw e;
  } finally { clearTimeout(timer); init.signal?.removeEventListener('abort', abort); }
}
