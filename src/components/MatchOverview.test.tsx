import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { I18nProvider } from '../i18n/I18nContext'
import type { Locale } from '../i18n/translations'
import { normalizeMatch } from '../lib/normalizeMatch'
import { teamAdvantagePoints } from '../lib/matchTimeline'
import type { LaneOutcomesState } from '../lib/laneOutcomes'
import overviewCss from '../styles/matchOverview.css?raw'
import MatchOverview from './MatchOverview'

const match = normalizeMatch({
  match_id: 123, duration: 190, radiant_win: false, radiant_score: 0, dire_score: 4, lobby_type: 7,
  game_mode: 22, region: 8, start_time: 1795757040,
  tower_status_radiant: 1974,
  radiant_gold_adv: [0, -70, null, 80],
  radiant_xp_adv: [0, 90, 180, 290],
  objectives: [{ type: 'CHAT_MESSAGE_ROSHAN_KILL', time: 95 }],
  players: [
    { player_slot: 128, hero_id: 1, personaname: 'Dire B', net_worth: 850, lane: 3, lane_role: 1, times: [0, 60, 120, 180] },
    { player_slot: 0, hero_id: 6, personaname: 'Radiant A', net_worth: 0, lane: 3, lane_role: 3, times: [0, 60, 120, 180] },
  ],
})

function render(locale: Locale, selectedSlot: number, data = match,
  laneOutcomes: LaneOutcomesState = { status: 'unavailable' }) {
  return renderToStaticMarkup(<I18nProvider initialLocale={locale}>
    <StaticRouter location="/matches/123">
      <MatchOverview match={data} requestedId="123"
        player={data.players.find(player => player.player_slot === selectedSlot) ?? null} onSelect={() => {}}
        laneOutcomes={laneOutcomes} />
    </StaticRouter>
  </I18nProvider>)
}

