import { useId, useMemo, type ReactNode, type PointerEvent } from 'react'
import { useI18n } from '../i18n/I18nContext'
import type { TranslationKey } from '../i18n/translations'
import { kdaText } from '../i18n/viewLabels'
import { heroName } from '../lib/heroes'
import { groupPlayers } from '../lib/matchView'
import { hasBuildingData } from '../lib/buildings'
import type { NormalizedMatch, NormalizedPlayer } from '../types/match'
import BuildingsMap from './BuildingsMap'
import HeroAvatar from './HeroAvatar'
import MatchHeader from './MatchHeader'
import MatchOverviewChart from './MatchOverviewChart'
import PlayerStats from './PlayerStats'
import '../styles/matchOverview.css'

const laneRoles: Partial<Record<number, TranslationKey>> = {
  1: 'profile.lane.safe', 2: 'profile.lane.mid', 3: 'profile.lane.off', 4: 'profile.lane.jungle',
}
// Absolute lane codes from OpenDota's getLaneFromPosData.
const lanes = [{ id: 3, name: 'top' }, { id: 2, name: 'mid' }, { id: 1, name: 'bottom' }] as const

function followPointer(event: PointerEvent<HTMLButtonElement>) {
  if (event.pointerType === 'touch') return
  const card = event.currentTarget
  const bounds = card.getBoundingClientRect()
  card.style.setProperty('--card-x', (event.clientX - bounds.left) + 'px')
  card.style.setProperty('--card-y', (event.clientY - bounds.top) + 'px')
}

function PlayerCard({ player, selected, onSelect, numbers }: {
  player: NormalizedPlayer
  selected: boolean
  onSelect: (slot: number) => void
  numbers: Intl.NumberFormat
}) {
  const { t } = useI18n()
  const hero = heroName(player.hero_id) ?? t('team.heroUnknown', { id: player.hero_id ?? '—' })
  const role = player.lane_role === null ? undefined : laneRoles[player.lane_role]
  const metrics = [
    { label: 'team.columnNetWorth', value: player.net_worth },
    { label: 'team.columnGpm', value: player.gold_per_min },
    { label: 'team.columnXpm', value: player.xp_per_min },
  ] as const
  return (
    <li>
      <button type="button" className="overview-player" aria-pressed={selected}
        onClick={() => onSelect(player.player_slot)} onPointerMove={followPointer}>
        <span className="overview-player__portrait" aria-hidden="true">
          {player.hero_id !== null && <HeroAvatar key={player.hero_id} heroId={player.hero_id} />}
        </span>
        <span className="overview-player__body">
          <strong>{hero}</strong>
          <span className="overview-player__name" title={player.player_name ?? undefined}>
            {player.player_name ?? t('team.unknownPlayer')}
          </span>
          {role && <span className="overview-player__lane">{t(role)}</span>}
          <span className="overview-player__kda">
            <small>{t('team.columnKda')}</small>
            <b>{kdaText(player.kills, player.deaths, player.assists)}</b>
          </span>
          {metrics.map(({ label, value }) => value !== null && (
            <span className="overview-player__metric" data-gold={label === 'team.columnNetWorth'} key={label}>
              <small>{t(label)}</small><b>{numbers.format(value)}</b>
            </span>
          ))}
        </span>
      </button>
    </li>
  )
}

function LaneGroups({ radiant, dire }: Pick<ReturnType<typeof groupPlayers>, 'radiant' | 'dire'>) {
  const { t } = useI18n()
  const groups = lanes.map(lane => ({
    ...lane,
    radiant: radiant.filter(player => player.lane === lane.id),
    dire: dire.filter(player => player.lane === lane.id),
  })).filter(lane => lane.radiant.length > 0 && lane.dire.length > 0)
  if (groups.length === 0) return null

  return (
    <section className="match-overview-lanes panel" aria-labelledby="overview-lanes-title">
      <h2 id="overview-lanes-title">{t('match.overview.lanes')}</h2>
      <ul>
        {groups.map(lane => (
          <li key={lane.id}>
            <strong>{t(`match.overview.lane.${lane.name}`)}</strong>
            <div className="overview-lane">
              {(['radiant', 'dire'] as const).map(team => (
                <div key={team} className={'overview-lane__side overview-lane__side--' + team}>
                  <span className="visually-hidden">{t(team === 'radiant' ? 'team.radiantTitle' : 'team.direTitle')}</span>
                  {lane[team].map(player => player.hero_id !== null
                    ? <HeroAvatar key={player.player_slot} heroId={player.hero_id} />
                    : <span key={player.player_slot}>{t('team.heroUnknown', { id: '—' })}</span>)}
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function MatchOverview({ match, requestedId, player, onSelect, children }: {
  match: NormalizedMatch
  requestedId: string
  player: NormalizedPlayer | null
  onSelect: (slot: number) => void
  children?: ReactNode
}) {
  const { t, locale } = useI18n()
  const id = useId()
  const grouped = useMemo(() => groupPlayers(match.players), [match.players])
  const numbers = useMemo(() => new Intl.NumberFormat(locale), [locale])
  const hasMap = hasBuildingData(match)

  return (
    <div className="match-overview">
      <MatchHeader match={match} requestedId={requestedId}>{children}</MatchHeader>
      <section className="match-matchup panel" aria-labelledby={id}>
        <h2 id={id}>{t('match.overview.matchup')}</h2>
        <div className="match-matchup__teams">
          {(['radiant', 'dire', 'unknown'] as const).map(team =>
            (team !== 'unknown' || grouped.unknown.length > 0) && (
              <section className={'match-matchup__team match-matchup__team--' + team} key={team}>
                <h3>{t(team === 'radiant' ? 'team.radiantTitle' : team === 'dire' ? 'team.direTitle' : 'match.players.unknownTeam')}</h3>
                {grouped[team].length > 0
                  ? <ul>{grouped[team].map(participant => (
                    <PlayerCard key={participant.player_slot} player={participant} numbers={numbers}
                      selected={participant.player_slot === player?.player_slot} onSelect={onSelect} />
                  ))}</ul>
                  : <p className="stub__hint">{t('team.noPlayers')}</p>}
              </section>
            ))}
        </div>
      </section>
      <div className="match-overview__signals">
        {hasMap && <BuildingsMap match={match} compact />}
        <MatchOverviewChart match={match} />
        <LaneGroups radiant={grouped.radiant} dire={grouped.dire} />
      </div>
      <PlayerStats player={player} />
    </div>
  )
}
