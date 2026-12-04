import { useState } from 'react'

import type { SteamPublicProfile } from '../lib/steam/profile'
import { steamProfileUrl } from '../lib/steam/steamId'
import { useI18n } from '../i18n/I18nContext'
import ProfileRank from './ProfileRank'
import type { StratzRankState } from '../hooks/useTrendPositions'

interface ProfileHeaderProps {
  /** Проверенная Steam-личность текущего пользователя (из Supabase под RLS). */
  steamIdentity: SteamPublicProfile
  mode?: 'personal' | 'public'
  /** Dota 2 account ID, вычисленный из SteamID64; `null`, если преобразование невозможно. */
  accountId: number | null
  rankTier?: number | null
  rankState?: StratzRankState
}

/**
 * Заголовок личного профиля (Task 20B).
 *
 * Показывает только проверенную личность: ник — как есть (без нормализации и
 * перевода), аватар — из сохранённого профиля Steam, SteamID64 — технический
 * идентификатор. Отдельно выводится вычисленный Dota 2 account ID, чтобы связь
 * трёх идентификаторов (Supabase UUID / SteamID64 / account_id) была явной.
 *
 * Никаких полей ввода идентификаторов здесь нет: SteamID64 нельзя подменить из
 * интерфейса, он приходит из привязки, созданной серверной проверкой OpenID.
 */
export default function ProfileHeader({
  steamIdentity, accountId, mode = 'personal', rankTier = null, rankState = 'ready',
}: ProfileHeaderProps) {
  const { t } = useI18n()
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null)
  const avatarUrl = steamIdentity.avatarUrl
  const showAvatar = avatarUrl !== null && avatarUrl !== failedAvatar
  const profileUrl = steamProfileUrl(steamIdentity.steamId64)

  return (
    <header className="profile-header panel">
      <div className="profile-header__avatar-wrap">
        {showAvatar && avatarUrl !== null ? (
          <img
            className="profile-header__avatar"
            src={avatarUrl}
            alt={t('auth.steam.avatarAlt')}
            width={56}
            height={56}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setFailedAvatar(avatarUrl)}
          />
        ) : (
          <span className="profile-header__avatar profile-header__avatar--empty" aria-hidden="true">
            {(steamIdentity.personaName ?? t('auth.steam.unknownName')).slice(0, 1)}
          </span>
        )}
      </div>

      <div className="profile-header__body">
        <span className="profile-visually-hidden">{t(mode === 'personal' ? 'profile.verified' : 'profile.public.badge')}</span>
        <h1 className="profile-header__name">
          {steamIdentity.personaName ?? t('auth.steam.unknownName')}
        </h1>

        <dl className="profile-header__ids">
          <div className="profile-header__id">
            <dt>{t('profile.steamId')}</dt>
            <dd>
              <code>{steamIdentity.steamId64}</code>
            </dd>
          </div>
          <div className="profile-header__id">
            <dt>{t('profile.accountId')}</dt>
            <dd>
              {accountId === null ? (
                <span className="profile-header__id-missing">{t('profile.accountIdMissing')}</span>
              ) : (
                <code>{accountId}</code>
              )}
            </dd>
          </div>
        </dl>
      </div>
      <div className="profile-header__rank">
        <span>{t('profile.rank.current')}</span>
        {rankTier !== null ? <ProfileRank tier={rankTier} /> : (
          <span role="status">{t(rankState === 'loading' ? 'common.loading' :
            rankState === 'ready' ? 'profile.rank.noData' : 'profile.unavailableShort')}</span>
        )}
      </div>
      {profileUrl !== null && <a className="profile-header__link" href={profileUrl}
        target="_blank" rel="noreferrer noopener">{t('profile.openSteam')}</a>}
    </header>
  )
}
