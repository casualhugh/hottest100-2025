export class ApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 0, code = '') { super(message); this.name = 'ApiError'; this.status = status; this.code = code; }
}

export async function requestJson<T>(url: string, init: RequestInit = {}, timeoutMs = 10000): Promise<T> {
  const controller = typeof AbortController === 'function' ? new AbortController() : undefined;
  let timedOut = false;
  let rejectTimeout: ((reason: ApiError) => void) | undefined;
  const abort = () => controller?.abort();
  if (init.signal?.aborted) abort(); else init.signal?.addEventListener('abort', abort, { once: true });
  const timeout = new Promise<never>((_resolve, reject) => { rejectTimeout = reject; });
  const timer = setTimeout(() => {
    timedOut = true;
    if (controller) controller.abort();
    else rejectTimeout?.(new ApiError('The server took too long to respond. Check your connection and try again.', 0, 'timeout'));
  }, timeoutMs);
  try {
    const request = fetch(url, { ...init, signal: controller?.signal || init.signal });
    const response = await (controller ? request : Promise.race([request, timeout]));
    const data = await response.json().catch(() => null);
    if (init.signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
    if (!response.ok) throw new ApiError(data?.message || `Request failed (${response.status}).`, response.status, data?.data?.code || '');
    if (data === null) throw new ApiError('The server returned an unreadable response. Please retry.');
    return data as T;
  } catch (e) {
    if (timedOut) throw new ApiError('The server took too long to respond. Check your connection and try again.', 0, 'timeout');
    throw e;
  } finally { clearTimeout(timer); init.signal?.removeEventListener('abort', abort); }
}
