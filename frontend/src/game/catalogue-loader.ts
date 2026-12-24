import { ApiError, requestJson } from './request.ts';
import type { Song } from './types';

const builtInCatalogueYears = typeof __STATIC_CATALOGUE_YEARS__ === 'undefined' ? undefined : __STATIC_CATALOGUE_YEARS__;

export async function loadCatalogue(year: number, apiUrl: string, signal?: AbortSignal,
  staticCatalogueYears: readonly number[] | undefined = builtInCatalogueYears): Promise<Song[]> {
  if (!staticCatalogueYears || staticCatalogueYears.includes(year)) {
    try {
      const songs = await requestJson<Song[]>(`/catalogue-${year}.json`, { signal });
      if (Array.isArray(songs) && songs.length) return songs;
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) throw error;
    }
  }
  // Git-based deployments may omit the separately generated static catalogue.
  // Songs are public in PocketBase; no admin token is needed here.
  const songs: Song[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const query = new URLSearchParams({ filter: `year = ${year}`, sort: 'id', perPage: '500', page: String(page) });
    const result = await requestJson<{ items: Song[]; totalPages: number }>(`${apiUrl}/api/collections/songs/records?${query}`, { signal });
    songs.push(...result.items);
    totalPages = result.totalPages;
    page++;
  } while (page <= totalPages);
  if (!songs.length) throw new Error(`The ${year} song list hasn’t been loaded yet. Please try again later.`);
  return songs;
}
