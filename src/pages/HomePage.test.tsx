import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import GradientButton from '../components/home/GradientButton'
import { I18nProvider } from '../i18n/I18nContext'
import HomePage from './HomePage'

describe('Task 21.1: главная страница', () => {
  it.each([
    ['ru', 'Анализировать матч', 'Все новости Valve', 'Обновили профили игроков', 'О проекте'],
    ['en', 'Analyze Match', 'All Valve news', 'Updated player profiles', 'About the Project'],
  ] as const)('показывает рабочую форму, новости и нижний раздел на %s', (locale, submit, valveNews, projectNews, about) => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <I18nProvider initialLocale={locale}>
          <HomePage />
        </I18nProvider>
      </MemoryRouter>,
    )

    expect(html).toContain('type="submit"')
    expect(html).toContain('inputMode="numeric"')
    expect(html).toContain(submit)
    expect(html).toContain(valveNews)
    expect(html).toContain(projectNews)
    expect(html).toContain('href="https://www.dota2.com/newsentry/689775303935921243"')
    expect(html).toContain('href="https://www.dota2.com/patches/7.42a"')
    expect(html).toContain('href="https://pro.eslgaming.com/dreamleague/"')
    expect(html).toContain('href="https://blast.tv/dota/tournaments/blast-slam-ix/series/34171de9/liquid-yandex"')
    expect(html.match(/<img src="\/assets\/news\//g)).toHaveLength(4)
    expect(html.match(/aria-labelledby="home-news-project"[\s\S]*?<\/section>/)?.[0]).not.toContain('<img')
    expect(html.match(/class="home-cyber"/g)).toHaveLength(5)
    expect(html).toContain('href="/heroes"')
    expect(html).toContain('href="/history"')
    expect(html).toContain('href="https://www.opendota.com/"')
    expect(html).toContain('2026')
    expect(html).toContain('tabindex="-1">' + about)
    expect(html.indexOf('id="home-about-title"')).toBeGreaterThan(html.indexOf('id="home-news-title"'))
    expect(html).not.toMatch(/Как это работает\?|How It Works|preview-card|guide-card|Информация о мете|Актуальная мета|Meta information|Current meta|<canvas/)
  })

  it('блокирует повторную отправку и объявляет состояние загрузки', () => {
    const html = renderToStaticMarkup(<GradientButton type="submit" loading>Открываем матч…</GradientButton>)

    expect(html).toContain('type="submit"')
    expect(html).toContain('disabled=""')
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain('Открываем матч…')
  })
})
