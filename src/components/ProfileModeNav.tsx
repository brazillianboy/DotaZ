import { NavLink } from 'react-router-dom'
import { useI18n } from '../i18n/I18nContext'
import '../styles/profile.css'
import '../styles/profilePremium.css'

export default function ProfileModeNav({ mode }: { mode: 'personal' | 'public' }) {
  const { t } = useI18n()
  return (
    <nav className="profile-mode" aria-label={t('profile.mode')} data-mode={mode}>
      <NavLink end to="/profile">{t('profile.mode.personal')}</NavLink>
      <NavLink to="/players">{t('profile.mode.public')}</NavLink>
    </nav>
  )
}
