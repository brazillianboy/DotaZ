import { describe, expect, it, vi } from 'vitest'
import { createStratzPlayerTrendsHandler } from './handler'

const endpoint = 'https://staging.test/functions/v1/stratz-player-trends'
const accountId = 123
const account = { id: accountId, isAnonymous: false, isStratzPublic: true }
const player = { matchId: 100, steamAccountId: accountId, heroId: 41, position: 'POSITION_1' }
const match = { id: 100, parsedDateTime: 12345, players: [player] }
const response = (overrides = {}) => Response.json({
  data: { player: { steamAccountId: accountId, steamAccount: account, matches: [match], ...overrides } },
})
const request = () => new Request(`${endpoint}?accountId=${accountId}`)

describe('Public STRATZ profile positions', () => {
  it('reports a malformed match list as an invalid provider response', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response({ matches: [null] }))
    const result = await createStratzPlayerTrendsHandler({ token: 'server-test', fetchImpl })(request())
    expect(result.status).toBe(502)
    expect(await result.json()).toEqual({ code: 'invalid_provider_response' })
  })
  it('makes a single constrained query and returns only valid normalized positions', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response({ matches: [
      match, { ...match, id: 101 }, { ...match, id: 102, players: [{ ...player, matchId: 102, position: 'UNKNOWN' }] },
      { ...match, id: 103, players: [{ ...player, matchId: 103, steamAccountId: 456 }] },
      { ...match, id: 104, parsedDateTime: null, players: [{ ...player, matchId: 104 }] },
      { ...match, id: 105, players: [{ ...player, matchId: 105 }, { ...player, matchId: 105 }] },
    ] }))
    const handler = createStratzPlayerTrendsHandler({ token: 'server-test', fetchImpl })
    const responses = await Promise.all([handler(request()), handler(request())])
    for (const result of [...responses, await handler(request())]) {
      expect(result.status).toBe(200)
      expect(await result.json()).toEqual({ accountId, rankTier: null, matches: [],
        positions: [{ matchId: '100', heroId: 41, position: 1 }] })
    }
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const body = JSON.parse(String(fetchImpl.mock.calls[0][1]?.body))
    expect(body.variables).toEqual({ id: accountId })
    expect(body.query).toContain('take: 100')
    expect(body.query).toContain('players(steamAccountId: $id)')
  })

  it.each([{ isAnonymous: true }, { isStratzPublic: false }, { id: 456 }])('does not expose positions for %j', async flags => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response({ steamAccount: { ...account, ...flags } }))
    const result = await createStratzPlayerTrendsHandler({ token: 'server-test', fetchImpl })(request())
    expect(await result.json()).toEqual({ accountId, positions: [], rankTier: null, matches: [] })
  })

  it('uses the account medal, the match rank and party groups with valid roster coverage', async () => {
    const slots = [0, 1, 2, 3, 4, 128, 129, 130, 131, 132]
    function roster(id: number, ids: (number | null)[], parsed = true) {
      return {
        id, rank: 53, parsedDateTime: parsed ? 12345 : null,
        players: slots.map((slot, i) => ({
          matchId: id, playerSlot: slot, isRadiant: slot < 128, heroId: 41,
          steamAccountId: i === 0 ? accountId : 900 + i, partyId: ids[i],
        })),
      }
    }
    const groups = [0, 0, null, null, null, 0, 0, 0, null, null]
    const solo = [null, 1, 1, null, null, 2, 2, null, null, null]
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response({
      steamAccount: { ...account, seasonRank: 80 },
      recent: [roster(100, groups), roster(101, solo), roster(102, slots.map(() => null)), roster(103, groups, false),
        roster(104, [1, null, null, null, null, null, null, null, null, null])],
    }))
    const result = await createStratzPlayerTrendsHandler({ token: 'server-test', fetchImpl })(request())
    expect(await result.json()).toEqual({
      accountId, rankTier: 80, positions: [{ matchId: '100', heroId: 41, position: 1 }],
      matches: [2, 1, null, null, null].map((partySize, i) => ({
        matchId: String(100 + i), heroId: 41, rankTier: 53, partySize,
      })),
    })
  })

  it('rejects arbitrary input and respects the provider cooldown without leaking the response', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response('server-only', { status: 429 }))
    const handler = createStratzPlayerTrendsHandler({ token: 'server-test', fetchImpl })
    for (const query of ['accountId=0', 'accountId=4294967295', 'accountId=123&query=raw', 'accountId=123&accountId=456']) {
      expect((await handler(new Request(`${endpoint}?${query}`))).status).toBe(400)
    }
    expect(fetchImpl).not.toHaveBeenCalled()
    for (const result of [await handler(request()), await handler(request())]) {
      expect(result.status).toBe(429)
      expect(await result.json()).toEqual({ code: 'rate_limited' })
    }
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })
})