describe('Match overview', () => {
  it('keeps genuine zero, labels both scores and uses the reported winner independently', () => {
    const html = render('en', 0)
    expect(html).toMatch(/data-team="radiant">.*?Radiant <\/span>0<\/strong>/)
    expect(html).toMatch(/data-team="dire">.*?Dire <\/span>4<\/strong>/)
    expect(html).toContain('data-winner="dire"')
    expect(html).toContain('data-won="true">Victory')
    expect(html).toContain('data-won="false">Defeat')
    expect(html).toContain('Lobby type</dt><dd>Ranked')
    expect(html).toContain('3:10')
  })

  it('places a selected hero on the correct side and shows its documented lane', () => {
    const html = render('ru', 128)
    const radiant = html.match(/<section class="match-matchup__team match-matchup__team--radiant"[\s\S]*?<\/section>/)?.[0]
    const dire = html.match(/<section class="match-matchup__team match-matchup__team--dire"[\s\S]*?<\/section>/)?.[0]
    expect(radiant).toContain('Drow Ranger')
    expect(radiant).toContain('aria-pressed="false"')
    expect(radiant).toContain('<b>0</b>')
    expect(dire).toContain('Anti-Mage')
    expect(dire).toContain('Dire B')
    expect(dire).toContain('aria-pressed="true"')
    expect(dire).not.toMatch(/<small>(ЗПМ|ОПМ)<\/small>/)
    expect(html).toContain('Верхняя линия')
    const lanePanel = html.slice(html.indexOf('class="match-overview-lanes'))
    expect(lanePanel).toContain('Результаты линий')
    expect(lanePanel).toContain('alt="Drow Ranger"')
    expect(lanePanel).toContain('alt="Anti-Mage"')
    expect(html).toContain('Рейтинговый')
  })

  it('shows a keyboard-accessible chart only for recorded samples and reuses the supported map', () => {
    const html = render('en', 0)
    expect(teamAdvantagePoints(match.timeline!, 'gold', 190)).toEqual([
      { time: 0, value: 0 }, { time: 60, value: -70 }, { time: 180, value: 80 },
    ])
    expect(html).toContain('data-time="0"')
    expect(html).toContain('aria-valuetext="0:00"')
    expect(html).toContain('Gold advantage · Even')
    expect(html).toContain('XP advantage · Even')
    expect(html).toContain('Roshan killed')
    expect(html).toContain('1:35')
    expect(html).toContain('overview-buildings-title')
    expect(html).not.toContain('id="buildings-title"')
  })

  it('handles unknown winner and absent optional fields without fake values or a map', () => {
    const html = render('en', 0, normalizeMatch({ match_id: 123, duration: 100, lobby_type: 1000, players: [] }))
    expect(html).toContain('Winner not confirmed')
    expect(html).toContain('Score unavailable')
    expect(html).toContain('No confirmed samples')
    expect(html).not.toContain('data-won=')
    expect(html).not.toContain('Lobby type')
    expect(html).not.toContain('overview-buildings-title')
    expect(html).toContain('Lane Results')
    expect(html.match(/Insufficient Data/g)).toHaveLength(3)
    expect(html).not.toContain('type="range"')
  })

  it('keeps the other panels rendered during loading or provider failure', () => {
    const loading = render('ru', 0, match, { status: 'loading' })
    expect(loading).toMatch(/role="status"[^>]*>Загрузка результатов линий…/)
    expect(loading).toContain('aria-busy="true"')
    expect(loading.match(/overview-lane__skeleton/g)).toHaveLength(3)
    const error = render('en', 0, match, { status: 'error' })
    for (const html of [loading, error]) {
      expect(html).toContain('data-winner="dire"')
      expect(html).toContain('overview-buildings-title')
      expect(html).toContain('type="range"')
    }
    expect(error).toContain('Lane results could not be loaded.')
    expect(error).not.toContain('Insufficient Data')
    expect(error).not.toContain('Source: STRATZ')
  })

  it.each([
    ['ru', 'Центральная линия', 'Нижняя линия', 'Неопределённая', 'Уточняем линию…'],
    ['en', 'Mid Lane', 'Bottom Lane', 'Unknown', 'Checking lane…'],
  ] as const)('shows the same matched lane in the card and the overview portraits in %s', (locale, mid, bottom, unknown, loading) => {
    const data = normalizeMatch({ match_id: 123, duration: 1800, players: [
      { player_slot: 0, hero_id: 6 },
      { player_slot: 128, hero_id: 1, lane: 1, lane_role: 3 },
      { player_slot: 129, hero_id: 2 },
    ] })
    const lane = { matchId: '123', source: 'stratz', assessedAtSeconds: 600, state: 'draw', winner: null, providerOutcome: 'TIE' } as const
    const html = render(locale, 0, data, { status: 'ready', data: {
      matchId: '123', source: 'stratz', timing: 'standard', status: 'parsed', gameMode: 'ALL_PICK_RANKED',
      durationSeconds: 1800, didRadiantWin: true,
      lanes: [{ ...lane, lane: 'top' }, { ...lane, lane: 'middle' }, { ...lane, lane: 'bottom' }],
      playerLanes: [{ slot: 0, heroId: 6, team: 'radiant', lane: 'middle', accountId: null }],
    } })
    expect(html).toContain(`class="overview-player__lane" data-source="stratz">${mid}</span>`)
    expect(html).toContain(`class="overview-player__lane" data-source="opendota">${bottom}</span>`)
    expect(html).toContain(`class="overview-player__lane">${unknown}</span>`)
    const panel = html.slice(html.indexOf('class="match-overview-lanes'))
    expect(panel).toMatch(new RegExp(`<strong>${mid}</strong>[^<]*(?:.(?!</li>))*?alt="Drow Ranger"`))
    expect(panel).not.toContain('alt="Axe"')
    expect(render(locale, 0, data, { status: 'loading' })).toContain(`class="overview-player__lane">${loading}</span>`)
  })

  it.each([
    ['ru', 'Источник: STRATZ', 'Оценка на 10-й минуте', 'Победа Света', 'Ничья', 'Победа Тьмы'],
    ['en', 'Source: STRATZ', 'Assessed at minute 10', 'Radiant Victory', 'Draw', 'Dire Victory'],
  ] as const)('shows official lane winners and source in %s without requiring portraits', (locale, source, timing, top, mid, bottom) => {
    const data = normalizeMatch({ match_id: 123, duration: 1800, players: [] })
    const lane = { matchId: '123', source: 'stratz', assessedAtSeconds: 600 } as const
    const html = render(locale, 0, data, { status: 'ready', data: {
      matchId: '123', source: 'stratz', timing: 'standard', status: 'parsed', gameMode: 'ALL_PICK_RANKED',
      durationSeconds: 1800, didRadiantWin: true, lanes: [
        { ...lane, lane: 'top', state: 'win', winner: 'radiant', providerOutcome: 'RADIANT_VICTORY' },
        { ...lane, lane: 'middle', state: 'draw', winner: null, providerOutcome: 'TIE' },
        { ...lane, lane: 'bottom', state: 'stomp', winner: 'dire', providerOutcome: 'DIRE_STOMP' },
      ],
    } })
    const panel = html.slice(html.indexOf('class="match-overview-lanes'))
    for (const label of [source, timing, top, mid, bottom]) expect(panel).toContain(label)
    expect(panel).not.toContain('overview-lane__teams')
  })

  it('disables lane result animation and portrait transitions for reduced motion', () => {
    const reducedMotion = overviewCss.slice(overviewCss.indexOf('@media (prefers-reduced-motion: reduce)'))
    expect(reducedMotion).toContain('.overview-lane .hero-avatar img')
    expect(reducedMotion).toContain('.overview-lane__result')
    expect(reducedMotion).toContain('animation: none')
    expect(reducedMotion).toContain('transition: none')
  })
})
