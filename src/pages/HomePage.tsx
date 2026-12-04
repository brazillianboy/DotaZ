import { useState, useTransition, type FormEvent, type PointerEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import CyberCard from '../components/home/CyberCard'
import GradientButton from '../components/home/GradientButton'
import HeroAtmosphere, { useHeroEffects } from '../components/home/HeroAtmosphere'
import HeroMark from '../components/home/HeroMark'
import SpecularButton from '../components/home/react-bits/SpecularButton'
import { useI18n } from '../i18n/I18nContext'
import type { TranslationKey } from '../i18n/translations'
import { matchIdErrorText, type MatchIdErrorCode } from '../i18n/errors'
import { validateMatchId } from '../lib/opendota'

const features = [
  { key: 'analytics', path: 'M4 19V5m0 14h16M8 15v-3m4 3V8m4 7V5' },
  { key: 'lane', path: 'M12 3v3m0 12v3M3 12h3m12 0h3M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm0 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z' },
  { key: 'heroes', path: 'M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14', to: '/heroes' },
  { key: 'history', path: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l4 2', to: '/history' },
  { key: 'languages', path: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c-4 4-4 14 0 18m0-18c4 4 4 14 0 18' },
] as const

const officialNews = [
  {
    id: 'dota',
    title: 'home.news.dota',
    items: [
      { key: 'cosmicChaos', date: '2026-12-03', href: 'https://www.dota2.com/newsentry/689775303935921243', image: 'cosmic-chaos.jpg', source: 'Valve' },
      { key: 'patch742a', date: '2026-11-24', href: 'https://www.dota2.com/patches/7.42a', image: 'dota-patch.jpg', source: 'Valve' },
    ],
  },
  {
    id: 'esports',
    title: 'home.news.esports',
    items: [
      { key: 'dreamleague', date: '2026-12-02', href: 'https://pro.eslgaming.com/dreamleague/', image: 'dreamleague-logo.png', logo: true, source: 'ESL' },
      { key: 'blastSlam', date: '2026-11-29', href: 'https://blast.tv/dota/tournaments/blast-slam-ix/series/34171de9/liquid-yandex', image: 'blast-slam-ix.jpg', source: 'BLAST' },
    ],
  },
] as const satisfies readonly { id: string; title: TranslationKey; items: readonly {
  key: string; date: string; href: string; image: string; logo?: boolean; source: string;
}[] }[]

const projectNews = [
  { key: 'profiles', date: '2026-12-04', to: '/players' },
  { key: 'history', date: '2026-12-04', to: '/history' },
] as const

function trackHero(event: PointerEvent<HTMLElement>) {
  if (event.pointerType !== 'mouse') return
  const { currentTarget, clientX, clientY } = event
  const rect = currentTarget.getBoundingClientRect()
  const x = (clientX - rect.left) / rect.width
  const y = (clientY - rect.top) / rect.height
  currentTarget.style.setProperty('--stage-x', x * 100 + '%')
  currentTarget.style.setProperty('--stage-y', y * 100 + '%')
  currentTarget.style.setProperty('--mark-rx', (0.5 - y) * 12 + 'deg')
  currentTarget.style.setProperty('--mark-ry', (x - 0.5) * 16 + 'deg')
}

function resetHero(event: PointerEvent<HTMLElement>) {
  const { style } = event.currentTarget
  for (const name of ['--stage-x', '--stage-y', '--mark-rx', '--mark-ry']) style.removeProperty(name)
}

export default function HomePage() {
  const navigate = useNavigate()
  const { t, locale } = useI18n()
  const [matchId, setMatchId] = useState('')
  const [matchIdError, setMatchIdError] = useState<MatchIdErrorCode | null>(null)
  const [isPending, startTransition] = useTransition()
  const animated = useHeroEffects()
  const newsDate = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

  function handleMatchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isPending) return
    const result = validateMatchId(matchId)
    if (!result.ok) {
      setMatchIdError(result.code)
      return
    }
    setMatchIdError(null)
    startTransition(() => { void navigate('/matches/' + result.value) })
  }

  return (
    <div className="home">
      <section className="home-hero" aria-labelledby="home-title" onPointerMove={animated ? trackHero : undefined} onPointerLeave={animated ? resetHero : undefined}>
        <HeroAtmosphere animated={animated} />
        <div className="container home-hero__inner">
          <div className="home-hero__copy">
            <h1 id="home-title">
              {t('home.title')} <span>{t('home.titleAccent')}</span>
            </h1>
            <p className="home-hero__lead">{t('home.lead')}</p>
            <form className="home-form" aria-label={t('home.formLabel')} onSubmit={handleMatchSubmit} noValidate>
              <div className="home-form__row">
                <label className="home-form__input">
                  <span className="visually-hidden">{t('home.inputLabel')}</span>
                  <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                    <path d="m10 13 4-4m-4-2 3-3a4 4 0 0 1 6 6l-3 3m-2 4-3 3a4 4 0 0 1-6-6l3-3" />
                  </svg>
                  <input
                    type="text" inputMode="numeric" autoComplete="off" value={matchId}
                    placeholder={t('home.inputPlaceholder')}
                    aria-invalid={matchIdError ? true : undefined}
                    aria-describedby={matchIdError ? 'home-match-error home-match-help' : 'home-match-help'}
                    disabled={isPending}
                    onChange={(event) => { setMatchId(event.target.value); setMatchIdError(null) }}
                  />
                </label>
                <GradientButton type="submit" loading={isPending}>
                  {t(isPending ? 'home.submitting' : 'home.submit')}
                </GradientButton>
              </div>
              {matchIdError && <p className="home-form__error" id="home-match-error" role="alert">{matchIdErrorText(t, matchIdError)}</p>}
              {isPending && <span className="visually-hidden" role="status">{t('home.submitting')}</span>}
            </form>
            <div className="home-hero__actions">
              <details className="home-form__help">
                <summary id="home-match-help">{t('home.howToFindTitle')}</summary>
                <p>{t('home.howToFindText')}</p>
              </details>
              <SpecularButton
                className="home-hero__about" size="sm" radius={9} tint="#6d495f" tintOpacity={0.24}
                baseColor="#ed5b73" lineColor="#ffe2e9" idleIntensity={0.28} proximity={90}
                animated={animated}
                onClick={() => {
                  const about = document.getElementById('home-about-title')
                  about?.focus({ preventScroll: true })
                  about?.scrollIntoView({ behavior: animated ? 'smooth' : 'instant' })
                }}
              >
                {t('nav.about')} <span aria-hidden="true">→</span>
              </SpecularButton>
            </div>
          </div>
          <HeroMark />
        </div>
      </section>

      <section className="home-section" aria-labelledby="home-features-title">
        <div className="container">
          <h2 id="home-features-title">{t('home.featuresTitle')} <span>DotaZ</span></h2>
          <ul className="home-features">
            {features.map((feature) => (
              <CyberCard key={feature.key}>
                <svg className="home-feature-icon" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d={feature.path} />
                </svg>
                <h3>
                  {'to' in feature ? <Link to={feature.to}>{t(`home.feature.${feature.key}.title`)} <span aria-hidden="true">↗</span></Link> : t(`home.feature.${feature.key}.title`)}
                </h3>
                <p>{t(`home.feature.${feature.key}.text`)}</p>
              </CyberCard>
            ))}
          </ul>
        </div>
      </section>

      <section className="home-section" aria-labelledby="home-news-title">
        <div className="container">
          <h2 id="home-news-title">{t('home.news.title')}</h2>
          <div className="home-news">
            {officialNews.map(({ id, title, items }) => (
              <section key={id} className="home-news__feed" aria-labelledby={`home-news-${id}`}>
                <header className="home-news__head">
                  <h3 id={`home-news-${id}`}>{t(title)}</h3>
                  {id === 'dota' && (
                    <a href={`https://www.dota2.com/news?l=${locale === 'ru' ? 'russian' : 'english'}`}>
                      {t('home.news.allDota')} <span aria-hidden="true">↗</span>
                    </a>
                  )}
                </header>
                <ul>
                  {items.map(item => (
                    <li key={item.key} className="home-news__story">
                      <div className={`home-news__image${'logo' in item && item.logo ? ' home-news__image--logo' : ''}`}>
                        <img src={`/assets/news/${item.image}`} alt="" loading="lazy" decoding="async" />
                      </div>
                      <div>
                        <div className="home-news__meta">
                          <time dateTime={item.date}>{newsDate.format(new Date(item.date))}</time>
                          <span>{item.source}</span>
                        </div>
                        <h4><a href={item.href}>{t(`home.news.${item.key}.title`)}</a></h4>
                        <p>{t(`home.news.${item.key}.text`)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <section className="home-news__feed" aria-labelledby="home-news-project">
              <header className="home-news__head">
                <h3 id="home-news-project">DotaZ</h3>
              </header>
              <ul>
                {projectNews.map(({ key, date, to }) => (
                  <li key={key}>
                    <time dateTime={date}>{newsDate.format(new Date(date))}</time>
                    <h4><Link to={to}>{t(`home.news.${key}.title`)}</Link></h4>
                    <p>{t(`home.news.${key}.text`)}</p>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      </section>

      <section className="home-about" aria-labelledby="home-about-title">
        <div className="container home-about__inner">
          <div className="home-about__brand">
            <img src="/favicon.svg" width="38" height="38" alt="" />
            <strong>Dota<span>Z</span></strong>
          </div>
          <div>
            <h2 id="home-about-title" tabIndex={-1}>{t('home.about.title')}</h2>
            <p>{t('home.about.description')}</p>
            <p className="home-about__year">{t('home.about.year')}</p>
          </div>
          <a href="https://www.opendota.com/" className="home-about__source">
            <span>{t('home.about.source')}</span>
            <strong>OpenDota API <span aria-hidden="true">↗</span></strong>
          </a>
        </div>
      </section>
    </div>
  )
}
