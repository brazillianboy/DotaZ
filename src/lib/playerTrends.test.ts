import { describe, expect, it } from 'vitest'
import { parseStratzProfile, parseTrendPositions } from '../hooks/useTrendPositions'
import { heroIconUrl, heroCatalogEntries } from './heroes'
import { aggregatePlayerTrends, trendHeroColor, trendPoint, trendSectorIconSize,
  trendSectorPath, trendsWinRate, type TrendMatch } from './playerTrends'

function match(id: number, patch: Partial<TrendMatch> = {}): TrendMatch {
  return { matchId: String(id), startTime: new Date(id * 1000).toISOString(),
    heroId: id % 2 ? 41 : 5, outcome: 'win', ...patch }
}

describe('Player trends', () => {
  it('uses the newest unique matches and caps both samples without padding', () => {
    const history = Array.from({ length: 103 }, (_, index) => match(index + 1))
    for (const limit of [25, 100] as const) {
      const sample = aggregatePlayerTrends([history[102], ...history], [], limit)
      expect(sample.total).toBe(limit)
      expect(sample.heroes.reduce((total, hero) => total + hero.count, 0)).toBe(limit)
      expect(sample.positions.map(row => [row.key, row.count])).toEqual([[0, limit]])
      const cutoff = aggregatePlayerTrends([...history, match(1, { heroId: 7 })], [], limit)
      expect(cutoff.heroes.some(row => row.key === 7)).toBe(false)
    }
    expect(aggregatePlayerTrends(history.slice(0, 37), [], 100).total).toBe(37)
    expect(aggregatePlayerTrends([match(1, { startTime: null }), match(2, { matchId: '0' })], [], 100).total).toBe(0)
  })

  it('joins by match and hero, tracks results independently and groups both directions', () => {
    const model = aggregatePlayerTrends([
      match(7), match(5), match(3, { outcome: 'loss' }), match(1, { outcome: 'unknown' }), match(2),
    ], [
      { matchId: '7', heroId: 41, position: 1 }, { matchId: '5', heroId: 41, position: 2 },
      { matchId: '3', heroId: 5, position: 2 }, { matchId: '2', heroId: 5, position: 1 },
    ], 25)
    expect(model.heroes[0]).toMatchObject({ key: 41, count: 4, wins: 2, losses: 1, unknown: 1 })
    expect(trendsWinRate(model.heroes[0])).toBe(66.7)
    expect([...model.heroes[0].related]).toEqual([[1, 1], [2, 1], [0, 2]])
    expect([...model.positions[0].related]).toEqual([[41, 1], [5, 1]])
    expect(model.positions.find(row => row.key === 0)).toMatchObject({ count: 2, wins: 0, losses: 1, unknown: 1 })
    const unknown = aggregatePlayerTrends([match(1, { outcome: 'unknown' })], [], 25)
    expect(trendsWinRate(unknown.heroes[0])).toBeNull()
  })

  it('rejects duplicate or invalid positions and responses for another player', () => {
    const valid = { matchId: '3', heroId: 41, position: 1 }
    expect(parseTrendPositions({ accountId: 2, positions: [valid] }, 1)).toEqual([])
    expect(parseTrendPositions({ accountId: 1, positions: [valid, valid,
      { ...valid, matchId: '4', position: 6 }, { ...valid, matchId: '5', position: '1' }] }, 1)).toEqual([])
    expect(parseTrendPositions({ accountId: 1, positions: [valid] }, 1)).toEqual([valid])
    const conflict = aggregatePlayerTrends([match(3)], [
      { matchId: '3', heroId: 41, position: 1 }, { matchId: '3', heroId: 41, position: 5 },
    ], 25)
    expect(conflict.positions[0].key).toBe(0)
  })

  it('distinguishes a successful response without a rank from another account and validates medal codes', () => {
    expect(parseStratzProfile({ accountId: 2, rankTier: 80 }, 1)).toBeNull()
    expect(parseStratzProfile({ accountId: 1, rankTier: null }, 1)).toBeNull()
    expect(parseStratzProfile({ accountId: 1, positions: [], rankTier: 79 }, 1))
      .toMatchObject({ rankTier: null, positionsState: 'unavailable' })
    expect(parseStratzProfile({ accountId: 1, positions: [], rankTier: 80 }, 1)?.rankTier).toBe(80)
    expect(parseStratzProfile({ accountId: 1, positions: [{ matchId: '23', heroId: 6, position: 99 }] }, 1)).toBeNull()
  })

  it('counts valid matches with missing heroes and discards conflicting duplicate attributes', () => {
    const model = aggregatePlayerTrends([
      match(3, { heroId: null }), match(2), match(2, { outcome: 'loss', heroId: 41 }),
      match(1, { heroId: null, outcome: 'unknown' }), match(1),
    ], [{ matchId: '2', heroId: 41, position: 1 }], 100)
    expect(model.total).toBe(3)
    expect(model.heroes[0]).toMatchObject({ key: 0, count: 2, wins: 1, losses: 0, unknown: 1 })
    expect(model.positions.map(row => [row.key, row.count])).toEqual([[0, 3]])
  })

  it('uses catalog icons and persistent muted tints for the same hero', () => {
    expect(heroIconUrl(41)).toMatch(/\/heroes\/icons\/faceless_void\.png$/)
    expect(heroIconUrl(9999)).toBeNull()
    expect(trendHeroColor(41)).toBe('#a18abb')
    expect(trendHeroColor(36)).toBe('#8ab5a1')
    expect(trendHeroColor(9999)).toBe('#858797')
    expect(heroCatalogEntries().filter(hero => trendHeroColor(hero.heroId) === '#858797').map(hero => hero.name)).toEqual([])
  })

  it('draws full circles with four arcs and fits icons without growing small sectors', () => {
    expect(trendPoint(100, 0)).toEqual({ x: 220, y: 120 })
    expect(trendSectorPath(66, 122, 0, 360).match(/ A /g)).toHaveLength(4)
    expect(trendSectorPath(66, 122, 0, 3.6).match(/ A /g)).toHaveLength(2)
    expect(trendSectorIconSize(134, 197, 3.6, 41)).toBe(0)
    expect(trendSectorIconSize(134, 197, 90, 41)).toBe(41)
    expect(trendSectorIconSize(66, 122, 90, 31)).toBe(31)
  })
})
