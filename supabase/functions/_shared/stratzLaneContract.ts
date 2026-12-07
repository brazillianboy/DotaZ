export const stratzLanes = ['top', 'middle', 'bottom'] as const
export type StratzLane = typeof stratzLanes[number]
export type LaneTeam = 'radiant' | 'dire'
export const STRATZ_LANE_CONTRACT_VERSION = 2

export interface StratzPlayerIdentity {
  slot: number
  team: LaneTeam
  heroId: number
  accountId: number | null
}

export interface StratzPlayerLane extends StratzPlayerIdentity {
  lane: StratzLane
}

export interface StratzEarlySample {
  minute: 10 | 15
  lastHits: number | null
  xp: number | null
  netWorth: number | null
}

export interface StratzPlayerAnalytics extends StratzPlayerIdentity {
  position: 1 | 2 | 3 | 4 | 5 | null
  samples: StratzEarlySample[]
  kills: number[] | null
  deaths: number[] | null
  purchases: { time: number; itemId: number }[] | null
}

export function matchSlotTeam(slot: unknown): LaneTeam | null {
  if (typeof slot !== 'number' || !Number.isInteger(slot)) return null
  if (slot >= 0 && slot <= 4) return 'radiant'
  if (slot >= 128 && slot <= 132) return 'dire'
  return null
}

export function laneAccountId(value: unknown): number | null {
  // 0 and UINT32_MAX are anonymous sentinels. SteamID64 is outside this range.
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value < 0xffffffff ? value : null
}

export function isLaneHeroId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

export const providerOutcomes = {
  TIE: { state: 'draw', winner: null },
  RADIANT_VICTORY: { state: 'win', winner: 'radiant' },
  RADIANT_STOMP: { state: 'stomp', winner: 'radiant' },
  DIRE_VICTORY: { state: 'win', winner: 'dire' },
  DIRE_STOMP: { state: 'stomp', winner: 'dire' },
} as const

type ProviderOutcome = keyof typeof providerOutcomes
type AvailableOutcome = {
  [Outcome in ProviderOutcome]: typeof providerOutcomes[Outcome] & { providerOutcome: Outcome }
}[ProviderOutcome]

export type OutcomeDetail = AvailableOutcome | {
  state: 'unavailable'
  winner: null
  providerOutcome: null
  reason: 'unparsed' | 'missing' | 'unexpected_enum'
}

export type StratzLaneOutcome = OutcomeDetail & {
  source: 'stratz'
  matchId: string
  lane: StratzLane
  assessedAtSeconds: 420 | 600 | null
}

export interface StratzLaneResult {
  contractVersion?: typeof STRATZ_LANE_CONTRACT_VERSION
  matchId: string
  source: 'stratz'
  status: 'parsed' | 'unparsed'
  gameMode: string | null
  durationSeconds: number | null
  didRadiantWin: boolean | null
  timing: 'standard' | 'turbo' | 'unsupported_mode'
  lanes: StratzLaneOutcome[]
  playerLanes?: StratzPlayerLane[]
  playerAnalytics?: StratzPlayerAnalytics[]
}

export function isStratzMatchId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,15}$/.test(value) && Number.isSafeInteger(Number(value))
}

export function isProviderOutcome(value: unknown): value is ProviderOutcome {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(providerOutcomes, value)
}

export function stratzAssessment(gameMode: string | null) {
  if (gameMode === 'TURBO') return { timing: 'turbo', seconds: 420 } as const
  if (gameMode === 'ALL_PICK_RANKED') return { timing: 'standard', seconds: 600 } as const
  return { timing: 'unsupported_mode', seconds: null } as const
}
