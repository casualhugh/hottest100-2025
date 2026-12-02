export function normalizeAppBase(value?: string): '/' | '/_' {
  const base = (value || '/').trim().replace(/\/+$/, '') || '/';
  if (base !== '/' && base !== '/_') throw new Error('VITE_APP_BASE_PATH must be / for launch or /_ for preview.');
  return base;
}

export function isAppPath(pathname: string, base: '/' | '/_') {
  return base === '/' || pathname === base || pathname.startsWith(`${base}/`);
}

export function sharedAppUrl(path: string, origin: string, base: '/' | '/_') {
  if (!path.startsWith('/') || path.startsWith('//')) throw new Error('App links must use a local route.');
  return `${origin}${base === '/' ? '' : base}${path}`;
}

export function launchedPreviewRedirect(pathname: string, search: string, hash: string, base: '/' | '/_') {
  if (base !== '/' || !(pathname === '/_' || pathname.startsWith('/_/'))) return undefined;
  // Keep the redirect on this origin even for a malformed path with repeated slashes.
  return `/${pathname.slice(2).replace(/^\/+/, '')}${search}${hash}`;
}
