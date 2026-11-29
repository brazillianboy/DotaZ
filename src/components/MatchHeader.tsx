import type { ReactNode } from 'react'
import { useI18n } from '../i18n/I18nContext'
import type { TranslationKey } from '../i18n/translations'
import { durationText, timestampText } from '../i18n/viewLabels'
import { gameModeSlug, matchScore, regionName, startTimeToIso } from '../lib/matchMeta'
import type { NormalizedMatch, PlayerTeam } from '../types/match'

// IDs from OpenDota dotaconstants/build/lobby_type.json.
const lobbyLabels: Partial<Record<number, TranslationKey>> = {
  0: 'match.overview.lobby.normal', 1: 'match.overview.lobby.practice', 2: 'match.overview.lobby.tournament',
  3: 'match.overview.lobby.tutorial', 4: 'match.overview.lobby.coop', 5: 'match.overview.lobby.rankedTeam',
  6: 'match.overview.lobby.rankedSolo', 7: 'match.overview.lobby.ranked', 8: 'match.overview.lobby.mid',
  9: 'match.overview.lobby.cup', 10: 'match.overview.lobby.localBots', 11: 'match.overview.lobby.spectator',
  12: 'match.overview.lobby.event', 13: 'match.overview.lobby.gauntlet', 14: 'match.overview.lobby.newPlayer',
  15: 'match.overview.lobby.featured',
}

interface MatchHeaderProps {
  match: NormalizedMatch
  requestedId: string
  children?: ReactNode
}

function ResultSide({ team, winner }: { team: PlayerTeam; winner: PlayerTeam | null }) {
  const { t } = useI18n()
  return (
    <div className={'match-result__side match-result__side--' + team}>
      <span className="match-result__crest" aria-hidden="true"><i /></span>
      <span className="match-result__identity">
        <strong>{t(team === 'radiant' ? 'team.radiantTitle' : 'team.direTitle')}</strong>
        {winner !== null && <span className="match-result__outcome" data-won={winner === team}>
          {t(winner === team ? 'match.overview.victory' : 'match.overview.defeat')}
        </span>}
      </span>
    </div>
  )
}

export default function MatchHeader({ match, requestedId, children }: MatchHeaderProps) {
  const { t, locale } = useI18n()
  const score = matchScore(match)
  const winner = match.radiant_win === null ? null : match.radiant_win ? 'radiant' : 'dire'
  const winnerLabel = t(winner === null ? 'matchHeader.winnerUnknown' :
    winner === 'radiant' ? 'matchHeader.winnerRadiant' : 'matchHeader.winnerDire')
  const mode = gameModeSlug(match.game_mode)?.split('_')
    .map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(' ')
  const lobby = match.lobby_type === undefined ? undefined : lobbyLabels[match.lobby_type]
  const matchId = match.match_id ?? requestedId
  const duration = durationText(t, match.duration)
  const started = startTimeToIso(match.start_time)

  return (
    <header className="match-result panel" aria-labelledby="match-header-title">
      <h2 id="match-header-title" className="visually-hidden">{t('match.title', { id: matchId })}</h2>
      <div className="match-result__bar" data-winner={winner ?? 'unknown'}>
        <ResultSide team="radiant" winner={winner} />
        <div className="match-result__score" role="group" aria-label={t('matchHeader.score')}>
          <strong data-team="radiant"><span className="visually-hidden">{t('team.radiantTitle')} </span>{score.radiant ?? '—'}</strong>
          <div className="match-result__time">
            <time>{duration}</time>
            <span>{winnerLabel}</span>
          </div>
          <strong data-team="dire"><span className="visually-hidden">{t('team.direTitle')} </span>{score.dire ?? '—'}</strong>
        </div>
        <ResultSide team="dire" winner={winner} />
      </div>
      <dl className="match-result__meta">
        <div><dt>{t('matchHeader.matchId')}</dt><dd>{matchId}</dd></div>
        <div><dt>{t('matchHeader.gameMode')}</dt><dd>{mode ?? t('common.noData')}</dd></div>
        {lobby && <div><dt>{t('match.overview.lobby')}</dt><dd>{t(lobby)}</dd></div>}
        <div><dt>{t('matchHeader.region')}</dt><dd>{regionName(match.region) ?? t('common.noData')}</dd></div>
        <div><dt>{t('matchHeader.started')}</dt><dd>
          {started ? <time dateTime={started}>{timestampText(started, locale)}</time> : t('common.noData')}
        </dd></div>
        <div><dt>{t('matchHeader.source')}</dt><dd>{t('matchHeader.sourceValue')}</dd></div>
      </dl>
      {score.source === null && <p className="match-result__notice">{t('matchHeader.scoreUnavailable')}</p>}
      {children}
    </header>
  )
}
