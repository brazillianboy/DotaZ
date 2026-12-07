import {
  isLaneHeroId, isProviderOutcome, isStratzMatchId, laneAccountId, matchSlotTeam,
  providerOutcomes, STRATZ_LANE_CONTRACT_VERSION, stratzAssessment, stratzLanes,
  type StratzLane, type StratzLaneResult, type StratzPlayerIdentity, type StratzPlayerLane,
} from '../../supabase/functions/_shared/stratzLaneContract'
import { validateStratzAnalytics } from '../../supabase/functions/_shared/stratzMatchAnalytics'
import type { NormalizedMatch, NormalizedPlayer } from '../types/match'
import { heroInfo } from './heroes'

export type LaneOutcomesState =
  | { status: 'guest' | 'loading' | 'unavailable' | 'error' }
  | { status: 'ready'; data: StratzLaneResult }

export type PlayerLane =
  | { lane: StratzLane; source: 'stratz' | 'opendota' }
  | { lane: 'loading' | 'unknown'; source: null }

export async function laneOutcomesNotFound(response: Response): Promise<'unavailable' | 'error'> {
  // Supabase's gateway also returns 404 when the function has not been deployed.
  try {
    const body: unknown = await response.json()
    if (isRecord(body) && body.code === 'match_not_found') return 'unavailable'
  } catch {
    // A gateway or proxy error can return a non-JSON response.
  }
  return 'error'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parsePlayerLanes(value: unknown): StratzPlayerLane[] {
  if (!Array.isArray(value) || value.length > 10) return []
  const rows = value.filter(isRecord)
  return rows.flatMap(row => {
    const { slot, team, heroId, lane, accountId } = row
    if (
      typeof slot !== 'number' || (team !== 'radiant' && team !== 'dire') || team !== matchSlotTeam(slot) ||
      !isLaneHeroId(heroId) || (lane !== 'top' && lane !== 'middle' && lane !== 'bottom') ||
      (accountId !== null && laneAccountId(accountId) === null) ||
      rows.filter(other => other.slot === slot).length !== 1
    ) return []
    return [{ slot, team, heroId, lane, accountId: laneAccountId(accountId) }]
  })
}

export function parseLaneOutcomes(value: unknown, matchId: string): StratzLaneResult | null {
  if (
    !isRecord(value) || !isStratzMatchId(matchId) || value.matchId !== matchId || value.source !== 'stratz' ||
    (value.status !== 'parsed' && value.status !== 'unparsed') ||
    (value.gameMode !== null && (typeof value.gameMode !== 'string' || !/^[A-Z][A-Z0-9_]{0,59}$/.test(value.gameMode))) ||
    (value.durationSeconds !== null && (typeof value.durationSeconds !== 'number' ||
      !Number.isSafeInteger(value.durationSeconds) || value.durationSeconds < 0)) ||
    (value.didRadiantWin !== null && typeof value.didRadiantWin !== 'boolean') ||
    !Array.isArray(value.lanes) || value.lanes.length !== stratzLanes.length
  ) return null

  const { timing, seconds } = stratzAssessment(value.gameMode)
  if (value.timing !== timing) return null
  for (const [index, lane] of value.lanes.entries()) {
    if (!isRecord(lane) || lane.lane !== stratzLanes[index] || lane.matchId !== matchId || lane.source !== 'stratz') return null
    if (lane.state === 'unavailable') {
      if (lane.winner !== null || lane.providerOutcome !== null || lane.assessedAtSeconds !== null) return null
      if (value.status === 'unparsed' ? lane.reason !== 'unparsed' : lane.reason !== 'missing' && lane.reason !== 'unexpected_enum') {
        return null
      }
    } else {
      if (value.status !== 'parsed' || !isProviderOutcome(lane.providerOutcome) || lane.assessedAtSeconds !== seconds) return null
      const { state, winner } = providerOutcomes[lane.providerOutcome]
      if (lane.state !== state || lane.winner !== winner) return null
    }
  }
  if (value.contractVersion !== undefined && value.contractVersion !== STRATZ_LANE_CONTRACT_VERSION) return null
  if (value.contractVersion === STRATZ_LANE_CONTRACT_VERSION &&
    (!Array.isArray(value.playerLanes) || !Array.isArray(value.playerAnalytics))) return null
  if (value.playerLanes !== undefined && (!Array.isArray(value.playerLanes) || value.playerLanes.length > 10)) return null
  if (value.status === 'unparsed' && Array.isArray(value.playerLanes) && value.playerLanes.length !== 0) return null
  const result = value as unknown as StratzLaneResult
  const playerAnalytics = value.playerAnalytics === undefined ? undefined
    : validateStratzAnalytics(value.playerAnalytics, result.durationSeconds)
  if (playerAnalytics === null || (result.status === 'unparsed' && playerAnalytics?.length)) return null
  return {
    ...result,
    ...(value.playerLanes !== undefined && { playerLanes: parsePlayerLanes(value.playerLanes) }),
    ...(playerAnalytics !== undefined && { playerAnalytics }),
  }
}

export function sameLaneOutcomesMatch(data: StratzLaneResult, match: NormalizedMatch, matchId: string): boolean {
  if (match.match_id !== matchId || data.matchId !== matchId) return false
  if (data.durationSeconds !== null && match.duration !== null && data.durationSeconds !== match.duration) return false
  if (data.didRadiantWin !== null && match.radiant_win !== null && data.didRadiantWin !== match.radiant_win) return false
  if (data.gameMode !== null && match.game_mode !== null && match.game_mode !== 0) {
    if ((match.game_mode === 23) !== (data.gameMode === 'TURBO')) return false
    if (data.gameMode === 'ALL_PICK_RANKED' &&
      ((match.game_mode !== 22 && match.game_mode !== 1) || (match.lobby_type !== undefined && match.lobby_type !== 7))) return false
  }
  const duration = match.duration ?? data.durationSeconds
  return duration === null || data.lanes.every(lane => lane.assessedAtSeconds === null || lane.assessedAtSeconds <= duration)
}

const geographicLanes = { 1: 'bottom', 2: 'middle', 3: 'top' } as const
const laneCodes = { top: 3, middle: 2, bottom: 1 } as const

function openDotaLane(player: NormalizedPlayer): StratzLane | null {
  const { lane, lane_role: role, team } = player
  if (team === null || team !== matchSlotTeam(player.player_slot)) return null
  if (lane === 1 || lane === 2 || lane === 3) {
    const expectedRole = lane === 2 ? 2 : (lane === 1) === (team === 'radiant') ? 1 : 3
    return role === null || role === 0 || role === expectedRole ? geographicLanes[lane] : null
  }
  if (lane !== null && lane !== 0) return null
  if (role === 2) return 'middle'
  if (role === 1) return team === 'radiant' ? 'bottom' : 'top'
  if (role === 3) return team === 'radiant' ? 'top' : 'bottom'
  return null
}

/** Исторические выборки сгруппированы по классу OpenDota. Сверяем его с линией отчёта. */
export function comparisonLaneRole(player: NormalizedPlayer, resolved?: PlayerLane): 1 | 2 | 3 | null {
  const role = player.lane_role
  if (role !== 1 && role !== 2 && role !== 3) return null
  const lane = openDotaLane(player)
  return lane !== null && (resolved === undefined || resolved.lane === lane) ? role : null
}

function validPlayer(match: NormalizedMatch, matchId: string, player: NormalizedPlayer): boolean {
  const { player_slot: slot, hero_id: heroId, team } = player
  const slots = match.players.filter(other => other.player_slot === slot)
  return match.match_id === matchId && team !== null && team === matchSlotTeam(slot) && isLaneHeroId(heroId) &&
    slots.length === 1 && slots[0] === player && match.players.filter(other => other.hero_id === heroId).length === 1
}

function matchedPlayer<T extends StratzPlayerIdentity>(rows: T[] | undefined, player: NormalizedPlayer): T | null {
  const candidates = rows?.filter(row => row.slot === player.player_slot)
  if (candidates?.length !== 1) return null
  const [candidate] = candidates
  const accountId = laneAccountId(player.account_id)
  return candidate.team === player.team && candidate.heroId === player.hero_id &&
    (accountId === null || candidate.accountId === null || candidate.accountId === accountId) ? candidate : null
}

function parsedResult(match: NormalizedMatch, matchId: string, state: LaneOutcomesState) {
  return state.status === 'ready' && state.data.status === 'parsed' && sameLaneOutcomesMatch(state.data, match, matchId)
    ? state.data : null
}

export function resolvePlayerAnalytics(
  match: NormalizedMatch, matchId: string, player: NormalizedPlayer, state: LaneOutcomesState,
) {
  if (!validPlayer(match, matchId, player)) return null
  return matchedPlayer(parsedResult(match, matchId, state)?.playerAnalytics, player)
}

export function resolvePlayerLane(
  match: NormalizedMatch, matchId: string, player: NormalizedPlayer, state: LaneOutcomesState,
): PlayerLane {
  const unknown = { lane: 'unknown', source: null } as const
  if (!validPlayer(match, matchId, player)) return unknown
  const candidate = matchedPlayer(parsedResult(match, matchId, state)?.playerLanes, player)
  if (candidate) return { lane: candidate.lane, source: 'stratz' }
  const lane = openDotaLane(player)
  if (lane !== null) return { lane, source: 'opendota' }
  return state.status === 'loading' ? { lane: 'loading', source: null } : unknown
}

export function laneParticipants(match: NormalizedMatch, matchId: string, state: LaneOutcomesState = { status: 'unavailable' }) {
  const players = match.players.flatMap(player => {
    const { player_slot: slot, hero_id: heroId, team } = player
    const identity = resolvePlayerLane(match, matchId, player, state)
    if (identity.source === null || team === null || heroId === null || heroInfo(heroId) === null) return []
    return [{ slot, heroId, lane: laneCodes[identity.lane], team }]
  })

  return stratzLanes.map(lane => ({
    lane,
    radiant: players.filter(player => player.lane === laneCodes[lane] && player.team === 'radiant'),
    dire: players.filter(player => player.lane === laneCodes[lane] && player.team === 'dire'),
  }))
}
