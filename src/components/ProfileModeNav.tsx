import { NavLink } from 'react-router-dom'
import { useI18n } from '../i18n/I18nContext'
import useSelectionGlider from './useSelectionGlider'
import './GlassRadioGroup.css'

export default function ProfileModeNav({ mode }: { mode: 'personal' | 'public' }) {
  const { t } = useI18n()
  const track = useSelectionGlider(mode, '[aria-current="page"]')
  return (
    <nav className="profile-mode radio-selector radio-selector--glass" aria-label={t('profile.mode')}>
      <div className="radio-selector__track" ref={track}>
        <NavLink end to="/profile" className="radio-selector__option"><span>{t('profile.mode.personal')}</span></NavLink>
        <NavLink to="/players" className="radio-selector__option"><span>{t('profile.mode.public')}</span></NavLink>
        <span className="radio-selector__glider" aria-hidden="true" />
      </div>
    </nav>
  )
}
