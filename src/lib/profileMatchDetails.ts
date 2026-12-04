import type { StratzProfileMatch } from '../../supabase/functions/_shared/stratzProfileContract'
import type { RecentMatch } from './playerStats'

export function getProfileMatchDetails(match: RecentMatch, byMatchId?: ReadonlyMap<string, StratzProfileMatch>) {
  const candidate = byMatchId?.get(match.matchId)
  const stratz = candidate?.heroId === match.heroId ? candidate : null
  return {
    rankTier: stratz?.rankTier ?? match.lobbyRank ?? null,
    partySize: stratz?.partySize ?? match.partySize ?? null,
  }
}
