import type { PlayerProfileData } from '../lib/playerProfile'
import ProfileActivity from './ProfileActivity'
import ProfileLaneRoles from './ProfileLaneRoles'
import ProfileOverview from './ProfileOverview'
import ProfileRecentMatches from './ProfileRecentMatches'
import ProfileTopHeroes from './ProfileTopHeroes'

export default function ProfileGameplay({ data, onRetry }: { data: PlayerProfileData; onRetry: () => void }) {
  return <>
    <ProfileOverview record={data.record} recordError={data.errors.record ?? null}
      latestMatch={data.recentMatches?.[0] ?? null} recentError={data.errors.recent ?? null} onRetry={onRetry} />
    <div className="profile-grid">
      <ProfileTopHeroes heroes={data.heroes} error={data.errors.heroes ?? null} onRetry={onRetry} />
      <ProfileLaneRoles lanes={data.lanes} error={data.errors.lanes ?? null} onRetry={onRetry} />
    </div>
    <ProfileRecentMatches matches={data.recentMatches} skipped={data.recentSkipped}
      error={data.errors.recent ?? null} onRetry={onRetry} />
    <ProfileActivity history={data.history} error={data.errors.history ?? null} fetchedAt={data.fetchedAt} onRetry={onRetry} />
  </>
}
