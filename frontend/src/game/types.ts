export interface Song { id: string; year: number; name: string; artist: string; game_rule: string; searchable_name: string; searchable_artist: string; aliases?: string[] }
export interface EventConfig { id?: string; title: string; year: number; starts_at: string; ends_at: string; enabled: boolean; phase: 'auto' | 'upcoming' | 'live' | 'finished'; finished_message: string; default_delay: number; session: string; feed_checked_at?: string; feed_error?: string }
export interface Player { id: string; name: string; songs: string[] }
export interface Game { id: string; game_code: string; owner: string; event: string; delay: number; players: Player[] }
export interface GameSummary { id: string; game_code: string; owner: string }
export interface Identity { id: string; name: string; guest: boolean; collectionId: string; collectionName: string; rule_admin?: boolean }
export interface Play { id: string; song: string; played_at: string; position: number; title: string; artist: string; rule: string }
export interface Match { raw: string; song?: Song; candidates: Song[]; certain: boolean }
