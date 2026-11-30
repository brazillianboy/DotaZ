import { accountIdFromSteamId64, DOTA_ACCOUNT_ID_MAX, steamIdFromAccountId, steamProfileUrl } from './steam/steamId'
import { sanitizeAvatarUrl, sanitizeDisplayName, type SteamPublicProfile } from './steam/profile'

export function publicAccountId(value: string): number | null {
  if (!/^[1-9]\d{0,9}$/.test(value)) return null
  const id = Number(value)
  return id < DOTA_ACCOUNT_ID_MAX ? id : null
}

export function parsePublicPlayer(input: string):
  | { accountId: number }
  | { error: 'invalid' | 'url' | 'vanity' } {
  const value = input.trim()
  const account = publicAccountId(value)
  if (account !== null) return { accountId: account }
  let steamId = value
  if (!/^\d+$/.test(value) && value.includes('/')) {
    if (/^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/id\//i.test(value)) return { error: 'vanity' }
    const url = /^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/profiles\/(\d{17})\/?(?:[?#][^\s]*)?$/i.exec(value)
    if (!url) return { error: 'url' }
    steamId = url[1]
  }
  const id = accountIdFromSteamId64(steamId)
  return id === null || id === 0 || id === DOTA_ACCOUNT_ID_MAX ? { error: 'invalid' } : { accountId: id }
}

export type SteamLookup = { kind: 'ok'; profile: SteamPublicProfile } |
  { kind: 'unavailable' | 'notFound' | 'rate' | 'timeout' }

export async function fetchPublicSteamProfile(accountId: number, signal: AbortSignal): Promise<SteamLookup> {
  const steamId = steamIdFromAccountId(accountId)
  const base = import.meta.env.VITE_SUPABASE_URL
  if (!base || !steamId) return { kind: 'unavailable' }
  const controller = new AbortController()
  const stop = () => controller.abort()
  signal.addEventListener('abort', stop, { once: true })
  if (signal.aborted) stop()
  const timer = setTimeout(stop, 8000)
  try {
    const url = new URL('/functions/v1/steam-public-profile', base)
    url.searchParams.set('steamId', steamId)
    const response = await fetch(url, { signal: controller.signal, credentials: 'omit', redirect: 'error' })
    if (!response.ok) {
      if (response.status === 429) return { kind: 'rate' }
      if (response.status === 504) return { kind: 'timeout' }
      if (response.status === 404 && (await response.json())?.error === 'not_found') return { kind: 'notFound' }
      return { kind: 'unavailable' }
    }
    const profile = await response.json()
    if (profile?.steamId64 !== steamId) return { kind: 'unavailable' }
    return {
      kind: 'ok',
      profile: {
        steamId64: steamId,
        personaName: sanitizeDisplayName(profile.personaName),
        avatarUrl: sanitizeAvatarUrl(profile.avatarUrl),
        profileUrl: steamProfileUrl(steamId),
      },
    }
  } catch {
    return { kind: controller.signal.aborted && !signal.aborted ? 'timeout' : 'unavailable' }
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
  }
}
