import { startTimeToIso } from './matchMeta'
import { OPENDOTA_REQUEST_TIMEOUT_MS, validateMatchId } from './opendota'
import { OPENDOTA_API_BASE } from './opendotaPlayer'

export type MatchFeedKind = 'public' | 'esports'

const endpoints = { public: 'publicMatches', esports: 'proMatches' } as const
const DISPLAY_LIMIT = 12

export class InvalidMatchFeedError extends Error {}

export interface MatchFeedRow {
  id: string
  startedAt: string | null
  duration: number | null
  radiantWin: boolean | null
  radiant: { name: string | null; heroes: number[]; score: number | null }
  dire: { name: string | null; heroes: number[]; score: number | null }
  league: string | null
}

function integer(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null
}

function name(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function roster(value: unknown): number[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, 5).filter((hero): hero is number => integer(hero) !== null && hero > 0)
}

export function parseMatchFeed(value: unknown, kind: MatchFeedKind): MatchFeedRow[] {
  if (!Array.isArray(value)) throw new InvalidMatchFeedError('Invalid OpenDota match feed')
  const rows = new Map<string, MatchFeedRow>()
  for (const raw of value) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) continue
    const id = typeof raw.match_id === 'string' ? raw.match_id : integer(raw.match_id)?.toString()
    if (!id || !validateMatchId(id).ok || rows.has(id)) continue
    const time = integer(raw.start_time)
    const duration = integer(raw.duration)
    const radiant = { name: name(raw.radiant_name), heroes: roster(raw.radiant_team), score: integer(raw.radiant_score) }
    const dire = { name: name(raw.dire_name), heroes: roster(raw.dire_team), score: integer(raw.dire_score) }
    if (!duration || (kind === 'public' && radiant.heroes.length + dire.heroes.length === 0)) continue
    rows.set(id, {
      id, startedAt: time !== null && time <= 8.64e12 ? startTimeToIso(time) : null, duration,
      radiantWin: typeof raw.radiant_win === 'boolean' ? raw.radiant_win : null,
      radiant, dire, league: name(raw.league_name),
    })
  }
  if (value.length > 0 && rows.size === 0) throw new InvalidMatchFeedError('No valid rows in OpenDota match feed')
  return [...rows.values()]
    .sort((a, b) => (b.startedAt ?? '').localeCompare(a.startedAt ?? ''))
    .slice(0, DISPLAY_LIMIT)
}

export async function fetchMatchFeed(kind: MatchFeedKind, signal: AbortSignal): Promise<MatchFeedRow[]> {
  const response = await fetch(`${OPENDOTA_API_BASE}/${endpoints[kind]}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(OPENDOTA_REQUEST_TIMEOUT_MS)]),
  })
  if (!response.ok) throw new Error(response.status === 429 ? 'rate-limit' : 'OpenDota request failed')
  let payload: unknown
  try {
    payload = await response.json()
  } catch (error) {
    if (error instanceof SyntaxError) throw new InvalidMatchFeedError('Invalid JSON in OpenDota match feed')
    throw error
  }
  return parseMatchFeed(payload, kind)
}
