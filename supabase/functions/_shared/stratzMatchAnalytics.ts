import { isLaneHeroId, laneAccountId, matchSlotTeam,
  type StratzPlayerAnalytics, type StratzPlayerIdentity } from './stratzLaneContract.ts'

export const earlyMinutes = [10, 15] as const
const positions = ['POSITION_1', 'POSITION_2', 'POSITION_3', 'POSITION_4', 'POSITION_5']

export function stratzRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isInteger(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

function minuteSum(input: unknown, minute: number): number | null {
  if (!Array.isArray(input) || input.length < minute) return null
  const values = input.slice(0, minute)
  if (!values.every(value => isInteger(value, 0))) return null
  const sum = values.reduce((total, value) => total + value, 0)
  return isInteger(sum, 0) ? sum : null
}

function ordered<T>(items: unknown, read: (item: unknown) => T | null, time: (item: T) => number): T[] | null {
  if (!Array.isArray(items) || items.length > 1000) return null
  const result = items.map(read)
  if (result.some(item => item === null)) return null
  return (result as T[]).sort((a, b) => time(a) - time(b))
}

export function normalizeStratzAnalytics(
  identity: StratzPlayerIdentity, raw: Record<string, unknown>, duration: number | null,
): StratzPlayerAnalytics {
  const stats = stratzRecord(raw.stats) ? raw.stats : {}
  const position = positions.indexOf(String(raw.position)) + 1
  const eventTime = (event: unknown) => stratzRecord(event) && isInteger(event.time, 0, duration ?? undefined)
    ? event.time : null
  const events = (value: unknown) => ordered(value, eventTime, time => time)?.filter(time => time <= 900) ?? null
  return {
    ...identity,
    position: isPosition(position) ? position : null,
    samples: earlyMinutes.map(minute => {
      const covered = duration !== null && duration >= minute * 60
      const worth = covered && Array.isArray(stats.networthPerMinute) ? stats.networthPerMinute[minute] : null
      return {
        minute,
        lastHits: covered ? minuteSum(stats.lastHitsPerMinute, minute) : null,
        xp: covered ? minuteSum(stats.experiencePerMinute, minute) : null,
        netWorth: isInteger(worth, 0) ? worth : null,
      }
    }),
    kills: events(stats.killEvents),
    deaths: events(stats.deathEvents),
    purchases: ordered(stats.itemPurchases, event =>
      stratzRecord(event) && isInteger(event.time, -600, duration ?? undefined) && isInteger(event.itemId, 1)
        ? { time: event.time, itemId: event.itemId } : null,
    event => event.time),
  }
}

function isPosition(value: unknown): value is NonNullable<StratzPlayerAnalytics['position']> {
  return isInteger(value, 1, 5)
}

export function validateStratzAnalytics(value: unknown, duration: number | null): StratzPlayerAnalytics[] | null {
  if (!Array.isArray(value) || value.length > 10) return null
  const rows = value.filter(stratzRecord)
  return rows.flatMap(row => {
    const { slot, team, heroId, accountId } = row
    if (typeof slot !== 'number' || (team !== 'radiant' && team !== 'dire') || team !== matchSlotTeam(slot) ||
      !isLaneHeroId(heroId) || (accountId !== null && laneAccountId(accountId) === null) ||
      rows.filter(other => other.slot === slot).length !== 1) return []
    const samples = earlyMinutes.map(minute => {
      const candidates = Array.isArray(row.samples) ? row.samples.filter(item => stratzRecord(item) && item.minute === minute) : []
      const sample = candidates.length === 1 ? candidates[0] : null
      const metric = (key: 'lastHits' | 'xp' | 'netWorth') =>
        duration !== null && duration >= minute * 60 && stratzRecord(sample) && isInteger(sample[key], 0) ? sample[key] : null
      return { minute, lastHits: metric('lastHits'), xp: metric('xp'), netWorth: metric('netWorth') }
    })
    const events = (items: unknown) => ordered(items, time => isInteger(time, 0, Math.min(900, duration ?? 900)) ? time : null, time => time)
    return [{
      slot, team, heroId, accountId: laneAccountId(accountId),
      position: isPosition(row.position) ? row.position : null,
      samples, kills: events(row.kills), deaths: events(row.deaths),
      purchases: ordered(row.purchases, event =>
        stratzRecord(event) && isInteger(event.time, -600, duration ?? undefined) && isInteger(event.itemId, 1)
          ? { time: event.time, itemId: event.itemId } : null, event => event.time),
    }]
  })
}
