import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchStratzMatchLaneOutcomes } from '../_shared/stratz.ts'
import { createStratzHealthHandler } from './handler.ts'

const stratzUrl = 'https://api.stratz.com/graphql'
const matchId = '9113999998'
const token = 'test-stratz-secret'
const ownerId = 'aa100000-0100-4100-a100-aaaaaaaaaaaa'
const authUrl = 'https://example.test/auth/v1/user'
const sessionJwt = 'header.payload.signature'
const parsedMatch = {
  id: Number(matchId),
  gameMode: 'ALL_PICK_RANKED',
  parsedDateTime: 1796000000,
  topLaneOutcome: 'TIE',
  midLaneOutcome: 'RADIANT_STOMP',
  bottomLaneOutcome: 'DIRE_VICTORY',
}

function providerResponse(match: unknown) {
  return Response.json({ data: { match } })
}

function withMatch(match: unknown) {
  return fetchStratzMatchLaneOutcomes(matchId, { token, fetchImpl: async () => providerResponse(match) })
}

afterEach(() => vi.useRealTimers())

describe('STRATZ lane outcomes', () => {
  it('uses a single fixed POST with documented headers and a typed match variable', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(providerResponse(parsedMatch))
    const result = await fetchStratzMatchLaneOutcomes(matchId, { token, fetchImpl })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, options] = fetchImpl.mock.calls[0]!
    expect(url).toBe(stratzUrl)
    expect(options).toMatchObject({
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${token}`,
        'User-Agent': 'STRATZ_API',
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
    })
    const body = JSON.parse(String(options?.body))
    expect(body.variables).toEqual({ matchId: Number(matchId) })
    expect(body.query).toContain('query LaneOutcomes($matchId: Long!)')
    expect(body.query).toContain('match(id: $matchId)')
    expect(body.query).toContain('topLaneOutcome')
    expect(body.query).toContain('midLaneOutcome')
    expect(body.query).toContain('bottomLaneOutcome')
    expect(body.query).not.toMatch(/players|mutation|statsDateTime/)
    expect(JSON.stringify(result)).not.toContain(token)
  })

  it.each(['', '0', '01', '-1', '123 } player', '9007199254740992'])('rejects invalid ID %s before fetch', async (id) => {
    const fetchImpl = vi.fn<typeof fetch>()
    await expect(fetchStratzMatchLaneOutcomes(id, { token, fetchImpl })).resolves.toMatchObject({
      ok: false, code: 'invalid_match_id', upstreamRequests: 0,
    })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('fails closed without a configured token', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
    await expect(fetchStratzMatchLaneOutcomes(matchId, { token: ' ', fetchImpl })).resolves.toMatchObject({
      ok: false, code: 'missing_token', upstreamRequests: 0,
    })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('maps all three geographic lanes and preserves provenance and provider enums', async () => {
    const result = await withMatch(parsedMatch)
    expect(result).toMatchObject({
      ok: true, source: 'stratz', matchId, status: 'parsed', gameMode: 'ALL_PICK_RANKED',
      timing: 'standard', upstreamStatus: 200,
      lanes: [
        { matchId, source: 'stratz', lane: 'top', state: 'draw', winner: null, providerOutcome: 'TIE', assessedAtSeconds: 600 },
        { matchId, source: 'stratz', lane: 'middle', state: 'stomp', winner: 'radiant', providerOutcome: 'RADIANT_STOMP', assessedAtSeconds: 600 },
        { matchId, source: 'stratz', lane: 'bottom', state: 'win', winner: 'dire', providerOutcome: 'DIRE_VICTORY', assessedAtSeconds: 600 },
      ],
    })
  })

  it('uses the seven-minute assessment for Turbo', async () => {
    const result = await withMatch({
      ...parsedMatch, id: matchId, gameMode: 'TURBO', topLaneOutcome: 'RADIANT_VICTORY', midLaneOutcome: 'DIRE_STOMP',
    })
    expect(result).toMatchObject({
      timing: 'turbo',
      lanes: [
        { state: 'win', winner: 'radiant', assessedAtSeconds: 420 },
        { state: 'stomp', winner: 'dire', assessedAtSeconds: 420 },
        { state: 'win', winner: 'dire', assessedAtSeconds: 420 },
      ],
    })
  })

  it('leaves timing unknown for an unverified mode and handles incomplete fields independently', async () => {
    const result = await withMatch({
      ...parsedMatch, gameMode: 'FUTURE_MODE', midLaneOutcome: 'constructor', bottomLaneOutcome: null,
    })
    expect(result).toMatchObject({
      timing: 'unsupported_mode',
      lanes: [
        { state: 'draw', assessedAtSeconds: null },
        { state: 'unavailable', reason: 'unexpected_enum', assessedAtSeconds: null },
        { state: 'unavailable', reason: 'missing', assessedAtSeconds: null },
      ],
    })
  })

  it('keeps unparsed lanes unavailable even when an enum is present', async () => {
    const result = await withMatch({ ...parsedMatch, parsedDateTime: null })
    expect(result).toMatchObject({
      ok: true, status: 'unparsed', lanes: Array.from({ length: 3 }, () => ({
        state: 'unavailable', reason: 'unparsed', winner: null, assessedAtSeconds: null,
      })),
    })
  })

  it('distinguishes an absent match from an invalid match identity', async () => {
    await expect(withMatch(null)).resolves.toMatchObject({ ok: false, code: 'match_not_found' })
    await expect(withMatch({ ...parsedMatch, id: 2 })).resolves.toMatchObject({ ok: false, code: 'invalid_response' })
    await expect(withMatch({ ...parsedMatch, parsedDateTime: 'tomorrow' })).resolves.toMatchObject({
      ok: false, code: 'invalid_response',
    })
  })

  it.each([
    [400, 'bad_request'], [401, 'authentication_failed'], [403, 'forbidden'],
    [429, 'rate_limited'], [500, 'provider_unavailable'], [599, 'provider_unavailable'],
  ])('classifies HTTP %s, with no retry or leaked body', async (status, code) => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(token, {
      status, headers: { 'Retry-After': '60' },
    }))
    const result = await fetchStratzMatchLaneOutcomes(matchId, { token, fetchImpl })
    expect(result).toMatchObject({ ok: false, code, upstreamStatus: status, upstreamRequests: 1 })
    if (status === 429) expect(result).toHaveProperty('retryAfterSeconds', 60)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(result)).not.toContain(token)
  })

  it('distinguishes Cloudflare from application 403 based on the mitigation header', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(token, {
      status: 403,
      headers: { 'cf-mitigated': 'challenge', 'cf-ray': 'a63b17e4dab5f349-MXP' },
    }))
    const result = await fetchStratzMatchLaneOutcomes(matchId, { token, fetchImpl })
    expect(result).toMatchObject({ code: 'cloudflare_challenge', cloudflareRayId: 'a63b17e4dab5f349-MXP' })
    expect(JSON.stringify(result)).not.toContain(token)
  })

  it('returns only safe codes for GraphQL errors, malformed JSON and oversized responses', async () => {
    const responseCases = [
      [Response.json({ errors: [{ message: token }] }), 'graphql_error'],
      [new Response(token, { headers: { 'Content-Type': 'application/json' } }), 'invalid_json'],
      [new Response(JSON.stringify('x'.repeat(16_384)), { headers: { 'Content-Type': 'application/json' } }), 'response_too_large'],
    ] as const
    for (const [response, code] of responseCases) {
      const result = await fetchStratzMatchLaneOutcomes(matchId, { token, fetchImpl: async () => response })
      expect(result).toMatchObject({ ok: false, code })
      expect(JSON.stringify(result)).not.toContain(token)
    }
  })

  it('classifies transport rejection without disclosing the error', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(new Error(token))
    const result = await fetchStratzMatchLaneOutcomes(matchId, { token, fetchImpl })
    expect(result).toMatchObject({ code: 'network_error', upstreamStatus: null })
    expect(JSON.stringify(result)).not.toContain(token)
  })

  it('times out while reading a stalled body, including after HTTP headers arrive', async () => {
    vi.useFakeTimers()
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => new Response(
      new ReadableStream({
        start(controller) {
          init?.signal?.addEventListener('abort', () => controller.error(new Error(token)), { once: true })
        },
      }),
      { headers: { 'Content-Type': 'application/json' } },
    ))
    const pending = fetchStratzMatchLaneOutcomes(matchId, { token, fetchImpl })
    await vi.advanceTimersByTimeAsync(5000)
    const result = await pending
    expect(result).toMatchObject({ code: 'timeout', upstreamStatus: 200 })
    expect(JSON.stringify(result)).not.toContain(token)
  })
})

describe('owner-only stratz-health', () => {
  const options = { token, ownerUserId: ownerId, supabaseUrl: 'https://example.test', publishableKey: 'sandbox-publishable' }
  const ownerHeaders = { Authorization: `Bearer ${sessionJwt}` }
  const url = 'http://localhost/functions/v1/stratz-health'

  it.each([undefined, 'not-a-jwt'])('rejects anonymous and malformed credentials without any outbound call', async (authorization) => {
    const fetchImpl = vi.fn<typeof fetch>()
    const handler = createStratzHealthHandler({ ...options, fetchImpl })
    const response = await handler(new Request(url, { method: 'POST', headers: authorization ? { authorization } : {} }))
    expect(response.status).toBe(401)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('fails closed without a configured owner', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
    const handler = createStratzHealthHandler({ ...options, ownerUserId: undefined, fetchImpl })
    expect((await handler(new Request(url, { method: 'POST', headers: ownerHeaders }))).status).toBe(503)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it.each([401, 403, 500])('never calls STRATZ when Auth responds with HTTP %s', async (status) => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status }))
    const handler = createStratzHealthHandler({ ...options, fetchImpl })
    expect((await handler(new Request(url, { method: 'POST', headers: ownerHeaders }))).status).toBe(status === 500 ? 503 : 401)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('ignores a user-supplied owner ID and denies a verified non-owner', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: 'other-user' }))
    const handler = createStratzHealthHandler({ ...options, fetchImpl })
    const response = await handler(new Request(url, { method: 'POST', headers: { ...ownerHeaders, 'x-user-id': ownerId } }))
    expect(response.status).toBe(403)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(authUrl)
  })

  it.each([
    { query: '?matchId=123', body: undefined },
    { query: '?sample=unknown', body: undefined },
    { query: '?sample=parsed&sample=unparsed', body: undefined },
    { query: '', body: '{"query":"{ players {} }"}' },
  ])('rejects arbitrary client input', async ({ query, body }) => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: ownerId }))
    const handler = createStratzHealthHandler({ ...options, fetchImpl })
    const response = await handler(new Request(url + query, { method: 'POST', headers: ownerHeaders, body }))
    expect(response.status).toBe(400)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it.each(['parsed', 'unparsed'])('queries only Auth and the fixed %s diagnostic match', async (sample) => {
    const id = sample === 'parsed' ? matchId : '9114515000'
    const fetchImpl = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ id: ownerId }))
      .mockResolvedValueOnce(providerResponse({ ...parsedMatch, id, parsedDateTime: sample === 'parsed' ? parsedMatch.parsedDateTime : null }))
    const handler = createStratzHealthHandler({ ...options, unparsedSampleMatchId: '9114515000', fetchImpl })
    const bodylessPost = new Request(url + '?sample=' + sample, {
      method: 'POST', headers: ownerHeaders, body: '',
    })
    const response = await handler(bodylessPost)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull()
    expect(fetchImpl.mock.calls.map(([endpoint]) => endpoint)).toEqual([authUrl, stratzUrl])
    expect(fetchImpl.mock.calls[0]?.[1]?.headers).toEqual({ ...ownerHeaders, apikey: options.publishableKey })
    expect(JSON.parse(String(fetchImpl.mock.calls[1]?.[1]?.body)).variables).toEqual({ matchId: Number(id) })
    const body = await response.text()
    expect(JSON.parse(body)).toMatchObject({ ok: true, authorized: true, graphql: 'ok', status: sample })
    for (const secret of [token, options.publishableKey, sessionJwt, ownerId]) expect(body).not.toContain(secret)
  })

  it('leaves the unparsed sample disabled until the operator configures a match', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: ownerId }))
    const handler = createStratzHealthHandler({ ...options, fetchImpl })
    const response = await handler(new Request(url + '?sample=unparsed', { method: 'POST', headers: ownerHeaders }))
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ code: 'unparsed_sample_not_configured' })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('accepts a zero-byte chunk followed by end of stream, as emitted by Deno', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ id: ownerId }))
      .mockResolvedValueOnce(providerResponse(parsedMatch))
    const handler = createStratzHealthHandler({ ...options, fetchImpl })
    const request = new Request(url, {
      method: 'POST',
      headers: ownerHeaders,
      duplex: 'half',
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array())
          controller.close()
        },
      }),
    } as RequestInit)
    expect((await handler(request)).status).toBe(200)
  })
})
