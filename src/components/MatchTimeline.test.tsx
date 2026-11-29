import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { I18nProvider } from '../i18n/I18nContext'
import { TimeChart } from './MatchTimeline'

describe('timeline chart accessibility', () => {
  it('exposes an English keyboard time selector and named values alongside the plot', () => {
    const html = renderToStaticMarkup(
      <I18nProvider initialLocale="en">
        <TimeChart title="Hero damage" focus={null} end={120} lines={[
          { id: 0, label: 'Lion', color: '#fff', points: [{ time: 0, value: 0 }, { time: 120, value: 14 }] },
        ]} />
      </I18nProvider>,
    )
    expect(html).toContain('type="range"')
    expect(html).toContain('aria-valuetext="0:00"')
    expect(html).toContain('Hero damage')
    expect(html).toContain('Lion')
    expect(html).toContain('Some minutes or players have no samples')
    expect(html).not.toMatch(/<path d="[^"]*L/)
  })

  it('explains missing early measurements in Russian without drawing axes', () => {
    const html = renderToStaticMarkup(
      <I18nProvider initialLocale="ru">
        <TimeChart lines={[]} title="Опыт" end={900} focus={null} />
      </I18nProvider>,
    )
    expect(html).toContain('нет подтверждённых замеров')
    expect(html).not.toContain('<svg')
  })
})
