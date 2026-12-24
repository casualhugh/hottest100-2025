import { api } from '../api';

export interface AdminSong {
  id: string;
  year: number;
  source_key: string;
  name: string;
  artist: string;
  aliases: string[];
  game_rule: string;
}

export interface Suggestion {
  id: string;
  song: string;
  rule: string;
  status: 'pending' | 'accepted';
}

export interface Catalogue {
  event: string;
  year: number;
  songs: AdminSong[];
  suggestions: Suggestion[];
}

export interface RuleChange {
  id: string;
  rule: string;
  expected_rule: string;
  mode: 'edit' | 'copy' | 'accept' | 'undo';
  clear?: boolean;
  suggestion?: string;
}

export const getRules = (signal?: AbortSignal) => api<Catalogue>('/admin/rules', undefined, 'GET', signal);

export function saveRule(catalogue: Catalogue, change: RuleChange) {
  const { id, ...body } = change;
  return api<{ song: AdminSong; suggestion: Suggestion | null }>(`/admin/rules/${encodeURIComponent(id)}`, {
    ...body, event: catalogue.event, year: catalogue.year,
  }, 'PATCH');
}

export const hasRule = (song: AdminSong) => !!song.game_rule.trim();
