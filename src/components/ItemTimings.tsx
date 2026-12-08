import type { Session } from '@supabase/supabase-js'
import { useI18n } from '../i18n/I18nContext'
import { formatInteger, formatUtcDate } from '../i18n/formatters'
import { openDotaLaneRoleText, playerLaneText } from '../i18n/viewLabels'
import { useStratzItemTimings } from '../hooks/useStratzItemTimings'
import { comparisonLaneRole, type PlayerLane } from '../lib/laneOutcomes'
import type { StratzPlayerAnalytics } from '../../supabase/functions/_shared/stratzLaneContract'
import { stratzPurchaseLog } from '../lib/stratzPurchases'
import { heroName } from '../lib/heroes'
import { ITEM_ID_TO_KEY } from '../lib/itemIdCatalog'
import { purchaseClockText } from '../lib/items'
import { buildItemTimeline, type TimelineEntry } from '../lib/itemTimeline'
import {
  DEFAULT_ITEM_TIMING_THRESHOLDS,
  compareItemTimings,
  effectiveClassifyThreshold,
  type ItemTimingClass,
  type ItemTimingComparison,
  type ItemTimingSnapshot,
} from '../lib/itemTimings'
import { buildTimingScale, type TimingScaleActualPosition } from '../lib/timingScale'
import type { NormalizedPlayer } from '../types/match'

interface ItemTimingsProps {
  player: NormalizedPlayer | null
  lane?: PlayerLane
  stratz?: StratzPlayerAnalytics | null
  /** Числовой id патча матча: сравнение строго в пределах патча. */
  patch: number | null
  /** Нормативы таймингов Task 18; `null` — сравнение недоступно. */
  snapshot: ItemTimingSnapshot | null
  session?: Session | null
  loadAverages?: boolean
}

/** Время в секундах как `м:сс`; отрицательное (закупка до 0:00) — со знаком минус. */
function clock(seconds: number): string {
  return seconds < 0 ? `−${purchaseClockText(Math.abs(seconds))}` : purchaseClockText(seconds)
}

function signed(seconds: number | null): string {
  if (seconds === null) return '—'
  const text = clock(Math.abs(seconds))
  if (seconds > 0) return `+${text}`
  if (seconds < 0) return `−${text}`
  return text
}

/** Классы, которые разрешено показывать только при достаточной выборке. */
function isClassified(value: ItemTimingClass): boolean {
  return value === 'early' || value === 'typical' || value === 'late'
}

/**
 * Анализ покупки предметов (Task 18).
 *
 * Каждая покупка — отдельный контейнер: слева предмет и фактическое время,
 * справа — медиана, диапазон p25–p75, отличие от медианы, размер выборки и класс;
 * под ними, внутри того же контейнера, компактная шкала тайминга. Классификация и
 * шкала выводятся только при выборке не меньше порога (100 наблюдений). Медиана
 * не является «оптимальным» временем, поздняя покупка не объявляется ошибкой.
 */
