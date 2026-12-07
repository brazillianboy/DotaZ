import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { I18nProvider } from '../i18n/I18nContext'
import { normalizeMatch } from '../lib/normalizeMatch'
import MatchReportTabs, { reportTabIndex } from './MatchReportTabs'
import MatchPurchaseTimeline from './MatchPurchaseTimeline'

describe('Report panels', () => {
  it('links each tab to its panel and shows only Overview initially', () => {
    const html = renderToStaticMarkup(<I18nProvider initialLocale="en">
      <MatchReportTabs panels={{
        overview: 'Summary', teams: 'Team data', charts: 'Chart controls', items: 'Purchases',
        lane: 'Lane stats', insights: 'Stored analysis', map: 'Building data',
      }} />
    </I18nProvider>)
    const tabs = [...html.matchAll(/id="([^"]+)" role="tab" aria-selected="(true|false)" aria-controls="([^"]+)"/g)]
    expect(tabs).toHaveLength(7)
    expect(tabs.map(tab => tab[2])).toEqual(['true', 'false', 'false', 'false', 'false', 'false', 'false'])
    for (const [, tab, , panel] of tabs) {
      expect(html).toContain(`id="${panel}" role="tabpanel" aria-labelledby="${tab}"`)
    }
    expect(html.match(/hidden=""/g)).toHaveLength(6)
    expect(html).toContain('Items &amp; abilities')
    expect(html).not.toContain('href=')
  })

  it('wraps keyboard selection and supports Home and End', () => {
    expect(reportTabIndex('ArrowRight', 6)).toBe(0)
    expect(reportTabIndex('ArrowLeft', 0)).toBe(6)
    expect(reportTabIndex('Home', 3)).toBe(0)
    expect(reportTabIndex('End', 0)).toBe(6)
    expect(reportTabIndex('Tab', 0)).toBeNull()
  })
})

describe('Report purchases', () => {
  it('renders confirmed purchase times, the final neutral item, and absent logs independently', () => {
    const match = normalizeMatch({ players: [
      {
        player_slot: 0, hero_id: 6, personaname: 'Player A', item_neutral: 63,
        purchase_log: [{ time: 120, key: 'boots' }, { time: -20, key: 'magic_wand' }],
      },
      { player_slot: 128, hero_id: 1 },
    ] })
    const html = renderToStaticMarkup(<I18nProvider initialLocale="en">
      <MatchPurchaseTimeline match={match} matchId={match.match_id ?? ''} laneOutcomes={{ status: 'guest' }}
        selectedSlot={128} onSelect={() => {}} />
    </I18nProvider>)
    expect(html).toContain('Magic Wand · -00:20')
    expect(html).toContain('Boots of Speed · 02:00')
    expect(html.indexOf('Magic Wand')).toBeLessThan(html.indexOf('Boots of Speed'))
    expect(html).toContain('Neutral item · Power Treads')
    expect(html).toContain('Purchase log is unavailable')
    expect(html).toContain('aria-pressed="true"')
  })
})
