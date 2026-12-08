import {
  isLaneHeroId, isProviderOutcome, isStratzMatchId, laneAccountId, matchSlotTeam,
  providerOutcomes, stratzAssessment, stratzLanes,
  type LaneTeam, type OutcomeDetail, type StratzLane, type StratzLaneOutcome, type StratzLaneResult, type StratzPlayerIdentity,
} from './stratzLaneContract.ts'
import { normalizeStratzAnalytics, stratzRecord as isRecord } from './stratzMatchAnalytics.ts'
import { aggregateStratzItemTimings, MAX_STRATZ_ITEM_MINUTE, type StratzItemTimings } from './stratzItemTimings.ts'

const STRATZ_URL = 'https://api.stratz.com/graphql'
const TIMEOUT_MS = 5_000
const MAX_OUTCOME_BYTES = 16 * 1024
const MAX_ANALYTICS_BYTES = 128 * 1024

const laneOutcomesQuery = (includePlayers: boolean) => `query LaneOutcomes($matchId: Long!) {
  match(id: $matchId) {
    id
    gameMode
    durationSeconds
    didRadiantWin
    parsedDateTime
    topLaneOutcome
    midLaneOutcome
    bottomLaneOutcome${includePlayers ? `
    players {
      matchId
      playerSlot
      isRadiant
      heroId
      steamAccountId
      steamAccount { isAnonymous isStratzPublic }
      lane
      position
      stats {
        lastHitsPerMinute
        experiencePerMinute
        networthPerMinute
        killEvents { time }
        deathEvents { time }
        itemPurchases { time itemId }
      }
    }` : ''}
  }
}`

const laneFields = {
  top: 'topLaneOutcome',
  middle: 'midLaneOutcome',
  bottom: 'bottomLaneOutcome',
} as const

const playerLanes: Record<LaneTeam, Record<string, StratzLane>> = {
  radiant: { SAFE_LANE: 'bottom', MID_LANE: 'middle', OFF_LANE: 'top' },
  dire: { SAFE_LANE: 'top', MID_LANE: 'middle', OFF_LANE: 'bottom' },
}

type FailureCode =
  | 'invalid_match_id' | 'missing_token' | 'match_not_found'
  | 'bad_request' | 'authentication_failed' | 'forbidden' | 'cloudflare_challenge'
  | 'rate_limited' | 'provider_unavailable' | 'http_error'
  | 'timeout' | 'network_error' | 'invalid_json' | 'response_too_large'
  | 'graphql_error' | 'invalid_response'

interface ResponseMetadata {
  upstreamStatus: number | null
  latencyMs: number
  upstreamRequests: 0 | 1
}

export type StratzResult = ResponseMetadata & (
  | StratzFailure
  | ({ ok: true } & StratzLaneResult)
)

type StratzFailure = { ok: false; code: FailureCode; retryAfterSeconds?: number; cloudflareRayId?: string }

function statusCode(status: number): FailureCode {
  switch (status) {
    case 400: return 'bad_request'
    case 401: return 'authentication_failed'
    case 403: return 'forbidden'
    case 429: return 'rate_limited'
    default: return status >= 500 && status <= 599 ? 'provider_unavailable' : 'http_error'
  }
}

function readRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined
  if (/^[0-9]+$/.test(value)) {
    const seconds = Number(value)
    return Number.isSafeInteger(seconds) ? seconds : undefined
  }
  const date = Date.parse(value)
  return Number.isFinite(date) ? Math.max(0, Math.ceil((date - Date.now()) / 1000)) : undefined
}

async function readJson(response: Response, controller: AbortController, maxBytes: number): Promise<
  { ok: true; value: unknown } | { ok: false; code: 'invalid_json' | 'response_too_large' }
> {
  if (!response.body) return { ok: false, code: 'invalid_json' }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let bytes = 0
  let json = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > maxBytes) {
        controller.abort()
        return { ok: false, code: 'response_too_large' }
      }
      json += decoder.decode(value, { stream: true })
    }
    try {
      return { ok: true, value: JSON.parse(json + decoder.decode()) }
    } catch {
      return { ok: false, code: 'invalid_json' }
    }
  } finally {
    reader.releaseLock()
  }
}

