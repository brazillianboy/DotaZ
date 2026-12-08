import { afterEach, describe, expect, it, vi } from 'vitest'
import { createStratzLaneOutcomesHandler } from './handler.ts'

const endpoint = 'https://project.test/functions/v1/stratz-lane-outcomes'
const matchId = '9113999998'
const userId = 'aa100000-0100-4100-a100-aaaaaaaaaaaa'
const sessionJwt = 'test.session.token'
const token = 'server-only-token'

function request(body: unknown = { matchId }, authorization = `Bearer ${sessionJwt}`, url = endpoint) {
  return new Request(url, { method: 'POST', headers: { authorization, 'content-type': 'application/json' }, body: JSON.stringify(body) })
}

function upstream(id = Number(matchId), parsedDateTime: number | null = 1796000000, players: unknown[] = []) {
  return Response.json({ data: { match: {
    id, gameMode: 'ALL_PICK_RANKED', durationSeconds: 1800, didRadiantWin: false, parsedDateTime,
    topLaneOutcome: 'TIE', midLaneOutcome: 'TIE', bottomLaneOutcome: 'DIRE_VICTORY',
    players,
  } } })
}

function setup(provider = () => upstream(), user: unknown = { id: userId, role: 'authenticated', is_anonymous: false }) {
  const stratz = vi.fn<(id: number) => Response | Promise<Response>>(provider)
  const fetchImpl = vi.fn<typeof fetch>(async (url, options) => {
    if (url === 'https://project.test/auth/v1/user') {
      expect(options?.headers).toEqual({ Authorization: `Bearer ${sessionJwt}`, apikey: 'test-public-key' })
      return user instanceof Response ? user : Response.json(user)
    }
    expect(url).toBe('https://api.stratz.com/graphql')
    return stratz(JSON.parse(String(options?.body)).variables.matchId)
  })
  const handler = createStratzLaneOutcomesHandler({
    token, supabaseUrl: 'https://project.test', publishableKey: 'test-public-key', fetchImpl,
  })
  return { handler, fetchImpl, stratz }
}

afterEach(() => vi.useRealTimers())

