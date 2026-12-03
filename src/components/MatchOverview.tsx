import { useId, useMemo, type ReactNode, type PointerEvent } from 'react'
import { useI18n } from '../i18n/I18nContext'
import { kdaText, playerLaneText } from '../i18n/viewLabels'
import { heroName } from '../lib/heroes'
import { groupPlayers } from '../lib/matchView'
import { hasBuildingData } from '../lib/buildings'
import { resolvePlayerLane, type LaneOutcomesState, type PlayerLane } from '../lib/laneOutcomes'
import type { NormalizedMatch, NormalizedPlayer } from '../types/match'
import BuildingsMap from './BuildingsMap'
import HeroAvatar from './HeroAvatar'
import LaneOutcomesPanel from './LaneOutcomesPanel'
import MatchHeader from './MatchHeader'
import MatchOverviewChart from './MatchOverviewChart'
import PlayerStats from './PlayerStats'
import '../styles/matchOverview.css'

function followPointer(event: PointerEvent<HTMLButtonElement>) {
  if (event.pointerType === 'touch') return
  const card = event.currentTarget
  const bounds = card.getBoundingClientRect()
  card.style.setProperty('--card-x', (event.clientX - bounds.left) + 'px')
  card.style.setProperty('--card-y', (event.clientY - bounds.top) + 'px')
}

function PlayerCard({ player, lane, selected, onSelect, numbers }: {
  player: NormalizedPlayer
  lane: PlayerLane
  selected: boolean
  onSelect: (slot: number) => void
  numbers: Intl.NumberFormat
}) {
  const { t } = useI18n()
  const hero = heroName(player.hero_id) ?? t('team.heroUnknown', { id: player.hero_id ?? '—' })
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
          <span className="overview-player__lane" data-source={lane.source ?? undefined}>{playerLaneText(t, lane)}</span>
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

export default function MatchOverview({ match, requestedId, player, onSelect, laneOutcomes, children }: {
  match: NormalizedMatch
  requestedId: string
  player: NormalizedPlayer | null
  onSelect: (slot: number) => void
  laneOutcomes: LaneOutcomesState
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
                      lane={resolvePlayerLane(match, requestedId, participant, laneOutcomes)}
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
        <LaneOutcomesPanel match={match} matchId={requestedId} state={laneOutcomes} />
      </div>
      <PlayerStats player={player} />
    </div>
  )
}
