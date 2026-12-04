import { isLaneRole, type LaneRole } from './benchmarks'
import { OPENDOTA_REQUEST_TIMEOUT_MS, type OpenDotaError } from './opendota'
import {
  computeWinRate,
  MATCHES_MAX_RECORDS,
  matchOutcome,
  RECENT_MATCHES_SAMPLE_LIMIT,
  type PlayerHeroStat,
  type PlayerRecord,
  type RecentMatch,
} from './playerStats'
import { DOTA_ACCOUNT_ID_MAX } from './steam/steamId'
import type { TrendMatch } from './playerTrends'
import { parsePartySize, parseRankTier } from '../../supabase/functions/_shared/stratzProfileContract'

/**
 * Публичные данные игрока OpenDota для личного профиля (Task 20B).
 *
 * Это **не второй API-клиент**: HTTP-запрос выполняет один небольшой хелпер на
 * нативном `fetch`, а таксономия ошибок (`OpenDotaError`) и таймаут взяты из
 * Task 5 (`src/lib/opendota.ts`). Отличие только в формулировках: здесь речь об
 * игроке, а не о матче.
 *
 * Используются четыре документированных ресурса:
 *  - `GET /players/{account_id}/wl` — итог побед/поражений;
 *  - `GET /players/{account_id}/recentMatches` — до 20 последних матчей;
 *  - `GET /players/{account_id}/heroes` — агрегат по героям;
 *  - `GET /players/{account_id}/counts` — агрегаты по линиям и режимам.
 *
 * Ответы проверяются защитно: неизвестные и повреждённые значения не превращаются
 * в нули, а отбрасываются. Ключи API (`win`, `lose`, `lane_role`) не переводятся.
 */

/** Базовый адрес OpenDota API. */
export const OPENDOTA_API_BASE = 'https://api.opendota.com/api'

/** Результат одной секции: успех либо локализуемая ошибка. */
export type SectionResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: OpenDotaError }

/** Последние матчи: сколько записей оказались непригодными. */
export interface RecentMatchesSection {
  matches: RecentMatch[]
  /** Количество пропущенных записей (неполные или некорректные поля). */
  skipped: number
}

/** Агрегат `counts` → `lane_role` в виде карты «роль → игры/победы». */
export type LaneCounts = Map<number, { games: number; wins: number }>

export interface PlayerMatchCounts {
  lanes: LaneCounts | null
  modes: { mode: number; games: number }[] | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nonNegativeInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
}

function positiveInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null
}

/**
 * `GET /players/{id}/wl` → подтверждённый итог.
 * `{win: 0, lose: 0}` — валидный ответ «подтверждённых матчей нет», а не ошибка.
 */
export function parsePlayerRecord(json: unknown): PlayerRecord | null {
  if (!isRecord(json)) {
    return null
  }
  const wins = nonNegativeInteger(json.win)
  const losses = nonNegativeInteger(json.lose)
  if (wins === null || losses === null) {
    return null
  }
  return {
    wins,
    losses,
    total: wins + losses,
    winRatePercent: computeWinRate(wins, losses),
  }
}

function laneRoleOrNull(value: unknown): LaneRole | null {
  return isLaneRole(value) ? value : null
}

/**
 * `GET /players/{id}/recentMatches` → список матчей.
 *
 * Записи без `match_id` или `start_time` пропускаются: такой матч нельзя ни
 * показать, ни отнести к периоду. Остальные поля необязательны и остаются `null`.
 * Порядок — по времени начала по убыванию, независимо от порядка ответа.
 */
