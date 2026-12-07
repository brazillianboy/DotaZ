import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { useI18n } from '../i18n/I18nContext'
import { formatPercentValue } from '../i18n/formatters'
import { heroIconUrl, heroName } from '../lib/heroes'
import {
  aggregatePlayerTrends, POSITION_LABELS, trendHeroColor, trendPoint, trendSectorIconSize, trendSectorPath, trendsWinRate,
  type TrendMatch, type TrendPosition, type TrendSegment,
} from '../lib/playerTrends'
import HeroAvatar from './HeroAvatar'
import RadioSelector from './RadioSelector'
import './PlayerTrendsRing.css'

type Kind = 'hero' | 'position'
type Target = { kind: Kind; key: number }
type Anchor = { left: number; right: number; top: number; bottom: number }
const positionColors = ['#9294a6', '#77b2be', '#c4a471', '#b384a4', '#91a5bd', '#8eb8a1']
// Original glyphs for carry, mid, offlane, soft support and hard support.
const positionPaths = [
  'M8 8a4 4 0 1 1 6 3.5c-1.6 1-2 2-2 3.5M12 19h.01',
  'M5 19l4-4m-2-2 4 4m-1-3 8-8 2-2v5l-8 8',
  'M3 19 19 3M5 8v-3h3m8 14h3v-3M12 8l4 4-4 4-4-4z',
  'M12 3 5 6v5c0 4 3 7 7 10 4-3 7-6 7-10V6zM9 12l2 2 4-4',
  'M3 12c4-5 14-5 18 0-4 5-14 5-18 0zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  'M12 20 5 13a4 4 0 0 1 7-4 4 4 0 0 1 7 4zM12 10v5m-2.5-2.5h5',
]
const same = (a: Target | null, b: Target) => a?.kind === b.kind && a.key === b.key

function PositionIcon({ position, label }: { position: number; label: string }) {
  return <svg viewBox="0 0 24 24" role="img" aria-label={label} className="trends-position-icon">
    <path d={positionPaths[position]} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}

function HeroSectorIcon({ id, name, x, y, size }: { id: number; name: string; x: number; y: number; size: number }) {
  const [failed, setFailed] = useState(false)
  const icon = heroIconUrl(id)
  return <svg x={x - size / 2} y={y - size / 2} width={size} height={size} viewBox="0 0 40 40" className="trend-ring__icon">
    <circle cx="20" cy="20" r="20" fill="#141621" opacity=".8" />
    {icon && !failed
      ? <image href={icon} width="40" height="40" onError={() => setFailed(true)}><title>{name}</title></image>
      : <text x="20" y="25" textAnchor="middle" fill="#e1dfeb" fontSize="16">{heroName(id)?.slice(0, 2) ?? '?'}</text>}
  </svg>
}

