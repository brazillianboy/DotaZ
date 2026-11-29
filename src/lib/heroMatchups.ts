import { computeWinRate } from './heroStats'
import { isKnownHero } from './heroes'

/**
 * Матчапы героя (Task 19) по турнирным матчам OpenDota. Explorer даёт
 * накопленные счётчики за несколько периодов; годовой API — резервный источник.
 *
 * ## Проверено на живом API (08.11.2026)
 *
 * - ответ — массив `{ hero_id, games_played, wins }` (для героя 12 — 125 записей);
 * - `hero_id` в строке — **герой-соперник**, запрошенный герой является точкой отсчёта;
 * - `wins` — победы **запрошенного** героя. Проверено антисимметрией: для пары 12↔11
 *   `games_played` = 80 и 80, `wins` = 37 и 43, сумма = 80 = числу игр. Если бы `wins`
 *   были победами соперника, значения совпадали бы, а не дополняли друг друга;
 * - OpenDota отбирает матчи за последние 365 дней. Ответ не содержит фильтрации
 *   по патчу, бракету или игровому режиму.
 */

export const HERO_MATCHUPS_ENDPOINT = (heroId: number): string =>
  `https://api.opendota.com/api/heroes/${heroId}/matchups`

const HERO_MATCHUP_WINDOWS = [90, 180, 365] as const
type MatchupWindow = (typeof HERO_MATCHUP_WINDOWS)[number]

export interface HeroMatchupSample {
  days: MatchupWindow
  rows: MatchupRow[]
}

/** Минимум матчей на пару соперников для участия в рейтинге. */
export const HERO_MATCHUPS_MIN_GAMES = 50

/** Максимум соперников в каждой группе. */
export const HERO_MATCHUPS_LIMIT = 5

export const HERO_MATCHUPS_TIMEOUT_MS = 15000
const HERO_MATCHUPS_CACHE_MS = 15 * 60 * 1000

/** Подтверждённая пара «соперник ↔ запрошенный герой». */
export interface MatchupRow {
  opponentId: number
  games: number
  wins: number
  /** Винрейт запрошенного героя против соперника, %. */
  winRate: number
}

export interface RankedMatchups {
  strongest: MatchupRow[]
  weakest: MatchupRow[]
  /** Сколько пар прошло порог до исключения пересечений. */
  qualifiedCount: number
  /** Меньше 10 подходящих соперников: обе группы по 5 невозможны без пересечений. */
  limitedCoverage: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Строгий разбор строки: неизвестный соперник, нулевые игры, победы больше игр
 * или нечисловые значения → `null`.
 */
export function parseMatchupRow(
  raw: unknown,
  knownHero: (heroId: number) => boolean = isKnownHero,
): MatchupRow | null {
  if (!isRecord(raw)) {
    return null
  }
  const opponentId = raw.hero_id
  const games = raw.games_played
  const wins = raw.wins
  if (typeof opponentId !== 'number' || !Number.isInteger(opponentId) || opponentId <= 0) {
    return null
  }
  if (!knownHero(opponentId)) {
    return null
  }
  if (typeof games !== 'number' || !Number.isInteger(games) || games <= 0) {
    return null
  }
  if (typeof wins !== 'number' || !Number.isInteger(wins) || wins < 0 || wins > games) {
    return null
  }
  const winRate = computeWinRate(wins, games)
  if (winRate === null) {
    return null
  }
  return { opponentId, games, wins, winRate }
}

/** Разбор всего ответа: невалидные строки пропускаются, дубли схлопываются. */
export function parseMatchupRows(
  raw: unknown,
  knownHero: (heroId: number) => boolean = isKnownHero,
): MatchupRow[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const byOpponent = new Map<number, MatchupRow>()
  for (const row of raw) {
    const parsed = parseMatchupRow(row, knownHero)
    if (parsed === null) {
      continue
    }
    const existing = byOpponent.get(parsed.opponentId)
    // Дубль соперника: оставляем строку с большей выборкой, при равенстве — первую.
    if (existing === undefined || parsed.games > existing.games) {
      byOpponent.set(parsed.opponentId, parsed)
    }
  }
  return [...byOpponent.values()]
}

export interface RankMatchupsOptions {
  minGames?: number
  limit?: number
}

/** Ранжирование на две непересекающиеся группы; данных не хватает — пустые группы. */
export function rankMatchups(
  rows: readonly MatchupRow[],
  options: RankMatchupsOptions = {},
): RankedMatchups {
  const minGames = options.minGames ?? HERO_MATCHUPS_MIN_GAMES
  const limit = options.limit ?? HERO_MATCHUPS_LIMIT

  const qualified = rows.filter((row) => row.games >= minGames)
  const strongestLimit = Math.min(limit, Math.ceil(qualified.length / 2))
  const strongest = [...qualified]
    .sort((a, b) => b.winRate - a.winRate || b.games - a.games || a.opponentId - b.opponentId)
    .slice(0, strongestLimit)
  const takenIds = new Set(strongest.map((row) => row.opponentId))
  const weakest = [...qualified]
    .filter((row) => !takenIds.has(row.opponentId))
    .sort((a, b) => a.winRate - b.winRate || b.games - a.games || a.opponentId - b.opponentId)
    .slice(0, limit)

  return {
    strongest,
    weakest,
    qualifiedCount: qualified.length,
    limitedCoverage: qualified.length < limit * 2,
  }
}

export type MatchupFetcher = (url: string, signal?: AbortSignal) => Promise<unknown>

async function defaultFetcher(url: string, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), HERO_MATCHUPS_TIMEOUT_MS)
  const onAbort = (): void => controller.abort()
  signal?.addEventListener('abort', onAbort)
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    if (!response.ok) {
      return null
    }
    return (await response.json()) as unknown
  } catch {
    return null
  } finally {
    clearTimeout(timeoutId)
    signal?.removeEventListener('abort', onAbort)
  }
}