export function parseRecentMatches(json: unknown): RecentMatchesSection | null {
  if (!Array.isArray(json)) {
    return null
  }
  const matches: RecentMatch[] = []
  let skipped = 0
  for (const raw of json) {
    if (!isRecord(raw)) {
      skipped += 1
      continue
    }
    const matchId = positiveInteger(raw.match_id)
    const heroId = positiveInteger(raw.hero_id)
    const startTime = positiveInteger(raw.start_time)
    if (matchId === null || heroId === null || startTime === null || startTime > 8.64e12) {
      skipped += 1
      continue
    }
    const duration = nonNegativeInteger(raw.duration)
    matches.push({
      matchId: String(matchId),
      heroId,
      outcome: matchOutcome(raw.radiant_win, raw.player_slot),
      kills: nonNegativeInteger(raw.kills),
      deaths: nonNegativeInteger(raw.deaths),
      assists: nonNegativeInteger(raw.assists),
      durationSeconds: duration,
      startTime: new Date(startTime * 1000).toISOString(),
      laneRole: laneRoleOrNull(raw.lane_role),
      lobbyRank: parseRankTier(raw.average_rank),
      partySize: parsePartySize(raw.party_size),
    })
  }
  matches.sort((a, b) => {
    const left = a.startTime === null ? 0 : Date.parse(a.startTime)
    const right = b.startTime === null ? 0 : Date.parse(b.startTime)
    return right - left
  })
  return { matches, skipped }
}

/**
 * `GET /players/{id}/heroes` → агрегат по героям за всё время.
 *
 * Принимаются только записи с `games > 0` и согласованными `win ≤ games`:
 * «герой с 0 матчей» не даёт статистики и в профиль не попадает.
 */
export function parseHeroStats(json: unknown): PlayerHeroStat[] | null {
  if (!Array.isArray(json)) {
    return null
  }
  const stats: PlayerHeroStat[] = []
  for (const raw of json) {
    if (!isRecord(raw)) {
      continue
    }
    const heroId = positiveInteger(raw.hero_id)
    const games = nonNegativeInteger(raw.games)
    const wins = nonNegativeInteger(raw.win)
    if (heroId === null || games === null || wins === null) {
      continue
    }
    if (games <= 0 || wins > games) {
      continue
    }
    stats.push({
      heroId,
      games,
      wins,
      winRatePercent: computeWinRate(wins, games - wins),
    })
  }
  return stats
}

/**
 * `GET /players/{id}/counts` → бакеты `lane_role`.
 *
 * Ответ — объект с несколькими независимыми разрезами (`game_mode`, `region`,
 * `lane_role` и др.). Читается только `lane_role`; ключи проверяются как целые
 * неотрицательные числа, значения — как `{games, win}` с `win ≤ games`.
 */
export function parseLaneCounts(json: unknown): LaneCounts | null {
  if (!isRecord(json)) {
    return null
  }
  const laneRole = json.lane_role
  if (!isRecord(laneRole)) {
    return null
  }
  const counts: LaneCounts = new Map()
  for (const [key, value] of Object.entries(laneRole)) {
    const role = Number(key)
    if (!Number.isInteger(role) || role < 0) {
      continue
    }
    if (!isRecord(value)) {
      continue
    }
    const games = nonNegativeInteger(value.games)
    const wins = nonNegativeInteger(value.win)
    if (games === null || wins === null || wins > games) {
      continue
    }
    counts.set(role, { games, wins })
  }
  return counts
}

export function parseGameModeCounts(json: unknown): PlayerMatchCounts['modes'] {
  if (!isRecord(json) || !isRecord(json.game_mode)) return null
  const modes: NonNullable<PlayerMatchCounts['modes']> = []
  let total = 0
  for (const [key, value] of Object.entries(json.game_mode)) {
    const mode = Number(key)
    if (!/^(0|[1-9]\d*)$/.test(key) || !Number.isSafeInteger(mode) || !isRecord(value)) return null
    const games = value.games
    if (typeof games !== 'number' || !Number.isSafeInteger(games) || games < 0) return null
    total += games
    if (games > 0) modes.push({ mode, games })
  }
  return Number.isSafeInteger(total) ? modes.sort((a, b) => b.games - a.games || a.mode - b.mode) : null
}

