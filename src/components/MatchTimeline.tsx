import { useState } from 'react'
import { useI18n } from '../i18n/I18nContext'
import { formatClock } from '../i18n/formatters'
import { heroInfo } from '../lib/heroes'
import { HERO_CATALOG } from '../lib/heroCatalog'
import { advantageTimes, periodPoints, playerMetrics, timelineEvents, type Point } from '../lib/matchTimeline'
import type { NormalizedMatch } from '../types/match'
import HeroAvatar from './HeroAvatar'
import '../styles/matchTimeline.css'

const panels = ['events', 'adv', 'gold_t', 'xp_t', 'levels', 'lh_t', 'networth_t', 'hero_damage_t', 'hero_healing_t'] as const
const lanes = ['profile.lane.safe', 'profile.lane.mid', 'profile.lane.off', 'profile.lane.jungle'] as const
const colors = ['#66d9dd', '#ffb264', '#a99fff', '#ff84ac', '#91de82', '#f6d85e', '#83b5ff', '#ffa994', '#c9d7e9', '#e09ce3']
const heroNames = new Map(Object.values(HERO_CATALOG).map(hero => [
  'npc_dota_hero_' + hero.slug.replace(/\.png$/, ''), hero.name,
]))

interface Line {
  id: number
  label: string
  points: Point[]
  color: string
}

export function TimeChart({ lines, focus, title, end }: {
  lines: Line[]
  focus: number | null
  title: string
  end: number
}) {
  const { t } = useI18n()
  const [cursor, setCursor] = useState<number | null>(null)
  const times = [...new Set(lines.flatMap(line => line.points.map(p => p.time)))].sort((a, b) => a - b)
  if (!times.length) return <p role="status">{t('timeline.empty')}</p>
  const first = times[0], last = times[times.length - 1]
  const selected = cursor !== null && times.includes(cursor) ? cursor : first
  let min = 0
  let max = 1
  for (const line of lines) {
    for (const point of line.points) {
      min = Math.min(min, point.value)
      max = Math.max(max, point.value)
    }
  }
  const lastExpected = Number.isFinite(end) ? end : last
  const expectedCount = Math.floor(lastExpected / 60) + 1
  const incomplete = lines.some(line => line.points.length < expectedCount)
  const x = (time: number) => 68 + 690 * (time - first) / Math.max(60, last - first)
  const y = (value: number) => 164 - 148 * (value - min) / (max - min)
  return <figure className="match-timechart">
    <svg viewBox="0 0 780 194" role="img" aria-label={title} preserveAspectRatio="none"
      onPointerMove={event => {
        const rect = event.currentTarget.getBoundingClientRect()
        const target = first + (((event.clientX - rect.left) / rect.width * 780 - 68) / 690) * (last - first)
        setCursor(times.reduce((a, b) => Math.abs(b - target) < Math.abs(a - target) ? b : a))
      }}>
      {[min, max, ...(min < 0 && max > 0 ? [0] : [])].map(value => <g key={value}>
        <line x1="68" x2="758" y1={y(value)} y2={y(value)} className="timeline-grid" />
        <text x="62" y={y(value) + 4} textAnchor="end">{value}</text>
      </g>)}
      <text x="68" y="187">{formatClock(first)}</text>
      {last !== first && <text x="758" y="187" textAnchor="end">{formatClock(last)}</text>}
      {lines.map(line => {
        const path = line.points.map((p, i) => (i && p.time - line.points[i - 1].time === 60 ? 'L' : 'M') + x(p.time) + ' ' + y(p.value)).join(' ')
        return <g key={line.id} opacity={focus === null || focus === line.id ? 1 : 0.23}>
          <path d={path} fill="none" stroke={line.color} strokeWidth={focus === line.id ? 4 : 2} />
          {line.points.map(p => <circle key={p.time} cx={x(p.time)} cy={y(p.value)} r={p.time === selected ? 4 : 1.8} fill={line.color} />)}
        </g>
      })}
      <line x1={x(selected)} x2={x(selected)} y1="14" y2="166" stroke="currentColor" strokeDasharray="3 4" />
    </svg>
    <figcaption>
      <label>{t('timeline.minute')} · {formatClock(selected)}
        <input type="range" min={0} max={times.length - 1} value={times.indexOf(selected)}
          aria-valuetext={formatClock(selected)} onChange={e => setCursor(times[Number(e.target.value)])} />
      </label>
      {incomplete && <p>{t('timeline.gaps')}</p>}
      <ul className="timeline-values">{lines.map(line => <li key={line.id}>
        <i style={{ background: line.color }} />{line.label} · {line.points.find(p => p.time === selected)?.value ?? t('timeline.noPoint')}
      </li>)}</ul>
    </figcaption>
  </figure>
}

