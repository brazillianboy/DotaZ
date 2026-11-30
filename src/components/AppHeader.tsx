import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'

import { useAuth } from '../hooks/useAuth'
import { useI18n } from '../i18n/I18nContext'
import { authErrorText } from '../i18n/errors'
import LanguageSwitcher from './LanguageSwitcher'
import SpecularButton from './home/react-bits/SpecularButton'
import './HeaderGlass.css'

/**
 * Глобальная шапка сайта (Task 2, локализация — Task 13).
 * На главной информация о проекте размещена в подвале.
 * Переключатель языка (RU/EN) переключает интерфейс без перезагрузки страницы.
 */
export default function AppHeader() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const location = useLocation()
  const navigate = useNavigate()
  const toggleRef = useRef<HTMLButtonElement>(null)
  const navRef = useRef<HTMLUListElement>(null)
  const { user, loading, signOut, steamIdentity } = useAuth()
  const { t } = useI18n()
  const aboutActive = location.pathname === '/' && location.hash === '#home-about-title'

  async function handleSignOut() {
    if (loggingOut) {
      return
    }
    setLoggingOut(true)
    setLogoutError(null)
    const result = await signOut()
    setLoggingOut(false)
    if (result.ok) {
      if (location.pathname !== '/') {
        navigate('/', { replace: true })
      }
      return
    }
    setLogoutError(authErrorText(t, result.errorCode, result.error) || t('nav.logoutFailed'))
  }

  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

  useEffect(() => {
    const list = navRef.current
    if (!list) return

    const alignGlider = () => {
      const active = list.querySelector<HTMLElement>('[aria-current="location"], [aria-current="page"]')
      if (!active || !active.offsetWidth) {
        list.style.removeProperty('--header-glider-opacity')
        return
      }

      list.style.setProperty('--header-glider-x', `${active.offsetLeft}px`)
      list.style.setProperty('--header-glider-y', `${active.offsetTop}px`)
      list.style.setProperty('--header-glider-width', `${active.offsetWidth}px`)
      list.style.setProperty('--header-glider-height', `${active.offsetHeight}px`)
      list.style.setProperty('--header-glider-opacity', '1')
    }

    alignGlider()
    const observer = new ResizeObserver(alignGlider)
    observer.observe(list)
    for (const item of list.querySelectorAll('.main-nav__link')) observer.observe(item)
    return () => observer.disconnect()
  }, [location.pathname, location.hash])

  return (
    <header className="site-header" onKeyDown={(event) => {
      if (event.key === 'Escape' && menuOpen) {
        setMenuOpen(false)
        toggleRef.current?.focus()
      }
    }}>
      <div className="container site-header__inner">
        <Link className="brand" to="/" aria-label={t('nav.brandHome')}>
          <span className="brand__mark" aria-hidden="true">
            <svg viewBox="0 0 64 64" width="34" height="34" focusable="false">
              <rect x="2" y="2" width="60" height="60" rx="14" fill="#ef3038" />
              <path d="M20 16h26L32 30h12L22 50l6-16H16z" fill="#ffffff" />
            </svg>
          </span>
          <span className="brand__text">
            Dota<span className="brand__accent">Z</span>
          </span>
        </Link>

        <button
          ref={toggleRef}
          type="button"
          className="nav-toggle"
          aria-expanded={menuOpen}
          aria-controls="site-header-panel"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span className="nav-toggle__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" focusable="false">
              <path
                d="M4 7h16M4 12h16M4 17h16"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                fill="none"
              />
            </svg>
          </span>
          <span className="visually-hidden">{menuOpen ? t('nav.closeMenu') : t('nav.openMenu')}</span>
        </button>

        <div
          id="site-header-panel"
          className={`site-header__panel${menuOpen ? ' is-open' : ''}`}
        >
          <nav className="main-nav" aria-label={t('nav.mainLabel')}>
            <ul className="main-nav__list header-glass" ref={navRef}>
              <li className="header-glass__glider" role="presentation" aria-hidden="true" />
              <li>
                <NavLink to="/" end aria-current={aboutActive ? false : 'page'} className="main-nav__link">
                  {t('nav.home')}
                </NavLink>
              </li>
              <li>
                <NavLink to="/heroes" className="main-nav__link">
                  {t('nav.heroes')}
                </NavLink>
              </li>
              <li>
                <span className="main-nav__link main-nav__link--disabled" aria-disabled="true" title={t('nav.sectionSoon')}>
                  {t('nav.meta')}
                </span>
              </li>
              <li>
                <NavLink to="/players" className="main-nav__link">
                  {t('profile.mode.public')}
                </NavLink>
              </li>
              <li>
                <NavLink to="/history" className="main-nav__link">
                  {t('nav.history')}
                </NavLink>
              </li>
              <li>
                <NavLink to="/progress" className="main-nav__link">
                  {t('nav.progress')}
                </NavLink>
              </li>
              <li>
                {aboutActive ? (
                  <a className="main-nav__link" href="#home-about-title" aria-current="location" onClick={() => setMenuOpen(false)}>
                    {t('nav.about')}
                  </a>
                ) : (
                  <NavLink className="main-nav__link" to="/about">
                    {t('nav.about')}
                  </NavLink>
                )}
              </li>
            </ul>
          </nav>

          <div className="header-actions">
            <LanguageSwitcher />
            {loading && (
              <span className="header-actions__status" role="status" aria-live="polite">
                {t('common.check')}
              </span>
            )}

            {!loading && !user && (
              <>
                <SpecularButton className="header-account" size="sm" radius={9} proximity={45} to="/login">
                  {t('nav.login')}
                </SpecularButton>
                <SpecularButton className="header-account header-account--accent" size="sm" radius={9} lineColor="#ffbfc5" baseColor="#ae233b" proximity={45} to="/register">
                  {t('nav.register')}
                </SpecularButton>
              </>
            )}

            {!loading && user && (
              <>
                {steamIdentity === null ? (
                  <SpecularButton className="header-account account-chip" size="sm" radius={9} proximity={45} to="/profile" title={user.email ?? ''}>
                    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
                      <circle cx="12" cy="8.5" r="3.6" stroke="currentColor" strokeWidth="1.6" fill="none" />
                      <path
                        d="M4.8 19.5c1-3.6 3.8-5.5 7.2-5.5s6.2 1.9 7.2 5.5"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        fill="none"
                        strokeLinecap="round"
                      />
                    </svg>
                    <span className="account-chip__email">{user.email ?? t('profile.title')}</span>
                  </SpecularButton>
                ) : (
                  <SpecularButton
                    className="header-account account-chip"
                    size="sm"
                    radius={9}
                    proximity={45}
                    to="/profile"
                    title={steamIdentity.personaName ?? t('profile.title')}
                  >
                    {steamIdentity.avatarUrl === null ? (
                      <span className="account-chip__avatar account-chip__avatar--empty" aria-hidden="true">
                        {t('auth.steam.unknownName').slice(0, 1)}
                      </span>
                    ) : (
                      <img
                        className="account-chip__avatar"
                        src={steamIdentity.avatarUrl}
                        alt={t('auth.steam.avatarAlt')}
                        width={24}
                        height={24}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                      />
                    )}
                    <span className="account-chip__email">
                      {steamIdentity.personaName ?? t('auth.steam.unknownName')}
                    </span>
                  </SpecularButton>
                )}
                <button
                  type="button"
                  className="header-account header-account--logout"
                  onClick={handleSignOut}
                  disabled={loggingOut}
                >
                  {loggingOut ? t('nav.loggingOut') : t('nav.logout')}
                </button>
                {logoutError && <span className="header-actions__error" role="alert">{logoutError}</span>}
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}
