import { useId, useState, type KeyboardEvent, type ReactNode } from 'react'

import { useI18n } from '../i18n/I18nContext'
import useSelectionGlider from './useSelectionGlider'
import './GlassRadioGroup.css'

const sections = ['overview', 'teams', 'charts', 'items', 'lane', 'insights', 'map'] as const
export type ReportSection = typeof sections[number]

export function reportTabIndex(key: string, current: number): number | null {
  switch (key) {
    case 'ArrowRight': return (current + 1) % sections.length
    case 'ArrowLeft': return (current + sections.length - 1) % sections.length
    case 'Home': return 0
    case 'End': return sections.length - 1
    default: return null
  }
}

export default function MatchReportTabs({ panels, onSectionChange }: {
  panels: Record<ReportSection, ReactNode>
  onSectionChange?: (section: ReportSection) => void
}) {
  const { t } = useI18n()
  const [active, setActive] = useState<ReportSection>('overview')
  const id = useId()
  const trackRef = useSelectionGlider(active, '[aria-selected="true"]')

  function select(section: ReportSection, tab: HTMLButtonElement) {
    setActive(section)
    onSectionChange?.(section)
    const track = trackRef.current
    if (!track) return
    const left = tab.offsetLeft
    const right = left + tab.offsetWidth
    if (left < track.scrollLeft) track.scrollLeft = left
    if (right > track.scrollLeft + track.clientWidth) track.scrollLeft = right - track.clientWidth
  }

  function handleKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const nextIndex = reportTabIndex(event.key, index)
    if (nextIndex === null) return
    const next = trackRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]
    if (!next) return
    event.preventDefault()
    select(sections[nextIndex], next)
    next.focus({ preventScroll: true })
  }

  return (
    <div className="match-report">
      <div className="match-report__nav radio-selector radio-selector--glass">
        <div className="radio-selector__track" ref={trackRef} role="tablist" aria-label={t('match.sectionNavigation')}>
          {sections.map((section, index) => (
            <button
              key={section}
              type="button"
              className="radio-selector__option"
              id={`${id}-tab-${section}`}
              role="tab"
              aria-selected={active === section}
              aria-controls={`${id}-panel-${section}`}
              tabIndex={active === section ? 0 : -1}
              onClick={event => select(section, event.currentTarget)}
              onKeyDown={event => handleKey(event, index)}
            >
              <span>{t(`match.sections.${section}`)}</span>
            </button>
          ))}
          <span className="radio-selector__glider" aria-hidden="true" />
        </div>
      </div>
      <div className="match-report__content">
        {sections.map(section => (
          <div
            key={section}
            id={`${id}-panel-${section}`}
            role="tabpanel"
            aria-labelledby={`${id}-tab-${section}`}
            tabIndex={0}
            hidden={active !== section}
            className="match-report__panel"
          >
            {panels[section]}
          </div>
        ))}
      </div>
    </div>
  )
}
