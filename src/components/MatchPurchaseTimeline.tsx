import { useMemo, useState } from 'react'
import { useI18n } from '../i18n/I18nContext'
import { heroName } from '../lib/heroes'
import { inventoryItem } from '../lib/inventory'
import { buildItemTimeline } from '../lib/itemTimeline'
import { purchaseClockText } from '../lib/items'
import type { NormalizedPlayer } from '../types/match'
import HeroAvatar from './HeroAvatar'

function PurchaseIcon({ name, url, seconds, label }: { name: string; url: string; seconds?: number; label: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <li className="match-purchase__item" tabIndex={0}>
      {failed ? <span className="match-purchase__fallback" aria-hidden="true">{name.slice(0, 2)}</span> :
        <img src={url} alt="" width={44} height={32} loading="lazy" onError={() => setFailed(true)} />}
      {seconds !== undefined && <time aria-hidden="true">{purchaseClockText(seconds)}</time>}
      <span className="match-purchase__tip">{label}</span>
    </li>
  )
}

export default function MatchPurchaseTimeline({ players, selectedSlot, onSelect }: {
  players: NormalizedPlayer[]
  selectedSlot: number | null
  onSelect: (slot: number) => void
}) {
  const { t } = useI18n()
  const rows = useMemo(() => [...players].sort((a, b) => a.player_slot - b.player_slot).map(player => ({
    player,
    timeline: buildItemTimeline(player.purchaseLog),
    neutral: inventoryItem(player.neutral_item_id),
  })), [players])

  return (
    <section className="panel match-purchases" aria-labelledby="match-purchases-title">
      <h2 className="match-section__title" id="match-purchases-title">{t('match.purchases.title')}</h2>
      {rows.length === 0 && <p role="status">{t('team.noPlayers')}</p>}
      <ul className="match-purchases__rows">
        {rows.map(({ player, timeline, neutral }) => {
          const hero = heroName(player.hero_id) ?? t('team.heroUnknown', { id: player.hero_id ?? '—' })
          return (
            <li className="match-purchase" key={player.player_slot}>
              <button type="button" className="team-table__select match-purchase__player"
                aria-pressed={selectedSlot === player.player_slot} onClick={() => onSelect(player.player_slot)}>
                {player.hero_id !== null && <HeroAvatar heroId={player.hero_id} />}
                <span><strong>{hero}</strong><small>{player.player_name ?? t('team.unknownPlayer')}</small></span>
              </button>
              <div className="match-purchase__events">
                {timeline.status === 'ready' ? (
                  <ul className="match-purchase__items">
                    {timeline.entries.map(item => (
                      <PurchaseIcon key={item.key + '-' + item.occurrence} name={item.name} url={item.iconUrl}
                        seconds={item.timeSeconds} label={item.name + ' · ' + purchaseClockText(item.timeSeconds)} />
                    ))}
                  </ul>
                ) : <p className="stub__hint">{t(timeline.status === 'no-log' ? 'itemTimings.noLog' : 'itemTimings.empty')}</p>}
                {timeline.hiddenByLimit > 0 && <small>{t('itemTimings.hiddenByLimit', { count: timeline.hiddenByLimit })}</small>}
              </div>
              {neutral && <ul className="match-purchase__neutral">
                <PurchaseIcon key={neutral.key} name={neutral.name} url={neutral.iconUrl}
                  label={t('match.purchases.neutral', { item: neutral.name })} />
              </ul>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
