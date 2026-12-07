import { useEffect, useMemo, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useI18n } from '../i18n/I18nContext'
import type { PlayerProfileData } from '../lib/playerProfile'
import type { StratzProfile } from '../hooks/useTrendPositions'
import PlayerTrendsRing from './PlayerTrendsRing'
import ProfileActivity, { PROFILE_FULL_ACTIVITY_HASH, PROFILE_RECENT_ACTIVITY_HASH } from './ProfileActivity'
import ProfileLaneRoles from './ProfileLaneRoles'
import ProfileMatchDistribution from './ProfileMatchDistribution'
import ProfileOverview from './ProfileOverview'
import ProfileRecentMatches from './ProfileRecentMatches'
import ProfileTopHeroes from './ProfileTopHeroes'

export default function ProfileGameplay({ data, stratz, onRetry }: {
  data: PlayerProfileData; stratz: StratzProfile; onRetry: () => void
}) {
  const history = data.history?.trendMatches
  const recent = data.recentMatches
  const { t } = useI18n()
  const trendMatches = useMemo(() => history?.length ? [...history, ...(recent ?? [])] : recent ?? [], [history, recent])
  const { hash, search } = useLocation()
  const full = hash === PROFILE_FULL_ACTIVITY_HASH
  const fullActivity = useRef<HTMLDivElement>(null)
  const closeActivity = useRef<HTMLAnchorElement>(null)
  const previewActivity = useRef<HTMLDivElement>(null)
  const openActivity = useRef<HTMLAnchorElement>(null)

  useEffect(() => {
    if (full) {
      fullActivity.current?.scrollIntoView()
      closeActivity.current?.focus({ preventScroll: true })
    } else if (hash === PROFILE_RECENT_ACTIVITY_HASH) {
      previewActivity.current?.scrollIntoView()
      openActivity.current?.focus({ preventScroll: true })
    }
  }, [full, hash])

  const activityProps = { history: data.history, error: data.errors.history ?? null, fetchedAt: data.fetchedAt, onRetry }
  return <>
    {full && <div className="profile-activity-full" id={PROFILE_FULL_ACTIVITY_HASH.slice(1)} ref={fullActivity}>
      <ProfileActivity {...activityProps} action={
        <Link ref={closeActivity} className="profile-activity-link" to={{ search, hash: PROFILE_RECENT_ACTIVITY_HASH }}>
          {t('profile.calendar.closeFull')}
        </Link>
      } />
    </div>}
    <div className="profile-dashboard">
      <div className="profile-dashboard__main">
        <ProfileOverview record={data.record} recordError={data.errors.record ?? null}
          latestMatch={data.recentMatches?.[0] ?? null} stratzMatches={stratz.matches}
          distribution={<ProfileMatchDistribution modes={data.modes} recordTotal={data.record?.total ?? null}
            matches={trendMatches} positions={stratz.positions} positionsState={stratz.positionsState} />}
          recentError={data.errors.recent ?? null} onRetry={onRetry} compact />
        <ProfileRecentMatches matches={data.recentMatches} stratzMatches={stratz.matches} skipped={data.recentSkipped}
          error={data.errors.recent ?? null} onRetry={onRetry} />
        <ProfileTopHeroes heroes={data.heroes} error={data.errors.heroes ?? null} onRetry={onRetry} />
      </div>
      <div className="profile-dashboard__aside">
        <div id="profile-trends">
          <PlayerTrendsRing key={data.accountId} accountId={data.accountId} matches={trendMatches} positions={stratz.positions}
            unavailable={data.history === null && data.recentMatches === null} />
        </div>
        <div className="profile-activity-preview" ref={previewActivity}>
          <ProfileActivity {...activityProps} recent action={
            <Link ref={openActivity} className="profile-activity-link" to={{ search, hash: PROFILE_FULL_ACTIVITY_HASH }}>
              {t('profile.calendar.openFull')}
            </Link>
          } />
        </div>
        <ProfileLaneRoles lanes={data.lanes} error={data.errors.lanes ?? null} onRetry={onRetry} />
      </div>
    </div>
  </>
}
