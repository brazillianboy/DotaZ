import type { OpenDotaError } from './opendota'
import type { MatchFeedResult, OpenDotaPlayerService, PlayerMatchCounts, SectionResult } from './opendotaPlayer'
import {
  HEATMAP_HISTORY_WINDOW_DAYS,
  buildLaneDistribution,
  type LaneDistribution,
  type PlayerHeroStat,
  type PlayerRecord,
  type RecentMatch,
} from './playerStats'

/**
 * Оркестрация данных личного профиля (Task 20B).
 *
 * Слой отвечает за то, что легко проверить без React:
 *  - один запрос на секцию, все пять — параллельно, но с независимым результатом;
 *  - частичный успех: если одна секция упала, остальные показываются, а ошибка
 *    привязывается именно к своей секции;
 *  - кэш в памяти на короткий TTL (повторный вход на страницу не дублирует запросы);
 *  - защита от устаревших ответов: каждый вызов `load` получает токен, и ответ
 *    прошлого аккаунта не может быть применён к текущему.
 *
 * Секретов и приватных данных здесь нет: OpenDota отдаёт публичную статистику,
 * а сохранённые отчёты DotaZ читаются отдельно под RLS Supabase.
 */

/** Время жизни кэша ответов профиля. */
export const PLAYER_PROFILE_CACHE_TTL_MS = 60_000

/** Секции профиля, у которых может быть своя ошибка. */
export type PlayerSectionKey = 'record' | 'recent' | 'heroes' | 'lanes' | 'history'

export type PlayerSectionErrors = Partial<Record<PlayerSectionKey, OpenDotaError>>

/** Проверенные данные профиля. `null` в поле — «недоступно», а не ноль. */
export interface PlayerProfileData {
  accountId: number
  record: PlayerRecord | null
  recentMatches: RecentMatch[] | null
  /** Сколько записей последних матчей пропущено из-за неполных полей. */
  recentSkipped: number
  heroes: PlayerHeroStat[] | null
  lanes: LaneDistribution | null
  modes: PlayerMatchCounts['modes']
  history: MatchFeedResult | null
  errors: PlayerSectionErrors
  /** Момент получения данных, ISO-8601 (UTC). */
  fetchedAt: string
}

export type PlayerProfileLoadResult =
  | { status: 'ok'; data: PlayerProfileData; fromCache: boolean }
  | { status: 'unavailable'; errors: PlayerSectionErrors }
  | { status: 'invalid-account' }
  | { status: 'aborted' }
  | { status: 'stale' }

export interface PlayerProfileLoadOptions {
  signal?: AbortSignal
  /** true — игнорировать кэш (кнопка «Повторить»). */
  force?: boolean
}

export interface PlayerProfileLoaderOptions {
  /** Источник текущего времени (подменяется в тестах). */
  now?: () => number
  /** TTL кэша в миллисекундах. */
  cacheTtlMs?: number
}

export interface PlayerProfileLoader {
  load(accountId: number, options?: PlayerProfileLoadOptions): Promise<PlayerProfileLoadResult>
}

/** Набор результатов пяти запросов. */
interface SectionResults {
  record: SectionResult<PlayerRecord>
  recent: SectionResult<{ matches: RecentMatch[]; skipped: number }>
  heroes: SectionResult<PlayerHeroStat[]>
  counts: SectionResult<PlayerMatchCounts>
  history: SectionResult<MatchFeedResult>
}

function collectErrors(results: SectionResults): PlayerSectionErrors {
  const errors: PlayerSectionErrors = {}
  if (!results.record.ok) errors.record = results.record.error
  if (!results.recent.ok) errors.recent = results.recent.error
  if (!results.heroes.ok) errors.heroes = results.heroes.error
  if (!results.counts.ok) errors.lanes = results.counts.error
  if (!results.history.ok) errors.history = results.history.error
  return errors
}

/**
 * Загрузчик профиля. Один экземпляр на страницу: кэш и токен устаревания живут
 * вместе с ним и не разделяются между пользователями.
 */