export default function MatchTimeline({ match }: { match: NormalizedMatch }) {
  const { t } = useI18n()
  const [panel, setPanel] = useState<typeof panels[number]>('events')
  const [early, setEarly] = useState(false)
  const [focus, setFocus] = useState<number | null>(null)
  const [lane, setLane] = useState(0)
  const end = Math.min(match.duration ?? Infinity, early ? 900 : Infinity)
  const data = match.timeline
  const players = match.players.filter(p => !lane || p.lane_role === lane)
  const laneOptions = lanes.map((label, i) => ({ label, value: i + 1 })).filter(l => match.players.some(p => p.lane_role === l.value))
  const label = (slot: number) => {
    const id = match.players.find(p => p.player_slot === slot)?.hero_id
    return (id && heroInfo(id)?.name) || '#' + slot
  }
  const lines: Line[] = []
  if (data && panel === 'adv') {
    const times = advantageTimes(data)
    for (const [i, key] of (['radiant_gold_adv', 'radiant_xp_adv'] as const).entries()) {
      const values = data[key]
      lines.push({
        id: i, label: t(i === 0 ? 'timeline.gold_t' : 'timeline.xp_t'), color: colors[i],
        points: values.length === times.length ? periodPoints(times, values, end) : []
      })
    }
  } else if (data && panel !== 'adv' && panel !== 'events' && panel !== 'levels') {
    for (const p of players) {
      const raw = data.players.find(row => row.player_slot === p.player_slot)
      lines.push({
        id: p.player_slot, label: label(p.player_slot), color: colors[match.players.indexOf(p) % colors.length],
        points: raw ? periodPoints(raw.times, raw[panel], end) : []
      })
    }
  }
  const events = data && panel === 'events' ? timelineEvents(data, end) : []
  const isPlayerPanel = playerMetrics.some(key => key === panel)
  return <section className="timeline-panel panel" aria-labelledby="match-timeline-title">
    <header><h2 id="match-timeline-title">{t('timeline.title')}</h2>
      <div className="timeline-controls">{[false, true].map(short => <button type="button" key={String(short)}
        aria-pressed={early === short} onClick={() => setEarly(short)}>{t(short ? 'timeline.early' : 'timeline.full')}</button>)}</div>
    </header>
    <div className="timeline-controls">{panels.map(key => <button type="button" key={key} aria-pressed={panel === key}
      onClick={() => setPanel(key)}>{t(`timeline.${key}`)}</button>)}</div>
    <h3>{t(`timeline.${panel}`)}</h3>
    {panel === 'events' && (events.length ? <ol className="timeline-events">{events.map((e, i) => <li key={i}>
      <time>{formatClock(e.time)}</time> {t(`timeline.${e.type}`)} {e.slot !== undefined && label(e.slot)}
      {e.type === 'kill' ? ' → ' + (heroNames.get(e.detail) ?? e.detail) : ' ' + e.detail.replace(/^npc_dota_/, '').replace(/_/g, ' ')}
    </li>)}</ol> : <p>{t('timeline.noEvents')}</p>)}
    {panel === 'levels' && <p>{t('timeline.noLevels')}</p>}
    {panel === 'adv' && <p>{t('timeline.direction')}</p>}
    {isPlayerPanel && <>
      {laneOptions.length > 0 && <label>{t('timeline.lane')} <select value={lane} onChange={e => { setLane(Number(e.target.value)); setFocus(null) }}>
        <option value={0}>{t('timeline.all')}</option>{laneOptions.map(l => <option key={l.value} value={l.value}>{t(l.label)}</option>)}
      </select></label>}
      <div className="timeline-controls" role="group" aria-label={t('timeline.series')}>{players.map(p => <button type="button" key={p.player_slot}
        aria-pressed={focus === p.player_slot} onClick={() => setFocus(focus === p.player_slot ? null : p.player_slot)}>
        {p.hero_id !== null && <HeroAvatar heroId={p.hero_id} />} {label(p.player_slot)}
      </button>)}</div>
    </>}
    {(panel === 'adv' || isPlayerPanel) && <TimeChart key={panel} title={t(`timeline.${panel}`)} lines={lines} focus={isPlayerPanel ? focus : null} end={end} />}
  </section>
}
