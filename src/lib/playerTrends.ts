import { heroInfo } from './heroes'
import { computeWinRate, type MatchOutcome } from './playerStats'

export type Position = 1 | 2 | 3 | 4 | 5
export const POSITION_LABELS = ['unknown', 'carry', 'mid', 'offlane', 'soft', 'hard'] as const
export type TrendLimit = 25 | 100
export interface TrendMatch {
  matchId: string
  startTime: string | null
  heroId: number | null
  outcome: MatchOutcome
}

export interface TrendPosition {
  matchId: string
  heroId: number
  position: Position
}

export function isPosition(value: unknown): value is Position {
  return value === 1 || value === 2 || value === 3 || value === 4 || value === 5
}

export interface TrendSegment {
  key: number
  count: number
  wins: number
  losses: number
  unknown: number
  related: Map<number, number>
}

function add(segments: Map<number, TrendSegment>, key: number, related: number, outcome: MatchOutcome) {
  const segment = segments.get(key) ?? { key, count: 0, wins: 0, losses: 0, unknown: 0, related: new Map<number, number>() }
  segment.count++
  if (outcome === 'win') segment.wins++
  else if (outcome === 'loss') segment.losses++
  else segment.unknown++
  segment.related.set(related, (segment.related.get(related) ?? 0) + 1)
  segments.set(key, segment)
}

export function aggregatePlayerTrends(matches: readonly TrendMatch[], positions: readonly TrendPosition[], limit: TrendLimit) {
  const sorted = matches.flatMap(match => {
    const time = match.startTime === null ? NaN : Date.parse(match.startTime)
    return /^[1-9]\d*$/.test(match.matchId) && Number.isFinite(time)
      ? [{ match, time }] : []
  }).sort((a, b) => b.time - a.time || b.match.matchId.length - a.match.matchId.length ||
    b.match.matchId.localeCompare(a.match.matchId))
  const distinct = new Map<string, { heroes: Set<number>; outcomes: Set<MatchOutcome> }>()
  for (const { match } of sorted) {
    const id = match.matchId
    const entry = distinct.get(id) ?? { heroes: new Set<number>(), outcomes: new Set<MatchOutcome>() }
    if (match.heroId !== null && Number.isSafeInteger(match.heroId) && match.heroId > 0) entry.heroes.add(match.heroId)
    if (match.outcome !== 'unknown') entry.outcomes.add(match.outcome)
    distinct.set(id, entry)
  }
  const roles = new Map<string, TrendPosition | null>()
  for (const row of positions) roles.set(row.matchId, roles.has(row.matchId) ? null : row)
  const heroes = new Map<number, TrendSegment>()
  const positionSegments = new Map<number, TrendSegment>()
  const sample = [...distinct].slice(0, limit)
  for (const [matchId, entry] of sample) {
    const heroId = entry.heroes.size === 1 ? [...entry.heroes][0] : 0
    const outcome = entry.outcomes.size === 1 ? [...entry.outcomes][0] : 'unknown'
    const role = roles.get(matchId)
    const position = role?.heroId === heroId && isPosition(role.position) ? role.position : 0
    add(heroes, heroId, position, outcome)
    add(positionSegments, position, heroId, outcome)
  }
  return {
    total: sample.length,
    heroes: [...heroes.values()].sort((a, b) => b.count - a.count || a.key - b.key),
    positions: [...positionSegments.values()].sort((a, b) => (a.key || 6) - (b.key || 6)),
  }
}

export function trendsWinRate(segment: TrendSegment) {
  return computeWinRate(segment.wins, segment.losses)
}

const signatureColors: Partial<Record<string, string>> = {
  faceless_void: '#a18abb', necrolyte: '#8ab5a1', storm_spirit: '#80a9ce', phantom_assassin: '#8c83bb',
  juggernaut: '#ca907c', crystal_maiden: '#9abbd1', nevermore: '#b4737e', furion: '#8da682',
  zuus: '#c4b58a', puck: '#bf9fc4', axe: '#bc827e', drow_ranger: '#8e9dc4', antimage: '#9d8dbb',
  invoker: '#bc9daf', rubick: '#8eae8c', pudge: '#b6a08d', lina: '#cb9282',
}
// Groups follow portrait colors and use the IDs from the existing hero catalog.
const portraitTints: ReadonlyArray<readonly [string, readonly number[]]> = [
  ['#ac8584', [4, 9, 18, 19, 38, 43, 49, 54, 59, 69, 81, 89, 93, 104, 106, 113, 120, 129]],
  ['#b2a185', [7, 16, 23, 31, 57, 70, 72, 76, 80, 90, 96, 98, 99, 114, 123, 128, 135, 137, 145]],
  ['#899fbf', [10, 12, 15, 20, 26, 28, 33, 39, 48, 52, 65, 68, 87, 91, 100, 101, 112, 136]],
  ['#8cae9c', [21, 29, 34, 40, 42, 47, 51, 56, 58, 60, 61, 66, 73, 83, 85, 102, 107, 108, 138, 155]],
  ['#ae8fab', [3, 32, 37, 45, 50, 55, 62, 63, 67, 75, 79, 88, 92, 94, 103, 109, 119, 121, 126]],
  ['#c5a685', [27, 30, 35, 46, 64, 71, 77, 78, 82, 84, 95, 97, 105, 110, 111, 131]],
]
const tintsById = new Map(portraitTints.flatMap(([tint, ids]) => ids.map(id => [id, tint] as const)))

export function trendHeroColor(heroId: number): string {
  const slug = heroInfo(heroId)?.slug.replace(/\.png$/, '')
  if (!slug) return '#858797'
  return signatureColors[slug] ?? tintsById.get(heroId) ?? '#858797'
}

export const TRENDS_CENTER = 220

export function trendPoint(radius: number, angle: number) {
  const rad = (angle - 90) * Math.PI / 180
  return { x: TRENDS_CENTER + radius * Math.cos(rad), y: TRENDS_CENTER + radius * Math.sin(rad) }
}

export function trendSectorPath(inner: number, outer: number, start: number, end: number) {
  const point = (r: number, a: number) => {
    const p = trendPoint(r, a)
    return `${p.x} ${p.y}`
  }
  const arc = (r: number, a: number, b: number, clockwise: number) =>
    `A ${r} ${r} 0 ${Math.abs(b - a) > 180 ? 1 : 0} ${clockwise} ${point(r, b)}`
  if (end - start >= 360) {
    const mid = start + 180
    return `M ${point(outer, start)} ${arc(outer, start, mid, 1)} ${arc(outer, mid, start, 1)} Z M ${point(inner, start)} ${arc(inner, start, mid, 0)} ${arc(inner, mid, start, 0)} Z`
  }
  return `M ${point(outer, start)} ${arc(outer, start, end, 1)} L ${point(inner, end)} ${arc(inner, end, start, 0)} Z`
}

export function trendSectorIconSize(inner: number, outer: number, sweep: number, preferred: number) {
  const radius = (inner + outer) / 2
  const angularSpace = 2 * radius * Math.sin(Math.min(sweep / 2, 90) * Math.PI / 180)
  const size = Math.min(preferred, outer - inner - 8, angularSpace - 7)
  return size >= 19 ? size : 0
}
