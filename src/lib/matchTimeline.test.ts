import { describe, expect, it } from 'vitest'
import { advantageTimes, periodPoints, readTimeline, timelineEvents } from './matchTimeline'
import { createEmptyNormalizedMatch, normalizeMatch } from './normalizeMatch'
import { mergeVisualizationMetadata } from './matchEnrichment'
import { buildMatchSnapshot } from './matchReports'

describe('OpenDota replay samples', () => {
  it('retains genuine zeroes, gaps and the inclusive 15:00 boundary', () => {
    const times = [-60, 0, 60, 120, 900, 960]
    expect(periodPoints(times, [7, 0, null, 4, 5, 8], 900)).toEqual([
      { time: 0, value: 0 }, { time: 120, value: 4 }, { time: 900, value: 5 },
    ])
  })

  it('rejects misaligned arrays and never infers samples from final totals', () => {
    const data = readTimeline({ players: [{ player_slot: 0, times: [0, 60], hero_damage: 500, hero_healing_t: [10] }] })
    expect(data.players[0].hero_damage_t).toEqual([])
    expect(data.players[0].hero_healing_t).toEqual([])
  })

  it('aligns signed advantage samples with the sorted union of replay minutes', () => {
    const data = readTimeline({ players: [{ player_slot: 0, times: [0, 120] }, { player_slot: 128, times: [0, 60] }], radiant_gold_adv: [0, -20, 50] })
    expect(periodPoints(advantageTimes(data), data.radiant_gold_adv, 120)).toEqual([
      { time: 0, value: 0 }, { time: 60, value: -20 }, { time: 120, value: 50 },
    ])
  })

  it('orders timed events by game time and ignores objectives without timestamps', () => {
    const data = readTimeline({
      players: [{ player_slot: 0, kills_log: [{ time: 90, key: 'npc_dota_hero_axe' }] }],
      objectives: [{ type: 'CHAT_MESSAGE_ROSHAN_KILL', time: 1000 }, { type: 'CHAT_MESSAGE_AEGIS' }, { type: 'building_kill', time: 10, key: 'tower' }]
    })
    expect(timelineEvents(data, 900).map(e => [e.time, e.type])).toEqual([[10, 'building_kill'], [90, 'kill']])
  })

  it('preserves validated series through snapshot serialization and supplements legacy reports', () => {
    const match = normalizeMatch({ match_id: 123, players: [{ player_slot: 0, hero_id: 2, times: [0, 60], hero_damage_t: [0, 123] }] })
    const snapshot = buildMatchSnapshot(match, '123')
    expect(readTimeline(JSON.parse(JSON.stringify(snapshot.match.timeline)))).toEqual(match.timeline)
    const old = createEmptyNormalizedMatch()
    expect(mergeVisualizationMetadata(old, match).timeline).toEqual(match.timeline)
    expect(old.timeline).toBeUndefined()
  })
})