describe('Application lane outcomes endpoint', () => {
  it('returns a weekly weighted mean for first purchases and caches it by hero', async () => {
    const bucket = { heroId: 6, week: 2970, itemId: 1, instance: 0 }
    const { handler, fetchImpl, stratz } = setup(() => Response.json({
      data: { heroStats: { itemFullPurchase: [
        { ...bucket, time: 10, matchCount: 30 },
        { ...bucket, time: 22, matchCount: 10 },
        { ...bucket, time: 33, matchCount: 12, instance: 1 },
      ] } },
    }))
    const expected = {
      source: 'stratz', heroId: 6, weekStart: 1796256000,
      items: [{ itemId: 1, averageSeconds: 780, sampleSize: 40 }],
    }
    for (let i = 0; i < 2; i++) {
      const response = await handler(request({ heroId: 6 }))
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual(expected)
    }
    expect(stratz).toHaveBeenCalledTimes(1)
    const providerRequest = JSON.parse(String(fetchImpl.mock.calls[1][1]?.body))
    expect(providerRequest.variables).toEqual({ heroId: 6 })
    expect(providerRequest.query).toContain('minTime: 0, maxTime: 75, matchLimit: 0')
    expect((await handler(request({ heroId: 6 }, ''))).status).toBe(401)
  })

  it('fails closed on duplicate buckets, conflicting scope or missing timing rows', async () => {
    const bucket = { heroId: 6, week: 2970, itemId: 1, instance: 0, time: 15, matchCount: 20 }
    for (const [rows, status] of [
      [[bucket, bucket], 502],
      [[{ ...bucket, heroId: 8 }], 502],
      [[bucket, { ...bucket, week: 2969, time: 16 }], 502],
      [[], 404],
    ] as const) {
      const { handler } = setup(() => Response.json({ data: { heroStats: { itemFullPurchase: rows } } }))
      const result = await handler(request({ heroId: 6 }))
      expect(result.status).toBe(status)
      expect(await result.json()).toEqual({ code: 'item_timings_unavailable' })
    }
  })

  it('publishes the new contract and preserves partial per-player data independently of physical lane', async () => {
    const stats = {
      lastHitsPerMinute: Array(10).fill(2), experiencePerMinute: Array(15).fill(10),
      networthPerMinute: Array.from({ length: 16 }, (_, index) => index * 100),
      killEvents: [{ time: 901 }, { time: 20 }, { time: 10 }], deathEvents: null,
      itemPurchases: [{ time: 29, itemId: 1 }, { time: -89, itemId: 29 }],
    }
    const player = { matchId: Number(matchId), playerSlot: 0, heroId: 6, isRadiant: true, lane: null, position: 'POSITION_1', stats }
    const { handler } = setup(() => upstream(Number(matchId), 1796000000, [player]))
    const result = await handler(request())
    expect(result.status).toBe(200)
    expect(await result.json()).toMatchObject({ contractVersion: 2, playerLanes: [], playerAnalytics: [{
      position: 1, kills: [10, 20], deaths: null, purchases: [{ time: -89, itemId: 29 }, { time: 29, itemId: 1 }],
      samples: [{ minute: 10, lastHits: 20, xp: 100, netWorth: 1000 }, { minute: 15, lastHits: null, xp: 150, netWorth: 1500 }],
    }] })
  })
  it('handles CORS preflight without accessing Auth or STRATZ', async () => {
    const { handler, fetchImpl } = setup()
    const result = await handler(new Request(endpoint, { method: 'OPTIONS' }))
    expect(result.status).toBe(204)
    expect(result.headers.get('access-control-allow-headers')).toContain('authorization')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('rejects guests and invalid JWT before the provider, including warm cache', async () => {
    const { handler, stratz } = setup()
    expect((await handler(request())).status).toBe(200)
    expect((await handler(request({ matchId }, ''))).status).toBe(401)
    expect(stratz).toHaveBeenCalledTimes(1)
    const invalid = setup(undefined, new Response(null, { status: 401 }))
    expect((await invalid.handler(request())).status).toBe(401)
    expect(invalid.stratz).not.toHaveBeenCalled()
  })

  it.each([
    { id: userId, role: 'authenticated', is_anonymous: true },
    { id: userId, role: 'service_role' },
    { id: 'not-a-uuid', role: 'authenticated' },
  ])('does not use provider quota for disallowed Auth users', async user => {
    const { handler, stratz } = setup(undefined, user)
    expect((await handler(request())).status).toBe(403)
    expect(stratz).not.toHaveBeenCalled()
  })

  it('rejects arbitrary GraphQL, URL parameters, and invalid or oversized input', async () => {
    const { handler, fetchImpl } = setup()
    for (const body of [{ matchId, query: '{ players { id } }' }, { matchId, heroId: 6 }, { heroId: '6' },
      { heroId: 32768 }, { matchId: 9113999998 }, { matchId: '0123' },
      { matchId: '9007199254740992' }, 'a'.repeat(150), null]) {
      expect((await handler(request(body))).status).toBe(400)
    }
    expect((await handler(request({ matchId }, `Bearer ${sessionJwt}`, endpoint + '?query=private'))).status).toBe(400)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('deduplicates in-flight requests and caches only normalized match data', async () => {
    let release!: (value: Response) => void
    const { handler, stratz } = setup(() => new Promise(resolve => { release = resolve }))
    const results = [handler(request()), handler(request())]
    await vi.waitFor(() => expect(stratz).toHaveBeenCalledTimes(1))
    release(upstream())
    const responses = await Promise.all(results)
    for (const response of [...responses, await handler(request())]) {
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('no-store')
      const body = await response.text()
      expect(JSON.parse(body)).toMatchObject({
        matchId, source: 'stratz', timing: 'standard', durationSeconds: 1800, didRadiantWin: false,
        lanes: [{ state: 'draw' }, { state: 'draw' }, { state: 'win', winner: 'dire' }],
      })
      expect(body).not.toMatch(/upstreamStatus|private-test-name|server-only-token|test.session.token/)
    }
    expect(stratz).toHaveBeenCalledExactlyOnceWith(Number(matchId))
  })

  it('expires the unparsed cache so updated outcomes can appear', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const { handler, stratz } = setup(() => upstream(Number(matchId), null, [{
      matchId: Number(matchId), playerSlot: 0, heroId: 6, isRadiant: true, lane: 'SAFE_LANE',
    }]))
    const first = await handler(request())
    expect(await first.json()).toMatchObject({ status: 'unparsed', playerLanes: [], lanes: Array.from({ length: 3 }, () => ({
      state: 'unavailable', reason: 'unparsed',
    })) })
    await handler(request())
    expect(stratz).toHaveBeenCalledTimes(1)
    vi.setSystemTime(Date.now() + 31_000)
    await handler(request())
    expect(stratz).toHaveBeenCalledTimes(2)
  })

  it('uses the verified lane enum and Valve slot independently of position, without leaking private accounts', async () => {
    const player = { matchId: Number(matchId), playerSlot: 0, heroId: 6, isRadiant: true, lane: 'OFF_LANE' }
    const { handler, fetchImpl } = setup(() => upstream(Number(matchId), 1796000000, [
      { ...player, position: 'POSITION_1', steamAccountId: 123,
        steamAccount: { isAnonymous: false, isStratzPublic: true } },
      { ...player, playerSlot: 128, heroId: 1, isRadiant: false, position: 'POSITION_3', steamAccountId: 556677,
        steamAccount: { isAnonymous: true, isStratzPublic: true }, privateName: 'private-test-name' },
      { ...player, playerSlot: 129, heroId: 2, isRadiant: false, lane: 'SAFE_LANE', steamAccountId: 556678 },
      { ...player, playerSlot: 1, heroId: 3, lane: 'MID_LANE', steamAccountId: 4294967295 },
      { ...player, playerSlot: 2, lane: 'JUNGLE' },
      { ...player, playerSlot: 3, matchId: 42 },
      { ...player, playerSlot: 4, isRadiant: false },
      { ...player, playerSlot: 5, isRadiant: false },
      { ...player, playerSlot: 130, isRadiant: false, steamAccountId: '76561197960265828' },
    ]))
    const response = await handler(request())
    const text = await response.text()
    expect(response.status).toBe(200)
    expect(JSON.parse(text).playerLanes).toEqual([
      { slot: 0, heroId: 6, team: 'radiant', lane: 'top', accountId: 123 },
      { slot: 128, heroId: 1, team: 'dire', lane: 'bottom', accountId: null },
      { slot: 129, heroId: 2, team: 'dire', lane: 'top', accountId: null },
      { slot: 1, heroId: 3, team: 'radiant', lane: 'middle', accountId: null },
    ])
    expect(text).not.toMatch(/556677|556678|private-test-name|steamAccount|POSITION_|server-only-token/)
    const query = JSON.parse(String(fetchImpl.mock.calls[1][1]?.body)).query
    expect(query).toMatch(/players\s*\{\s*matchId\s+playerSlot\s+isRadiant\s+heroId\s+steamAccountId/)
  })

  it('omits unsupported and duplicate player rows without discarding team outcomes', async () => {
    const player = { matchId: Number(matchId), playerSlot: 0, heroId: 6, isRadiant: true, lane: 'SAFE_LANE' }
    const { handler } = setup(() => upstream(Number(matchId), 1796000000, [
      player, { ...player, lane: 'UNKNOWN' }, { ...player, playerSlot: 1, lane: 'UNRECOGNIZED' },
      { ...player, playerSlot: 2, heroId: 0 }, { ...player, playerSlot: 3, lane: null, position: 'POSITION_1' },
    ]))
    expect(await (await handler(request())).json()).toMatchObject({
      playerLanes: [], lanes: [{ state: 'draw' }, { state: 'draw' }, { state: 'win' }],
    })
  })

  it('bounds cache misses per authenticated user and still serves a cached match', async () => {
    const { handler, stratz } = setup(id => upstream(id))
    for (let id = 100; id < 108; id += 1) expect((await handler(request({ matchId: String(id) }))).status).toBe(200)
    const blocked = await handler(request({ matchId: '108' }))
    expect(blocked.status).toBe(429)
    expect(blocked.headers.get('retry-after')).toBe('60')
    expect((await handler(request({ matchId: '100' }))).status).toBe(200)
    expect(stratz).toHaveBeenCalledTimes(8)
  })

  it('honors provider 429 across new match requests without forwarding provider internals', async () => {
    const { handler, stratz } = setup(() => new Response(token, { status: 429, headers: { 'Retry-After': '120' } }))
    for (const response of [await handler(request()), await handler(request({ matchId: '9113499983' }))]) {
      expect(response.status).toBe(429)
      expect(response.headers.get('Retry-After')).toBe('120')
      expect(await response.json()).toEqual({ code: 'rate_limited' })
    }
    expect(stratz).toHaveBeenCalledTimes(1)
  })

  it('fails softly for a wrong match identity and does not expose errors from STRATZ', async () => {
    const { handler } = setup(() => upstream(123))
    const response = await handler(request())
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ code: 'lane_results_unavailable' })
  })
})
