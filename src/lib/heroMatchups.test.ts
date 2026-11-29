import { describe, expect, it } from 'vitest'

import {
  HERO_MATCHUPS_LIMIT,
  HERO_MATCHUPS_MIN_GAMES,
  loadHeroMatchups,
  parseMatchupRow,
  parseMatchupRows,
  rankMatchups,
  resetHeroMatchupsCache,
  type MatchupRow,
} from './heroMatchups'

/**
 * Матчапы героя (Task 19).
 *
 * Проверяются: строгий разбор ответа OpenDota, порог выборки 50 матчей,
 * две непересекающиеся группы по пять соперников, детерминированные тай-брейки
 * и честные состояния при нехватке данных.
 */

function row(opponentId: number, games: number, wins: number): MatchupRow {
  return { opponentId, games, wins, winRate: Math.round((wins / games) * 10000) / 100 }
}

describe('разбор матчапов', () => {
  it('подтверждённая пара разбирается с винрейтом запрошенного героя', () => {
    expect(parseMatchupRow({ hero_id: 2, games_played: 200, wins: 120 })).toEqual({
      opponentId: 2,
      games: 200,
      wins: 120,
      winRate: 60,
    })
  })

  it('неизвестный соперник и некорректные числа не принимаются', () => {
    expect(parseMatchupRow({ hero_id: 99999, games_played: 200, wins: 100 })).toBeNull()
    expect(parseMatchupRow({ hero_id: 2, games_played: 0, wins: 0 })).toBeNull()
    expect(parseMatchupRow({ hero_id: 2, games_played: 200, wins: 201 })).toBeNull()
    expect(parseMatchupRow({ hero_id: 2, games_played: 200, wins: -1 })).toBeNull()
    expect(parseMatchupRow({ hero_id: 2, games_played: '200', wins: 100 })).toBeNull()
    expect(parseMatchupRow({ hero_id: 2.5, games_played: 200, wins: 100 })).toBeNull()
    expect(parseMatchupRow(null)).toBeNull()
    expect(parseMatchupRow([{ hero_id: 2 }])).toBeNull()
  })

  it('дубли соперника схлопываются в строку с большей выборкой', () => {
    const rows = parseMatchupRows([
      { hero_id: 2, games_played: 120, wins: 60 },
      { hero_id: 2, games_played: 300, wins: 150 },
      { hero_id: 3, games_played: 0, wins: 0 },
    ])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toEqual(row(2, 300, 150))
  })

  it('не массив на входе не имитируется пустым успехом', () => {
    expect(parseMatchupRows(null)).toEqual([])
    expect(parseMatchupRows({ hero_id: 2 })).toEqual([])
  })
})

describe('ранжирование матчапов', () => {
  it('пара с 49 матчами исключается, с 50 — попадает', () => {
    const ranked = rankMatchups([row(2, 49, 49), row(3, HERO_MATCHUPS_MIN_GAMES, 25)])
    expect(ranked.qualifiedCount).toBe(1)
    expect(ranked.strongest).toEqual([row(3, 50, 25)])
    expect(ranked.strongest.some((item) => item.opponentId === 2)).toBe(false)
  })

  it('строятся две группы по пять без пересечений', () => {
    const rows = Array.from({ length: 14 }, (_unused, index) =>
      row(index + 2, 200, 100 + index * 5),
    )
    const ranked = rankMatchups(rows)
    expect(ranked.strongest).toHaveLength(HERO_MATCHUPS_LIMIT)
    expect(ranked.weakest).toHaveLength(HERO_MATCHUPS_LIMIT)
    const overlap = ranked.strongest.filter((strong) =>
      ranked.weakest.some((weak) => weak.opponentId === strong.opponentId),
    )
    expect(overlap).toEqual([])
    expect(ranked.weakest[0].winRate).toBeLessThan(ranked.strongest[0].winRate)
    expect(ranked.limitedCoverage).toBe(false)
  })

  it('равный винрейт разрешается выборкой, затем ID соперника', () => {
    const ranked = rankMatchups([row(9, 200, 100), row(4, 400, 200), row(7, 200, 100)])
    expect(ranked.strongest.map((item) => item.opponentId)).toEqual([4, 7])
    expect(ranked.weakest.map((item) => item.opponentId)).toEqual([9])
  })

  it('без пар выше порога рейтинг не строится', () => {
    const ranked = rankMatchups([row(2, 48, 25), row(3, 40, 20)])
    expect(ranked).toEqual({
      strongest: [],
      weakest: [],
      qualifiedCount: 0,
      limitedCoverage: true,
    })
  })

  it('семь подходящих пар делятся между обеими группами', () => {
    const rows = Array.from({ length: 7 }, (_unused, index) => row(index + 2, 150, 70 + index))
    const ranked = rankMatchups(rows)
    expect(ranked.strongest).toHaveLength(4)
    expect(ranked.weakest).toHaveLength(3)
    expect(ranked.limitedCoverage).toBe(true)
  })

  it('две пары распределяются по разным группам', () => {
    const ranked = rankMatchups([row(2, 50, 20), row(3, 50, 35)])
    expect(ranked.strongest).toEqual([row(3, 50, 35)])
    expect(ranked.weakest).toEqual([row(2, 50, 20)])
  })
})

