import { useEffect, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import HeroAvatar from '../components/HeroAvatar'
import { formatClock } from '../i18n/formatters'
import { useI18n } from '../i18n/I18nContext'
import { fetchMatchFeed, InvalidMatchFeedError, type MatchFeedKind, type MatchFeedRow } from '../lib/matchBrowser'
import './MatchBrowserPage.css'

type FeedState = { status: 'loading' } | { status: 'error'; reason: 'rateLimit' | 'invalid' | 'error' } | { status: 'ready'; rows: MatchFeedRow[] }
const titles = { public: 'matchFeed.public', esports: 'matchFeed.esports' } as const
const paths = { public: '/matches', esports: '/matches/esports' } as const
const cache = new Map<MatchFeedKind, { rows: MatchFeedRow[]; expiresAt: number }>()

function MatchTeam({ team, fallback, winner }: {
  team: MatchFeedRow['radiant']; fallback: string; winner: boolean;
}) {
  return <div className="match-feed__team" data-winner={winner || undefined}>
    <span>{team.name ?? fallback}</span>
    {team.heroes.length > 0 && <div className="match-feed__roster">
      {team.heroes.map((id, index) => <HeroAvatar key={`${index}-${id}`} heroId={id} />)}
    </div>}
  </div>
}

export default function MatchBrowserPage({ kind }: { kind: MatchFeedKind }) {
  const { t, formatDateTime } = useI18n()
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<FeedState>(() => {
    const entry = cache.get(kind)
    return entry && entry.expiresAt > Date.now() ? { status: 'ready', rows: entry.rows } : { status: 'loading' }
  })

  useEffect(() => {
    const entry = cache.get(kind)
    if (entry && entry.expiresAt > Date.now()) return
    const controller = new AbortController()
    void Promise.resolve().then(async () => {
      if (controller.signal.aborted) return
      try {
        const rows = await fetchMatchFeed(kind, controller.signal)
        if (controller.signal.aborted) return
        cache.set(kind, { rows, expiresAt: Date.now() + 60_000 })
        setState({ status: 'ready', rows })
      } catch (error) {
        if (!controller.signal.aborted) setState({ status: 'error', reason: error instanceof InvalidMatchFeedError
          ? 'invalid' : error instanceof Error && error.message === 'rate-limit' ? 'rateLimit' : 'error' })
      }
    })
    return () => controller.abort()
  }, [kind, attempt])

  return <section className="match-feed" aria-labelledby="match-feed-title">
    <div className="container">
      <header className="match-feed__head">
        <h1 id="match-feed-title">{t('nav.matches')}</h1>
        <nav className="match-feed__tabs" aria-label={t('matchFeed.navigation')}>
          <NavLink end to={paths.public}>{t(titles.public)}</NavLink>
          <NavLink to={paths.esports}>{t(titles.esports)}</NavLink>
        </nav>
        <p>{t(kind === 'public' ? 'matchFeed.publicHint' : 'matchFeed.esportsHint')}</p>
      </header>
      {state.status === 'loading' && <p role="status">{t('common.loading')}</p>}
      {state.status === 'error' && <div className="match-feed__error">
        <p role="alert">{t(`matchFeed.${state.reason}`)}</p>
        <button type="button" className="btn btn--ghost" onClick={() => {
          setState({ status: 'loading' })
          setAttempt(value => value + 1)
        }}>{t('common.retry')}</button>
      </div>}
      {state.status === 'ready' && (state.rows.length === 0
        ? <p role="status">{t('matchFeed.empty')}</p>
        : <ul className="match-feed__list">
          {state.rows.map(row => {
            const started = formatDateTime(row.startedAt)
            const winner = row.radiantWin === null ? null : row.radiantWin
              ? row.radiant.name ?? t('matchHeader.radiantShort')
              : row.dire.name ?? t('matchHeader.direShort')
            const score = row.radiant.score !== null && row.dire.score !== null ? `${row.radiant.score} : ${row.dire.score}` : null
            return <li key={row.id} className="match-feed__row">
              <div className="match-feed__meta">
                <Link to={`/matches/${row.id}`}>{t('history.matchTitle', { id: row.id })} <span aria-hidden="true">→</span></Link>
                {row.league && <span>{row.league}</span>}
                {started && <time dateTime={row.startedAt ?? undefined}>{started}</time>}
              </div>
              <div className="match-feed__teams">
                <MatchTeam team={row.radiant} fallback={t('matchHeader.radiantShort')} winner={row.radiantWin === true} />
                <span className="match-feed__score">{score ?? '–'}</span>
                <MatchTeam team={row.dire} fallback={t('matchHeader.direShort')} winner={row.radiantWin === false} />
              </div>
              <div className="match-feed__result">
                <span>{winner ? t('matchFeed.winner', { team: winner }) : t('profile.result.unknown')}</span>
                {row.duration !== null && <span>{formatClock(row.duration)}</span>}
              </div>
            </li>
          })}
        </ul>)}
    </div>
  </section>
}
