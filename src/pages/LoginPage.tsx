import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { useAuth } from '../hooks/useAuth'
import { useI18n } from '../i18n/I18nContext'
import { readSteamError, steamErrorKey } from '../lib/steamClient'

/**
 * Безопасный целевой маршрут после входа (Task 4).
 * Принимаются только внутренние пути приложения: внешние адреса,
 * protocol-relative (`//example.com`), обратные слэши и сам `/login` отклоняются —
 * в этом случае используется `/`. Защита от open redirect.
 */
function getSafeRedirectTarget(state: unknown): string {
  if (typeof state !== 'object' || state === null) {
    return '/'
  }
  const from = (state as { from?: unknown }).from
  if (typeof from !== 'string' || from.length === 0) {
    return '/'
  }
  if (!from.startsWith('/') || from.startsWith('//') || from.includes('\\')) {
    return '/'
  }
  if (from.startsWith('/login')) {
    return '/'
  }
  return from
}

/**
 * Вход через Steam.
 * После успешного входа пользователь возвращается на исходный приватный маршрут
 * (переданный через state при редиректе из ProtectedRoute) либо на главную.
 */
export default function LoginPage() {
  const { user, loading, isConfigured, isSteamConfigured, startSteamSignIn } = useAuth()
  const { t } = useI18n()
  const location = useLocation()
  const redirectTo = getSafeRedirectTarget(location.state)

  const [steamBusy, setSteamBusy] = useState(false)
  const [steamFailure, setSteamFailure] = useState<string | null>(null)

  const steamError = readSteamError(location.search)

  async function handleSteamSignIn() {
    if (steamBusy || !isSteamConfigured) {
      return
    }
    setSteamBusy(true)
    const result = await startSteamSignIn(redirectTo)
    if (!result.ok) {
      setSteamBusy(false)
      setSteamFailure(result.steamErrorCode ?? 'generic')
    }
  }

  return (
    <section className="stub login-page">
      <div className="container">
        <div className="stub__panel panel auth-panel">
          <h1 className="stub__title">{t('auth.loginTitle')}</h1>

          {loading && (
            <p className="stub__text" role="status" aria-live="polite">
              {t('auth.checkingSession')}
            </p>
          )}

          {!loading && !isConfigured && (
            <>
              <p className="auth-alert auth-alert--error" role="alert">
                {t('auth.notConfiguredLogin')}
              </p>
              <Link className="btn btn--ghost" to="/">
                {t('common.backHome')}
              </Link>
            </>
          )}

          {!loading && isConfigured && user && (
            <>
              <p className="auth-alert auth-alert--success" role="status">
                {t('auth.alreadyLoggedIn')}
              </p>
              <Link className="btn btn--primary" to="/">
                {t('common.goHome')}
              </Link>
            </>
          )}

          {!loading && isConfigured && !user && (
            <>
              {(steamFailure !== null || steamError !== null) && (
                <p className="auth-alert auth-alert--error" role="alert">
                  {t(steamErrorKey(steamFailure ?? steamError))}
                </p>
              )}

              <div className="auth-steam">
                <button
                  type="button"
                  className="btn btn--steam auth-steam__button"
                  onClick={handleSteamSignIn}
                  disabled={steamBusy || !isSteamConfigured}
                >
                  {steamBusy ? t('auth.steam.signingIn') : t('auth.steam.signIn')}
                </button>
                {!isSteamConfigured && (
                  <p className="auth-hint" role="status">
                    {t('auth.steam.error.notConfigured')}
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
