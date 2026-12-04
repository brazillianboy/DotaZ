import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { I18nProvider } from '../i18n/I18nContext'
import PlayerTrendsRing from './PlayerTrendsRing'
import css from './PlayerTrendsRing.css?raw'

describe('Player trends chart', () => {
  it.each([
    ['ru', '25 матчей', '100 матчей', 'Керри · поз. 1', 'Герой неизвестен'],
    ['en', '25 matches', '100 matches', 'Carry · Pos. 1', 'Unknown hero'],
  ] as const)('renders the controls, hero art and position glyphs in %s', (locale, short, long, carry, unknown) => {
    const startTime = '2026-11-30T00:00:00.000Z'
    const html = renderToStaticMarkup(<I18nProvider initialLocale={locale}>
      <PlayerTrendsRing accountId={123} unavailable={false}
        matches={[
          { matchId: '1', startTime, heroId: 41, outcome: 'win' },
          { matchId: '2', startTime, heroId: null, outcome: 'unknown' },
        ]}
        positions={[{ matchId: '1', heroId: 41, position: 1 }]} />
    </I18nProvider>)
    for (const text of [short, long, carry, unknown]) expect(html).toContain(text)
    expect(html).toContain('/heroes/icons/faceless_void.png')
    expect(html).toContain(`class="trend-ring__icon" role="img" aria-label="${carry}"`)
    expect(html).toContain('role="button" tabindex="0" aria-pressed="false"')
  })

  it('distinguishes missing history from an empty sample and disables motion on request', () => {
    const render = (unavailable: boolean) => renderToStaticMarkup(<I18nProvider initialLocale="ru">
      <PlayerTrendsRing accountId={123} unavailable={unavailable} matches={[]} positions={[]} />
    </I18nProvider>)
    expect(render(false)).toContain('Нет доступных матчей для диаграммы.')
    expect(render(true)).toContain('История матчей сейчас недоступна.')
    expect(css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))).toMatch(/animation: none;[\s\S]*transition: none;/)
  })
})
