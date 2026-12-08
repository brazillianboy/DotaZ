import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { isStratzItemHero, parseStratzItemTimings, type StratzItemTimings } from '../../supabase/functions/_shared/stratzItemTimings'
import { getSupabase } from '../lib/supabase'

type State = { status: 'idle' | 'loading' | 'unavailable' } | { status: 'ready'; data: StratzItemTimings }
const pending = new Map<string, Promise<State>>()
const cache = new Map<string, { expiresAt: number; state: State }>()

function load(key: string, heroId: number, accessToken: string): Promise<State> {
  const cached = cache.get(key)
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.state)
  const inFlight = pending.get(key)
  if (inFlight) return inFlight

  const operation = (async (): Promise<State> => {
    const supabase = getSupabase()
    if (!supabase) return { status: 'unavailable' }
    const { data, error } = await supabase.functions.invoke<unknown>('stratz-lane-outcomes', {
      body: { heroId },
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 10_000,
    })
    const parsed = error ? null : parseStratzItemTimings(data, heroId)
    return parsed && parsed.items.length ? { status: 'ready', data: parsed } : { status: 'unavailable' }
  })().catch((): State => ({ status: 'unavailable' })).then(state => {
    cache.delete(key)
    cache.set(key, { state, expiresAt: Date.now() + (state.status === 'ready' ? 600_000 : 15_000) })
    if (cache.size > 64) cache.delete(cache.keys().next().value!)
    return state
  }).finally(() => pending.delete(key))
  pending.set(key, operation)
  return operation
}

export function useStratzItemTimings(heroId: number | null, session: Session | null, enabled: boolean): State {
  const token = session?.access_token
  const user = session?.user
  const key = enabled && user && !user.is_anonymous && token && isStratzItemHero(heroId)
    ? `${user.id}:${heroId}` : null
  const [result, setResult] = useState<{ key: string; state: State } | null>(null)

  useEffect(() => {
    if (!key || !token || heroId === null) return
    let active = true
    void load(key, heroId, token).then(state => {
      if (active) setResult({ key, state })
    })
    return () => { active = false }
  }, [heroId, key, token])

  if (!key) return { status: 'idle' }
  return result?.key === key ? result.state : { status: 'loading' }
}
