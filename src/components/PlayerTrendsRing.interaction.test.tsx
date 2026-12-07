// @vitest-environment happy-dom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n/I18nContext'
import PlayerTrendsRing from './PlayerTrendsRing'

it('returns keyboard focus to the selected sector when Escape closes its details', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  try {
    await act(async () => root.render(<I18nProvider initialLocale="en">
      <PlayerTrendsRing accountId={1} unavailable={false}
        matches={[{ matchId: '1', startTime: '2026-11-30T00:00:00Z', heroId: 6, outcome: 'win' }]}
        positions={[{ matchId: '1', heroId: 6, position: 1 }]} />
    </I18nProvider>))

    const sector = container.querySelector<SVGElement>('[data-kind="hero"]')!
    await act(async () => {
      sector.focus()
      sector.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    const close = document.querySelector<HTMLButtonElement>('.trends-close')!
    expect(close).not.toBeNull()
    await act(async () => {
      close.focus()
      expect(document.activeElement).toBe(close)
      close.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.querySelector('.trends-close')).toBeNull()
    expect(document.activeElement).toBe(sector)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  }
})
