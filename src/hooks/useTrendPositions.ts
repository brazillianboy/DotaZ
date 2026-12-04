import { useEffect, useState } from 'react'
import { isPosition, type TrendPosition } from '../lib/playerTrends'
import { fetchOpenDotaRank } from '../lib/opendotaPlayer'
import { parsePartySize, parseRankTier, type StratzProfileMatch } from '../../supabase/functions/_shared/stratzProfileContract'
import { isStratzMatchId } from '../../supabase/functions/_shared/stratzLaneContract'

export interface StratzProfile {
  positions: TrendPosition[]
  rankTier: number | null
  matches: Map<string, StratzProfileMatch>
}
export type StratzRankState = 'loading' | 'ready' | 'unavailable'

type RankResult = StratzProfile & { rankState: StratzRankState }
const cache = new Map<number, { result: RankResult; expiresAt: number }>()
const empty: StratzProfile = { positions: [], rankTier: null, matches: new Map() }

export function parseTrendPositions(body: unknown, accountId: number): TrendPosition[] {
  const result = body as { accountId?: unknown; positions?: unknown } | null
  if (result?.accountId !== accountId || !Array.isArray(result.positions) || result.positions.length > 100) return []
  const records = result.positions.filter(row => row !== null && typeof row === 'object')
  return records.flatMap(({ matchId, heroId, position }) =>
    typeof matchId === 'string' && /^[1-9]\d*$/.test(matchId) && Number.isSafeInteger(heroId) && heroId > 0 &&
      isPosition(position) && records.filter(row => row.matchId === matchId).length === 1
      ? [{ matchId, heroId, position }] : [])
}

export function parseStratzProfile(body: unknown, accountId: number): StratzProfile | null {
  if (body === null || typeof body !== 'object' || !('accountId' in body) || body.accountId !== accountId) return null
  const data = body as { rankTier?: unknown; matches?: unknown }
  const matches = new Map<string, StratzProfileMatch>()
  if (Array.isArray(data.matches) && data.matches.length <= 20) {
    const entries = data.matches.filter(row => row !== null && typeof row === 'object')
    for (const { matchId, heroId, rankTier, partySize } of entries) {
      if (!isStratzMatchId(matchId) ||
        !Number.isSafeInteger(heroId) || heroId <= 0 ||
        entries.filter(row => row.matchId === matchId).length !== 1) continue
      matches.set(matchId, { matchId, heroId, rankTier: parseRankTier(rankTier), partySize: parsePartySize(partySize) })
    }
  }
  return { positions: parseTrendPositions(body, accountId), rankTier: parseRankTier(data.rankTier), matches }
}

export function useStratzProfile(accountId: number | null): RankResult {
  const [result, setResult] = useState<{ accountId: number; data: RankResult }>()
  const base = import.meta.env.VITE_SUPABASE_URL
  useEffect(() => {
    if (accountId === null) return
    const cached = cache.get(accountId)
    if (cached && cached.expiresAt > Date.now()) {
      setResult({ accountId, data: cached.result })
      return
    }
    const controller = new AbortController()
    // Let Strict Mode unmount its first effect before starting the request.
    void Promise.resolve().then(async () => {
      if (controller.signal.aborted) return
      let profile: StratzProfile | null = null
      if (base) {
        try {
          const url = new URL('/functions/v1/stratz-player-trends', base)
          url.searchParams.set('accountId', String(accountId))
          const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])
          const response = await fetch(url, { signal, credentials: 'omit', redirect: 'error' })
          if (response.ok) profile = parseStratzProfile(await response.json(), accountId)
        } catch {
          // A STRATZ failure must not block OpenDota's public medal.
        }
      }
      if (controller.signal.aborted) return
      if (profile?.rankTier === null) {
        setResult({ accountId, data: { ...profile, rankState: 'loading' } })
      }
      const backup = profile?.rankTier == null ? await fetchOpenDotaRank(accountId, controller.signal) : null
      if (controller.signal.aborted) return
      const rankTier = profile?.rankTier ?? (backup?.ok ? backup.value : null)
      const data: RankResult = {
        ...(profile ?? empty),
        rankTier,
        rankState: profile || backup?.ok ? 'ready' : 'unavailable',
      }
      if (data.rankState === 'ready') {
        cache.delete(accountId)
        cache.set(accountId, { result: data, expiresAt: Date.now() + 60_000 })
        if (cache.size > 64) cache.delete(cache.keys().next().value!)
      }
      setResult({ accountId, data })
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ accountId, data: { ...empty, rankState: 'unavailable' } })
    })
    return () => controller.abort()
  }, [accountId, base])
  if (accountId === null) return { ...empty, rankState: 'unavailable' }
  if (result?.accountId !== accountId) return { ...empty, rankState: 'loading' }
  return result.data
}