function explorerRows(first90: number, second90: number, second180 = 70) {
  return {
    rows: [
      { hero_id: 3, games_90: first90, wins_90: 30, games_180: 80, wins_180: 40, games_365: 95, wins_365: 50 },
      { hero_id: 4, games_90: second90, wins_90: 20, games_180: second180, wins_180: 25, games_365: 90, wins_365: 35 },
    ],
  }
}

describe('загрузка матчапов', () => {
  it('успешный ответ кешируется, сбой не кешируется как данные', async () => {
    resetHeroMatchupsCache()
    let calls = 0
    const fetcher = async (url: string): Promise<unknown> => {
      calls += 1
      expect(new URL(url).searchParams.get('sql')).toContain("interval '90 days'")
      return explorerRows(60, 55)
    }
    const first = await loadHeroMatchups(2, { fetcher })
    const second = await loadHeroMatchups(2, { fetcher })
    expect(first).toEqual({ days: 90, rows: [row(3, 60, 30), row(4, 55, 20)] })
    expect(second).toEqual(first)
    expect(calls).toBe(1)
  })

  it('увеличивает период только когда нельзя заполнить обе группы', async () => {
    resetHeroMatchupsCache()
    const halfYear = await loadHeroMatchups(2, { fetcher: async () => explorerRows(60, 40) })
    const year = await loadHeroMatchups(1, { fetcher: async () => explorerRows(60, 40, 45) })
    expect(halfYear).toEqual({ days: 180, rows: [row(3, 80, 40), row(4, 70, 25)] })
    expect(year).toEqual({ days: 365, rows: [row(3, 95, 50), row(4, 90, 35)] })
  })

  it('сбой провайдера возвращает null, а не пустой список', async () => {
    resetHeroMatchupsCache()
    const failing = async (): Promise<unknown> => null
    expect(await loadHeroMatchups(11, { fetcher: failing })).toBeNull()
  })

  it('некорректный ответ не кешируется как пустой список', async () => {
    resetHeroMatchupsCache()
    expect(await loadHeroMatchups(11, { fetcher: async () => ({ error: 'unavailable' }) })).toBeNull()
    expect(await loadHeroMatchups(11, {
      fetcher: async () => [{ hero_id: 2, games_played: 75, wins: 34 }],
    })).toEqual({ days: 365, rows: [row(2, 75, 34)] })
  })

  it('отменённый запрос не блокирует загрузку того же героя', async () => {
    resetHeroMatchupsCache()
    const controller = new AbortController()
    const result = await loadHeroMatchups(11, {
      signal: controller.signal,
      fetcher: async () => {
        controller.abort()
        return []
      },
    })
    expect(result).toBeNull()
    expect(await loadHeroMatchups(11, {
      fetcher: async () => [{ hero_id: 2, games_played: 75, wins: 34 }],
    })).toEqual({ days: 365, rows: [row(2, 75, 34)] })
  })

  it('некорректный ID героя не приводит к запросу', async () => {
    let called = false
    const fetcher = async (): Promise<unknown> => {
      called = true
      return []
    }
    expect(await loadHeroMatchups(0, { fetcher })).toBeNull()
    expect(await loadHeroMatchups(Number.NaN, { fetcher })).toBeNull()
    expect(called).toBe(false)
  })
})
