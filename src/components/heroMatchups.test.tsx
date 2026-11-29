import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { I18nProvider } from '../i18n/I18nContext'
import type { MatchupRow } from '../lib/heroMatchups'
import HeroMatchups from './HeroMatchups'

/**
 * Секция матчапов (Task 19): две группы по пять, порог 100 матчей,
 * состояния загрузки/сбоя и локализация RU/EN.
 */

const CYRILLIC = /[А-Яа-яЁё]/

function render(node: ReactElement, locale: 'ru' | 'en'): string {
  return renderToStaticMarkup(
    <I18nProvider initialLocale={locale}>
      <MemoryRouter>{node}</MemoryRouter>
    </I18nProvider>,
  )
}

function row(opponentId: number, games: number, wins: number): MatchupRow {
  return { opponentId, games, wins, winRate: Math.round((wins / games) * 10000) / 100 }
}

const QUALIFIED: MatchupRow[] = Array.from({ length: 12 }, (_unused, index) =>
  row(index + 1, 300, 150 - index * 5),
)

function countRows(html: string): number {
  return html.split('class="hero-matchup"').length - 1
}

describe('матчапы героя — разметка', () => {
  it('показываются обе группы по пять соперников', () => {
    const html = render(<HeroMatchups sample={{ days: 90, rows: QUALIFIED }} state="ready" />, 'ru')
    expect(html).toContain('Наиболее успешные матчапы')
    expect(html).toContain('Наименее успешные матчапы')
    expect(countRows(html)).toBe(10)
    expect(html).toContain('Матчей: 300')
    expect(html).toContain('Винрейт 50,0\u00a0%')
    expect(html).toContain('Побед: 150')
  })

  it('указаны порог выборки и ограничения источника', () => {
    const html = render(<HeroMatchups sample={{ days: 90, rows: QUALIFIED }} state="ready" />, 'ru')
    expect(html).toContain('не менее 50 матчей')
    expect(html).toContain('турнирные матчи OpenDota')
    expect(html).toContain('последние 90 дней')
    expect(html).toContain('Это наблюдение, а не «контрпик»')
  })

  it('при малой выборке показывает пять самых частых пар без рейтинга по винрейту', () => {
    const rows = [row(2, 25, 24), row(3, 45, 20), row(4, 45, 25), row(5, 40, 20), row(6, 35, 15), row(7, 30, 15)]
    const html = render(<HeroMatchups sample={{ days: 365, rows }} state="ready" />, 'ru')
    expect(html).toContain('Самые частые соперники')
    expect(html).toContain('по небольшой выборке')
    expect(html).toContain('Матчей: 45')
    expect(html).not.toContain('Наиболее успешные матчапы')
    expect([...html.matchAll(/data-opponent-id="(\d+)"/g)].map((match) => match[1]))
      .toEqual(['3', '4', '5', '6', '7'])
  })

  it('при двух подходящих парах показывает обе группы и соблюдает порог', () => {
    const rows = [row(2, 49, 49), row(3, 50, 25), row(4, 60, 40)]
    const html = render(<HeroMatchups sample={{ days: 180, rows }} state="ready" />, 'ru')
    expect(html).toContain('Наиболее успешные матчапы')
    expect(html).toContain('Наименее успешные матчапы')
    expect(html).toContain('последние 180 дней')
    expect(html).not.toContain('Самые частые соперники')
    expect(countRows(html)).toBe(2)
  })

  it('соперники ведут на профили героев', () => {
    const html = render(<HeroMatchups sample={{ days: 90, rows: QUALIFIED }} state="ready" />, 'ru')
    expect(html).toContain('href="/heroes/1"')
    expect(html).toContain('href="/heroes/5"')
    expect(html).not.toContain('href="/heroes/6"')
  })

  it('сбой и пустой ответ различаются', () => {
    const errorHtml = render(<HeroMatchups sample={null} state="error" />, 'ru')
    expect(errorHtml).toContain('Матчапы недоступны')
    const emptyHtml = render(<HeroMatchups sample={{ days: 365, rows: [] }} state="ready" />, 'ru')
    expect(emptyHtml).toContain('нет матчапов для этого героя')
  })
})

describe('матчапы героя — локализация', () => {
  it('английская версия без кириллицы', () => {
    const html = render(<HeroMatchups sample={{ days: 90, rows: QUALIFIED }} state="ready" />, 'en')
    expect(html).toContain('Most successful matchups')
    expect(html).toContain('Matches: 300')
    expect(CYRILLIC.test(html)).toBe(false)
  })

  it('русская версия без английских подписей матчапов', () => {
    const html = render(<HeroMatchups sample={{ days: 90, rows: QUALIFIED }} state="ready" />, 'ru')
    expect(html).not.toContain('Most successful matchups')
    expect(CYRILLIC.test(html)).toBe(true)
  })

  it('английская версия объясняет малую выборку', () => {
    const html = render(<HeroMatchups sample={{ days: 365, rows: [row(2, 45, 20)] }} state="ready" />, 'en')
    expect(html).toContain('Most-played matchups')
    expect(html).toContain('win rates below are based on small samples')
  })
})
