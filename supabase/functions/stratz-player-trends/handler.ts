import { isLaneHeroId, isStratzMatchId, laneAccountId, matchSlotTeam } from '../_shared/stratzLaneContract.ts'
import { parseRankTier, type StratzProfileMatch } from '../_shared/stratzProfileContract.ts'

const query = `query PlayerTrends($id: Long!) {
  player(steamAccountId: $id) {
    steamAccountId
    steamAccount { id isAnonymous isStratzPublic seasonRank }
    matches(request: {take: 100}) {
      id parsedDateTime
      players(steamAccountId: $id) { matchId steamAccountId heroId position }
    }
    recent: matches(request: {take: 20}) {
      id rank parsedDateTime
      players { matchId steamAccountId heroId playerSlot isRadiant partyId }
    }
  }
}`
const positions: Readonly<Record<string, number>> = {
  POSITION_1: 1, POSITION_2: 2, POSITION_3: 3, POSITION_4: 4, POSITION_5: 5,
}
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'apikey, authorization, x-client-info',
  'Cache-Control': 'no-store',
}
type ProfileData = {
  rankTier: number | null
  positions: { matchId: string; heroId: number; position: number }[]
  matches: StratzProfileMatch[]
}
type Result = ({ status: 200 } & ProfileData)
  | { status: 429 | 502 | 504; code?: 'invalid_provider_response' }
const empty: ProfileData = { rankTier: null, positions: [], matches: [] }

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function partySize(match: Record<string, unknown>, players: Record<string, unknown>[], own: Record<string, unknown>): number | null {
  if (typeof match.parsedDateTime !== 'number' || !Number.isSafeInteger(match.parsedDateTime) ||
    match.parsedDateTime <= 0 || players.length !== 10 ||
    new Set(players.map(row => row.playerSlot)).size !== 10) return null
  if (players.some(row => {
    const side = matchSlotTeam(row.playerSlot)
    return side === null || row.isRadiant !== (side === 'radiant') || String(row.matchId) !== String(match.id) ||
      (row.partyId !== null && (typeof row.partyId !== 'number' || !Number.isInteger(row.partyId) ||
        row.partyId < 0 || row.partyId > 255))
  })) return null
  // An all-null roster cannot distinguish a solo player from missing party data.
  const groups = new Map<string, number>()
  for (const row of players) {
    if (row.partyId === null) continue
    const key = `${row.isRadiant}:${row.partyId}`
    groups.set(key, (groups.get(key) ?? 0) + 1)
  }
  if (groups.size === 0 || [...groups.values()].some(size => size < 2 || size > 5)) return null
  return own.partyId === null ? 1 : groups.get(`${own.isRadiant}:${own.partyId}`) ?? null
}

function decodeRecent(raw: unknown, accountId: number): StratzProfileMatch[] {
  if (!Array.isArray(raw) || raw.length > 20) return []
  const matches = raw.filter(record)
  return matches.flatMap(match => {
    const matchId = String(match.id)
    if (!isStratzMatchId(matchId) || !Array.isArray(match.players) || match.players.length > 10 ||
      matches.filter(other => String(other.id) === matchId).length !== 1) return []
    const players = match.players.filter(record)
    const mine = players.filter(row => row.steamAccountId === accountId)
    if (mine.length !== 1) return []
    const own = mine[0]
    if (String(own.matchId) !== matchId || !isLaneHeroId(own.heroId)) return []
    return [{ matchId, heroId: own.heroId, rankTier: parseRankTier(match.rank), partySize: partySize(match, players, own) }]
  })
}

