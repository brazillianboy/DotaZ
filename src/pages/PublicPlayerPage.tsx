import { useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import ProfileGameplay from '../components/ProfileGameplay'
import ProfileHeader from '../components/ProfileHeader'
import ProfileModeNav from '../components/ProfileModeNav'
import ProfileSectionNav from '../components/ProfileSectionNav'
import { useStratzProfile } from '../hooks/useTrendPositions'
import SpecularButton from '../components/home/react-bits/SpecularButton'
import { useI18n } from '../i18n/I18nContext'
import { createOpenDotaPlayerService } from '../lib/opendotaPlayer'
import { createPlayerProfileLoader, type PlayerProfileLoadResult } from '../lib/playerProfile'
import { fetchPublicSteamProfile, parsePublicPlayer, publicAccountId, type SteamLookup } from '../lib/publicPlayer'
import { playerErrorReason } from '../components/ProfileErrorNote'
import { steamIdFromAccountId, steamProfileUrl } from '../lib/steam/steamId'

function PublicPlayerResult({ accountId, loader, search }: {
  accountId: number
  loader: ReturnType<typeof createPlayerProfileLoader>
  search: ReactNode
}) {
  const { t } = useI18n()
  const stratz = useStratzProfile(accountId)
  const [steam, setSteam] = useState<SteamLookup | null>(null)
  const [gameplay, setGameplay] = useState<PlayerProfileLoadResult | null>(null)
  const [steamAttempts, retrySteam] = useState(0)
  const [gameAttempts, retryGame] = useState(0)
  const reloadGameplay = () => retryGame(gameAttempts + 1)

  useEffect(() => {
    const controller = new AbortController()
    setSteam(null)
    void fetchPublicSteamProfile(accountId, controller.signal).then(result => {
      if (!controller.signal.aborted) setSteam(result)
    })
    return () => controller.abort()
  }, [accountId, steamAttempts])

  useEffect(() => {
    const controller = new AbortController()
    setGameplay(null)
    void loader.load(accountId, { signal: controller.signal, force: gameAttempts > 0 }).then(result => {
      if (!controller.signal.aborted && result.status !== 'stale' && result.status !== 'aborted') setGameplay(result)
    }).catch(() => {
      if (!controller.signal.aborted) setGameplay({ status: 'unavailable', errors: {} })
    })
    return () => controller.abort()
  }, [accountId, gameAttempts, loader])

  const steamId = steamIdFromAccountId(accountId)!
  const identity = steam?.kind === 'ok' ? steam.profile : {
    steamId64: steamId, personaName: null, avatarUrl: null, profileUrl: steamProfileUrl(steamId),
  }
  const gameErrors = gameplay?.status === 'unavailable' ? Object.values(gameplay.errors) : []
  return <>
    {gameplay?.status === 'ok' && <ProfileSectionNav />}
    <ProfileHeader steamIdentity={identity} accountId={accountId} mode="public"
      rankTier={stratz.rankTier} rankState={stratz.rankState} />
    {steam === null && <span role="status" className="profile-visually-hidden">{t('profile.public.steamLoading')}</span>}
    {search}
    {steam !== null && steam.kind !== 'ok' && <div className="profile-unavailable panel">
      <p role="status">{t(`profile.public.steam.${steam.kind}`)}</p>
      {steam.kind !== 'notFound' && <SpecularButton animated={false} size="sm" onClick={() => retrySteam(steamAttempts + 1)}>
        {t('profile.retry')}
      </SpecularButton>}
    </div>}
    {gameplay === null && <p role="status" className="profile-loading panel">{t('profile.loading')}</p>}
    {gameplay?.status === 'ok' && <ProfileGameplay data={gameplay.data} stratz={stratz} onRetry={reloadGameplay} />}
    {gameplay !== null && gameplay.status !== 'ok' && <div className="profile-unavailable panel">
      <p role="status">{t('profile.unavailable')}</p>
      {[...new Set(gameErrors.map(error => playerErrorReason(t, error)))].map(reason => <p key={reason}>{reason}</p>)}
      <SpecularButton animated={false} size="sm" onClick={reloadGameplay}>{t('profile.retryAll')}</SpecularButton>
    </div>}
  </>
}

export default function PublicPlayerPage() {
  const { t } = useI18n()
  const { accountId: rawAccountId } = useParams()
  const accountId = rawAccountId === undefined ? null : publicAccountId(rawAccountId)
  const navigate = useNavigate()
  const loader = useMemo(() => createPlayerProfileLoader(createOpenDotaPlayerService()), [])
  const search = <PlayerSearch key={rawAccountId ?? 'search'} initialValue={rawAccountId ?? ''}
    compact={accountId !== null} onSearch={id => navigate('/players/' + id)} />
  return <section className="page page--profile">
    <div className="container">
      <ProfileModeNav mode="public" />
      {accountId === null && <h1>{t('profile.mode.public')}</h1>}
      {accountId === null && search}
      {rawAccountId !== undefined && accountId === null && <p role="alert">{t('profile.public.error.invalid')}</p>}
      {accountId !== null && <PublicPlayerResult key={accountId} accountId={accountId} loader={loader} search={search} />}
    </div>
  </section>
}

export function PlayerSearch({ initialValue = '', compact = false, onSearch }: {
  initialValue?: string; compact?: boolean; onSearch: (id: number) => void
}) {
  const { t } = useI18n()
  const inputId = useId()
  const [value, setValue] = useState(initialValue)
  const [error, setError] = useState<'invalid' | 'url' | 'vanity' | null>(null)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const result = parsePublicPlayer(value)
    if ('error' in result) {
      setError(result.error)
      return
    }
    setError(null)
    onSearch(result.accountId)
  }
  return <form className={`panel profile-search${compact ? ' profile-search--compact' : ''}`} onSubmit={submit}>
    <label htmlFor={inputId}>{t('profile.public.search')}</label>
    <div className="profile-search__row">
      <input id={inputId} type="text" value={value} onChange={event => { setValue(event.target.value); setError(null) }}
        maxLength={200} autoComplete="off" spellCheck={false} aria-invalid={error !== null}
        aria-describedby={error ? inputId + '-error' : compact ? undefined : inputId + '-hint'}
        placeholder={compact ? t('profile.public.hint') : undefined} />
      <button type="submit" className="btn btn--ghost profile-search__button">{t('profile.public.submit')}</button>
    </div>
    {!compact && <p id={inputId + '-hint'} className="stub__hint">{t('profile.public.hint')}</p>}
    {error && <p id={inputId + '-error'} role="alert">{t(`profile.public.error.${error}`)}</p>}
  </form>
}
