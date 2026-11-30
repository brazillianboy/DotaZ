import { useId, useMemo, useState } from 'react'
import { useI18n } from '../i18n/I18nContext'
import { formatClock } from '../i18n/formatters'
import { teamAdvantagePoints, timelineEvents } from '../lib/matchTimeline'
import type { NormalizedMatch } from '../types/match'
import MatchTimeChart from './MatchTimeChart'
import RadioSelector from './RadioSelector'

const metrics = [{ key: 'gold', id: 0, color: '#e6bc63' }, { key: 'xp', id: 1, color: '#b9bbf0' }] as const

export default function MatchOverviewChart({ match }: { match: NormalizedMatch }) {
  const { t, locale } = useI18n()
  const id = useId()
  const [focus, setFocus] = useState<'gold' | 'xp'>('gold')
  const end = match.duration ?? Infinity
  const data = match.timeline
  const lines = useMemo(() => metrics.map(metric => ({
    ...metric,
    label: t(`timeline.adv.${metric.key}`),
    points: data ? teamAdvantagePoints(data, metric.key, end) : [],
    directionColors: metric.key === 'gold',
  })), [data, end, t])
  const events = useMemo(() => data ? timelineEvents(data, end).filter(event => event.type !== 'kill').slice(-6) : [], [data, end])
  const present = lines.filter(line => line.points.length > 0)
  const selected = present.find(line => line.key === focus) ?? present[0]
  const numbers = useMemo(() => new Intl.NumberFormat(locale, { signDisplay: 'exceptZero' }), [locale])
  return (
    <section className="match-overview-chart panel" aria-labelledby={id}>
      <h2 id={id}>{t('timeline.adv')}</h2>
      {present.length > 0 && (
        <ul className="overview-chart__summary">
          {present.map(line => {
            const latest = line.points[line.points.length - 1]
            return <li key={line.id} style={{ borderColor: line.color }}>
              {line.label} <strong>{numbers.format(latest.value)}</strong> <time>{formatClock(latest.time)}</time>
            </li>
          })}
        </ul>
      )}
      {present.length > 1 && selected && (
        <RadioSelector legend={t('match.overview.focus')} variant="glass" value={selected.key}
          options={present.map(line => ({ value: line.key, label: line.label }))} onChange={setFocus} />
      )}
      <MatchTimeChart lines={lines} focus={selected?.id ?? null} title={t('timeline.adv')} end={end}
        animationKey={`${match.match_id}:${end}`} advantage overview />
      {events.length > 0 && (
        <div className="overview-chart__events">
          <h3>{t('match.overview.events')}</h3>
          <ul>
            {events.map((event, index) => (
              <li key={event.time + '-' + index}>
                <time>{formatClock(event.time)}</time>
                <span>{t(`timeline.${event.type}`)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
