import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useI18n } from '../i18n/I18nContext'
import { formatClock } from '../i18n/formatters'
import type { Point } from '../lib/matchTimeline'
import HeroAvatar from './HeroAvatar'

export interface ChartLine {
  id: number
  label: string
  heroId?: number | null
  color: string
  points: Point[]
  directionColors?: boolean
}

const RADIANT = '#70dfaa'
const DIRE = '#ff8996'
const LEFT = 62
const RIGHT = 780
const TOP = 18
const BOTTOM = 300
const WIDTH = 800
const useReadoutLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

function readoutPositions(list: HTMLUListElement) {
  const origin = list.getBoundingClientRect()
  return new Map(Array.from(list.children, row => {
    const rect = row.getBoundingClientRect()
    return [row, { x: rect.left - origin.left, y: rect.top - origin.top }] as const
  }))
}

export function chartSamples(points: Point[]) {
  return new Map(points.map((point, index) => {
    const previous = points[index - 1]
    return [point.time, {
      value: point.value,
      delta: previous && point.time - previous.time === 60 ? point.value - previous.value : null,
    }]
  }))
}

export function nearestSampleIndex(times: number[], target: number): number {
  let first = 0
  let last = times.length - 1
  while (first < last) {
    const middle = Math.floor((first + last) / 2)
    if (times[middle] < target) first = middle + 1
    else last = middle
  }
  return first > 0 && target - times[first - 1] <= times[first] - target ? first - 1 : first
}

export function advantageLeader(value: number): 'radiant' | 'dire' | 'tie' {
  return value > 0 ? 'radiant' : value < 0 ? 'dire' : 'tie'
}

function preparePlot(lines: ChartLine[], area: boolean) {
  const times = [...new Set(lines.flatMap(line => line.points.map(point => point.time)))].sort((a, b) => a - b)
  let min = 0
  let max = 0
  for (const { points } of lines) {
    for (const { value } of points) {
      min = Math.min(min, value)
      max = Math.max(max, value)
    }
  }

  const first = times[0] ?? 0
  const last = times[times.length - 1] ?? first
  const span = Math.max(60, last - first)
  const x = (time: number) => LEFT + (RIGHT - LEFT) * (time - first) / span
  const y = (value: number) => BOTTOM - (BOTTOM - TOP) * (value - min) / (max - min || 1)
  const series = lines.map(line => {
    const segments: Point[][] = []
    if (area && line.directionColors) {
      for (const point of line.points) {
        const segment = segments[segments.length - 1]
        const previous = segment?.[segment.length - 1]
        if (previous && point.time - previous.time === 60) segment.push(point)
        else segments.push([point])
      }
    }
    const areaPath = segments.filter(segment => segment.length > 1).map(segment =>
      'M' + x(segment[0].time) + ' ' + y(0) + ' ' +
      segment.map(point => 'L' + x(point.time) + ' ' + y(point.value)).join(' ') +
      ' L' + x(segment[segment.length - 1].time) + ' ' + y(0) + ' Z'
    ).join(' ')
    return {
      ...line,
      areaPath,
      samples: chartSamples(line.points),
      path: line.points.map((point, index) => {
        const command = index > 0 && point.time - line.points[index - 1].time === 60 ? 'L' : 'M'
        return command + x(point.time) + ' ' + y(point.value)
      }).join(' '),
      isolated: line.points.filter((point, index) =>
        point.time - (line.points[index - 1]?.time ?? -Infinity) !== 60 &&
        (line.points[index + 1]?.time ?? Infinity) - point.time !== 60),
    }
  })
  const ticks = max > min ? [min, max] : [min]
  if (min < 0 && max > 0) ticks.push(0)
  else if (max - min > 2) ticks.push(Math.round((max + min) / 2))
  const clockTicks = [...new Set([first, times[Math.floor(times.length / 2)] ?? first, last])]
  return { first, span, x, y, series, times, ticks, clockTicks }
}

