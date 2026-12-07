import { useEffect, useState } from 'react'
import { FunctionsHttpError, type Session } from '@supabase/supabase-js'
import { isStratzMatchId } from '../../supabase/functions/_shared/stratzLaneContract'
import { laneOutcomesNotFound, parseLaneOutcomes, sameLaneOutcomesMatch, type LaneOutcomesState } from '../lib/laneOutcomes'
import { getSupabase } from '../lib/supabase'
import type { NormalizedMatch } from '../types/match'

const cache = new Map<string, { state: LaneOutcomesState; expiresAt: number }>()
const pending = new Map<string, Promise<LaneOutcomesState>>()

function load(key: string, matchId: string, token: string): Promise<LaneOutcomesState> {
  const cached = cache.get(key)
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.state)
  const inFlight = pending.get(key)
  if (inFlight) return inFlight

  let ttl = 15_000
  const operation = (async (): Promise<LaneOutcomesState> => {
    const supabase = getSupabase()
    if (!supabase) return { status: 'error' }
    const { data, error } = await supabase.functions.invoke<unknown>('stratz-lane-outcomes', {
      body: { matchId },
      headers: { Authorization: `Bearer ${token}` },
      timeout: 10_000,
    })
    if (error) {
      if (error instanceof FunctionsHttpError) {
        const { status, headers } = error.context
        if (status === 404) {
          const outcome = await laneOutcomesNotFound(error.context)
          if (outcome === 'unavailable') ttl = 30_000
          return { status: outcome }
        }
        if (status === 401 || status === 403) ttl = 0
        if (status === 429) {
          const seconds = Number(headers.get('retry-after'))
          ttl = seconds > 0 && Number.isSafeInteger(seconds) ? Math.min(seconds, 300) * 1000 : 60_000
        }
      }
      return { status: 'error' }
    }
    const parsed = parseLaneOutcomes(data, matchId)
    if (!parsed) return { status: 'error' }
    const complete = parsed.playerLanes?.length === 10 && parsed.lanes.every(lane => lane.state !== 'unavailable')
    ttl = complete ? 5 * 60_000 : 30_000
    return { status: 'ready', data: parsed }
  })().catch((): LaneOutcomesState => ({ status: 'error' })).then(state => {
    if (ttl > 0) {
      cache.delete(key)
      cache.set(key, { state, expiresAt: Date.now() + ttl })
      if (cache.size > 64) cache.delete(cache.keys().next().value!)
    }
    return state
  }).finally(() => pending.delete(key))
  pending.set(key, operation)
  return operation
}

export function useLaneOutcomes(match: NormalizedMatch | null, routeMatchId: string | undefined, session: Session | null): LaneOutcomesState {
  const user = session?.user
  const matchId = match?.match_id
  const accessToken = session?.access_token
  const key = user && !user.is_anonymous && accessToken && isStratzMatchId(matchId) && matchId === routeMatchId?.trim()
    ? `lanes-v2:${user.id}:${matchId}` : null
  const [result, setResult] = useState<{ key: string; state: LaneOutcomesState } | null>(null)

  useEffect(() => {
    if (!key || !matchId || !accessToken) return
    let active = true
    void load(key, matchId, accessToken).then(state => {
      if (active) setResult({ key, state })
    })
    return () => { active = false }
  }, [accessToken, key, matchId])

  if (!user || user.is_anonymous) return { status: 'guest' }
  if (!key || !match || !matchId) return { status: 'unavailable' }
  if (result?.key !== key) return { status: 'loading' }
  if (result.state.status === 'ready' && !sameLaneOutcomesMatch(result.state.data, match, matchId)) return { status: 'unavailable' }
  return result.state
}
