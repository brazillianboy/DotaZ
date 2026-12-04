import type { ReactNode } from 'react'
import { useI18n } from '../i18n/I18nContext'
import type { OpenDotaError } from '../lib/opendota'
import type { MatchOutcome, PlayerRecord, RecentMatch } from '../lib/playerStats'
import type { TranslationKey } from '../i18n/translations'
import type { StratzProfileMatch } from '../../supabase/functions/_shared/stratzProfileContract'
import { getProfileMatchDetails } from '../lib/profileMatchDetails'

import HeroAvatar from './HeroAvatar'
import ProfileErrorNote from './ProfileErrorNote'
import ProfileRank from './ProfileRank'

/** Подписи результата матча: только три подтверждённых состояния. */
export const OUTCOME_LABEL_KEYS: Record<MatchOutcome, TranslationKey> = {
  win: 'profile.result.win',
  loss: 'profile.result.loss',
  unknown: 'profile.result.unknown',
}

interface ProfileOverviewProps {
  record: PlayerRecord | null
  recordError: OpenDotaError | null
  latestMatch: RecentMatch | null
  stratzMatches?: ReadonlyMap<string, StratzProfileMatch>
  recentError: OpenDotaError | null
  onRetry: () => void
  compact?: boolean
  distribution?: ReactNode
}

/**
 * Обзор аккаунта (Task 20B): матчи, победы, поражения, винрейт, последний матч.
 *
 * Источник — агрегат OpenDota `/players/{id}/wl?significant=0` по доступным
 * матчам аккаунта. Отсутствующее значение показывается как «недоступно»
 * и никогда не превращается в ноль; винрейт при нуле подтверждённых матчей — «—»,
 * потому что 0/0 не даёт процента.
 */
export default function ProfileOverview({
  record,
  recordError,
  latestMatch,
  stratzMatches,
  recentError,
  onRetry,
  compact = false,
  distribution,
}: ProfileOverviewProps) {
  const { t, locale, formatDateTime, formatPercent } = useI18n()

  const unavailable = t('profile.unavailableShort')
  const number = new Intl.NumberFormat(locale)
  const total = record === null ? unavailable : number.format(record.total)
  const wins = record === null ? unavailable : number.format(record.wins)
  const losses = record === null ? unavailable : number.format(record.losses)
  const winRate =
    record === null || record.winRatePercent === null
      ? null
      : formatPercent(record.winRatePercent)

  const latestDate = latestMatch === null ? null : formatDateTime(latestMatch.startTime)
  const details = latestMatch === null ? null : getProfileMatchDetails(latestMatch, stratzMatches)

  return (
    <section className="profile-section" aria-labelledby="profile-overview-title">
      <header className="profile-section__head">
        <h2 className="profile-section__title" id="profile-overview-title">
          {t('profile.overview.title')}
        </h2>
        {!compact && <p className="profile-section__lead">{t('profile.overview.lead')}</p>}
      </header>

      <div className="profile-stats">
        <div className="profile-stat panel">
          <span className="profile-stat__label">{t('profile.stat.matches')}</span>
          <span className="profile-stat__value">{total}</span>
        </div>
        <div className="profile-stat panel">
          <span className="profile-stat__label">{t('profile.stat.wins')}</span>
          <span className="profile-stat__value profile-stat__value--win">{wins}</span>
        </div>
        <div className="profile-stat panel">
          <span className="profile-stat__label">{t('profile.stat.losses')}</span>
          <span className="profile-stat__value profile-stat__value--loss">{losses}</span>
        </div>
        <div className="profile-stat panel">
          <span className="profile-stat__label">{t('profile.stat.winRate')}</span>
          <span className="profile-stat__value">{winRate ?? unavailable}</span>
          {!compact && <span className="profile-stat__hint">{t('profile.stat.winRateHint')}</span>}
        </div>
      </div>

      {recordError !== null && <ProfileErrorNote error={recordError} onRetry={onRetry} />}

      {record !== null && record.total === 0 && (
        <p className="profile-note" role="note">
          {t('profile.noConfirmedMatches')}
        </p>
      )}

      {distribution}

      {(!compact || latestMatch !== null) && <div className={compact ? 'profile-latest profile-latest--compact' : 'profile-latest panel'}>
        <h3 className="profile-latest__title">{t('profile.stat.lastMatch')}</h3>
        {recentError !== null && latestMatch === null ? (
          <ProfileErrorNote error={recentError} onRetry={onRetry} />
        ) : latestMatch === null ? (
          <p className="profile-note">{t('profile.recent.empty')}</p>
        ) : (
          <>
            <div className="profile-latest__row">
              <HeroAvatar heroId={latestMatch.heroId} className="hero-avatar--sm" withName />
              <span className="profile-latest__date">{latestDate ?? t('common.noData')}</span>
              <span className={`profile-outcome profile-outcome--${latestMatch.outcome}`}>
                {t(OUTCOME_LABEL_KEYS[latestMatch.outcome])}
              </span>
            </div>
            {details && <dl className="profile-latest__details">
              <div><dt>{t('profile.recent.matchRank')}</dt><dd><ProfileRank tier={details.rankTier} /></dd></div>
              <div><dt>{t('profile.recent.party')}</dt><dd>
                {details.partySize === null ? t('common.noData') : details.partySize === 1 ? t('profile.recent.solo') :
                  t('profile.overview.partySize', { count: number.format(details.partySize) })}
              </dd></div>
            </dl>}
          </>
        )}
      </div>}
    </section>
  )
}