export function createPlayerProfileLoader(
  service: OpenDotaPlayerService,
  options: PlayerProfileLoaderOptions = {},
): PlayerProfileLoader {
  const nowMs = options.now ?? (() => Date.now())
  const cacheTtlMs = options.cacheTtlMs ?? PLAYER_PROFILE_CACHE_TTL_MS
  const cache = new Map<number, { at: number; startedAt: number; data: PlayerProfileData; results: SectionResults }>()
  let cooldown: OpenDotaError | null = null
  let current = 0

  return {
    async load(accountId, loadOptions = {}) {
      if (!Number.isInteger(accountId) || accountId < 0) {
        return { status: 'invalid-account' }
      }
      const token = current + 1
      current = token
      const signal = loadOptions.signal
      if (signal?.aborted) {
        return { status: 'aborted' }
      }

      const cached = cache.get(accountId)
      const fresh = cached !== undefined && nowMs() - cached.at < cacheTtlMs
      if (cooldown?.retryAt !== undefined && cooldown.retryAt > nowMs()) {
        if (cached) return { status: 'ok', data: cached.data, fromCache: true }
        return { status: 'unavailable', errors: { record: cooldown } }
      }
      if (fresh && loadOptions.force !== true) {
        return { status: 'ok', data: cached.data, fromCache: true }
      }

      const partial = cached && nowMs() - cached.startedAt < 5 * 60_000 &&
        Object.keys(cached.data.errors).length > 0 ? cached : undefined
      async function loadSection<T>(
        previous: SectionResult<T> | undefined,
        request: () => Promise<SectionResult<T>>,
      ): Promise<SectionResult<T>> {
        if (previous?.ok) return previous
        const result = await request()
        if (!result.ok && result.error.kind === 'rate_limited') {
          const retryAt = result.error.retryAt ?? nowMs() + 60_000
          if ((cooldown?.retryAt ?? 0) < retryAt) cooldown = { ...result.error, retryAt }
          return { ok: false, error: { ...result.error, retryAt } }
        }
        return result
      }
      const [recordResult, recentResult, heroesResult, countsResult, historyResult] = await Promise.all([
        loadSection(partial?.results.record, () => service.fetchRecord(accountId, signal)),
        loadSection(partial?.results.recent, () => service.fetchRecentMatches(accountId, signal)),
        loadSection(partial?.results.heroes, () => service.fetchHeroStats(accountId, signal)),
        loadSection(partial?.results.counts, () => service.fetchMatchCounts(accountId, signal)),
        loadSection(partial?.results.history, () => service.fetchMatchesWindow(accountId, { daysBack: HEATMAP_HISTORY_WINDOW_DAYS, signal })),
      ])

      // Ответ устарел: пользователь сменился, страница ушла или запрос отменён.
      if (token !== current) {
        return { status: 'stale' }
      }
      if (signal?.aborted) {
        return { status: 'aborted' }
      }

      const results: SectionResults = {
        record: recordResult,
        recent: recentResult,
        heroes: heroesResult,
        counts: countsResult,
        history: historyResult,
      }
      const errors = collectErrors(results)
      const anyOk =
        recordResult.ok || recentResult.ok || heroesResult.ok || countsResult.ok || historyResult.ok

      if (!anyOk) {
        if (cached && Object.values(errors).some(error => error?.kind === 'rate_limited')) {
          return { status: 'ok', data: { ...cached.data, errors: { ...cached.data.errors, ...errors } }, fromCache: true }
        }
        const aborted = Object.values(errors).some((error) => error?.kind === 'aborted')
        return aborted ? { status: 'aborted' } : { status: 'unavailable', errors }
      }

      const at = nowMs()
      const recentMatches = recentResult.ok ? recentResult.value.matches : null
      const skipped = recentResult.ok ? recentResult.value.skipped : 0
      const record = recordResult.ok ? recordResult.value : null
      const counts = countsResult.ok ? countsResult.value : null

      const data: PlayerProfileData = {
        accountId,
        record,
        recentMatches,
        recentSkipped: skipped,
        heroes: heroesResult.ok ? heroesResult.value : null,
        lanes: buildLaneDistribution(counts?.lanes ?? null, record?.total ?? null),
        modes: counts?.modes ?? null,
        history: historyResult.ok ? historyResult.value : null,
        errors,
        fetchedAt: new Date(at).toISOString(),
      }

      cache.set(accountId, { at, startedAt: partial?.startedAt ?? at, data, results })
      return { status: 'ok', data, fromCache: false }
    },
  }
}
