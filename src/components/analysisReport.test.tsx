import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { RECOMMENDATIONS_UNAVAILABLE_NOTE } from '../lib/analysisRules'
import { normalizeMatch } from '../lib/normalizeMatch'
import type { NormalizedMatch } from '../types/match'
import AnalysisReport from './AnalysisReport'
import EvidenceList from './EvidenceList'
import RecommendationsList from './RecommendationsList'
import ReportLimitations from './ReportLimitations'
import { analyzePlayer } from '../lib/analysisRules'

/**
 * SSR-проверки компонентов анализа (Task 9).
 * Используется уже установленный `react-dom/server` — новых зависимостей нет.
 */

const RAW_PLAYER = {
  player_slot: 0,
  hero_id: 6,
  kills: 16,
  deaths: 3,
  assists: 15,
  last_hits: 238,
  lh_t: [0, 3, 7, 10, 11, 17, 23, 28, 33, 40, 47, 53, 57, 62, 70, 86],
  gold_t: [0, 287, 779, 1029, 1540, 1906, 2379, 2684, 3037, 3438, 3864, 4191, 4520, 4890, 5300, 5860],
  xp_t: [0, 118, 408, 765, 1068, 1306, 1792, 2074, 2380, 2661, 2907, 3201, 3501, 3820, 4150, 4512],
  kills_log: [{ time: 102 }, { time: 540 }],
  deaths_log: [{ time: 186 }],
  purchase_log: [{ time: 120, key: 'boots' }],
  lane_efficiency_pct: 78,
}

function buildMatch(playersRaw: unknown[]): NormalizedMatch {
  return normalizeMatch({ match_id: 9007760151, duration: 2069, radiant_win: true, players: playersRaw })
}

describe('EvidenceList — наблюдения и подтверждения', () => {
  it('показывает наблюдения, источник и период без имён полей OpenDota', () => {
    const match = buildMatch([RAW_PLAYER])
    const analysis = analyzePlayer(match, match.players[0])
    const html = renderToStaticMarkup(<EvidenceList observations={analysis.observations} />)

    expect(html).toContain('Наблюдения')
    expect(html).toContain('Источник: OpenDota')
    expect(html).toContain('Период: 00:00–15:00')
    expect(html).toContain('Период: весь матч')
    // Тексты наблюдений и подтверждения
    expect(html).toContain('Добивания к 15:00 — 86.')
    expect(html).not.toContain('lh_t[15]')
    expect(html).toContain('5860')
    expect(html).not.toContain('lane_efficiency_pct')
  })

  it('без наблюдений показывает сообщение о недостатке данных', () => {
    const html = renderToStaticMarkup(<EvidenceList observations={[]} />)
    expect(html).toContain('Недостаточно данных для достоверной оценки.')
  })
})

describe('RecommendationsList — отсутствие неподтверждённых советов', () => {
  it('при пустом списке показывает честное пояснение', () => {
    const html = renderToStaticMarkup(
      <RecommendationsList recommendations={[]} note={RECOMMENDATIONS_UNAVAILABLE_NOTE} />,
    )
    expect(html).toContain('Рекомендации')
    expect(html).toContain('нормы героя и роли')
    expect(html).not.toContain('рекомендуется')
  })
})

describe('ReportLimitations — ограничения анализа', () => {
  it('рендерит список ограничений', () => {
    const match = buildMatch([{ player_slot: 0, kills: 1, deaths: 2, assists: 3 }])
    const analysis = analyzePlayer(match, match.players[0])
    const html = renderToStaticMarkup(<ReportLimitations limitations={analysis.limitations} />)
    expect(html).toContain('Ограничения анализа')
    expect(html).toContain('Нормы героя и роли не подтверждены')
    expect(html).toContain('Журналы событий первых пятнадцати минут')
  })
})

describe('AnalysisReport — контейнер секции анализа', () => {
  it('без выбранного игрока предлагает выбрать участника', () => {
    const match = buildMatch([RAW_PLAYER])
    const html = renderToStaticMarkup(<AnalysisReport match={match} player={null} />)
    expect(html).toContain('Выберите участника')
  })

  it('показывает три секции без служебной версии правил', () => {
    const match = buildMatch([RAW_PLAYER])
    const html = renderToStaticMarkup(<AnalysisReport match={match} player={match.players[0]} />)
    expect(html).not.toContain('Версия правил анализа')
    expect(html).toContain('Наблюдения')
    expect(html).toContain('Рекомендации')
    expect(html).toContain('Ограничения анализа')
  })

  it('на странице матча сохраняет факты отчёта и оставляет статус нормативов Task 17', () => {
    const match = buildMatch([RAW_PLAYER])
    const player = match.players[0]
    const stored = analyzePlayer(match, player)
    const storedBeforeRender = structuredClone(stored)
    const html = renderToStaticMarkup(
      <AnalysisReport match={match} player={player} analysis={stored} hasPlayerInsights />,
    )

    expect(html).toContain('Добивания к 15:00')
    expect(html).not.toContain('Ограничения анализа')
    expect(html).not.toContain('Нормы героя и роли не подтверждены')
    expect(html).not.toContain('Объективные рекомендации недоступны')
    expect(stored).toEqual(storedBeforeRender)
  })

  it('обновляет содержимое при выборе другого игрока', () => {
    const match = buildMatch([
      RAW_PLAYER,
      { player_slot: 128, kills: 1, deaths: 9, assists: 2, lh_t: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 15, 19, 24, 30, 41] },
    ])
    const radiantHtml = renderToStaticMarkup(
      <AnalysisReport match={match} player={match.players[0]} />,
    )
    const direHtml = renderToStaticMarkup(
      <AnalysisReport match={match} player={match.players[1]} />,
    )
    expect(radiantHtml).toContain('— 86.')
    expect(direHtml).toContain('— 41.')
    expect(radiantHtml).not.toBe(direHtml)
  })

  it('не содержит оценочных формулировок', () => {
    const match = buildMatch([RAW_PLAYER])
    const html = renderToStaticMarkup(<AnalysisReport match={match} player={match.players[0]} />)
    const lower = html.toLowerCase()
    for (const forbidden of ['хорош', 'плох', 'ошибк', 'провал', 'успешн']) {
      expect(lower).not.toContain(forbidden)
    }
  })
})