export default function TimeChart({ lines, focus, title, end, animationKey, advantage = false, overview = false }: {
  lines: ChartLine[]
  focus: number | null
  title: string
  end: number
  animationKey: string
  advantage?: boolean
  overview?: boolean
}) {
  const { t, locale } = useI18n()
  const [cursor, setCursor] = useState<number | null>(null)
  const [hovering, setHovering] = useState(false)
  const readout = useRef<HTMLUListElement>(null)
  const previousRows = useRef<ReturnType<typeof readoutPositions> | null>(null)
  const rowAnimations = useRef(new WeakMap<Element, Animation>())
  const id = useId()
  const plot = useMemo(() => preparePlot(lines, overview), [lines, overview])
  const numbers = useMemo(() => new Intl.NumberFormat(locale), [locale])
  const signed = useMemo(() => new Intl.NumberFormat(locale, { signDisplay: 'exceptZero' }), [locale])
  const { first, span, x, y, times, series, ticks, clockTicks } = plot
  const selectedIndex = cursor === null ? 0 : nearestSampleIndex(times, cursor)
  const selected = times[selectedIndex]

  useReadoutLayoutEffect(() => {
    const before = previousRows.current
    previousRows.current = null
    const list = readout.current
    if (!before || !list) return

    // Resume from the positions currently on screen, even during a quick scrub.
    for (const row of list.children) rowAnimations.current.get(row)?.cancel()
    const after = readoutPositions(list)
    for (const [row, next] of after) {
      const old = before.get(row)
      if (!old) continue
      const dx = old.x - next.x
      const dy = old.y - next.y
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue
      rowAnimations.current.set(row, row.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
        { duration: 240, easing: 'ease-out' },
      ))
    }
  }, [selected])

  if (!times.length) return <p role="status">{t('timeline.empty')}</p>

  const incomplete = series.some(line => line.samples.size < Math.floor((Number.isFinite(end) ? end : times[times.length - 1]) / 60) + 1)
  const activeX = x(selected)
  const activeLeft = activeX < WIDTH / 2
  const float = hovering
  const timeLabel = formatClock(selected)
  const rows = series.map(line => ({ line, sample: line.samples.get(selected) }))
  if (!advantage) {
    rows.sort((a, b) => {
      if (a.sample === undefined) return b.sample === undefined ? 0 : 1
      if (b.sample === undefined) return -1
      return b.sample.value - a.sample.value
    })
  }
  const hasDeltas = (!advantage || overview) && rows.some(({ sample }) => sample?.delta != null)

  const selectTime = (time: number, animate = true) => {
    if (time === selected) return
    const list = readout.current
    if (animate && !advantage && list && window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      previousRows.current = readoutPositions(list)
    }
    setCursor(time)
  }

  const snapPointer = (rect: DOMRect, clientX: number, animate = true) => {
    if (rect.width === 0) return
    const svgX = (clientX - rect.left) / rect.width * WIDTH
    const target = first + (svgX - LEFT) * span / (RIGHT - LEFT)
    selectTime(times[nearestSampleIndex(times, target)], animate)
  }

  return (
    <figure className={overview ? 'match-timechart match-timechart--overview' : 'match-timechart'}>
      <div className="match-timechart__plot" data-inspecting={float}>
        <svg viewBox={`0 0 ${WIDTH} 332`} role="img" aria-label={title} preserveAspectRatio="none"
          onPointerMove={event => {
            if (event.pointerType === 'touch') return
            setHovering(true)
            snapPointer(event.currentTarget.getBoundingClientRect(), event.clientX, hovering)
          }}
          onPointerLeave={() => setHovering(false)}
          onClick={event => {
            snapPointer(event.currentTarget.getBoundingClientRect(), event.clientX)
          }}
        >
          {advantage && <defs>
            <clipPath id={id + '-positive'}><rect width={WIDTH} height={y(0)} /></clipPath>
            <clipPath id={id + '-negative'}><rect y={y(0)} width={WIDTH} height={332 - y(0)} /></clipPath>
          </defs>}
          {ticks.map(value => <g key={value}>
            <line x1={LEFT} x2={RIGHT} y1={y(value)} y2={y(value)} className="timeline-grid" data-zero={value === 0} />
            <text x={LEFT - 8} y={y(value) + 4} textAnchor="end">{numbers.format(value)}</text>
          </g>)}
          {clockTicks.map((time, index) => <text key={time} x={x(time)} y="322"
            textAnchor={index === 0 ? 'start' : index === clockTicks.length - 1 ? 'end' : 'middle'}
            >{formatClock(time)}</text>)}
          <g className="match-timechart__series" key={animationKey}>
            {series.map(line => (
              <g key={line.id} opacity={focus === null || focus === line.id ? 1 : 0.52}>
                {advantage && (!overview || line.directionColors) ? (
                  <>
                    {line.areaPath && <>
                      <path d={line.areaPath} fill={RADIANT} clipPath={`url(#${id}-positive)`} className="match-timechart__area" />
                      <path d={line.areaPath} fill={DIRE} clipPath={`url(#${id}-negative)`} className="match-timechart__area" />
                    </>}
                    <path d={line.path} stroke={RADIANT} clipPath={`url(#${id}-positive)`} className="match-timechart__line" data-focus={focus === line.id} />
                    <path d={line.path} stroke={DIRE} clipPath={`url(#${id}-negative)`} className="match-timechart__line" data-focus={focus === line.id} />
                  </>
                ) : <path d={line.path} stroke={line.color} data-focus={focus === line.id} className="match-timechart__line" />}
                {line.isolated.map(point => (
                  <circle key={point.time} cx={x(point.time)} cy={y(point.value)} r={3}
                    fill={advantage && (!overview || line.directionColors) ? point.value < 0 ? DIRE : RADIANT : line.color} />
                ))}
              </g>
            ))}
          </g>
          <line x1={activeX} x2={activeX} y1={TOP} y2={BOTTOM} className="match-timechart__crosshair"
            data-time={selected} />
          {series.map(line => {
            const sample = line.samples.get(selected)
            if (sample === undefined) return null
            return <circle key={line.id} cx={activeX} cy={y(sample.value)} r={focus === line.id ? 5 : 3.8}
              fill={advantage && (!overview || line.directionColors) ? sample.value < 0 ? DIRE : RADIANT : line.color} className="match-timechart__point" />
          })}
        </svg>
        <div className="match-timechart__readout-slot">
          <div className="match-timechart__readout" data-side={activeLeft ? 'right' : 'left'}
            style={{ '--chart-cursor': (activeX / WIDTH * 100) + '%' } as CSSProperties}>
            <div className="match-timechart__readout-head">
              <strong><time>{timeLabel}</time></strong>
              <span>{t('timeline.minute')}</span>
            </div>
            <ul className="timeline-values" ref={readout}>
              {rows.map(({ line, sample }) => {
                const leader = advantage && sample ? advantageLeader(sample.value) : null
                const color = !overview || line.directionColors
                    ? leader === 'dire' ? DIRE : leader === 'radiant' ? RADIANT : line.color
                    : line.color
                return (
                  <li key={line.id} data-focus={focus === line.id}>
                    <i style={{ background: color }} aria-hidden="true" />
                    {line.heroId != null && <span className="timeline-values__portrait" aria-hidden="true"><HeroAvatar heroId={line.heroId} /></span>}
                    <span className="timeline-values__name">{overview && leader ? `${line.label} · ${t(`timeline.lead.${leader}`)}` : leader ? t(`timeline.lead.${leader}`) : line.label}</span>
                    <strong>{sample === undefined ? t('timeline.noPoint') : (advantage ? signed : numbers).format(sample.value)}</strong>
                    {hasDeltas && <span className="timeline-values__delta">
                      {sample?.delta == null ? '—' : signed.format(sample.delta)}
                    </span>}
                  </li>
                )
              })}
            </ul>
            {hasDeltas && <small>{t('timeline.delta')}</small>}
          </div>
        </div>
      </div>
      <figcaption>
        <label htmlFor={id}>{t('timeline.minute')} <strong>{timeLabel}</strong></label>
        <input id={id} type="range" min={0} max={times.length - 1} value={selectedIndex}
          aria-valuetext={timeLabel}
          onChange={event => selectTime(times[Number(event.target.value)])} />
        <p className="stub__hint">{incomplete ? t('timeline.gaps') : t('timeline.inspect')}</p>
      </figcaption>
    </figure>
  )
}
