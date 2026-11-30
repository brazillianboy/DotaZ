import { parsePlayerSummary, type SteamPublicProfile } from '../../../src/lib/steam/profile.ts'
import { accountIdFromSteamId64, DOTA_ACCOUNT_ID_MAX } from '../../../src/lib/steam/steamId.ts'

const TTL = 5 * 60_000
const MAX_CACHE = 256
const MAX_IN_FLIGHT = 8
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'apikey, authorization, x-client-info',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
}

type Result =
  | { status: 200; profile: SteamPublicProfile }
  | { status: 404 | 429 | 502 | 504; error: string }

export function createSteamPublicProfileHandler({
  apiKey,
  fetchImpl = fetch,
  now = Date.now,
}: { apiKey: string; fetchImpl?: typeof fetch; now?: () => number }) {
  const cache = new Map<string, { expires: number; result: Result }>()
  const pending = new Map<string, Promise<Result>>()
  let cooldownUntil = 0

  async function load(id: string): Promise<Result> {
    const url = new URL('https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/')
    url.searchParams.set('steamids', id)
    const signal = AbortSignal.timeout(5000)
    try {
      const response = await fetchImpl(url, {
        headers: { 'x-webapi-key': apiKey },
        signal,
        redirect: 'error',
      })
      if (response.status === 429) {
        const seconds = Number(response.headers.get('Retry-After'))
        cooldownUntil = now() + (seconds > 0 ? Math.min(seconds, 120) * 1000 : 30_000)
        return { status: 429, error: 'rate_limited' }
      }
      if (!response.ok) return { status: 502, error: 'steam_unavailable' }
      const body = await response.json()
      const players = body?.response?.players
      if (!Array.isArray(players)) return { status: 502, error: 'steam_unavailable' }
      if (players.length === 0) return { status: 404, error: 'not_found' }
      const profile = parsePlayerSummary(body, id)
      return profile ? { status: 200, profile } : { status: 502, error: 'steam_unavailable' }
    } catch {
      return signal.aborted ? { status: 504, error: 'timeout' } : { status: 502, error: 'steam_unavailable' }
    }
  }

  function json(body: unknown, status: number) {
    return new Response(JSON.stringify(body), { headers: CORS, status })
  }

  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS, status: 204 })
    if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405)
    const ids = new URL(request.url).searchParams.getAll('steamId')
    const id = ids[0]
    const account = accountIdFromSteamId64(id)
    if (ids.length !== 1 || account === null || account === 0 || account === DOTA_ACCOUNT_ID_MAX) {
      return json({ error: 'invalid_id' }, 400)
    }
    if (!apiKey) return json({ error: 'steam_unavailable' }, 503)

    const cached = cache.get(id)
    let result: Result
    if (cached && cached.expires > now()) {
      result = cached.result
    } else {
      let task = pending.get(id)
      if (!task) {
        if (now() < cooldownUntil || pending.size >= MAX_IN_FLIGHT) return json({ error: 'rate_limited' }, 429)
        task = load(id).then(value => {
          if (value.status === 200 || value.status === 404) {
            if (cache.size >= MAX_CACHE) {
              const oldest = cache.keys().next().value
              if (oldest !== undefined) cache.delete(oldest)
            }
            cache.set(id, { expires: now() + (value.status === 404 ? 60_000 : TTL), result: value })
          }
          return value
        }).finally(() => pending.delete(id))
        pending.set(id, task)
      }
      result = await task
    }
    return json(result.status === 200 ? result.profile : { error: result.error }, result.status)
  }
}
