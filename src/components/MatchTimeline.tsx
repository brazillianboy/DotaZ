import { useMemo, useState } from 'react'
import { useI18n } from '../i18n/I18nContext'
import { formatClock } from '../i18n/formatters'
import { heroName } from '../lib/heroes'
import { HERO_CATALOG } from '../lib/heroCatalog'
import { periodPoints, playerMetrics, teamAdvantagePoints, timelineEvents } from '../lib/matchTimeline'
import type { NormalizedMatch } from '../types/match'
import HeroAvatar from './HeroAvatar'
import TimeChart, { type ChartLine } from './MatchTimeChart'
import RadioSelector from './RadioSelector'
import '../styles/matchTimeline.css'

const panels = ['events', 'adv', ...playerMetrics, 'levels'] as const
const lanes = ['profile.lane.safe', 'profile.lane.mid', 'profile.lane.off', 'profile.lane.jungle'] as const
const teams = ['all', 'radiant', 'dire'] as const
const colors = ['#66d9dd', '#ffb264', '#a99fff', '#ff84ac', '#91de82', '#f6d85e', '#83b5ff', '#ffa994', '#c9d7e9', '#e09ce3']
const heroNames = new Map(Object.values(HERO_CATALOG).map(hero => [
  'npc_dota_hero_' + hero.slug.replace(/\.png$/, ''), hero.name,
]))