export default function ItemTimings({
  player, lane, stratz, patch, snapshot, session = null, loadAverages = false,
}: ItemTimingsProps) {
  const { t, locale } = useI18n()

  const stratzLog = player?.purchaseLog == null ? stratzPurchaseLog(stratz) : null
  const timeline = buildItemTimeline(player?.purchaseLog ?? stratzLog)
  const averages = useStratzItemTimings(player?.hero_id ?? null, session, loadAverages && timeline.status === 'ready')
  const averagesByItem = averages.status === 'ready'
    ? new Map(averages.data.items.map(item => [ITEM_ID_TO_KEY[item.itemId] ?? `#${item.itemId}`, item]))
    : null

  const classifyMin = effectiveClassifyThreshold(
    snapshot?.thresholds ?? DEFAULT_ITEM_TIMING_THRESHOLDS,
  )

  const comparisons: Map<string, ItemTimingComparison> =
    snapshot !== null && player !== null && stratzLog === null
      ? compareItemTimings(timeline.entries, snapshot, {
          heroId: player.hero_id,
          laneRole: comparisonLaneRole(player, lane),
          patchId: patch,
        })
      : new Map()

  const classLabel = (value: ItemTimingClass): string => {
    if (value === 'early') return t('itemTimings.class.early')
    if (value === 'late') return t('itemTimings.class.late')
    if (value === 'typical') return t('itemTimings.class.typical')
    if (value === 'insufficient') return t('itemTimings.class.insufficient')
    return t('itemTimings.class.noSample')
  }

  const positionLabel = (position: TimingScaleActualPosition): string => {
    if (position === 'before-range') return t('itemTimings.scale.position.before')
    if (position === 'after-range') return t('itemTimings.scale.position.after')
    return t('itemTimings.scale.position.in')
  }

  /** Пояснение под строкой: почему сравнение недоступно (если недоступно). */
  const rowNote = (entry: TimelineEntry, comparison?: ItemTimingComparison): string | null => {
    if (snapshot === null || stratzLog !== null) {
      return null
    }
    if (entry.occurrence > 1) {
      return entry.comparable ? t('itemTimings.repeatNoCompare') : null
    }
    if (!entry.comparable) {
      return null
    }
    if (comparison === undefined) {
      return t('itemTimings.rowNoBenchmark')
    }
    if (!isClassified(comparison.timingClass)) {
      return t('itemTimings.insufficientSample', {
        count: comparison.sampleSize,
        min: classifyMin,
      })
    }
    return null
  }

  const renderEntry = (entry: TimelineEntry) => {
    const comparison = comparisons.get(entry.key)
    const average = entry.occurrence === 1 ? averagesByItem?.get(entry.key) : undefined
    // Норматив описывает первую подтверждённую покупку: повторные покупки не
    // переиспользуют его и не получают ни статистику, ни шкалу.
    const canCompare = entry.occurrence === 1 && entry.comparable
    const classified =
      canCompare && comparison !== undefined && isClassified(comparison.timingClass)
    const scale =
      comparison !== undefined && classified
        ? buildTimingScale(
            {
              actualSeconds: entry.timeSeconds,
              stats: {
                n: comparison.sampleSize,
                p25: comparison.p25,
                p50: comparison.median,
                p75: comparison.p75,
              },
            },
            { minSample: classifyMin },
          )
        : null
    const note = rowNote(entry, comparison)

    return (
      <li
        className="item-timeline__item"
        data-item-key={entry.key}
        data-timing-class={comparison?.timingClass ?? 'none'}
        key={`${entry.key}-${entry.occurrence}-${entry.timeSeconds}`}
      >
        <div className="item-timeline__main">
          <div className="item-timeline__identity">
            {!entry.key.startsWith('#') && <img
              className="item-timeline__icon"
              src={entry.iconUrl}
              alt=""
              width={24}
              height={24}
              loading="lazy"
            />}
            <span className="item-timeline__name">{entry.name}</span>
            {entry.occurrence > 1 && (
              <span className="badge">{t('itemTimings.repeat', { count: entry.occurrence })}</span>
            )}
            {entry.category === 'unclassified' && (
              <span className="badge">{t('itemTimings.unknown')}</span>
            )}
            <span className="item-timeline__actual">
              {t('itemTimings.purchased', { time: clock(entry.timeSeconds) })}
            </span>
          </div>

          {(average !== undefined || (comparison !== undefined && classified)) && (
            <dl className="item-timeline__stats">
              {average !== undefined && (
                <div className="item-timeline__stat" data-source="stratz">
                  <dt>{t('itemTimings.stratzAverage')}</dt>
                  <dd>{t('itemTimings.stratzAverageValue', {
                    time: clock(average.averageSeconds), count: formatInteger(average.sampleSize),
                  })}</dd>
                </div>
              )}
              {comparison !== undefined && classified && (
                <>
                  <div className="item-timeline__stat">
                    <dt>{t('itemTimings.col.median')}</dt>
                    <dd>{comparison.median === null ? '—' : clock(comparison.median)}</dd>
                  </div>
                  <div className="item-timeline__stat">
                    <dt>{t('itemTimings.col.range')}</dt>
                    <dd>
                      {comparison.p25 === null || comparison.p75 === null
                        ? '—'
                        : `${clock(comparison.p25)}–${clock(comparison.p75)}`}
                    </dd>
                  </div>
                  <div className="item-timeline__stat">
                    <dt>{t('itemTimings.col.difference')}</dt>
                    <dd>{signed(comparison.differenceSeconds)}</dd>
                  </div>
                  <div className="item-timeline__stat">
                    <dt>{t('itemTimings.col.sample')}</dt>
                    <dd>{comparison.sampleSize}</dd>
                  </div>
                  <div className="item-timeline__stat item-timeline__stat--class">
                    <dt>{t('itemTimings.col.timing')}</dt>
                    <dd data-timing-class={comparison.timingClass}>
                      {classLabel(comparison.timingClass)}
                    </dd>
                  </div>
                </>
              )}
            </dl>
          )}
        </div>

        {scale !== null && comparison !== undefined && (
          <div
            className="item-timing-scale"
            role="img"
            aria-label={t('itemTimings.scale.aria', {
              actual: clock(entry.timeSeconds),
              median: clock(scale.medianSeconds),
              p25: clock(scale.p25Seconds),
              p75: clock(scale.p75Seconds),
              count: scale.sampleSize,
              position: positionLabel(scale.actualPosition),
            })}
          >
            <div className="item-timing-scale__track">
              <span
                className="item-timing-scale__range"
                style={{
                  left: `${scale.rangeStartPercent}%`,
                  width: `${scale.rangeWidthPercent}%`,
                }}
              />
              <span
                className="item-timing-scale__median"
                style={{ left: `${scale.medianPercent}%` }}
              />
              <span
                className="item-timing-scale__actual"
                data-position={scale.actualPosition}
                style={{ left: `${scale.actualPercent}%` }}
              >
                <span className="item-timing-scale__actual-label">
                  {clock(entry.timeSeconds)}
                </span>
              </span>
            </div>
            <div className="item-timing-scale__axis" aria-hidden="true">
              <span>{clock(scale.domainMinSeconds)}</span>
              <span className="item-timing-scale__legend">{t('itemTimings.scale.legend')}</span>
              <span>{clock(scale.domainMaxSeconds)}</span>
            </div>
          </div>
        )}

        {note !== null && <p className="item-timeline__note">{note}</p>}
      </li>
    )
  }


  const subject =
    player === null
      ? null
      : `${heroName(player.hero_id) ?? t('common.noData')} · ${
          lane ? playerLaneText(t, lane) : openDotaLaneRoleText(t, player.lane_role)
        }`

  return (
    <section className="lane-report panel" aria-labelledby="item-timings-title">
      <h2 className="match-section__title" id="item-timings-title">
        {t('itemTimings.title')}
      </h2>

      {subject !== null && <p className="lane-report__subject" data-source={lane?.source ?? undefined}>{subject}</p>}
      {stratzLog === null ? (
        <p className="stub__hint">{t('itemTimings.lead')}</p>
      ) : (
        <p className="stub__hint" data-source="stratz">{t('itemTimings.stratzPurchaseLog')}</p>
      )}
      {averages.status === 'loading' && <p className="stub__hint" role="status">{t('itemTimings.stratzLoading')}</p>}
      {averages.status === 'unavailable' && <p className="stub__hint" role="status">{t('itemTimings.stratzUnavailable')}</p>}
      {averages.status === 'ready' && (
        <p className="stub__hint" data-source="stratz">{t('itemTimings.stratzScope', {
          date: formatUtcDate(new Date(averages.data.weekStart * 1000).toISOString(), locale) ?? '',
        })}</p>
      )}

      {timeline.status === 'no-log' ? (
        <p className="auth-alert auth-alert--error" role="status">
          {t('itemTimings.noLog')}
        </p>
      ) : timeline.status === 'empty' ? (
        <p className="stub__hint">{t('itemTimings.empty')}</p>
      ) : (
        <>
          <ul className="item-timeline">{timeline.entries.map(renderEntry)}</ul>

          {stratzLog !== null ? null : snapshot === null ? (
            <p className="stub__hint" role="status">
              {t('itemTimings.noBenchmarks')}
            </p>
          ) : (
            <>
              <p className="stub__hint">{t('itemTimings.medianNote')}</p>
              <p className="stub__hint">{t('itemTimings.thresholdNote', { min: classifyMin })}</p>
            </>
          )}

          {timeline.hiddenConsumables > 0 && (
            <p className="stub__hint">
              {t('itemTimings.hiddenConsumables', { count: timeline.hiddenConsumables })}
            </p>
          )}
          {timeline.hiddenRecipes > 0 && (
            <p className="stub__hint">
              {t('itemTimings.hiddenRecipes', { count: timeline.hiddenRecipes })}
            </p>
          )}
          {timeline.repeatedItems > 0 && (
            <p className="stub__hint">
              {t('itemTimings.repeated', { count: timeline.repeatedItems })}
            </p>
          )}
          {timeline.hiddenByLimit > 0 && (
            <p className="stub__hint">
              {t('itemTimings.hiddenByLimit', { count: timeline.hiddenByLimit })}
            </p>
          )}
        </>
      )}
    </section>
  )
}