/** Сообщения об ошибке для ресурсов игрока (без технических деталей и секретов). */
function playerErrorFromStatus(status: number): OpenDotaError {
  if (status === 404) {
    return {
      kind: 'not_found',
      status,
      message: 'OpenDota не нашёл игрока по этому account ID.',
    }
  }
  if (status === 401 || status === 403) {
    return {
      kind: 'forbidden',
      status,
      message: 'OpenDota не отдаёт данные этого игрока (закрытый профиль или ограничение доступа).',
    }
  }
  if (status === 429) {
    return {
      kind: 'rate_limited',
      status,
      message: 'Слишком много запросов к OpenDota. Подождите минуту и повторите.',
    }
  }
  if (status >= 500 && status <= 599) {
    return {
      kind: 'server_error',
      status,
      message: 'Сервис OpenDota временно недоступен (ошибка сервера). Попробуйте позже.',
    }
  }
  return {
    kind: 'unexpected_status',
    status,
    message: 'OpenDota вернул неожиданный ответ (HTTP ' + status + '). Повторите позже.',
  }
}

const INVALID_PLAYER_RESPONSE =
  'Ответ OpenDota не содержит ожидаемых полей игрока — данные не подтверждены.'

/**
 * GET JSON у OpenDota с таймаутом и внешней отменой (базовый хелпер).
 *
 * Правила те же, что в Task 5: 15 секунд на ответ, отмена при уходе со страницы
 * или смене аккаунта, различимые сетевые ошибки/таймаут/лимиты. Секретов здесь
 * нет; необязательный `api_key` не добавляется — профиль обходится публичными
 * запросами.
 */
async function getOpenDotaJson(
  url: string,
  signal: AbortSignal | undefined,
  fetchImpl: typeof fetch | null,
): Promise<SectionResult<unknown>> {
  if (fetchImpl === null) {
    return {
      ok: false,
      error: { kind: 'network', message: 'Сеть недоступна: браузер не предоставляет fetch.' },
    }
  }
  if (signal?.aborted) {
    return { ok: false, error: { kind: 'aborted', message: 'Запрос отменён.' } }
  }

  const controller = new AbortController()
  let timedOut = false
  const timeoutId = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, OPENDOTA_REQUEST_TIMEOUT_MS)
  const onExternalAbort = () => controller.abort()
  signal?.addEventListener('abort', onExternalAbort)

  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    if (!response.ok) {
      const error = playerErrorFromStatus(response.status)
      if (response.status === 429) {
        const now = Date.now()
        const after = response.headers?.get('Retry-After')?.trim()
        const retryAt = after && /^\d+$/.test(after) ? now + Number(after) * 1000 : Date.parse(after ?? '')
        error.retryAt = Number.isFinite(retryAt) && retryAt > now ? retryAt : now + 60_000
      }
      return { ok: false, error }
    }
    try {
      return { ok: true, value: (await response.json()) as unknown }
    } catch {
      return {
        ok: false,
        error: { kind: 'invalid_response', status: response.status, message: INVALID_PLAYER_RESPONSE },
      }
    }
  } catch {
    if (timedOut) {
      return {
        ok: false,
        error: {
          kind: 'timeout',
          message: 'Истекло время ожидания ответа OpenDota (15 секунд). Повторите попытку.',
        },
      }
    }
    if (signal?.aborted) {
      return { ok: false, error: { kind: 'aborted', message: 'Запрос отменён.' } }
    }
    return {
      ok: false,
      error: {
        kind: 'network',
        message: 'Сеть недоступна или OpenDota не отвечает. Проверьте подключение и повторите.',
      },
    }
  } finally {
    clearTimeout(timeoutId)
    signal?.removeEventListener('abort', onExternalAbort)
  }
}

