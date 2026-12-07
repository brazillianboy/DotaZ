import { Suspense, useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'

import AppHeader from './AppHeader'
import { useI18n } from '../i18n/I18nContext'

/**
 * Общий каркас страниц: шапка, основное содержимое, подвал.
 * Скролл возвращается наверх при смене маршрута.
 */
export default function AppLayout() {
  const { pathname } = useLocation()
  const { t } = useI18n()
  const isHome = pathname === '/'

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        {t('nav.skipToContent')}
      </a>
      <AppHeader />
      <main id="main" className="app-main">
        <Suspense fallback={<p className="container" role="status">{t('common.loading')}</p>}>
          <Outlet />
        </Suspense>
      </main>
      <footer className={isHome ? 'site-footer site-footer--home' : 'site-footer'}>
        <div className="container site-footer__inner">
          <span className="site-footer__brand">
            Dota<span className="brand__accent">Z</span>
          </span>
          {isHome && <a href="https://www.opendota.com/">OpenDota API</a>}
          <small>© 2026 DotaZ</small>
        </div>
      </footer>
    </div>
  )
}
