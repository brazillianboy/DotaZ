// @vitest-environment happy-dom

import type { Session } from '@supabase/supabase-js'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n/I18nContext'
import { normalizeMatch } from '../lib/normalizeMatch'
import ItemTimings from './ItemTimings'
import MatchReportTabs, { type ReportSection } from './MatchReportTabs'

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }))
vi.mock('../lib/supabase', () => ({ getSupabase: () => ({ functions: { invoke } }) }))

it('loads hero averages on the items tab and keeps them separate from actual and repeat purchases', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  invoke.mockResolvedValue({
    error: null,
    data: {
      source: 'stratz', heroId: 104, weekStart: 1796256000,
      items: [{ itemId: 1, averageSeconds: 900, sampleSize: 104245 }],
    },
  })
  const [player] = normalizeMatch({ players: [{
    player_slot: 0, hero_id: 104, purchase_log: [
      { key: 'blink', time: 441 }, { key: 'blink', time: 800 }, { key: 'boots', time: 90 },
    ],
  }] }).players
  const session = { access_token: 'test-token', user: { id: 'item-timing-test-user' } } as Session
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  function render(active: ReportSection = 'overview') {
    root.render(<I18nProvider initialLocale="ru">
      <MatchReportTabs onSectionChange={render} panels={{
        overview: 'Обзор матча', teams: null, charts: null, lane: null, insights: null, map: null,
        items: <ItemTimings player={player} patch={61} snapshot={null} session={session} loadAverages={active === 'items'} />,
      }} />
    </I18nProvider>)
  }

  try {
    await act(async () => render())
    expect(invoke).not.toHaveBeenCalled()
    const itemsTab = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
      .find(tab => tab.textContent === 'Предметы и способности')
    expect(itemsTab).toBeDefined()
    await act(async () => itemsTab?.click())
    expect(invoke).toHaveBeenCalledExactlyOnceWith('stratz-lane-outcomes', expect.objectContaining({ body: { heroId: 104 } }))
    const [first, repeat] = Array.from(container.querySelectorAll('[data-item-key="blink"]'))
    expect(first.textContent).toContain('куплено 07:21')
    expect(first.textContent).toContain('Среднее время · STRATZ')
    expect(first.textContent).toContain('≈ 15:00 · выборка: 104245')
    expect(repeat.querySelector('[data-source="stratz"]')).toBeNull()
    expect(container.querySelector('[data-item-key="boots"] [data-source="stratz"]')).toBeNull()
    expect(container.textContent).toContain('за неделю с 2026-12-03')
  } finally {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  }
})
