import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { I18nProvider } from '../i18n/I18nContext'
import TimeChart, { advantageLeader, chartSamples, nearestSampleIndex } from './MatchTimeChart'
import MatchTimeline from './MatchTimeline'
import { normalizeMatch } from '../lib/normalizeMatch'

describe('timeline chart accessibility', () => {
  it('exposes an English keyboard time selector and named values alongside the plot', () => {
    const html = renderToStaticMarkup(
      <I18nProvider initialLocale="en">
        <TimeChart title="Hero damage" focus={null} end={120} animationKey="damage" lines={[
          { id: 0, label: 'Lion', color: '#fff', points: [{ time: 0, value: 0 }, { time: 120, value: 14 }] },
        ]} />
      </I18nProvider>,
    )
    expect(html).toContain('type="range"')
    expect(html).toContain('aria-valuetext="0:00"')
    expect(html).toContain('Hero damage')
    expect(html).toContain('Lion')
    expect(html).toContain('Some minutes or players have no samples')
    expect(html).toContain('class="match-timechart__series"')
    expect(html).not.toMatch(/<path d="[^"]*L/)
  })

  it('explains missing early measurements in Russian without drawing axes', () => {
    const html = renderToStaticMarkup(
      <I18nProvider initialLocale="ru">
        <TimeChart lines={[]} title="Опыт" end={900} focus={null} animationKey="xp" />
      </I18nProvider>,
    )
    expect(html).toContain('нет подтверждённых замеров')
    expect(html).not.toContain('<svg')
  })
})


describe('TimeChart recorded samples', () => {
  it('snaps to available timestamps, with a stable earlier point at a tie', () => {
    const times = [0, 60, 180, 240]
    expect([20, 120, 155, 999].map(time => times[nearestSampleIndex(times, time)])).toEqual([0, 60, 180, 240])
  })

  it('preserves real zero and derives deltas only between adjacent minutes', () => {
    const points = chartSamples([{ time: 0, value: 0 }, { time: 60, value: 319 }, { time: 180, value: 302 }])
    expect(points.get(0)).toEqual({ value: 0, delta: null })
    expect(points.get(60)).toEqual({ value: 319, delta: 319 })
    expect(points.get(120)).toBeUndefined()
    expect(points.get(180)).toEqual({ value: 302, delta: null })
  })

  it('uses the recorded Radiant minus Dire sign and renders both team colors', () => {
    expect([100, -100, 0].map(advantageLeader)).toEqual(['radiant', 'dire', 'tie'])
    const match = normalizeMatch({
      match_id: 123, duration: 60, radiant_gold_adv: [-120, 10], radiant_xp_adv: [150, 200],
      players: [{ player_slot: 0, hero_id: 6, times: [0, 60], gold_t: [0, 100] }],
    })
    const html = renderToStaticMarkup(<I18nProvider initialLocale="en">
      <MatchTimeline match={match} selectedSlot={0} />
    </I18nProvider>)
    expect(html).toContain('Dire leads')
    expect(html).toContain('-120')
    expect(html).toContain('data-time="0"')
    expect(html).toContain('#70dfaa')
    expect(html).toContain('#ff8996')
    expect(html).toContain('XP advantage')
  })

  it('lists players in descending order by the sampled value with ties kept in order and missing values last', () => {
    const html = renderToStaticMarkup(<I18nProvider initialLocale="en">
      <TimeChart title="Gold" end={60} focus={0} animationKey="gold" lines={[
        { id: 0, label: 'No data', color: '#fff', points: [{ time: 60, value: 999 }] },
        { id: 1, label: 'Zero', color: '#fff', points: [{ time: 0, value: 0 }] },
        { id: 2, label: 'First', color: '#fff', points: [{ time: 0, value: 200 }] },
        { id: 3, label: 'Second', color: '#fff', points: [{ time: 0, value: 200 }] },
      ]} />
    </I18nProvider>)
    const labels = [...html.matchAll(/class="timeline-values__name">([^<]+)</g)].map(match => match[1])
    expect(labels).toEqual(['First', 'Second', 'Zero', 'No data'])
  })

  it('keeps the portrait and sample on the correct named series and marks a missing player sample', () => {
    const html = renderToStaticMarkup(<I18nProvider initialLocale="en">
      <TimeChart title="Gold" end={60} focus={128} animationKey="gold" lines={[
        { id: 128, heroId: 6, label: 'Drow Ranger', color: '#afa', points: [{ time: 0, value: 456 }] },
        { id: 0, heroId: 1, label: 'Anti-Mage', color: '#faa', points: [{ time: 60, value: 760 }] },
      ]} />
    </I18nProvider>)
    expect(html).toMatch(/<li data-focus="true">.*?alt="Drow Ranger".*?<strong>456<\/strong>/)
    expect(html).toMatch(/<li data-focus="false">.*?alt="Anti-Mage".*?<strong>No sample<\/strong>/)
  })
})
