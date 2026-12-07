import { describe, expect, it } from 'vitest'
import { InvalidMatchFeedError, parseMatchFeed } from './matchBrowser'

describe('OpenDota match lists', () => {
  it('distinguishes an empty list from malformed or entirely invalid rows', () => {
    expect(parseMatchFeed([], 'public')).toEqual([])
    expect(() => parseMatchFeed({ matches: [] }, 'esports')).toThrow(InvalidMatchFeedError)
    expect(() => parseMatchFeed([{ match_id: 10, duration: 100 }], 'public')).toThrow(InvalidMatchFeedError)
  })
  it('keeps partially available public rosters and skips games without playable data', () => {
    const raw = { match_id: 9119254755, duration: 69, start_time: 1796407574, radiant_win: false,
      radiant_team: [72, 0, '55', 95], dire_team: [] }
    const rows = parseMatchFeed([raw, raw, { ...raw, match_id: 42, duration: 0 },
      { ...raw, match_id: 43, radiant_team: [] }], 'public')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ id: '9119254755', duration: 69, radiantWin: false,
      radiant: { heroes: [72, 95] }, dire: { heroes: [] } })
  })

  it('reads league, teams, and score for pro games without inferring the winner from kills', () => {
    const [row] = parseMatchFeed([{ match_id: '9119085364', duration: 2584, league_name: 'DreamLeague Season 30',
      radiant_name: 'OG', dire_name: 'Team Liquid', radiant_score: 29, dire_score: 28 }], 'esports')
    expect(row).toMatchObject({ league: 'DreamLeague Season 30', radiantWin: null,
      radiant: { name: 'OG', score: 29 }, dire: { name: 'Team Liquid', score: 28 } })
  })
})
