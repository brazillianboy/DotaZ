export const MAX_STRATZ_ITEM_MINUTE = 75
export const MAX_STRATZ_ITEM_ID = 32767
const WEEK_SECONDS = 604800

export interface StratzItemTimings {
  source: 'stratz'
  heroId: number
  weekStart: number
  items: { itemId: number; averageSeconds: number; sampleSize: number }[]
}

function isInteger(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

export function isStratzItemHero(value: unknown): value is number {
  return isInteger(value, 1, 32767)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** STRATZ returns minute buckets and zero-based purchase instances. */
export function aggregateStratzItemTimings(raw: unknown, heroId: number): StratzItemTimings | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20000) return null
  const week = raw[0]?.week
  if (!isInteger(week, 2000, 6000)) return null
  const totals = new Map<number, { minutes: number; count: number; buckets: Set<number> }>()
  for (const row of raw) {
    if (!isRecord(row)) return null
    const { itemId, time, matchCount, instance } = row
    if (
      row.heroId !== heroId || row.week !== week || !isInteger(itemId, 1, MAX_STRATZ_ITEM_ID) ||
      !isInteger(time, 0, MAX_STRATZ_ITEM_MINUTE) || !isInteger(instance, 0) || !isInteger(matchCount, 1)
    ) return null
    if (instance !== 0) continue
    const item = totals.get(itemId) ?? { minutes: 0, count: 0, buckets: new Set<number>() }
    if (item.buckets.has(time)) return null
    item.minutes += time * matchCount
    item.count += matchCount
    if (!Number.isSafeInteger(item.minutes) || !Number.isSafeInteger(item.count)) return null
    item.buckets.add(time)
    totals.set(itemId, item)
  }
  if (totals.size === 0) return null
  return {
    source: 'stratz', heroId, weekStart: week * WEEK_SECONDS,
    items: Array.from(totals, ([itemId, { minutes, count }]) => ({
      itemId, averageSeconds: Math.round(minutes / count) * 60, sampleSize: count,
    })),
  }
}

export function parseStratzItemTimings(raw: unknown, heroId: number): StratzItemTimings | null {
  if (
    !isRecord(raw) || raw.source !== 'stratz' || raw.heroId !== heroId ||
    !isInteger(raw.weekStart, 2000 * WEEK_SECONDS, 6000 * WEEK_SECONDS) || raw.weekStart % WEEK_SECONDS !== 0 ||
    !Array.isArray(raw.items) || raw.items.length > 1000
  ) return null
  const items: StratzItemTimings['items'] = []
  const seen = new Set<number>()
  for (const item of raw.items) {
    if (!isRecord(item)) return null
    const { itemId, averageSeconds, sampleSize } = item
    if (
      !isInteger(itemId, 1, MAX_STRATZ_ITEM_ID) || seen.has(itemId) ||
      !isInteger(averageSeconds, 0, MAX_STRATZ_ITEM_MINUTE * 60) || averageSeconds % 60 !== 0 ||
      !isInteger(sampleSize, 1)
    ) return null
    seen.add(itemId)
    items.push({ itemId, averageSeconds, sampleSize })
  }
  return { source: 'stratz', heroId, weekStart: raw.weekStart, items }
}
