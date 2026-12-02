const STRATZ_URL = 'https://api.stratz.com/graphql'
const TIMEOUT_MS = 5_000
const MAX_RESPONSE_BYTES = 16_384

const LANE_OUTCOMES_QUERY = `query LaneOutcomes($matchId: Long!) {
  match(id: $matchId) {
    id
    gameMode
    parsedDateTime
    topLaneOutcome
    midLaneOutcome
    bottomLaneOutcome
  }
}`

const laneFields = {
  top: 'topLaneOutcome',
  middle: 'midLaneOutcome',
  bottom: 'bottomLaneOutcome',
} as const

const providerOutcomes = {
  TIE: { state: 'draw', winner: null },
  RADIANT_VICTORY: { state: 'win', winner: 'radiant' },
  RADIANT_STOMP: { state: 'stomp', winner: 'radiant' },
  DIRE_VICTORY: { state: 'win', winner: 'dire' },
  DIRE_STOMP: { state: 'stomp', winner: 'dire' },
} as const

type ProviderOutcome = keyof typeof providerOutcomes
type OutcomeDetail =
  | ((typeof providerOutcomes)[ProviderOutcome] & { providerOutcome: ProviderOutcome })
  | { state: 'unavailable'; winner: null; providerOutcome: null; reason: 'unparsed' | 'missing' | 'unexpected_enum' }

export type StratzLaneOutcome = OutcomeDetail & {
  source: 'stratz'
  matchId: string
  lane: keyof typeof laneFields
  assessedAtSeconds: 420 | 600 | null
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
  | { ok: false; code: FailureCode; retryAfterSeconds?: number; cloudflareRayId?: string }
  | {
    ok: true
    matchId: string
    source: 'stratz'
    status: 'parsed' | 'unparsed'
    gameMode: string | null
    timing: 'standard' | 'turbo' | 'unsupported_mode'
    lanes: StratzLaneOutcome[]
  }
)

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isMatchId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,15}$/.test(value) && Number.isSafeInteger(Number(value))
}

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

async function readJson(response: Response, controller: AbortController): Promise<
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
      if (bytes > MAX_RESPONSE_BYTES) {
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
  if (parsed && typeof raw === 'string' && Object.hasOwn(providerOutcomes, raw)) {
    const providerOutcome = raw as ProviderOutcome
    return { ...providerOutcomes[providerOutcome], providerOutcome }
  }
  return {
    state: 'unavailable',
    winner: null,
    providerOutcome: null,
    reason: !parsed ? 'unparsed' : raw == null ? 'missing' : 'unexpected_enum',
  }
}

export async function fetchStratzMatchLaneOutcomes(
  matchId: string,
  { token, fetchImpl = fetch }: { token: string | undefined; fetchImpl?: typeof fetch },
): Promise<StratzResult> {
  const local = { upstreamStatus: null, latencyMs: 0, upstreamRequests: 0 } as const
  if (!isMatchId(matchId)) return { ...local, ok: false, code: 'invalid_match_id' }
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
      body: JSON.stringify({ query: LANE_OUTCOMES_QUERY, variables: { matchId: Number(matchId) } }),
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
    const json = await readJson(response, controller)
    if (!json.ok) return { ...metadata(), ok: false, code: json.code }
    const payload = json.value
    if (!isRecord(payload)) return { ...metadata(), ok: false, code: 'invalid_response' }
    if (Array.isArray(payload.errors) && payload.errors.length > 0) {
      return { ...metadata(), ok: false, code: 'graphql_error' }
    }
    if (payload.errors !== undefined && !Array.isArray(payload.errors)) {
      return { ...metadata(), ok: false, code: 'invalid_response' }
    }
    const match = isRecord(payload.data) ? payload.data.match : undefined
    if (match === null) return { ...metadata(), ok: false, code: 'match_not_found' }
    if (!isRecord(match) || (match.id !== matchId && match.id !== Number(matchId))) {
      return { ...metadata(), ok: false, code: 'invalid_response' }
    }

    const parsedDateTime = match.parsedDateTime
    if (parsedDateTime != null && (!Number.isSafeInteger(parsedDateTime) || Number(parsedDateTime) < 0)) {
      return { ...metadata(), ok: false, code: 'invalid_response' }
    }
    const parsed = Number(parsedDateTime) > 0
    const gameMode = typeof match.gameMode === 'string' && /^[A-Z][A-Z0-9_]{0,59}$/.test(match.gameMode)
      ? match.gameMode
      : null
    const timing = gameMode === 'TURBO'
      ? 'turbo'
      : gameMode === 'ALL_PICK_RANKED' ? 'standard' : 'unsupported_mode'
    const assessment = timing === 'turbo' ? 420 : timing === 'standard' ? 600 : null
    const lanes = (Object.keys(laneFields) as (keyof typeof laneFields)[]).map((lane): StratzLaneOutcome => {
      const outcome = normalizeOutcome(match[laneFields[lane]], parsed)
      return {
        ...outcome,
        source: 'stratz',
        matchId,
        lane,
        assessedAtSeconds: outcome.state === 'unavailable' ? null : assessment,
      }
    })
    return { ...metadata(), ok: true, matchId, source: 'stratz', status: parsed ? 'parsed' : 'unparsed', gameMode, timing, lanes }
  } catch {
    return { ...metadata(), ok: false, code: controller.signal.aborted ? 'timeout' : 'network_error' }
  } finally {
    clearTimeout(timer)
  }
}
