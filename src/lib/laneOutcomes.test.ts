import { describe, expect, it } from 'vitest'
import type { StratzLaneResult } from '../../supabase/functions/_shared/stratzLaneContract'
import { comparisonLaneRole, laneOutcomesNotFound, laneParticipants, parseLaneOutcomes, resolvePlayerAnalytics, resolvePlayerLane,
  sameLaneOutcomesMatch, type LaneOutcomesState } from './laneOutcomes'
import { normalizeMatch } from './normalizeMatch'

const matchId = '9113999998'
const lane = { matchId, source: 'stratz', assessedAtSeconds: 600 } as const
const payload: StratzLaneResult = {
  matchId, source: 'stratz', timing: 'standard', status: 'parsed', gameMode: 'ALL_PICK_RANKED',
  durationSeconds: 1500, didRadiantWin: false, lanes: [
    { ...lane, lane: 'top', state: 'draw', winner: null, providerOutcome: 'TIE' },
    { ...lane, lane: 'middle', state: 'draw', winner: null, providerOutcome: 'TIE' },
    { ...lane, lane: 'bottom', state: 'win', winner: 'dire', providerOutcome: 'DIRE_VICTORY' },
  ],
}
const match = normalizeMatch({ match_id: matchId, duration: 1500, radiant_win: false, game_mode: 22, lobby_type: 7 })

describe('Overview lane data integrity', () => {
  it('distinguishes a missing match from an undeployed Edge Function or an opaque 404', async () => {
    await expect(laneOutcomesNotFound(Response.json({ code: 'match_not_found' }, { status: 404 }))).resolves.toBe('unavailable')
    await expect(laneOutcomesNotFound(Response.json({ code: 'NOT_FOUND' }, { status: 404 }))).resolves.toBe('error')
    await expect(laneOutcomesNotFound(new Response('Not found', { status: 404 }))).resolves.toBe('error')
  })

  it('rejects stale match results, wrong sides, duplicate lanes and unparsed winners', () => {
    expect(parseLaneOutcomes(payload, matchId)).toEqual(payload)
    expect(parseLaneOutcomes(payload, '9113499983')).toBeNull()
    expect(parseLaneOutcomes({ ...payload, lanes: [...payload.lanes.slice(0, 2), { ...payload.lanes[2], winner: 'radiant' }] }, matchId)).toBeNull()
    expect(parseLaneOutcomes({ ...payload, lanes: [payload.lanes[0], payload.lanes[0], payload.lanes[2]] }, matchId)).toBeNull()
    expect(parseLaneOutcomes({ ...payload, status: 'unparsed' }, matchId)).toBeNull()
  })

  it('accepts a legacy response but requires a roster array from the current contract', () => {
    expect(parseLaneOutcomes(payload, matchId)?.playerLanes).toBeUndefined()
    expect(parseLaneOutcomes({ ...payload, contractVersion: 2, playerLanes: [], playerAnalytics: [] }, matchId)?.playerLanes).toEqual([])
    expect(parseLaneOutcomes({ ...payload, contractVersion: 2 }, matchId)).toBeNull()
    expect(parseLaneOutcomes({ ...payload, contractVersion: 2, playerLanes: [], playerAnalytics: {} }, matchId)).toBeNull()
  })

  it('compares duration, team orientation and documented mode codes when present', () => {
    expect(sameLaneOutcomesMatch(payload, match, matchId)).toBe(true)
    expect(sameLaneOutcomesMatch(payload, match, '9113499983')).toBe(false)
    for (const mismatch of [{ duration: 1499 }, { radiant_win: true }, { game_mode: 23 }, { lobby_type: 0 }]) {
      expect(sameLaneOutcomesMatch(payload, { ...match, ...mismatch }, matchId)).toBe(false)
    }
    expect(sameLaneOutcomesMatch(payload, { ...match, duration: null, radiant_win: null, game_mode: null }, matchId)).toBe(true)
    expect(sameLaneOutcomesMatch({ ...payload, durationSeconds: null }, { ...match, duration: 599 }, matchId)).toBe(false)
  })

  it('accepts verified assessment timing only for the corresponding mode', () => {
    const turbo = {
      ...payload, gameMode: 'TURBO', timing: 'turbo',
      lanes: payload.lanes.map(lane => ({ ...lane, assessedAtSeconds: 420 })),
    }
    expect(parseLaneOutcomes(turbo, matchId)).toEqual(turbo)
    expect(parseLaneOutcomes({ ...turbo, lanes: payload.lanes }, matchId)).toBeNull()
    const unsupported = {
      ...payload, gameMode: 'FUTURE_MODE', timing: 'unsupported_mode',
      lanes: payload.lanes.map(lane => ({ ...lane, assessedAtSeconds: null })),
    }
    expect(parseLaneOutcomes(unsupported, matchId)).toEqual(unsupported)
  })

  it('maps known heroes with independent slot and geographic lane checks', () => {
    const data = normalizeMatch({ match_id: matchId, players: [
      { player_slot: 0, hero_id: 6, lane: 3, lane_role: 3 },
      { player_slot: 128, hero_id: 1, lane: 3, lane_role: 1 },
      { player_slot: 1, hero_id: 2, lane_role: 2 },
      { player_slot: 2, hero_id: 3, lane: 1, lane_role: 3 },
      { player_slot: 3, hero_id: 9999, lane: 2 },
      { player_slot: 129, hero_id: 4, lane: 1 },
      { player_slot: 130, hero_id: 4, lane: 2 },
      { player_slot: 131, hero_id: 5, lane: 1, lane_role: 3 },
    ] })
    const mapped = laneParticipants({
      ...data, players: data.players.map(p => p.player_slot === 131 ? { ...p, team: 'radiant' } : p),
    }, matchId)
    expect(mapped).toEqual([
      { lane: 'top', radiant: [{ slot: 0, heroId: 6, lane: 3, team: 'radiant' }],
        dire: [{ slot: 128, heroId: 1, lane: 3, team: 'dire' }] },
      { lane: 'middle', radiant: [{ slot: 1, heroId: 2, lane: 2, team: 'radiant' }], dire: [] },
      { lane: 'bottom', radiant: [], dire: [] },
    ])
    expect(laneParticipants(data, '9113499983').every(lane => !lane.radiant.length && !lane.dire.length)).toBe(true)
  })
})

