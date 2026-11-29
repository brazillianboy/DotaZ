import { Link } from 'react-router-dom'
import { useI18n } from '../i18n/I18nContext'

export default function AboutPage() {
  const { t } = useI18n()

  return (
    <section className="stub about-page">
      <div className="container">
        <header className="about-page__intro panel">
          <img src="/favicon.svg" width="52" height="52" alt="" />
          <div>
            <h1 className="stub__title">{t('home.about.title')}</h1>
            <p className="stub__text">{t('home.about.description')}</p>
          </div>
        </header>
        <div className="about-page__grid">
          <section className="panel">
            <h2>{t('home.featuresTitle')} DotaZ</h2>
            <ul>
              <li><Link to="/">{t('home.feature.analytics.title')} <span aria-hidden="true">↗</span></Link></li>
              <li><Link to="/heroes">{t('home.feature.heroes.title')} <span aria-hidden="true">↗</span></Link></li>
              <li><Link to="/history">{t('nav.history')} <span aria-hidden="true">↗</span></Link></li>
              <li><Link to="/progress">{t('nav.progress')} <span aria-hidden="true">↗</span></Link></li>
            </ul>
          </section>
          <section className="panel">
            <h2>{t('home.about.source')}</h2>
            <p><a href="https://www.opendota.com/">OpenDota API <span aria-hidden="true">↗</span></a></p>
            <p>{t('home.about.year')}</p>
            <p className="stub__hint">{t('about.independent')}</p>
          </section>
        </div>
      </div>
    </section>
  )
}