export default function PlayerTrendsRing({ accountId, matches, positions, unavailable }: {
  accountId: number
  matches: readonly TrendMatch[]
  positions: readonly TrendPosition[]
  unavailable: boolean
}) {
  const { t, locale } = useI18n()
  const uid = useId()
  const [window, setWindow] = useState<'25' | '100'>('25')
  const [hovered, setHovered] = useState<Target | null>(null)
  const [focused, setFocused] = useState<Target | null>(null)
  const [selected, setSelected] = useState<Target | null>(null)
  const [anchor, setAnchor] = useState<Anchor>()
  const clearFocusDetails = useRef(false)
  const section = useRef<HTMLElement>(null)
  const chart = useRef<SVGSVGElement>(null)
  const light = useRef<SVGRadialGradientElement>(null)
  const tooltip = useRef<HTMLElement>(null)
  const frame = useRef(0)
  const model = useMemo(() => aggregatePlayerTrends(matches, positions, window === '25' ? 25 : 100), [matches, positions, window])
  const active = selected ?? hovered ?? focused
  const segment = active && (active.kind === 'hero' ? model.heroes : model.positions).find(row => row.key === active.key)

  function clear() {
    setHovered(null)
    setFocused(null)
    setSelected(null)
  }

  useEffect(() => {
    if (!selected) return
    const dismiss = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Node && !section.current?.contains(event.target) && !tooltip.current?.contains(event.target)) clear()
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [selected])

  useEffect(() => {
    if (!active) return
    const locate = () => {
      const sector = chart.current?.querySelector(`[data-kind="${active.kind}"][data-key="${active.key}"]`)
      const box = sector?.getBoundingClientRect()
      if (!box) return
      const { left, right, top, bottom } = box
      setAnchor({ left, right, top, bottom })
    }
    locate()
    globalThis.addEventListener('resize', locate)
    globalThis.addEventListener('scroll', locate, true)
    return () => {
      globalThis.removeEventListener('resize', locate)
      globalThis.removeEventListener('scroll', locate, true)
    }
  }, [active, window])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  function resetLight() {
    cancelAnimationFrame(frame.current)
    frame.current = 0
    light.current?.setAttribute('cx', '145')
    light.current?.setAttribute('cy', '106')
  }

  function moveLight(event: PointerEvent<SVGSVGElement>) {
    if (event.pointerType === 'touch' || globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const { clientX, clientY } = event
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      const svg = chart.current
      const matrix = svg?.getScreenCTM()
      if (!svg || !matrix) return
      const point = svg.createSVGPoint()
      point.x = clientX
      point.y = clientY
      const local = point.matrixTransform(matrix.inverse())
      light.current?.setAttribute('cx', String(local.x))
      light.current?.setAttribute('cy', String(local.y))
    })
  }

  const label = (kind: Kind, key: number) => kind === 'hero'
    ? key === 0 ? t('profile.trends.unknownHero') : heroName(key) ?? t('profile.heroUnknown', { id: key })
    : t(`profile.trends.position.${POSITION_LABELS[key]}`)
  const color = (kind: Kind, key: number) => kind === 'hero' ? trendHeroColor(key) : positionColors[key]
  const badge = (kind: Kind, key: number) => kind === 'hero'
    ? key === 0 ? <span className="trends-unknown-hero" aria-hidden="true">?</span> : <HeroAvatar key={key} heroId={key} />
    : <PositionIcon position={key} label={label(kind, key)} />

  function renderRing(rows: TrendSegment[], kind: Kind, inner: number, outer: number) {
    let angle = 0
    return rows.map(row => {
      const start = angle
      const sweep = row.count * 360 / model.total
      angle += sweep
      const gap = rows.length > 1 ? Math.min(.6, sweep / 8) : 0
      const path = trendSectorPath(inner, outer, start + gap, angle - gap)
      const { x, y } = trendPoint((inner + outer) / 2, start + sweep / 2)
      const size = trendSectorIconSize(inner, outer, sweep - 2 * gap, kind === 'hero' ? 41 : 31)
      const target = { kind, key: row.key }
      const current = same(active, target)
      const related = !active || !segment || current || (active.kind !== kind && segment.related.has(row.key))
      const name = label(kind, row.key)
      const tint = color(kind, row.key)
      const clipId = `${uid}-${kind}-${row.key}`
      const toggle = () => {
        setSelected(same(selected, target) ? null : target)
        setHovered(null)
        setFocused(null)
      }
      return <g key={row.key} className="trend-ring__sector" data-kind={kind} data-key={row.key}
        data-active={current} data-related={related} role="button" tabIndex={0} aria-pressed={same(selected, target)}
        aria-label={t('profile.trends.sector', { name, count: row.count, wins: row.wins, losses: row.losses })}
        aria-describedby={current && segment && anchor ? `${uid}-details` : undefined}
        onPointerEnter={event => { if (event.pointerType !== 'touch') setHovered(target) }}
        onPointerLeave={() => setHovered(null)}
        onFocus={() => { if (!clearFocusDetails.current) setFocused(target) }} onBlur={() => setFocused(null)}
        onClick={toggle}
        onKeyDown={event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            toggle()
          }
        }}>
        <clipPath id={clipId}><path d={path} /></clipPath>
        <path className="trend-ring__arc" d={path} fill={tint} style={{ color: tint }} />
        <path className="trend-ring__shade" d={path} fill={`url(#${uid}-shade)`} />
        <path className="trend-ring__highlight" d={path} fill={`url(#${uid}-spot)`} />
        {size > 0 && <g clipPath={`url(#${clipId})`} pointerEvents="none">
          {kind === 'hero' ? <HeroSectorIcon id={row.key} name={name} x={x} y={y} size={size} />
            : <svg x={x - size / 2} y={y - size / 2} width={size} height={size} viewBox="0 0 24 24"
              className="trend-ring__icon" role="img" aria-label={name}>
              <circle cx="12" cy="12" r="12" fill="#151823" />
              <path d={positionPaths[row.key]} fill="none" stroke="#edf0f7" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>}
        </g>}
      </g>
    })
  }

  const closeDetails = () => {
    clear()
    const origin = selected ?? active
    const button = chart.current?.querySelector<SVGElement>(`[data-kind="${origin?.kind}"][data-key="${origin?.key}"]`)
    clearFocusDetails.current = true
    button?.focus()
    clearFocusDetails.current = false
  }
  const escape = (event: { key: string; preventDefault(): void; stopPropagation(): void }) => {
    if (event.key !== 'Escape' || !active) return
    event.preventDefault()
    event.stopPropagation()
    closeDetails()
  }
  const heading = label(active?.kind ?? 'position', active?.key ?? 0)
  const otherKind = active?.kind === 'hero' ? 'position' : 'hero'
  const winRate = segment ? trendsWinRate(segment) : null
  const viewportWidth = anchor ? document.documentElement.clientWidth : 0
  const useLeft = anchor && viewportWidth - anchor.right < 293 && anchor.left >= 293
  const fitsSide = anchor && (useLeft || viewportWidth - anchor.right >= 293)
  const side = anchor ? (useLeft ? anchor.left - 281 : anchor.right + (fitsSide ? 8 : -32)) : 12

  return <section ref={section} className="player-trends panel" aria-labelledby={`${uid}-heading`}
    onKeyDown={escape} data-account={accountId}>
    <header className="trends-heading">
      <h2 id={`${uid}-heading`}>{t('profile.trends.title')}</h2>
      <RadioSelector variant="glass" legend={t('profile.trends.sample')} value={window}
        options={[{ value: '25', label: t('profile.trends.sample25') }, { value: '100', label: t('profile.trends.sample100') }]}
        onChange={value => { clear(); setWindow(value) }} />
    </header>
    {!model.total ? <p className="trends-empty">{t(unavailable ? 'profile.trends.unavailable' : 'profile.trends.empty')}</p> : <>
      <svg ref={chart} className="trends-chart" viewBox="0 0 440 440" role="group"
        aria-label={t('profile.trends.chart')} onPointerMove={moveLight}
        onPointerLeave={() => { setHovered(null); resetLight() }}>
        <defs>
          <radialGradient id={`${uid}-shade`} gradientUnits="userSpaceOnUse" cx="142" cy="96" r="396">
            <stop stopColor="#0d0e17" stopOpacity=".25" />
            <stop offset="1" stopColor="#0d0e17" stopOpacity=".74" />
          </radialGradient>
          <radialGradient ref={light} id={`${uid}-spot`} gradientUnits="userSpaceOnUse" cx="145" cy="106" r="153">
            <stop stopColor="#fff4ff" stopOpacity=".29" />
            <stop offset=".54" stopColor="#fff4ff" stopOpacity=".09" />
            <stop offset="1" stopColor="#fff4ff" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="220" cy="220" r="203" fill="#101019" stroke="#37313f" />
        <circle cx="220" cy="220" r="128" fill="none" stroke="#39333e" />
        <g key={window} className="trends-rings">
          {renderRing(model.heroes, 'hero', 134, 197)}
          {renderRing(model.positions, 'position', 66, 122)}
        </g>
        <circle cx="220" cy="220" r="62" fill="#11121b" stroke="#39333e" />
        <text x="220" y="222" className="trends-center-number" textAnchor="middle">{model.total}</text>
        <text x="220" y="243" className="trends-center-label" textAnchor="middle">{t('profile.trends.center')}</text>
      </svg>
      <p className="trends-summary" aria-live="polite">
        {t('profile.trends.summary', { count: model.total, known: model.total - (model.positions.find(row => row.key === 0)?.count ?? 0) })}
      </p>
    </>}
    {active && segment && anchor && createPortal(
      <aside ref={tooltip} id={`${uid}-details`} className="trends-tooltip" data-pinned={!!selected}
        aria-label={heading} onKeyDown={escape} style={{
          left: Math.max(12, Math.min(side, viewportWidth - 285)),
          top: Math.max(12, Math.min(anchor.top + (fitsSide ? 20 : 66), globalThis.innerHeight - 322)),
        }}>
        <header className="trends-tooltip-heading">
          <i style={{ backgroundColor: color(active.kind, active.key) }} aria-hidden="true" />
          {badge(active.kind, active.key)}<strong>{heading}</strong>
          {selected && <button type="button" className="trends-close" onClick={closeDetails} aria-label={t('profile.trends.close')}>×</button>}
        </header>
        <dl className="trends-stats">
          <div><dt>{t('profile.trends.matches')}</dt><dd>{segment.count}</dd></div>
          <div><dt>{t('profile.trends.wins')}</dt><dd>{segment.wins}</dd></div>
          <div><dt>{t('profile.trends.losses')}</dt><dd>{segment.losses}</dd></div>
          <div><dt>{t('profile.trends.winRate')}</dt><dd>{winRate === null ? '—' : formatPercentValue(winRate, locale)}</dd></div>
        </dl>
        {segment.unknown > 0 && <p className="trends-note">{t('profile.trends.unknownOutcome', { count: segment.unknown })}</p>}
        <h3>{t(otherKind === 'hero' ? 'profile.trends.heroes' : 'profile.trends.positions')}</h3>
        <ul className="trends-breakdown">
          {[...segment.related].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([key, count]) =>
            <li key={key}>{badge(otherKind, key)} <span>{label(otherKind, key)}</span><strong>{count}</strong></li>)}
        </ul>
      </aside>, document.body)}
  </section>
}