describe('Physical player lane identity', () => {
  const roster = normalizeMatch({ match_id: matchId, duration: 1500, radiant_win: false,
    players: [
      { player_slot: 0, hero_id: 6, account_id: 100, lane: 1, lane_role: 1 },
      { player_slot: 128, hero_id: 1, account_id: 4294967295 },
      { player_slot: 129, hero_id: 2 },
    ],
  })
  const playerLanes = [
    { slot: 0, team: 'radiant', heroId: 6, accountId: 100, lane: 'top' },
    { slot: 128, team: 'dire', heroId: 1, accountId: null, lane: 'middle' },
    { slot: 129, team: 'dire', heroId: 2, accountId: null, lane: 'bottom' },
  ] as const
  const state = (playerRows: unknown): LaneOutcomesState => ({
    status: 'ready', data: parseLaneOutcomes({ ...payload, playerLanes: playerRows }, matchId)!,
  })
  const resolve = (index: number, result: LaneOutcomesState) =>
    resolvePlayerLane(roster, matchId, roster.players[index], result)

  it('prefers matched STRATZ lanes, distinguishes teams and permits anonymous rosters', () => {
    const result = state(playerLanes)
    expect(resolve(0, result)).toEqual({ lane: 'top', source: 'stratz' })
    expect(resolve(1, result)).toEqual({ lane: 'middle', source: 'stratz' })
    expect(resolve(2, result)).toEqual({ lane: 'bottom', source: 'stratz' })
    expect(roster.players[0]).toMatchObject({ lane: 1, lane_role: 1, account_id: 100 })
    expect(roster.players[2]).toMatchObject({ lane: null, lane_role: null, account_id: null })
  })

  it('does not compare against an OpenDota bucket for a different displayed lane', () => {
    const player = roster.players[0]
    expect(comparisonLaneRole(player, resolve(0, state(playerLanes)))).toBeNull()
    expect(comparisonLaneRole(player, resolve(0, { status: 'guest' }))).toBe(1)
    expect(comparisonLaneRole({ ...player, lane: 3 })).toBeNull()
  })

  it('accepts telemetry only for the matching participant and never derives a position from a lane', () => {
    const analytics = { ...playerLanes[0], position: 5, samples: [
      { minute: 10, lastHits: 0, xp: null, netWorth: 100 },
    ], kills: [], deaths: null, purchases: null }
    const result = parseLaneOutcomes({ ...payload, playerLanes, playerAnalytics: [analytics] }, matchId)!
    const ready = { status: 'ready', data: result } as const
    expect(resolvePlayerAnalytics(roster, matchId, roster.players[0], ready)).toMatchObject({
      position: 5, kills: [], deaths: null, samples: [
        { minute: 10, lastHits: 0, xp: null, netWorth: 100 },
        { minute: 15, lastHits: null, xp: null, netWorth: null },
      ],
    })
    expect(resolvePlayerAnalytics(roster, matchId, roster.players[1], ready)).toBeNull()
    expect(resolvePlayerAnalytics(roster, matchId, roster.players[0], state(playerLanes))).toBeNull()
  })

  it.each([
    { heroId: 7 }, { accountId: 101 }, { accountId: '76561197960265828' },
    { lane: 'JUNGLE' }, { team: 'dire' }, { slot: 5 },
  ])('falls back per player when the supplemental row is incomplete or conflicting (%j)', invalid => {
    const result = state([{ ...playerLanes[0], ...invalid }, playerLanes[1]])
    expect(resolve(0, result)).toEqual({ lane: 'bottom', source: 'opendota' })
    expect(resolve(1, result)).toEqual({ lane: 'middle', source: 'stratz' })
    expect(resolve(2, result)).toEqual({ lane: 'unknown', source: null })
  })

  it('rejects duplicate rows, stale match data and mismatched metadata', () => {
    expect(resolve(0, state([playerLanes[0], playerLanes[0]]))).toEqual({ lane: 'bottom', source: 'opendota' })
    for (const mismatch of [{ matchId: '9113499983' }, { durationSeconds: 1000 }, { didRadiantWin: true }]) {
      expect(resolve(1, { status: 'ready', data: { ...payload, ...mismatch, playerLanes: [...playerLanes] } }))
        .toEqual({ lane: 'unknown', source: null })
    }
    expect(resolvePlayerLane(roster, matchId, { ...roster.players[0], hero_id: 7 }, state(playerLanes)))
      .toEqual({ lane: 'unknown', source: null })
  })

  it('falls back for old or failed endpoints, preserves loading and normalizes OpenDota classes', () => {
    for (const result of [{ status: 'ready', data: payload }, { status: 'error' }, { status: 'guest' }] as const) {
      expect(resolve(0, result)).toEqual({ lane: 'bottom', source: 'opendota' })
      expect(resolve(1, result)).toEqual({ lane: 'unknown', source: null })
    }
    expect(resolve(1, { status: 'loading' })).toEqual({ lane: 'loading', source: null })
    const data = normalizeMatch({ match_id: matchId, players: [
      { player_slot: 0, hero_id: 6, lane_role: 3 },
      { player_slot: 128, hero_id: 1, lane_role: 3 },
      { player_slot: 129, hero_id: 2, lane: 3, lane_role: 0 },
      { player_slot: 130, hero_id: 3, lane: 5, lane_role: 4 },
    ] })
    expect(data.players.map(player => resolvePlayerLane(data, matchId, player, { status: 'error' }).lane))
      .toEqual(['top', 'bottom', 'top', 'unknown'])
  })
})
