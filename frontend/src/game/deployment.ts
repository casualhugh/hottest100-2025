import { normalizeAppBase, sharedAppUrl } from './routing';

export const APP_BASE_PATH = normalizeAppBase(import.meta.env.VITE_APP_BASE_PATH || (import.meta.env.DEV ? '/' : '/_'));
export const appUrl = (path: string) => sharedAppUrl(path, window.location.origin, APP_BASE_PATH);
