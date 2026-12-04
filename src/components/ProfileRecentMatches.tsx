import { Link } from 'react-router-dom'
import { formatClock } from '../i18n/formatters'
import { useI18n } from '../i18n/I18nContext'
import { heroInfo } from '../lib/heroes'
import type { OpenDotaError } from '../lib/opendota'
import type { RecentMatch } from '../lib/playerStats'
import { getProfileMatchDetails } from '../lib/profileMatchDetails'
import type { StratzProfileMatch } from '../../supabase/functions/_shared/stratzProfileContract'
import HeroAvatar from './HeroAvatar'
import ProfileErrorNote from './ProfileErrorNote'
import { OUTCOME_LABEL_KEYS } from './ProfileOverview'
import ProfileRank from './ProfileRank'

interface ProfileRecentMatchesProps {
  matches: RecentMatch[] | null
  stratzMatches?: ReadonlyMap<string, StratzProfileMatch>
  skipped: number
  error: OpenDotaError | null
  onRetry: () => void
}

export default function ProfileRecentMatches({ matches, stratzMatches, skipped, error, onRetry }: ProfileRecentMatchesProps) {
  const { t, formatDateTime } = useI18n()
  const unavailable = t('profile.unavailableShort')
  const missing = <span className="profile-match__missing" title={unavailable} aria-label={unavailable}>—</span>

  return (
    <section className="profile-section profile-match-section" aria-labelledby="profile-recent-title">
      <h2 className="profile-section__title" id="profile-recent-title">{t('profile.recent.title')}</h2>
      {error !== null && <ProfileErrorNote error={error} onRetry={onRetry} />}
      {matches?.length === 0 && <p className="profile-note">{t('profile.recent.empty')}</p>}

      {matches && matches.length > 0 && (
        <div className="profile-match-scroll" tabIndex={0} role="region" aria-labelledby="profile-recent-title">
          <table className="profile-match-table">
            <thead>
              <tr>
                <th scope="col">{t('profile.recent.hero')}</th>
                <th scope="col">{t('profile.recent.outcome')}</th>
                <th scope="col">{t('profile.recent.kda')}</th>
                <th scope="col">{t('profile.recent.matchRank')}</th>
                <th scope="col">{t('profile.recent.party')}</th>
                <th scope="col">{t('profile.recent.duration')}</th>
                <th scope="col">{t('profile.recent.date')}</th>
              </tr>
            </thead>
            <tbody>
              {matches.map(match => {
                const hero = heroInfo(match.heroId)?.name ?? t('profile.heroUnknown', { id: match.heroId })
                const { kills, deaths, assists } = match
                const { rankTier, partySize } = getProfileMatchDetails(match, stratzMatches)
                const partyLabel = partySize === 1 ? t('profile.recent.solo') :
                  partySize !== null ? t('profile.recent.partySize', { count: partySize }) : null
                return (
                  <tr key={match.matchId}>
                    <td>
                      <Link className="profile-match-table__hero" to={`/matches/${match.matchId}`}
                        aria-label={`${t('profile.recent.open')} ${match.matchId} · ${hero}`}>
                        <HeroAvatar heroId={match.heroId} className="hero-avatar--sm" />
                        <span>{hero}</span>
                      </Link>
                    </td>
                    <td className={`profile-match-table__outcome profile-match-table__outcome--${match.outcome}`}>
                      {t(OUTCOME_LABEL_KEYS[match.outcome])}
                    </td>
                    <td>{kills !== null && deaths !== null && assists !== null ? `${kills} / ${deaths} / ${assists}` : missing}</td>
                    <td><ProfileRank tier={rankTier} compact /></td>
                    <td>{partyLabel === null ? missing :
                      <span title={partyLabel} aria-label={partyLabel}>{partySize === 1 ? partyLabel : partySize}</span>}
                    </td>
                    <td>{match.durationSeconds === null ? missing : formatClock(match.durationSeconds)}</td>
                    <td><time dateTime={match.startTime ?? undefined}>{formatDateTime(match.startTime) ?? missing}</time></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {skipped > 0 && <p className="profile-note" role="note">{t('profile.recent.skipped', { count: skipped })}</p>}
    </section>
  )
}
