import { fetchStratzItemTimings, fetchStratzMatchLaneOutcomes } from '../_shared/stratz.ts'
import { isStratzMatchId, STRATZ_LANE_CONTRACT_VERSION, type StratzLaneResult } from '../_shared/stratzLaneContract.ts'
import { isStratzItemHero, type StratzItemTimings } from '../_shared/stratzItemTimings.ts'

const requestHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Expose-Headers': 'Retry-After',
  'Cache-Control': 'no-store',
}
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i
const bearer = /^Bearer [\w-]+\.[\w-]+\.[\w-]+$/i
const minute = 60_000
const maxCachedRequests = 128
type Lookup = { matchId: string } | { heroId: number }

interface Options {
  token: string | undefined
  supabaseUrl: string | undefined
  publishableKey: string | undefined
  fetchImpl?: typeof fetch
}

function json(body: unknown, status: number, headers?: Record<string, string>) {
  return Response.json(body, { status, headers: { ...requestHeaders, ...headers } })
}

async function readLookup(request: Request): Promise<Lookup | null> {
  if (
    new URL(request.url).searchParams.size !== 0 ||
    request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json' ||
    !request.body
  ) return null

  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let timer: ReturnType<typeof setTimeout> | undefined
  async function read() {
    let bytes = 0
    let body = ''
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        bytes += value.byteLength
        if (bytes > 128) return null
        body += decoder.decode(value, { stream: true })
      }
      const input: { matchId?: unknown; heroId?: unknown } | null = JSON.parse(body + decoder.decode())
      if (!input || Object.keys(input).length !== 1) return null
      if (isStratzMatchId(input.matchId)) return { matchId: input.matchId }
      if (isStratzItemHero(input.heroId)) return { heroId: input.heroId }
      return null
    } catch {
      return null
    }
  }
  try {
    return await Promise.race([
      read(),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 1_000) }),
    ])
  } finally {
    clearTimeout(timer)
    void reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}

