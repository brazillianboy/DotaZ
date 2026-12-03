import {
  isLaneHeroId, isProviderOutcome, isStratzMatchId, laneAccountId, matchSlotTeam,
  providerOutcomes, stratzAssessment, stratzLanes,
  type StratzLane, type StratzLaneResult, type StratzPlayerLane,
} from '../../supabase/functions/_shared/stratzLaneContract'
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
  const result = value as unknown as StratzLaneResult
  return value.playerLanes === undefined ? result : {
    ...result,
    playerLanes: value.status === 'parsed' ? parsePlayerLanes(value.playerLanes) : [],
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

export function resolvePlayerLane(
  match: NormalizedMatch, matchId: string, player: NormalizedPlayer, state: LaneOutcomesState,
): PlayerLane {
  const { player_slot: slot, hero_id: heroId, team } = player
  const unknown = { lane: 'unknown', source: null } as const
  const slotPlayers = match.players.filter(other => other.player_slot === slot)
  if (
    match.match_id !== matchId || team === null || team !== matchSlotTeam(slot) || !isLaneHeroId(heroId) ||
    slotPlayers.length !== 1 || slotPlayers[0] !== player ||
    match.players.filter(other => other.hero_id === heroId).length !== 1
  ) return unknown

  if (state.status === 'ready' && state.data.status === 'parsed' && sameLaneOutcomesMatch(state.data, match, matchId)) {
    const candidates = state.data.playerLanes?.filter(candidate => candidate.slot === slot)
    if (candidates?.length === 1) {
      const candidate = candidates[0]
      const accountId = laneAccountId(player.account_id)
      if (candidate.team === team && candidate.heroId === heroId &&
        (accountId === null || candidate.accountId === null || candidate.accountId === accountId)) {
        return { lane: candidate.lane, source: 'stratz' }
      }
    }
  }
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