/** GET `/players/{account_id}/{resource}` с проверкой account_id. */
function requestPlayerJson(
  resource: string,
  accountId: number,
  signal: AbortSignal | undefined,
  fetchImpl: typeof fetch | null,
): Promise<SectionResult<unknown>> {
  if (!Number.isInteger(accountId) || accountId < 0 || accountId > DOTA_ACCOUNT_ID_MAX) {
    return Promise.resolve({
      ok: false,
      error: { kind: 'invalid_response', message: 'Некорректный account ID — запрос не выполняется.' },
    })
  }
  const suffix = resource ? `/${resource}` : ''
  return getOpenDotaJson(`${OPENDOTA_API_BASE}/players/${accountId}${suffix}`, signal, fetchImpl)
}

/** Резерв для текущей медали, когда STRATZ её не предоставил. */
export async function fetchOpenDotaRank(accountId: number, signal: AbortSignal): Promise<SectionResult<number | null>> {
  const response = await requestPlayerJson('', accountId, signal, fetch)
  if (!response.ok) return response
  const player = response.value
  if (!isRecord(player) || !isRecord(player.profile) || player.profile.account_id !== accountId) return invalid()
  return { ok: true, value: parseRankTier(player.rank_tier) }
}

/** Формат ответа `GET /players/{account_id}/matches` для календаря. */
export interface PlayerMatchFeedItem {
  matchId: string
  startTime: string | null
}

/**
 * Разбор страницы `GET /players/{id}/matches`.
 *
 * Для календаря нужны только `match_id` (для дедупликации) и `start_time`.
 * Записи без обоих полей пропускаются; возвращается массив в порядке ответа
 * (сортировку по времени делает вызывающая сторона).
 */
export function parsePlayerMatchFeed(json: unknown): PlayerMatchFeedItem[] | null {
  if (!Array.isArray(json)) {
    return null
  }
  const items: PlayerMatchFeedItem[] = []
  for (const raw of json) {
    if (!isRecord(raw)) {
      continue
    }
    const matchId = positiveInteger(raw.match_id)
    const startTime = positiveInteger(raw.start_time)
    if (matchId === null || startTime === null || startTime > 8.64e12) {
      continue
    }
    items.push({ matchId: String(matchId), startTime: new Date(startTime * 1000).toISOString() })
  }
  return items
}

/** Агрегированная история матчей окна с честным признаком полноты. */
export interface MatchFeedResult {
  items: PlayerMatchFeedItem[]
  /** Latest matches with hero and outcome, from the same public history response. */
  trendMatches?: TrendMatch[]
  /** true — пагинация оборвана по лимиту, историю не исчерпали. */
  truncated: boolean
  /** Старейший полученный матч (ISO); `null`, если матчей нет. */
  oldestMatchTime: string | null
}

/** Набор запросов профиля игрока; в тестах подменяется фейковым `fetch`. */
export interface OpenDotaPlayerService {
  fetchRecord(accountId: number, signal?: AbortSignal): Promise<SectionResult<PlayerRecord>>
  fetchRecentMatches(accountId: number, signal?: AbortSignal): Promise<SectionResult<RecentMatchesSection>>
  fetchHeroStats(accountId: number, signal?: AbortSignal): Promise<SectionResult<PlayerHeroStat[]>>
  fetchMatchCounts(accountId: number, signal?: AbortSignal): Promise<SectionResult<PlayerMatchCounts>>
  /** История матчей за окно (для ежедневного календаря), с пагинацией и дедупликацией. */
  fetchMatchesWindow(
    accountId: number,
    options: { daysBack: number; signal?: AbortSignal },
  ): Promise<SectionResult<MatchFeedResult>>
}

function invalid(message: string = INVALID_PLAYER_RESPONSE): { ok: false; error: OpenDotaError } {
  return { ok: false, error: { kind: 'invalid_response', message } }
}

