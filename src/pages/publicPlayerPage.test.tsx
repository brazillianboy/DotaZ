import { renderToStaticMarkup } from 'react-dom/server'
import { Route, Routes, StaticRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { I18nProvider } from '../i18n/I18nContext'
import ProfileHeader from '../components/ProfileHeader'
import PublicPlayerPage from './PublicPlayerPage'

function view(path: string, locale: 'ru' | 'en') {
  return renderToStaticMarkup(<I18nProvider initialLocale={locale}><StaticRouter location={path}>
    <Routes><Route path="/players" element={<PublicPlayerPage />} />
      <Route path="/players/:accountId" element={<PublicPlayerPage />} /></Routes>
  </StaticRouter></I18nProvider>)
}

describe('Public player routing', () => {
  it('renders a labelled search form, submit button and mode links', () => {
    const html = view('/players', 'ru')
    expect(html).toMatch(/<label for="([^"]+)">.*?<input id="\1"/)
    expect(html).toContain('type="submit"')
    expect(html).toContain('href="/profile"')
    expect(html).toContain('href="/players"')
  })
  it('opens a direct URL as a guest with no private report or progress sections', () => {
    const html = view('/players/169802', 'en')
    expect(html).toContain('Public profile')
    expect(html).toContain('https://steamcommunity.com/profiles/76561197960435530')
    expect(html).toContain('Loading Steam details')
    expect(html).not.toMatch(/profile-(saved|progress)-title|href="\/(history|progress)"/)
    expect(html).not.toContain('Verified Steam')
  })
  it('announces an invalid route without launching profile loading', () => {
    const html = view('/players/invalid', 'en')
    expect(html).toContain('role="alert"')
    expect(html).not.toContain('Loading Steam details')
  })
  it('preserves a verified personal name and accessible avatar with a canonical Steam link', () => {
    const html = renderToStaticMarkup(<I18nProvider initialLocale="en"><StaticRouter location="/profile">
      <ProfileHeader accountId={169802} steamIdentity={{ steamId64: '76561197960435530',
        personaName: 'A Real Nick', avatarUrl: 'https://avatars.steamstatic.com/player.jpg', profileUrl: null }} />
    </StaticRouter></I18nProvider>)
    expect(html).toContain('A Real Nick')
    expect(html).toContain('avatars.steamstatic.com/player.jpg')
    expect(html).toContain('https://steamcommunity.com/profiles/76561197960435530')
    expect(view('/players/169802', 'en')).toContain('profile-header__avatar--empty')
  })
})
