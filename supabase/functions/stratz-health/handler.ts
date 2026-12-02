import { fetchStratzMatchLaneOutcomes } from '../_shared/stratz.ts'

const PARSED_SAMPLE_MATCH_ID = '9113999998'
const AUTH_TIMEOUT_MS = 3_000
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i
const bearer = /^Bearer [\w-]+\.[\w-]+\.[\w-]+$/i

interface HealthOptions {
  token: string | undefined
  ownerUserId: string | undefined
  supabaseUrl: string | undefined
  publishableKey: string | undefined
  unparsedSampleMatchId?: string
  fetchImpl?: typeof fetch
}

function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

async function hasEmptyBody(request: Request): Promise<boolean> {
  if (!request.body) return true
  const reader = request.body.getReader()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    // Deno can emit a zero-byte chunk for a bodyless POST.
    const readUntilDataOrEnd = async () => {
      while (true) {
        const { done, value } = await reader.read()
        if (done) return true
        if (value.byteLength > 0) return false
      }
    }
    return await Promise.race([
      readUntilDataOrEnd().catch(() => false),
      new Promise<false>((resolve) => { timer = setTimeout(() => resolve(false), 1_000) }),
    ])
  } finally {
    clearTimeout(timer)
    void reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}

export function createStratzHealthHandler({
  token, ownerUserId, supabaseUrl, publishableKey, unparsedSampleMatchId, fetchImpl = fetch,
}: HealthOptions) {
  const ownerId = ownerUserId?.trim().toLowerCase()
  const projectUrl = supabaseUrl?.trim().replace(/\/+$/, '')

  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') {
      return Response.json({ code: 'method_not_allowed' }, {
        status: 405,
        headers: { Allow: 'POST', 'Cache-Control': 'no-store' },
      })
    }

    const authorization = request.headers.get('authorization')
    if (!authorization || !bearer.test(authorization)) return json({ code: 'unauthenticated' }, 401)
    if (!ownerId || !uuid.test(ownerId) || !projectUrl || !publishableKey?.trim()) {
      return json({ code: 'diagnostic_disabled' }, 503)
    }

    try {
      const session = await fetchImpl(`${projectUrl}/auth/v1/user`, {
        headers: { Authorization: authorization, apikey: publishableKey },
        redirect: 'error',
        signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
      })
      if (!session.ok) {
        await session.body?.cancel()
        return session.status === 401 || session.status === 403
          ? json({ code: 'unauthenticated' }, 401)
          : json({ code: 'auth_unavailable' }, 503)
      }
      const user: { id?: unknown } | null = await session.json()
      if (typeof user?.id !== 'string' || user.id.toLowerCase() !== ownerId) {
        return json({ code: 'forbidden' }, 403)
      }
    } catch {
      return json({ code: 'auth_unavailable' }, 503)
    }

    const params = new URL(request.url).searchParams
    const sample = params.get('sample') ?? 'parsed'
    if (
      params.size > 1 || (params.size === 1 && !params.has('sample')) ||
      (sample !== 'parsed' && sample !== 'unparsed') || !await hasEmptyBody(request)
    ) return json({ code: 'invalid_diagnostic_input' }, 400)

    const matchId = sample === 'parsed' ? PARSED_SAMPLE_MATCH_ID : unparsedSampleMatchId?.trim()
    if (!matchId) return json({ code: 'unparsed_sample_not_configured' }, 503)

    const result = await fetchStratzMatchLaneOutcomes(matchId, { token, fetchImpl })
    if (result.ok) return json({ ...result, provider: 'stratz', authorized: true, graphql: 'ok' }, 200)

    const status = result.code === 'missing_token' || result.code === 'rate_limited' || result.code === 'invalid_match_id'
      ? 503
      : result.code === 'timeout' ? 504 : 502
    return json({
      ...result,
      provider: 'stratz',
      authorized: result.code === 'authentication_failed' ? false : null,
    }, status)
  }
}
