import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import RadioSelector from '../components/RadioSelector'
import { I18nProvider } from '../i18n/I18nContext'
import { filterHeroes, sortHeroes, type HeroRateSnapshot } from '../lib/heroSearch'
import { heroCatalogEntries, heroCatalogSize } from '../lib/heroes'
import HeroesPage from './HeroesPage'
import glassStyles from '../components/GlassRadioGroup.css?raw'
import pantherStyles from '../components/QuickPanther.css?raw'
import catalogStyles from '../styles/heroes.css?raw'

function renderCatalog(locale: 'ru' | 'en' = 'ru') {
  return renderToStaticMarkup(
    <I18nProvider initialLocale={locale}>
      <StaticRouter location="/heroes">
        <HeroesPage />
      </StaticRouter>
    </I18nProvider>,
  )
}

describe('каталог героев · Task 21.3', () => {
  it('выводит реальный каталог, поисковое поле и пять фильтров', () => {
    const html = renderCatalog()
    const count = heroCatalogSize()
    expect(html).toContain('Персонажи Dota 2')
    expect(html).toContain('type="search"')
    expect(html).toContain(`Найдено героев: ${count} из ${count}.`)
    expect(html.match(/<li class="hero-card"/g)).toHaveLength(count)
    expect(html).toMatch(/<legend>Основной атрибут<\/legend>/)
    for (const value of ['any', 'str', 'agi', 'int', 'universal']) {
      expect(html).toMatch(new RegExp(`type="radio"[^>]*value="${value}"`))
    }
  })

  it('показывает доступную сортировку до загрузки и не выводит фиктивные проценты', () => {
    const html = renderCatalog()
    expect(html).toContain('radio-selector--panther')
    expect(html).toContain('type="radio" checked="" value="name"')
    expect(html).not.toContain('value="pickRate"')
    expect(html).not.toContain('value="winRate"')
    expect(html).toContain('Загружаем статистику героев')
    expect(html).not.toContain('hero-metrics')
  })

  it('связывает выбранную карточку с панелью и сохраняет переход на маршрут героя', () => {
    const html = renderCatalog()
    const panelId = html.match(/<aside[^>]+id="([^"]+)"/)?.[1]
    expect(panelId).toBeTruthy()
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1)
    expect(html).toContain(`aria-pressed="true" aria-controls="${panelId}"`)
    expect(html).toContain('>Abaddon</h2>')
    expect(html).toContain('>Роли</h3>')
    expect(html).toContain('href="/heroes/102"')
    expect(html).toMatch(/<a[^>]*specular-button[^>]*>.*Открыть профиль героя/)
  })

  it('переводит заголовки, атрибуты и действия без изменения имени героя', () => {
    const html = renderCatalog('en')
    for (const text of ['Dota 2 Heroes', 'Hero catalog', 'Primary attribute', 'Universal', 'By name', 'Roles', 'Open hero profile']) {
      expect(html).toContain(text)
    }
    expect(html).toContain('>Abaddon</h2>')
    expect(html).not.toContain('Персонажи Dota 2')
  })

  it('совмещает поиск и атрибут с обеими метриками, оставляя пропуски в конце', () => {
    const matches = filterHeroes(heroCatalogEntries(), { query: 'assassin', attribute: 'agi' })
    const rates = new Map<number, HeroRateSnapshot>([
      [44, { winRate: null, pickRate: 4 }],
      [46, { winRate: 50, pickRate: 2 }],
      [88, { winRate: 100, pickRate: 10 }],
    ])
    expect(sortHeroes(matches, 'winRate', rates).map((hero) => hero.name)).toEqual([
      'Templar Assassin',
      'Phantom Assassin',
    ])
    expect(sortHeroes(matches, 'pickRate', rates).map((hero) => hero.name)).toEqual([
      'Phantom Assassin',
      'Templar Assassin',
    ])
  })

  it('даёт каждой группе собственное имя и оставляет радиокнопки нативными', () => {
    const options = [
      { value: 'one', label: 'One' },
      { value: 'two', label: 'Two' },
      { value: 'three', label: 'Three' },
      { value: 'four', label: 'Four' },
    ]
    const html = renderToStaticMarkup(
      <>
        <RadioSelector variant="glass" legend="Horizontal" options={options} value="one" onChange={() => {}} />
        <RadioSelector variant="panther" legend="Vertical" options={options} value="four" onChange={() => {}} />
      </>,
    )
    const names = [...html.matchAll(/<input name="([^"]+)" type="radio"/g)].map((match) => match[1])
    expect(names).toHaveLength(8)
    expect(new Set(names).size).toBe(2)
    expect(html.match(/checked=""/g)).toHaveLength(2)
    expect(html).toContain('checked="" value="four"')
    expect(html.match(/aria-hidden="true"/g)).toHaveLength(2)
    expect(html).not.toContain('tabindex="-1"')
  })

  it('предусматривает перенос фильтров, фокус и уменьшение движения', () => {
    expect(glassStyles).toMatch(/\.radio-selector__option input:focus-visible \+ span/)
    expect(glassStyles).toContain('flex-wrap: wrap')
    expect(glassStyles).toMatch(/prefers-reduced-motion: reduce[\s\S]*transition: none/)
    expect(pantherStyles).toContain('translateY(var(--selector-y')
    expect(pantherStyles).toMatch(/prefers-reduced-motion: reduce[\s\S]*transition: none/)
    expect(catalogStyles).toMatch(/max-width: 760px[\s\S]*grid-template-areas: 'preview' 'results'/)
  })
})
