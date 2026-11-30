import { describe, expect, it, vi } from 'vitest'
import { parsePublicPlayer, publicAccountId } from './publicPlayer'
import { createSteamPublicProfileHandler } from '../../supabase/functions/steam-public-profile/handler'

const id = '76561197960435530'
const matchingProfile = { response: { players: [{ steamid: id, personaname: 'Игрок',
  avatarfull: 'https://avatars.steamstatic.com/player.jpg', realname: 'private data' }] } }
const request = (steamId = id) => new Request('http://localhost/profile?steamId=' + steamId)

describe('Public player identifiers', () => {
  it.each([id, ' 169802 ', 'https://steamcommunity.com/profiles/' + id + '/?l=english',
    'steamcommunity.com/profiles/' + id])('normalizes %s', input => {
    expect(parsePublicPlayer(input)).toEqual({ accountId: 169802 })
  })
  it.each(['0', '4294967295', '76561202255233023', '76561197960265728', '169802.0', '1e3', '0169802', '-4'])('rejects %s', input => {
    expect(parsePublicPlayer(input)).toEqual({ error: 'invalid' })
  })
  it('rejects foreign, user-info and vanity URLs', () => {
    expect(parsePublicPlayer('https://steamcommunity.com@evil.test/profiles/' + id)).toEqual({ error: 'url' })
    expect(parsePublicPlayer('https://steamcommunity.com/id/person')).toEqual({ error: 'vanity' })
    expect(publicAccountId(id)).toBeNull()
  })
})

describe('Steam public profile handler', () => {
  it('returns only requested public fields and coalesces concurrent requests in its TTL', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(matchingProfile))
    let time = 0
    const handle = createSteamPublicProfileHandler({ apiKey: 'mock-key', fetchImpl, now: () => time })
    const responses = await Promise.all([handle(request()), handle(request())])
    for (const response of responses) {
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ steamId64: id, personaName: 'Игрок',
        avatarUrl: 'https://avatars.steamstatic.com/player.jpg', profileUrl: 'https://steamcommunity.com/profiles/' + id })
    }
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(String(fetchImpl.mock.calls[0][0])).not.toContain('mock-key')
    time = 300001
    expect((await handle(request())).status).toBe(200)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })
  it('ignores invalid or duplicate identifiers without an upstream call', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
    const handle = createSteamPublicProfileHandler({ apiKey: 'mock-key', fetchImpl })
    expect((await handle(request('1234'))).status).toBe(400)
    expect((await handle(request(id + '&steamId=' + id))).status).toBe(400)
    expect(fetchImpl).not.toHaveBeenCalled()
  })
  it('honors rate limiting and rejects a response for a different player', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(Response.json({ response: { players: [{ steamid: '76561198000000001' }] } }))
    let time = 0
    const handle = createSteamPublicProfileHandler({ apiKey: 'mock-key', fetchImpl, now: () => time })
    expect((await handle(request())).status).toBe(429)
    expect((await handle(request('76561198000000001'))).status).toBe(429)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    time = 30001
    expect((await handle(request())).status).toBe(502)
  })
  it('handles missing key, empty Steam responses and maps upstream failure', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ response: { players: [] } }))
      .mockRejectedValueOnce(new Error('network'))
    expect((await createSteamPublicProfileHandler({ apiKey: '', fetchImpl })(request())).status).toBe(503)
    const handle = createSteamPublicProfileHandler({ apiKey: 'mock-key', fetchImpl })
    expect((await handle(request())).status).toBe(404)
    expect((await handle(request('76561198000000001'))).status).toBe(502)
  })
})
