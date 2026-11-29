/** OpenDota interval samples carry a per-player clock (seconds). Optional arrays
 * with missing indices cannot be aligned safely unless they match that clock. */
export const playerMetrics = ['gold_t', 'xp_t', 'lh_t', 'networth_t', 'hero_damage_t', 'hero_healing_t'] as const
export type PlayerMetric = typeof playerMetrics[number]
export type Samples = (number | null)[]
export type Point = { time: number; value: number }
type Row = Record<string, unknown>
const record = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value)
const integer = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value)
const validSlot = (s: unknown): s is number => integer(s) && ((s >= 0 && s <= 4) || (s >= 128 && s <= 132))
function samples(raw: unknown, signed = false): Samples {
  if (!Array.isArray(raw)) return []
  return raw.map(v => integer(v) && (signed || v >= 0) ? v : null)
}
export const objectiveTypes = ['building_kill', 'CHAT_MESSAGE_ROSHAN_KILL', 'CHAT_MESSAGE_AEGIS', 'CHAT_MESSAGE_COURIER_LOST', 'CHAT_MESSAGE_FIRSTBLOOD'] as const
export type EventKind = typeof objectiveTypes[number] | 'kill'
type Event = { time: number; type: EventKind; detail: string; slot?: number }
interface Participant {
  player_slot: number
  times: Samples
  kills_log: { time: number; key: string }[]
  gold_t: Samples
  xp_t: Samples
  lh_t: Samples
  networth_t: Samples
  hero_damage_t: Samples
  hero_healing_t: Samples
}
export interface TimelineData {
  players: Participant[]
  objectives: { time: number; type: typeof objectiveTypes[number]; key: string }[]
  radiant_gold_adv: Samples
  radiant_xp_adv: Samples
}
const textKey = (v: unknown) => typeof v === 'string' ? v.slice(0, 120) : ''
export function readTimeline(raw: Row): TimelineData {
  const players: Participant[] = []
  const seen = new Set<number>()
  for (const p of Array.isArray(raw.players) ? raw.players : []) {
    if (!record(p) || !validSlot(p.player_slot) || seen.has(p.player_slot)) continue
    seen.add(p.player_slot)
    const times = samples(p.times, true)
    const series = (key: PlayerMetric) => Array.isArray(p[key]) && p[key].length === times.length ? samples(p[key]) : []
    const kills_log = (Array.isArray(p.kills_log) ? p.kills_log : []).flatMap(e =>
      record(e) && integer(e.time) && textKey(e.key) ? [{ time: e.time, key: textKey(e.key) }] : [])
    players.push({
      player_slot: p.player_slot, times, kills_log, gold_t: series('gold_t'), xp_t: series('xp_t'),
      lh_t: series('lh_t'), networth_t: series('networth_t'), hero_damage_t: series('hero_damage_t'), hero_healing_t: series('hero_healing_t')
    })
  }
  const objectives = (Array.isArray(raw.objectives) ? raw.objectives : []).flatMap(e => {
    if (!record(e) || !integer(e.time)) return []
    const type = objectiveTypes.find(kind => kind === e.type)
    return type ? [{ time: e.time, type, key: type === 'building_kill' ? textKey(e.key) : '' }] : []
  })
  return { players, objectives, radiant_gold_adv: samples(raw.radiant_gold_adv, true), radiant_xp_adv: samples(raw.radiant_xp_adv, true) }
}
export function periodPoints(times: Samples, values: Samples, end: number): Point[] {
  const points: Point[] = []
  let last = -1
  for (let i = 0; i < times.length; i++) {
    const time = times[i], value = values[i]
    if (time === null || time <= last || time > end || value == null || time % 60 !== 0) continue
    points.push({ time, value })
    last = time
  }
  return points
}
// The parser orders the advantage arrays by the union of sampled interval times.
export function advantageTimes(data: TimelineData): number[] {
  return Array.from(new Set(data.players.flatMap(p => p.times.filter((t): t is number => t !== null && t >= 0 && t % 60 === 0)))).sort((a, b) => a - b)
}
export function teamAdvantagePoints(data: TimelineData, metric: 'gold' | 'xp', end: number): Point[] {
  const times = advantageTimes(data)
  const values = metric === 'gold' ? data.radiant_gold_adv : data.radiant_xp_adv
  return values.length === times.length ? periodPoints(times, values, end) : []
}

export function timelineEvents(data: TimelineData, end: number): Event[] {
  const events: Event[] = data.objectives.map(e => ({ time: e.time, type: e.type, detail: e.key }))
  for (const p of data.players) for (const kill of p.kills_log) {
    events.push({ time: kill.time, type: 'kill', detail: kill.key, slot: p.player_slot })
  }
  return events.filter(e => e.time >= 0 && e.time <= end).sort((a, b) => a.time - b.time)
}