function normalizeOutcome(raw: unknown, parsed: boolean): OutcomeDetail {
  if (parsed && isProviderOutcome(raw)) {
    return { ...providerOutcomes[raw], providerOutcome: raw } as OutcomeDetail
  }
  return {
    state: 'unavailable',
    winner: null,
    providerOutcome: null,
    reason: !parsed ? 'unparsed' : raw == null ? 'missing' : 'unexpected_enum',
  }
}

function normalizePlayers(raw: unknown, matchId: string) {
  if (!Array.isArray(raw) || raw.length > 10) return []
  const rows = raw.filter(isRecord)
  return rows.flatMap(row => {
    const { matchId: playerMatchId, playerSlot, isRadiant, heroId, lane, steamAccountId, steamAccount } = row
    // Both APIs use Valve's byte slot. Do not map the array index or accept compact Dire slots.
    const team = matchSlotTeam(playerSlot)
    if (
      typeof playerSlot !== 'number' || team === null || isRadiant !== (team === 'radiant') ||
      (playerMatchId !== matchId && playerMatchId !== Number(matchId)) || !isLaneHeroId(heroId) ||
      rows.filter(other => other.playerSlot === playerSlot).length !== 1
    ) return []
    const accountId = laneAccountId(steamAccountId)
    if (accountId === null && steamAccountId != null && steamAccountId !== 0 && steamAccountId !== 0xffffffff) return []
    const publicAccount = isRecord(steamAccount) && steamAccount.isAnonymous === false && steamAccount.isStratzPublic === true
    const identity: StratzPlayerIdentity = { slot: playerSlot, team, heroId, accountId: publicAccount ? accountId : null }
    const physicalLane = typeof lane === 'string' && Object.prototype.hasOwnProperty.call(playerLanes[team], lane)
      ? playerLanes[team][lane] : null
    return [{ identity, physicalLane, row }]
  })
}

