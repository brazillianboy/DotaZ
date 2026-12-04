import { Link, useLocation } from 'react-router-dom'
import { useI18n } from '../i18n/I18nContext'
import type { TranslationKey } from '../i18n/translations'
import { PROFILE_FULL_ACTIVITY_HASH } from './ProfileActivity'

const sections: readonly [string, TranslationKey][] = [
  ['profile-overview-title', 'profile.overview.title'],
  ['profile-recent-title', 'profile.recent.title'],
  ['profile-trends', 'profile.trends.title'],
  [PROFILE_FULL_ACTIVITY_HASH.slice(1), 'profile.calendar.recentTitle'],
  ['profile-heroes-title', 'profile.heroes.title'],
  ['profile-lanes-title', 'profile.lanes.title'],
]

export default function ProfileSectionNav({ personal = false }: { personal?: boolean }) {
  const { t } = useI18n()
  const { search } = useLocation()
  return <nav className="profile-section-nav" aria-label={t('profile.sectionNavigation')}>
    {sections.map(([id, label]) => {
      const target = `#${id}`
      return target === PROFILE_FULL_ACTIVITY_HASH
        ? <Link key={id} to={{ search, hash: target }}>{t(label)}</Link>
        : <a key={id} href={target}>{t(label)}</a>
    })}
    {personal && <>
      <a href="#profile-saved-title">{t('profile.saved.title')}</a>
      <a href="#profile-progress-title">{t('profile.progress.title')}</a>
    </>}
  </nav>
}
