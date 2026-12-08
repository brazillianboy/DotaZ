import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'

import AbilityBuild from '../components/AbilityBuild'
import MatchReportTabs from '../components/MatchReportTabs'
import MatchPurchaseTimeline from '../components/MatchPurchaseTimeline'
import SpecularButton from '../components/home/react-bits/SpecularButton'
import HeroAvatar from '../components/HeroAvatar'
import { heroName } from '../lib/heroes'
import MatchTimeline from '../components/MatchTimeline'
import AnalysisReport from '../components/AnalysisReport'
import BuildingsMap from '../components/BuildingsMap'
import LaneReport from '../components/LaneReport'
import LaningBenchmarks from '../components/LaningBenchmarks'
import PlayerInsights from '../components/PlayerInsights'
import ItemTimings from '../components/ItemTimings'
import MatchOverview from '../components/MatchOverview'
import MatchParseNotice from '../components/MatchParseNotice'
import ReportPersistenceNotice from '../components/ReportPersistenceNotice'
import TeamOverview from '../components/TeamOverview'
import { useAuth } from '../hooks/useAuth'
import { useLaneOutcomes } from '../hooks/useLaneOutcomes'
import { resolvePlayerAnalytics, resolvePlayerLane } from '../lib/laneOutcomes'
import {
  loadOrCreatePersonalReport,
  retrySaveReport,
  type MatchReportFlowDeps,
  type MatchReportFlowPhase,
  type ReportSaveState,
} from '../lib/matchReportFlow'
import {
  ensureDetailedMatchData,
  type MatchParseOutcome,
  type MatchParsePhase,
} from '../lib/matchParseFlow'
import { loadVisualizationMetadata } from '../lib/matchEnrichment'
import type { NormalizedMatch } from '../types/match'
import { createBrowserParseAttemptStore } from '../lib/replayParsing'
import { fetchParseJobStatus, requestReplayParse, resolveOpenDotaApiKey } from '../lib/opendotaParse'
import {
  createMatchReportsService,
  findStoredPlayerAnalysis,
  type MatchReportView,
} from '../lib/matchReports'
import { createSupabaseMatchReportsClient } from '../lib/matchReportsSupabase'
import type { BenchmarkSnapshot } from '../lib/benchmarks'
import { loadBenchmarkSnapshot } from '../lib/benchmarkSnapshot'
import { loadItemTimingSnapshot, type ItemTimingSnapshot } from '../lib/itemTimings'
import { findPlayerBySlot, pickDefaultPlayerSlot } from '../lib/matchView'
import { fetchMatchById, isRetryableError, validateMatchId, type OpenDotaError } from '../lib/opendota'
import { getSupabase } from '../lib/supabase'
import { useI18n } from '../i18n/I18nContext'
import { matchIdErrorText, openDotaErrorText, type MatchIdErrorCode } from '../i18n/errors'
import type { TranslationKey } from '../i18n/translations'
import '../styles/matchReport.css'

type MatchState =
  | { status: 'loading' }
  | { status: 'invalid'; message: string; code: MatchIdErrorCode }
  | { status: 'report'; view: MatchReportView; save: ReportSaveState }
  | { status: 'report-error'; message: string }
  | { status: 'error'; error: OpenDotaError }

/** Ключи словаря для шагов работы (Task 11): видно, что именно выполняется сейчас. */
const PHASE_KEYS: Record<MatchReportFlowPhase, TranslationKey> = {
  'checking-report': 'match.phase.checkingReport',
  'fetching-match': 'match.phase.fetching',
  'requesting-parse': 'match.phase.requestingParse',
  'waiting-parse': 'match.phase.waitingParse',
  refetching: 'match.phase.refetching',
  analyzing: 'match.phase.analyzing',
  saving: 'match.phase.saving',
}

/**
 * Фазы автоматической обработки реплея (Task 14) отображаются теми же подписями,
 * что и шаги отчёта: пользователь видит единый прогресс без «второй» шкалы.
 */
