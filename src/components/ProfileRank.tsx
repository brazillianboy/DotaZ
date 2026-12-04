import { useI18n } from '../i18n/I18nContext'
import type { TranslationKey } from '../i18n/translations'

const MEDALS: readonly TranslationKey[] = [
  'profile.rank.herald', 'profile.rank.guardian', 'profile.rank.crusader',
  'profile.rank.archon', 'profile.rank.legend', 'profile.rank.ancient',
  'profile.rank.divine', 'profile.rank.immortal',
]
const ICONS = 'https://cdn.stratz.com/images/dota2/seasonal_rank'

export default function ProfileRank({ tier, compact = false }: { tier: number | null; compact?: boolean }) {
  const { t } = useI18n()
  const medal = tier === null ? 0 : Math.floor(tier / 10)
  const key = MEDALS[medal - 1]
  if (tier === null || key === undefined) {
    return <span className="profile-match__missing" title={t('profile.unavailableShort')}
      aria-label={t('profile.unavailableShort')}>—</span>
  }
  const stars = tier % 10
  const label = stars > 0 ? `${t(key)} ${stars}` : t(key)

  return <span className="profile-rank" title={compact ? label : undefined}>
    <span className="profile-rank__icon" aria-hidden="true">
      <img src={`${ICONS}/medal_${medal}.png`} alt="" loading="lazy" referrerPolicy="no-referrer" />
      {stars > 0 && <img className="profile-rank__stars" src={`${ICONS}/star_${stars}.png`} alt="" loading="lazy" referrerPolicy="no-referrer" />}
    </span>
    <span className={compact ? 'profile-visually-hidden' : undefined}>{label}</span>
  </span>
}