export default function MatchTimeline({ match, selectedSlot }: { match: NormalizedMatch; selectedSlot: number | null }) {
  const { t } = useI18n()
  const [panel, setPanel] = useState<typeof panels[number]>('adv')
  const [period, setPeriod] = useState<'full' | 'early'>('full')
  const [advantage, setAdvantage] = useState<'gold' | 'xp'>('gold')
  const [team, setTeam] = useState<typeof teams[number]>('all')
  const [highlight, setHighlight] = useState<{ slot: number | null; reportSlot: number | null }>()
  const [lane, setLane] = useState(0)
  const end = Math.min(match.duration ?? Infinity, period === 'early' ? 900 : Infinity)
  const data = match.timeline
  const roster = useMemo(() => [...match.players].sort((a, b) => a.player_slot - b.player_slot).map((player, index) => ({
    player,
    label: heroName(player.hero_id) ?? t('team.heroUnknown', { id: player.hero_id ?? '—' }),
    color: colors[index % colors.length],
  })), [match.players, t])
  const players = useMemo(() => roster.filter(({ player }) =>
    (team === 'all' || player.team === team) && (!lane || player.lane_role === lane)), [roster, team, lane])
  const laneOptions = lanes.map((label, i) => ({ label, value: i + 1 })).filter(option =>
    roster.some(({ player }) => player.lane_role === option.value && (team === 'all' || player.team === team)))
  const requestedFocus = highlight?.reportSlot === selectedSlot ? highlight.slot : selectedSlot
  const focus = players.some(({ player }) => player.player_slot === requestedFocus) ? requestedFocus : null
  const isPlayerPanel = panel !== 'adv' && panel !== 'events' && panel !== 'levels'
  const lines = useMemo<ChartLine[]>(() => {
    if (!data) return []
    if (panel === 'adv') {
      return [{
        id: 0, label: t(advantage === 'gold' ? 'timeline.gold_t' : 'timeline.xp_t'), color: '#c9d7e9',
        points: teamAdvantagePoints(data, advantage, end),
      }]
    }
    if (panel === 'events' || panel === 'levels') return []
    const bySlot = new Map(data.players.map(row => [row.player_slot, row]))
    return players.map(({ player, label, color }) => {
      const raw = bySlot.get(player.player_slot)
      return {
        id: player.player_slot, label, heroId: player.hero_id, color,
        points: raw ? periodPoints(raw.times, raw[panel], end) : [],
      }
    })
  }, [data, panel, advantage, end, players, t])
  const events = useMemo(() => data && panel === 'events' ? timelineEvents(data, end) : [], [data, panel, end])
  const metricOptions = panels.map(value => ({ value, label: t(`timeline.${value}`) }))
  const title = panel === 'adv' ? t(`timeline.adv.${advantage}`) : t(`timeline.${panel}`)

  return (
    <section className="timeline-panel panel" aria-labelledby="match-timeline-title">
      <header>
        <h2 id="match-timeline-title">{t('timeline.title')}</h2>
        <RadioSelector legend={t('timeline.period')} variant="glass" value={period}
          options={(['full', 'early'] as const).map(value => ({ value, label: t(`timeline.${value}`) }))}
          onChange={setPeriod} />
      </header>
      <div className="timeline-layout">
        <div className="timeline-metrics--desktop">
          <RadioSelector legend={t('timeline.metric')} variant="panther" value={panel}
            options={metricOptions} onChange={setPanel} />
        </div>
        <div className="timeline-metrics--mobile">
          <RadioSelector legend={t('timeline.metric')} variant="glass" value={panel}
            options={metricOptions} onChange={setPanel} />
        </div>
        <div className="timeline-main">
          <h3>{title}</h3>
          {panel === 'events' && (events.length ? <ol className="timeline-events">{events.map((event, i) => (
            <li key={i}>
              <time>{formatClock(event.time)}</time> {t(`timeline.${event.type}`)} {event.slot !== undefined &&
                roster.find(({ player }) => player.player_slot === event.slot)?.label}
              {event.type === 'kill' ? ' → ' + (heroNames.get(event.detail) ?? event.detail) :
                ' ' + event.detail.replace(/^npc_dota_/, '').replace(/_/g, ' ')}
            </li>
          ))}</ol> : <p role="status">{t('timeline.noEvents')}</p>)}
          {panel === 'levels' && <p role="status">{t('timeline.noLevels')}</p>}
          {panel === 'adv' && (
            <>
              <RadioSelector legend={t('timeline.adv')} variant="glass" value={advantage}
                options={(['gold', 'xp'] as const).map(value => ({ value, label: t(`timeline.adv.${value}`) }))}
                onChange={setAdvantage} />
              <p className="stub__hint">{t('timeline.direction')}</p>
            </>
          )}
          {isPlayerPanel && (
            <>
              <div className="timeline-filters">
                <RadioSelector legend={t('timeline.team')} variant="glass" value={team}
                  options={teams.map(value => ({ value, label: t(`timeline.team.${value}`) }))}
                  onChange={value => { setTeam(value); setLane(0) }} />
                {laneOptions.length > 0 && <label>{t('timeline.lane')}
                  <select value={lane} onChange={event => setLane(Number(event.target.value))}>
                    <option value={0}>{t('timeline.all')}</option>
                    {laneOptions.map(option => <option key={option.value} value={option.value}>{t(option.label)}</option>)}
                  </select>
                </label>}
              </div>
              <div className="timeline-controls" role="group" aria-label={t('timeline.series')}>
                {players.map(({ player, color, label }) => (
                  <button type="button" key={player.player_slot} aria-pressed={focus === player.player_slot}
                    onClick={() => setHighlight({ slot: focus === player.player_slot ? null : player.player_slot, reportSlot: selectedSlot })}>
                    <i style={{ background: color }} aria-hidden="true" />
                    {player.hero_id !== null && <span aria-hidden="true"><HeroAvatar heroId={player.hero_id} /></span>}{label}
                  </button>
                ))}
              </div>
            </>
          )}
          {(panel === 'adv' || isPlayerPanel) &&
            <TimeChart
              title={title}
              lines={lines}
              focus={isPlayerPanel ? focus : null}
              end={end}
              advantage={panel === 'adv'}
              animationKey={`${match.match_id}:${period}:${panel}:${panel === 'adv' ? advantage : `${team}:${lane}`}`}
            />}
        </div>
      </div>
    </section>
  )
}