const PARSE_PHASE_TO_FLOW: Record<MatchParsePhase, MatchReportFlowPhase> = {
  'inspecting-data': 'fetching-match',
  'requesting-parse': 'requesting-parse',
  'waiting-parse': 'waiting-parse',
  refetching: 'refetching',
}

/**
 * Страница матча (Tasks 5–11).
 *
 * Порядок работы:
 *  1) валидация ID матча (Task 5);
 *  2) ожидание достоверного состояния сессии Supabase (Task 3);
 *  3) поиск сохранённого личного отчёта (Task 11) — при наличии он используется
 *     без обращения к OpenDota и без пересчёта правил;
 *  4) иначе — получение матча у OpenDota (Task 5), нормализация (Task 6),
 *     анализ всех участников (Task 9) и сохранение одного личного отчёта;
 *  5) выбор участника остаётся локальным состоянием: он не вызывает ни запросов,
 *     ни записей в базу.
 */
export default function MatchPage() {
  const { matchId } = useParams<{ matchId: string }>()
  const { user, session, loading: authLoading, isConfigured } = useAuth()
  const { t } = useI18n()
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<MatchState>({ status: 'loading' })
  const [phase, setPhase] = useState<MatchReportFlowPhase | null>(null)
  // Устойчивый идентификатор выбранного участника — player_slot.
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null)
  const [itemsTabMatchId, setItemsTabMatchId] = useState<string | null>(null)
  const [retrying, setRetrying] = useState(false)
  /** Итог автоматической обработки реплея (Task 14) для честного статуса в интерфейсе. */
  const [parseOutcome, setParseOutcome] = useState<MatchParseOutcome | null>(null)
  /**
   * Обработчик фаз парсинга передаётся в поток через ссылку: сам поток создаётся
   * в `useMemo`, а обновлять состояние React можно только из актуального эффекта.
   */
  const parsePhaseHandler = useRef<((phase: MatchParsePhase) => void) | null>(null)
  /**
   * Отображаемый матч, дополненный недостающими метаданными визуализаций (Task 15).
   * Сохранённый отчёт при этом не изменяется: дополнение живёт только в состоянии
   * страницы и не записывается в Supabase.
   */
  const [enrichedMatch, setEnrichedMatch] = useState<NormalizedMatch | null>(null)
  /** Нормативы 15-й минуты (Task 16): `undefined` — ещё грузятся, `null` — недоступны. */
  const [benchmarkSnapshot, setBenchmarkSnapshot] = useState<BenchmarkSnapshot | null | undefined>(
    undefined,
  )
  /** Нормативы таймингов предметов (Task 18): `undefined` — грузятся, `null` — недоступны. */
  const [itemTimingSnapshot, setItemTimingSnapshot] = useState<ItemTimingSnapshot | null | undefined>(
    undefined,
  )

  /** Достоверное состояние сессии: пока сессия восстанавливается, работать нельзя. */
  const authStatus = authLoading ? 'loading' : user !== null ? 'authenticated' : 'anonymous'

  /** Записи о запущенных задачах обработки: дубликаты запросов не создаются. */
  const parseStore = useMemo(
    () => createBrowserParseAttemptStore(typeof window === 'undefined' ? null : window.localStorage),
    [],
  )
  /** Необязательный ключ OpenDota из окружения сборки (только повышение лимитов). */
  const parseApiKey = useMemo(
    () => resolveOpenDotaApiKey(import.meta.env as unknown as Record<string, unknown>),
    [],
  )

  const service = useMemo(() => {
    const supabase = getSupabase()
    return supabase === null
      ? null
      : createMatchReportsService(createSupabaseMatchReportsClient(supabase))
  }, [isConfigured])

  const flowDeps = useMemo<Omit<MatchReportFlowDeps, 'onPhase' | 'onParseOutcome'>>(
    () => ({
      authStatus,
      userId: user?.id ?? null,
      service,
      fetchMatch: fetchMatchById,
      // Автоматическая обработка реплея: запрос отправляется без отдельной кнопки.
      parseDetailedData: ({ matchId: id, rawMatch, match: normalized, signal: innerSignal }) =>
        ensureDetailedMatchData({
          matchId: id,
          rawMatch,
          match: normalized,
          fetchMatch: fetchMatchById,
          requestParse: requestReplayParse,
          fetchJobStatus: fetchParseJobStatus,
          now: () => new Date(),
          store: parseStore,
          apiKey: parseApiKey,
          signal: innerSignal,
          onPhase: (next) => parsePhaseHandler.current?.(next),
        }),
      now: () => new Date(),
    }),
    [authStatus, user?.id, service, parseStore, parseApiKey],
  )

  useEffect(() => {
    const validation = validateMatchId(matchId ?? '')
    if (!validation.ok) {
      setState({ status: 'invalid', message: validation.message, code: validation.code })
      setSelectedSlot(null)
      setPhase(null)
      return
    }

    // Пока состояние сессии не восстановлено, ни чтение, ни запись не выполняются.
    if (authStatus === 'loading') {
      setState({ status: 'loading' })
      setPhase(null)
      return
    }

    const controller = new AbortController()
    let active = true
    // Смена матча: прежние данные, выбранный игрок и состояние сохранения сбрасываются.
    setState({ status: 'loading' })
    setSelectedSlot(null)
    setItemsTabMatchId(null)
    setPhase('checking-report')
    setRetrying(false)
    setParseOutcome(null)
    // Фазы автоматической обработки реплея показываются теми же подписями прогресса.
    parsePhaseHandler.current = (next) => {
      if (active) {
        setPhase(PARSE_PHASE_TO_FLOW[next])
      }
    }

    loadOrCreatePersonalReport(
      {
        ...flowDeps,
        onPhase: (next) => {
          if (active) {
            setPhase(next)
          }
        },
        onParseOutcome: (outcome) => {
          if (active) {
            setParseOutcome(outcome)
          }
        },
      },
      validation.value,
      controller.signal,
    ).then((result) => {
      // Устаревшие и отменённые ответы не применяем.
      if (!active || controller.signal.aborted || result.status === 'aborted') {
        return
      }
      if (result.status === 'waiting-auth') {
        setPhase(null)
        return
      }
      if (result.status === 'provider-error') {
        setPhase(null)
        setState({ status: 'error', error: result.error })
        return
      }
      if (result.status === 'invalid-stored-report') {
        setPhase(null)
        setState({ status: 'report-error', message: result.message })
        return
      }
      setPhase(null)
      setState({ status: 'report', view: result.view, save: result.save })
      // По умолчанию выбирается первый доступный участник нового матча.
      setSelectedSlot(pickDefaultPlayerSlot(result.view.match.players))
    })

    // Отмена запроса при уходе со страницы или смене маршрута.
    return () => {
      active = false
      controller.abort()
      parsePhaseHandler.current = null
    }
  }, [matchId, attempt, authStatus, flowDeps])

  /**
   * Дополнение визуализаций для старых снимков (Task 15).
   *
   * Выполняется ровно один read-only запрос матча и только если в снимке нет метаданных
   * для Ability Build / карты зданий / инвентаря. Сохранённый отчёт не изменяется,
   * обработка реплея не запрашивается, запись в Supabase не выполняется: результат
   * живёт только в состоянии страницы. Повторные запросы к тому же матчу исключены
   * кэшем модуля, отмена выполняется через AbortController.
   */
  const reportMatch = state.status === 'report' ? state.view.match : null
  const reportMatchId = state.status === 'report' ? state.view.matchId : null

  useEffect(() => {
    if (reportMatch === null || reportMatchId === null) {
      setEnrichedMatch(null)
      return
    }
    const controller = new AbortController()
    let active = true
    loadVisualizationMetadata({
      matchId: reportMatchId,
      match: reportMatch,
      fetchMatch: fetchMatchById,
      signal: controller.signal,
    })
      .then((outcome) => {
        if (!active) {
          return
        }
        if (outcome.kind === 'enriched') {
          setEnrichedMatch(outcome.match)
          return
        }
        setEnrichedMatch(null)
      })
      .catch(() => {
        if (active) {
          setEnrichedMatch(null)
        }
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [reportMatch, reportMatchId])

  const retry = useCallback(() => {
    setAttempt((value) => value + 1)
  }, [])

  /** Повторное сохранение уже сформированного отчёта — без нового запроса к OpenDota. */
  const handleRetrySave = useCallback(() => {
    if (state.status !== 'report') {
      return
    }
    const view = state.view
    setRetrying(true)
    retrySaveReport(flowDeps, view)
      .then((result) => {
        setState({ status: 'report', view: result.view, save: result.save })
      })
      .finally(() => {
        setRetrying(false)
      })
  }, [flowDeps, state])

  useEffect(() => {
    let active = true
    void loadBenchmarkSnapshot().then((snapshot) => {
      if (active) {
        setBenchmarkSnapshot(snapshot)
      }
    })
    void loadItemTimingSnapshot().then((snapshot) => {
      if (active) {
        setItemTimingSnapshot(snapshot)
      }
    })
    return () => {
      active = false
    }
  }, [])

  const match = enrichedMatch ?? reportMatch
  const laneOutcomes = useLaneOutcomes(match, matchId, session)
  const selectedPlayer = match ? findPlayerBySlot(match.players, selectedSlot) : null
  const selectedLane = match && selectedPlayer && state.status === 'report'
    ? resolvePlayerLane(match, state.view.matchId, selectedPlayer, laneOutcomes)
    : undefined
  const stratzAnalytics = match && selectedPlayer && state.status === 'report'
    ? resolvePlayerAnalytics(match, state.view.matchId, selectedPlayer, laneOutcomes)
    : null

  // Сохранённые наблюдения из снимка отчёта: правила заново не пересчитываются.
  const selectedAnalysis =
    state.status === 'report' ? findStoredPlayerAnalysis(state.view, selectedSlot) : null

  return (
    <section className="stub match-page" aria-busy={state.status === 'loading'}>
      <div className="container">
        {state.status === 'report' && match ? (
          <div className="match-dashboard">
            <h1 className="visually-hidden">{t('match.title', { id: state.view.matchId })}</h1>
            <div className="match-participant panel">
              <label>
                {selectedPlayer?.hero_id != null && (
                  <span aria-hidden="true"><HeroAvatar key={selectedPlayer.hero_id} heroId={selectedPlayer.hero_id} /></span>
                )}
                <span>{t('match.sections.participant')}</span>
                <select
                  value={selectedSlot ?? ''}
                  disabled={match.players.length === 0}
                  onChange={event => setSelectedSlot(Number(event.target.value))}
                >
                  {selectedSlot === null && <option value="">{t('common.noData')}</option>}
                  {match.players.map(player => (
                    <option key={player.player_slot} value={player.player_slot}>
                      {heroName(player.hero_id) ?? t('team.heroUnknown', { id: player.hero_id ?? '—' })}
                      {player.player_name && ` · ${player.player_name}`}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <MatchReportTabs
              key={state.view.matchId}
              onSectionChange={section => setItemsTabMatchId(section === 'items' ? state.view.matchId : null)}
              panels={{
                overview: (
                  <MatchOverview match={match} requestedId={state.view.matchId} player={selectedPlayer}
                    onSelect={setSelectedSlot} laneOutcomes={laneOutcomes}>
                    <MatchParseNotice outcome={parseOutcome} />
                  </MatchOverview>
                ),
                teams: <TeamOverview
                  players={match.players}
                  selectedSlot={selectedSlot}
                  onSelect={setSelectedSlot}
                  radiantWin={match.radiant_win}
                />,
                charts: <MatchTimeline match={match} selectedSlot={selectedSlot} />,
                items: <>
                  <MatchPurchaseTimeline match={match} matchId={state.view.matchId} laneOutcomes={laneOutcomes}
                    selectedSlot={selectedSlot} onSelect={setSelectedSlot} />
                  {itemTimingSnapshot !== undefined && (
                    <ItemTimings player={selectedPlayer} lane={selectedLane} stratz={stratzAnalytics}
                      patch={match.patch} snapshot={itemTimingSnapshot} session={session}
                      loadAverages={itemsTabMatchId === state.view.matchId} />
                  )}
                  <AbilityBuild players={match.players} selectedSlot={selectedSlot} onSelect={setSelectedSlot} />
                </>,
                lane: <>
                  <LaneReport player={selectedPlayer} lane={selectedLane} stratz={stratzAnalytics} />
                  {benchmarkSnapshot !== undefined && (
                    <LaningBenchmarks player={selectedPlayer} lane={selectedLane} patch={match.patch} snapshot={benchmarkSnapshot} />
                  )}
                </>,
                insights: <>
                  {benchmarkSnapshot !== undefined && (
                    <PlayerInsights player={selectedPlayer} lane={selectedLane} patch={match.patch} snapshot={benchmarkSnapshot} />
                  )}
                  <AnalysisReport match={match} player={selectedPlayer} analysis={selectedAnalysis} hasPlayerInsights />
                </>,
                map: <BuildingsMap match={match} />,
              }}
            />

            <ReportPersistenceNotice
              view={state.view}
              save={state.save}
              loginLink={
                <SpecularButton size="sm" to="/login">
                  {t('persistence.guest.loginLink')}
                </SpecularButton>
              }
              onRetrySave={handleRetrySave}
              retrying={retrying}
            />

            <div className="match-report__actions">
              {user !== null && <SpecularButton size="sm" to="/history">{t('match.sections.history')}</SpecularButton>}
              <SpecularButton size="sm" to="/">{t('common.backHome')}</SpecularButton>
            </div>
          </div>
        ) : (
          <div className="stub__panel panel">
          {state.status === 'loading' && (
            <>
              <span className="badge badge--warn">{t('match.loadingBadge')}</span>
              <h1 className="stub__title">{t('match.title', { id: matchId ?? '' })}</h1>
              <p className="stub__text" role="status" aria-live="polite">
                {phase === null ? t('match.phase.session') : t(PHASE_KEYS[phase])}
              </p>
            </>
          )}

          {state.status === 'invalid' && (
            <>
              <h1 className="stub__title">{t('match.invalid.title')}</h1>
              <p className="auth-alert auth-alert--error" role="alert">
                {matchIdErrorText(t, state.code)}
              </p>
              <SpecularButton size="sm" to="/">
                {t('common.backHome')}
              </SpecularButton>
            </>
          )}

          {state.status === 'error' && (
            <>
              <h1 className="stub__title">{t('match.error.title', { id: matchId ?? '' })}</h1>
              <p className="auth-alert auth-alert--error" role="alert">
                {openDotaErrorText(t, state.error.kind)}
              </p>
              <div className="stub__actions">
                {isRetryableError(state.error.kind) && (
                  <SpecularButton size="sm" type="button" onClick={retry}>
                    {t('match.error.retry')}
                  </SpecularButton>
                )}
                <SpecularButton size="sm" to="/">
                  {t('common.backHome')}
                </SpecularButton>
              </div>
            </>
          )}

          {state.status === 'report-error' && (
            <>
              <h1 className="stub__title">
                {t('match.reportError.title', { id: matchId ?? '' })}
              </h1>
              <p className="auth-alert auth-alert--error" role="alert">
                {t('match.reportError.note')}
              </p>
              <div className="stub__actions">
                <SpecularButton size="sm" to="/">
                  {t('common.backHome')}
                </SpecularButton>
              </div>
            </>
          )}
          </div>
        )}
      </div>
    </section>
  )
}
