import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import GradientButton from '../components/home/GradientButton'
import { I18nProvider } from '../i18n/I18nContext'
import HomePage from './HomePage'

describe('Task 21.1: главная страница', () => {
  it.each([
    ['ru', 'Анализировать матч', 'Как это работает?', 'О проекте'],
    ['en', 'Analyze Match', 'How It Works', 'About the Project'],
  ] as const)('показывает рабочую форму и нижний раздел на %s', (locale, submit, steps, about) => {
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
    expect(html).toContain(steps)
    expect(html.match(/class="home-cyber"/g)).toHaveLength(5)
    expect(html).toContain('href="/heroes"')
    expect(html).toContain('href="/history"')
    expect(html).toContain('href="https://www.opendota.com/"')
    expect(html).toContain('2026')
    expect(html).toContain('tabindex="-1">' + about)
    expect(html.indexOf('id="home-about-title"')).toBeGreaterThan(html.indexOf('id="home-steps-title"'))
    expect(html).not.toMatch(/preview-card|guide-card|Информация о мете|Актуальная мета|Meta information|Current meta|<canvas/)
  })

  it('блокирует повторную отправку и объявляет состояние загрузки', () => {
    const html = renderToStaticMarkup(<GradientButton type="submit" loading>Открываем матч…</GradientButton>)

    expect(html).toContain('type="submit"')
    expect(html).toContain('disabled=""')
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain('Открываем матч…')
  })
})