/** Один запрос для всех окон, с одинаковой выборкой и моментом отсчёта. */
function matchupExplorerUrl(heroId: number): string {
  const counters = HERO_MATCHUP_WINDOWS.flatMap((days) => {
    const inWindow = `m.start_time >= extract(epoch from now() - interval '${days} days')`
    return [
      `count(DISTINCT m.match_id) FILTER (WHERE ${inWindow})::int AS games_${days}`,
      `count(DISTINCT m.match_id) FILTER (WHERE ${inWindow} AND (p.player_slot < 128) = m.radiant_win)::int AS wins_${days}`,
    ]
  })
  const sql = `SELECT opponents.hero_id, ${counters.join(', ')}
    FROM matches m JOIN player_matches p USING (match_id)
    JOIN player_matches opponents ON opponents.match_id = m.match_id
      AND (p.player_slot < 128) <> (opponents.player_slot < 128)
    WHERE p.hero_id = ${heroId} AND opponents.hero_id <> ${heroId}
      AND m.radiant_win IS NOT NULL
      AND m.start_time BETWEEN extract(epoch from now() - interval '365 days') AND extract(epoch from now())
    GROUP BY opponents.hero_id`
  return `https://api.opendota.com/api/explorer?sql=${encodeURIComponent(sql)}`
}

function selectMatchupSample(payload: unknown): HeroMatchupSample | null {
  if (!isRecord(payload) || !Array.isArray(payload.rows)) {
    return null
  }
  const resultRows: unknown[] = payload.rows
  const records = resultRows.filter(isRecord)
  const samples: HeroMatchupSample[] = HERO_MATCHUP_WINDOWS.map((days) => ({
    days,
    rows: parseMatchupRows(records.map((row) => ({
      hero_id: row.hero_id,
      games_played: row[`games_${days}`],
      wins: row[`wins_${days}`],
    }))),
  }))
  const yearly = samples[2]
  if (resultRows.length > 0 && yearly.rows.length === 0) {
    return null
  }
  // Достаточно двух пар, чтобы показать обе группы и сохранить более свежий период.
  return samples.find(({ rows }) =>
    rows.filter(({ games }) => games >= HERO_MATCHUPS_MIN_GAMES).length >= 2,
  ) ?? yearly
}

const cache = new Map<number, { sample: HeroMatchupSample; expiresAt: number }>()

/**
 * Загрузка матчапов только для одного героя. Успешный ответ кешируется в памяти,
 * отмена (`signal`) прекращает запрос и ничего не кеширует, сбой возвращает `null`.
 */
export async function loadHeroMatchups(
  heroId: number,
  options: { fetcher?: MatchupFetcher; signal?: AbortSignal } = {},
): Promise<HeroMatchupSample | null> {
  if (!Number.isSafeInteger(heroId) || !isKnownHero(heroId) || options.signal?.aborted) {
    return null
  }
  const cached = cache.get(heroId)
  if (cached && cached.expiresAt > Date.now()) {
    return cached.sample
  }
  const fetcher = options.fetcher ?? defaultFetcher
  const recent = await fetcher(matchupExplorerUrl(heroId), options.signal)
  if (options.signal?.aborted) {
    return null
  }
  const sample = selectMatchupSample(recent)
  if (sample !== null) {
    cache.set(heroId, { sample, expiresAt: Date.now() + HERO_MATCHUPS_CACHE_MS })
    return sample
  }
  const yearly = await fetcher(HERO_MATCHUPS_ENDPOINT(heroId), options.signal)
  if (!Array.isArray(yearly) || options.signal?.aborted) {
    return null
  }
  const rows = parseMatchupRows(yearly).filter((row) => row.opponentId !== heroId)
  return yearly.length === 0 || rows.length > 0 ? { days: 365, rows } : null
}

/** Сброс кеша матчапов (тесты). */
export function resetHeroMatchupsCache(): void {
  cache.clear()
}
