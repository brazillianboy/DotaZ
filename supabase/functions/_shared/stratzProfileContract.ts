export interface StratzProfileMatch {
  matchId: string
  heroId: number
  rankTier: number | null
  partySize: number | null
}

export function parseRankTier(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) return null
  const medal = Math.floor(value / 10)
  const stars = value % 10
  return ((medal >= 1 && medal <= 7 && stars <= 5) || value === 80) ? value : null
}

export function parsePartySize(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5 ? value : null
}