function decode(body: unknown, accountId: number): Result {
  if (!record(body) || !record(body.data) || (body.errors !== undefined && (!Array.isArray(body.errors) || body.errors.length))) {
    return { status: 502, code: 'invalid_provider_response' }
  }
  const player = body.data.player
  if (player === null) return { status: 200, ...empty }
  if (!record(player) || player.steamAccountId !== accountId) return { status: 502, code: 'invalid_provider_response' }
  const account = player.steamAccount
  if (!record(account) || account.id !== accountId || account.isAnonymous !== false || account.isStratzPublic !== true) {
    return { status: 200, ...empty }
  }
  if (!Array.isArray(player.matches) || player.matches.length > 100 || !player.matches.every(record)) {
    return { status: 502, code: 'invalid_provider_response' }
  }
  const matches = player.matches.filter(record)
  return {
    status: 200,
    rankTier: parseRankTier(account.seasonRank),
    matches: decodeRecent(player.recent, accountId),
    positions: matches.flatMap(match => {
      const id = typeof match.id === 'number' && !Number.isSafeInteger(match.id) ? '' : String(match.id)
      if (!isStratzMatchId(id) || typeof match.parsedDateTime !== 'number' || !Number.isSafeInteger(match.parsedDateTime) ||
        match.parsedDateTime <= 0 || !Array.isArray(match.players) || match.players.length !== 1 ||
        matches.filter(other => String(other.id) === id).length !== 1) return []
      const row = match.players[0]
      if (!record(row) || String(row.matchId) !== id || row.steamAccountId !== accountId || !isLaneHeroId(row.heroId) ||
        typeof row.position !== 'string' || !Object.prototype.hasOwnProperty.call(positions, row.position)) return []
      return [{ matchId: id, heroId: row.heroId, position: positions[row.position] }]
    }),
  }
}

export function createStratzPlayerTrendsHandler({ token, fetchImpl = fetch, now = Date.now }: {
  token: string | undefined; fetchImpl?: typeof fetch; now?: () => number
}) {
  const cache = new Map<number, { expiresAt: number; result: Extract<Result, { status: 200 }> }>()
  const pending = new Map<number, Promise<Result>>()
  let requests: number[] = []
  let cooldown = 0

  async function load(accountId: number): Promise<Result> {
    const signal = AbortSignal.timeout(5500)
    try {
      const response = await fetchImpl('https://api.stratz.com/graphql', {
        method: 'POST', redirect: 'error', signal,
        headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'STRATZ_API', 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables: { id: accountId } }),
      })
      if (response.status === 429) {
        const delay = Number(response.headers.get('Retry-After'))
        cooldown = now() + (Number.isFinite(delay) && delay > 0 ? Math.min(delay, 300) * 1000 : 60_000)
        await response.body?.cancel()
        return { status: 429 }
      }
      if (!response.ok || !response.body) {
        await response.body?.cancel()
        return { status: 502 }
      }
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let bytes = 0
      let text = ''
      try {
        while (true) {
          const { value, done } = await reader.read()
          if (done) break
          bytes += value.byteLength
          if (bytes > 96 * 1024) {
            await reader.cancel()
            return { status: 502, code: 'invalid_provider_response' }
          }
          text += decoder.decode(value, { stream: true })
        }
        return decode(JSON.parse(text + decoder.decode()), accountId)
      } finally {
        reader.releaseLock()
      }
    } catch (error) {
      return error instanceof SyntaxError ? { status: 502, code: 'invalid_provider_response' }
        : { status: signal.aborted ? 504 : 502 }
    }
  }

  const json = (body: unknown, status: number) => Response.json(body, { status, headers: cors })
  const profileJson = (accountId: number, { rankTier, positions, matches }: ProfileData) =>
    json({ accountId, rankTier, positions, matches }, 200)
  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (request.method !== 'GET') return json({ code: 'method_not_allowed' }, 405)
    const params = new URL(request.url).searchParams
    const id = params.get('accountId') ?? ''
    const accountId = /^[1-9]\d{0,9}$/.test(id) ? laneAccountId(Number(id)) : null
    if (params.size !== 1 || accountId === null) return json({ code: 'invalid_account' }, 400)
    if (!token?.trim()) return json({ code: 'positions_unavailable' }, 503)
    const cached = cache.get(accountId)
    if (cached && cached.expiresAt > now()) return profileJson(accountId, cached.result)

    let task = pending.get(accountId)
    if (!task) {
      const time = now()
      requests = requests.filter(timestamp => timestamp > time - 60_000)
      if (time < cooldown || requests.length >= 12 || pending.size >= 3) return json({ code: 'rate_limited' }, 429)
      requests.push(time)
      task = load(accountId).then(result => {
        if (result.status === 200) {
          cache.delete(accountId)
          cache.set(accountId, { expiresAt: now() + 60_000, result })
          if (cache.size > 64) cache.delete(cache.keys().next().value!)
        } else if (result.status !== 429) {
          cooldown = Math.max(cooldown, now() + 10_000)
        }
        return result
      }).finally(() => pending.delete(accountId))
      pending.set(accountId, task)
    }
    const result = await task
    return result.status === 200
      ? profileJson(accountId, result)
      : json({ code: result.code ?? (result.status === 429 ? 'rate_limited' : 'positions_unavailable') }, result.status)
  }
}