export function createStratzLaneOutcomesHandler({
  token, supabaseUrl, publishableKey, fetchImpl = fetch,
}: Options) {
  const projectUrl = supabaseUrl?.trim().replace(/\/+$/, '')
  const cachedRequests = new Map<string, { expiresAt: number; result: ResponseData }>()
  const pending = new Map<string, Promise<ResponseData>>()
  const userRequests = new Map<string, number[]>()
  let instanceRequests: number[] = []
  let cooldownUntil = 0

  type ResponseData = {
    data: StratzLaneResult | StratzItemTimings | { code: 'item_timings_unavailable' } | null
    status: number
    retryAfter?: number
  }

  function respond({ data, status, retryAfter }: ResponseData) {
    const body = data ?? {
      code: status === 429 ? 'rate_limited' : status === 404 ? 'match_not_found' : 'lane_results_unavailable',
    }
    return json(body, status, retryAfter === undefined ? undefined : { 'Retry-After': String(retryAfter) })
  }

  function save(key: string, result: ResponseData, ttl: number): ResponseData {
    cachedRequests.delete(key)
    cachedRequests.set(key, { expiresAt: Date.now() + ttl, result })
    if (cachedRequests.size > maxCachedRequests) cachedRequests.delete(cachedRequests.keys().next().value!)
    return result
  }

  async function lookup(key: string, input: Lookup): Promise<ResponseData> {
    if ('heroId' in input) {
      const result = await fetchStratzItemTimings(input.heroId, { token, fetchImpl })
      if (result.ok) {
        return result.data
          ? save(key, { data: result.data, status: 200 }, 10 * minute)
          : save(key, { data: { code: 'item_timings_unavailable' }, status: 404 }, minute)
      }
      return failedLookup(result, { code: 'item_timings_unavailable' })
    }

    const result = await fetchStratzMatchLaneOutcomes(input.matchId, { token, fetchImpl, includePlayers: true })
    if (result.ok) {
      const { matchId, source, status, gameMode, durationSeconds, didRadiantWin, timing, lanes, playerLanes, playerAnalytics } = result
      const data = {
        contractVersion: STRATZ_LANE_CONTRACT_VERSION, matchId, source, status, gameMode,
        durationSeconds, didRadiantWin, timing, lanes, playerLanes: playerLanes ?? [], playerAnalytics: playerAnalytics ?? [],
      } satisfies StratzLaneResult
      const complete = data.playerLanes.length === 10 && lanes.every(lane => lane.state !== 'unavailable')
      return save(key, { data, status: 200 }, complete ? 5 * minute : 30_000)
    }
    if (result.code === 'match_not_found') {
      return save(key, { data: null, status: 404 }, 30_000)
    }
    return failedLookup(result, null)
  }

  function failedLookup(
    result: { code: string; retryAfterSeconds?: number }, data: ResponseData['data'],
  ): ResponseData {
    if (result.code === 'rate_limited') {
      const retryAfter = Math.max(1, result.retryAfterSeconds ?? 60)
      const until = Date.now() + retryAfter * 1000
      cooldownUntil = Math.max(cooldownUntil, until)
      return { data: null, status: 429, retryAfter }
    }
    // A provider outage should not cause the browser or a busy worker to keep retrying.
    cooldownUntil = Math.max(cooldownUntil, Date.now() + 15_000)
    return { data, status: result.code === 'timeout' ? 504 : 502 }
  }

  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: requestHeaders })
    if (request.method !== 'POST') return json({ code: 'method_not_allowed' }, 405, { Allow: 'POST, OPTIONS' })
    const authorization = request.headers.get('authorization')
    if (!authorization || !bearer.test(authorization)) return json({ code: 'unauthenticated' }, 401)
    if (!token?.trim() || !projectUrl || !publishableKey?.trim()) {
      return json({ code: 'lane_results_unavailable' }, 503)
    }
    const input = await readLookup(request)
    if (input === null) return json({ code: 'invalid_match_id' }, 400)

    let userId: string
    try {
      const session = await fetchImpl(`${projectUrl}/auth/v1/user`, {
        headers: { Authorization: authorization, apikey: publishableKey },
        redirect: 'error',
        signal: AbortSignal.timeout(3_000),
      })
      if (!session.ok) {
        await session.body?.cancel()
        return session.status === 401 || session.status === 403
          ? json({ code: 'unauthenticated' }, 401)
          : json({ code: 'lane_results_unavailable' }, 503)
      }
      const user: { id?: unknown; role?: unknown; is_anonymous?: unknown } | null = await session.json()
      if (typeof user?.id !== 'string' || !uuid.test(user.id) || user.role !== 'authenticated' || user.is_anonymous === true) {
        return json({ code: 'forbidden' }, 403)
      }
      userId = user.id.toLowerCase()
    } catch {
      return json({ code: 'lane_results_unavailable' }, 503)
    }

    const now = Date.now()
    const key = 'heroId' in input ? `items:${input.heroId}` : input.matchId
    const cached = cachedRequests.get(key)
    if (cached && cached.expiresAt > now) return respond(cached.result)
    const inFlight = pending.get(key)
    if (inFlight) return respond(await inFlight)
    if (cooldownUntil > now) {
      return respond({ data: null, status: 429, retryAfter: Math.ceil((cooldownUntil - now) / 1000) })
    }

    instanceRequests = instanceRequests.filter(time => time > now - minute)
    for (const [id, times] of userRequests) {
      if (times[times.length - 1] <= now - minute) userRequests.delete(id)
    }
    const recent = (userRequests.get(userId) ?? []).filter(time => time > now - minute)
    if (recent.length >= 8 || instanceRequests.length >= 30 || pending.size >= 4) {
      return respond({ data: null, status: 429, retryAfter: 60 })
    }
    userRequests.set(userId, [...recent, now])
    instanceRequests.push(now)
    const operation = lookup(key, input).finally(() => pending.delete(key))
    pending.set(key, operation)
    return respond(await operation)
  }
}