/** Загружает ограниченную выборку без серии запросов на каждую сотню матчей. */
async function loadPlayerMatchesWindow(
  accountId: number,
  daysBack: number,
  signal: AbortSignal | undefined,
  fetchImpl: typeof fetch | null,
): Promise<SectionResult<MatchFeedResult>> {
  const days = Number.isInteger(daysBack) && daysBack > 0 ? daysBack : 90
  const resource = `matches?limit=${MATCHES_MAX_RECORDS}&date=${days}&project=match_id&project=start_time&project=hero_id&project=player_slot&project=radiant_win`
  const response = await requestPlayerJson(resource, accountId, signal, fetchImpl)
  if (!response.ok) return response
  if (!Array.isArray(response.value)) return invalid()

  const rows = response.value.slice(0, MATCHES_MAX_RECORDS)
  const parsed = parsePlayerMatchFeed(rows)
  if (parsed === null || (rows.length > 0 && parsed.length === 0)) return invalid()
  const items = [...new Map(parsed.map(item => [item.matchId, item])).values()]
  const trendMatches = rows.flatMap((row): TrendMatch[] => {
    if (!isRecord(row)) return []
    const id = positiveInteger(row.match_id)
    const heroId = positiveInteger(row.hero_id)
    const time = positiveInteger(row.start_time)
    if (id === null || time === null || !Number.isSafeInteger(id) || time > 8.64e12) return []
    return [{ matchId: String(id), heroId, startTime: new Date(time * 1000).toISOString(),
      outcome: matchOutcome(row.radiant_win, row.player_slot) }]
  })
  const oldestMatchTime = items.reduce<string | null>((oldest, item) =>
    item.startTime !== null && (oldest === null || item.startTime < oldest) ? item.startTime : oldest, null)

  return {
    ok: true,
    value: { items, trendMatches, truncated: response.value.length >= MATCHES_MAX_RECORDS || parsed.length < rows.length, oldestMatchTime },
  }
}

/**
 * Фабрика сервиса профиля. Запросы не кэшируются здесь: повторное использование
 * ответов — задача оркестратора (`playerProfile.ts`), чтобы кэш был один.
 */
export function createOpenDotaPlayerService(fetchImpl?: typeof fetch): OpenDotaPlayerService {
  const resolveFetch = (): typeof fetch | null =>
    fetchImpl ?? (typeof fetch === 'function' ? fetch : null)
  /** Максимум матчей, который отдаёт `recentMatches`; зашито в контракт OpenDota. */
  const recentLimit = RECENT_MATCHES_SAMPLE_LIMIT

  return {
    async fetchRecord(accountId, signal) {
      // OpenDota's default filter excludes Turbo and other nonstandard modes.
      const response = await requestPlayerJson('wl?significant=0', accountId, signal, resolveFetch())
      if (!response.ok) {
        return response
      }
      const record = parsePlayerRecord(response.value)
      return record === null ? invalid() : { ok: true, value: record }
    },

    async fetchRecentMatches(accountId, signal) {
      const response = await requestPlayerJson('recentMatches', accountId, signal, resolveFetch())
      if (!response.ok) {
        return response
      }
      const section = parseRecentMatches(response.value)
      if (section === null) {
        return invalid()
      }
      // Защита от неожиданно длинного ответа: контракт — не больше 20 матчей.
      if (section.matches.length > recentLimit) {
        return { ok: true, value: { ...section, matches: section.matches.slice(0, recentLimit) } }
      }
      return { ok: true, value: section }
    },

    async fetchHeroStats(accountId, signal) {
      const response = await requestPlayerJson('heroes', accountId, signal, resolveFetch())
      if (!response.ok) {
        return response
      }
      const stats = parseHeroStats(response.value)
      return stats === null ? invalid() : { ok: true, value: stats }
    },

    async fetchMatchCounts(accountId, signal) {
      const response = await requestPlayerJson('counts?significant=0', accountId, signal, resolveFetch())
      if (!response.ok) {
        return response
      }
      const lanes = parseLaneCounts(response.value)
      const modes = parseGameModeCounts(response.value)
      return lanes === null && modes === null ? invalid() : { ok: true, value: { lanes, modes } }
    },

    async fetchMatchesWindow(accountId, { daysBack, signal }) {
      return loadPlayerMatchesWindow(accountId, daysBack, signal, resolveFetch())
    },
  }
}