async function fetchStratzData(
  query: string, variables: Record<string, number>, token: string | undefined, fetchImpl: typeof fetch, maxBytes: number,
): Promise<ResponseMetadata & (StratzFailure | { ok: true; data: Record<string, unknown> })> {
  const local = { upstreamStatus: null, latencyMs: 0, upstreamRequests: 0 } as const
  const credential = token?.trim()
  if (!credential) return { ...local, ok: false, code: 'missing_token' }

  const started = performance.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let upstreamStatus: number | null = null
  const metadata = (): ResponseMetadata => ({
    upstreamStatus,
    upstreamRequests: 1,
    latencyMs: Math.round(performance.now() - started),
  })

  try {
    const response = await fetchImpl(STRATZ_URL, {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${credential}`,
        'User-Agent': 'STRATZ_API',
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ query, variables }),
      signal: controller.signal,
    })
    upstreamStatus = response.status
    if (response.headers.get('cf-mitigated')?.toLowerCase() === 'challenge') {
      const ray = response.headers.get('cf-ray')
      const cloudflareRayId = ray && /^[0-9a-f]{16}-[A-Z]{3}$/i.test(ray) ? ray : undefined
      controller.abort()
      return { ...metadata(), ok: false, code: 'cloudflare_challenge', cloudflareRayId }
    }
    if (!response.ok) {
      const retryAfterSeconds = response.status === 429
        ? readRetryAfter(response.headers.get('retry-after'))
        : undefined
      controller.abort()
      return { ...metadata(), ok: false, code: statusCode(response.status), retryAfterSeconds }
    }
    const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (contentType !== 'application/json' && contentType !== 'application/graphql-response+json') {
      controller.abort()
      return { ...metadata(), ok: false, code: 'invalid_json' }
    }
    const json = await readJson(response, controller, maxBytes)
    if (!json.ok) return { ...metadata(), ok: false, code: json.code }
    const payload = json.value
    if (!isRecord(payload)) return { ...metadata(), ok: false, code: 'invalid_response' }
    if (Array.isArray(payload.errors) && payload.errors.length > 0) {
      return { ...metadata(), ok: false, code: 'graphql_error' }
    }
    if (payload.errors !== undefined && !Array.isArray(payload.errors)) {
      return { ...metadata(), ok: false, code: 'invalid_response' }
    }
    if (!isRecord(payload.data)) return { ...metadata(), ok: false, code: 'invalid_response' }
    return { ...metadata(), ok: true, data: payload.data }
  } catch {
    return { ...metadata(), ok: false, code: controller.signal.aborted ? 'timeout' : 'network_error' }
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchStratzMatchLaneOutcomes(
  matchId: string,
  { token, fetchImpl = fetch, includePlayers = false }: {
    token: string | undefined; fetchImpl?: typeof fetch; includePlayers?: boolean
  },
): Promise<StratzResult> {
  if (!isStratzMatchId(matchId)) return { upstreamStatus: null, latencyMs: 0, upstreamRequests: 0, ok: false, code: 'invalid_match_id' }
  const result = await fetchStratzData(
    laneOutcomesQuery(includePlayers), { matchId: Number(matchId) }, token, fetchImpl,
    includePlayers ? MAX_ANALYTICS_BYTES : MAX_OUTCOME_BYTES,
  )
  if (!result.ok) return result
  const { data: { match }, ...metadata } = result
  if (match === null) return { ...metadata, ok: false, code: 'match_not_found' }
  if (!isRecord(match) || (match.id !== matchId && match.id !== Number(matchId))) {
    return { ...metadata, ok: false, code: 'invalid_response' }
  }

  const parsedDateTime = match.parsedDateTime
  if (parsedDateTime != null && (!Number.isSafeInteger(parsedDateTime) || Number(parsedDateTime) < 0)) {
    return { ...metadata, ok: false, code: 'invalid_response' }
  }
  const parsed = Number(parsedDateTime) > 0
  const gameMode = typeof match.gameMode === 'string' && /^[A-Z][A-Z0-9_]{0,59}$/.test(match.gameMode)
    ? match.gameMode
    : null
  const duration = match.durationSeconds
  const radiantWin = match.didRadiantWin
  if (
    (duration != null && (typeof duration !== 'number' || !Number.isSafeInteger(duration) || duration < 0)) ||
    (radiantWin != null && typeof radiantWin !== 'boolean')
  ) return { ...metadata, ok: false, code: 'invalid_response' }
  const { timing, seconds } = stratzAssessment(gameMode)
  const lanes = stratzLanes.map((lane): StratzLaneOutcome => {
    const outcome = normalizeOutcome(match[laneFields[lane]], parsed)
    return {
      ...outcome,
      source: 'stratz',
      matchId,
      lane,
      assessedAtSeconds: outcome.state === 'unavailable' ? null : seconds,
    }
  })
  const players = includePlayers && parsed ? normalizePlayers(match.players, matchId) : []
  return {
    ...metadata, matchId, source: 'stratz', status: parsed ? 'parsed' : 'unparsed',
    gameMode, durationSeconds: duration ?? null, didRadiantWin: radiantWin ?? null, timing, lanes,
    ...(includePlayers && {
      playerLanes: players.flatMap(({ identity, physicalLane }) => physicalLane ? [{ ...identity, lane: physicalLane }] : []),
      playerAnalytics: players.map(({ identity, row }) => normalizeStratzAnalytics(identity, row, duration ?? null)),
    }),
  }
}

const itemTimingsQuery = `query ItemTimings($heroId: Short!) {
  heroStats {
    itemFullPurchase(heroId: $heroId, minTime: 0, maxTime: ${MAX_STRATZ_ITEM_MINUTE}, matchLimit: 0) {
      heroId week itemId instance time matchCount
    }
  }
}`

export async function fetchStratzItemTimings(
  heroId: number, { token, fetchImpl = fetch }: { token: string | undefined; fetchImpl?: typeof fetch },
): Promise<StratzFailure | { ok: true; data: StratzItemTimings | null }> {
  const result = await fetchStratzData(itemTimingsQuery, { heroId }, token, fetchImpl, 2 * 1024 * 1024)
  if (!result.ok) return result
  if (!isRecord(result.data.heroStats)) return { ok: false, code: 'invalid_response' }
  const rows = result.data.heroStats.itemFullPurchase
  if (rows === null || (Array.isArray(rows) && rows.length === 0)) return { ok: true, data: null }
  const data = aggregateStratzItemTimings(rows, heroId)
  return data ? { ok: true, data } : { ok: false, code: 'invalid_response' }
}
