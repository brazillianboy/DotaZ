import { useId, useMemo } from 'react'
import { useI18n } from '../i18n/I18nContext'
import { heroName } from '../lib/heroes'
import { laneParticipants, type LaneOutcomesState } from '../lib/laneOutcomes'
import type { NormalizedMatch } from '../types/match'
import HeroAvatar from './HeroAvatar'

const laneNames = { top: 'top', middle: 'mid', bottom: 'bottom' } as const

export default function LaneOutcomesPanel({ match, matchId, state }: {
  match: NormalizedMatch
  matchId: string
  state: LaneOutcomesState
}) {
  const { t } = useI18n()
  const id = useId()
  const participants = useMemo(() => laneParticipants(match, matchId, state), [match, matchId, state])
  const source = state.status === 'ready' ? state.data : null
  const timing = source?.lanes.find(lane => lane.assessedAtSeconds !== null)?.assessedAtSeconds

  return (
    <section className="match-overview-lanes panel" aria-labelledby={id}>
      <h2 id={id}>{t('match.overview.lanes')}</h2>
      <div role="status" aria-atomic="true" className="overview-lane__status">
        {state.status === 'loading' && t('match.overview.lanesLoading')}
        {state.status === 'guest' && t('match.overview.lanesGuest')}
        {state.status === 'error' && t('match.overview.lanesError')}
        {source && <>{t('match.overview.lanesSource')}{timing && <> · {t('match.overview.lanesTiming', { minute: timing / 60 })}</>}</>}
      </div>
      <ul aria-busy={state.status === 'loading'}>
        {participants.map(({ lane, radiant, dire }, index) => {
          const outcome = source?.lanes[index]
          const result = outcome?.state === 'draw' ? 'draw' : outcome?.winner ?? 'unavailable'
          return (
            <li key={lane} className="overview-lane" data-outcome={result}>
              <strong>{t(`match.overview.lane.${laneNames[lane]}`)}</strong>
              {(radiant.length > 0 || dire.length > 0) && (
                <div className="overview-lane__teams">
                  {(['radiant', 'dire'] as const).map(team => {
                    const players = team === 'radiant' ? radiant : dire
                    return players.length > 0 && (
                      <div key={team} className={`overview-lane__side overview-lane__side--${team}`}
                        role="group" aria-label={t(team === 'radiant' ? 'team.radiantTitle' : 'team.direTitle')}>
                        {players.map(({ slot, heroId }) => (
                          <span key={slot} role="img" aria-label={heroName(heroId) ?? t('team.heroUnknown', { id: heroId })}>
                            <span aria-hidden="true"><HeroAvatar heroId={heroId} /></span>
                          </span>
                        ))}
                      </div>
                    )
                  })}
                </div>
              )}
              {state.status === 'loading' && <span className="overview-lane__skeleton" aria-hidden="true" />}
              {state.status !== 'loading' && state.status !== 'error' && (
                <span key={result} className="overview-lane__result">{t(`match.overview.outcome.${result}`)}</span>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
