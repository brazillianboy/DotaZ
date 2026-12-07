import { useMemo } from 'react'
import type { StratzPositionsState } from '../hooks/useTrendPositions'
import { useI18n } from '../i18n/I18nContext'
import { translations, type TranslationKey } from '../i18n/translations'
import { gameModeSlug } from '../lib/matchMeta'
import type { PlayerMatchCounts } from '../lib/opendotaPlayer'
import { aggregatePlayerTrends, POSITION_LABELS, type TrendMatch, type TrendPosition } from '../lib/playerTrends'

interface ProfileMatchDistributionProps {
  modes: PlayerMatchCounts['modes']
  recordTotal: number | null
  matches: readonly TrendMatch[]
  positions: readonly TrendPosition[]
  positionsState?: StratzPositionsState
}

export default function ProfileMatchDistribution({ modes, recordTotal, matches, positions, positionsState = 'ready' }: ProfileMatchDistributionProps) {
  const { t, locale } = useI18n()
  const number = new Intl.NumberFormat(locale)
  const sample = useMemo(() => aggregatePlayerTrends(matches, positions, 100), [matches, positions])
  const known = sample.total - (sample.positions.find(row => row.key === 0)?.count ?? 0)
  const modeTotal = modes?.reduce((total, row) => total + row.games, 0)
  const showModeTotal = modeTotal !== undefined && modeTotal !== recordTotal

  return (
    <div className="profile-distribution">
      <section aria-labelledby="profile-modes-title">
        <h3 id="profile-modes-title">{t('profile.distribution.modes')}</h3>
        <p className="profile-distribution__scope">
          {showModeTotal
            ? t('profile.distribution.modesCoverage', { count: number.format(modeTotal) })
            : t('profile.distribution.modesScope')}
        </p>
        {modes === null ? <p>{t('profile.distribution.modesUnavailable')}</p> : modes.length === 0 ? (
          <p>{t('profile.distribution.modesEmpty')}</p>
        ) : (
          <dl>
            {modes.map(({ mode, games }) => {
              const modeKey = `profile.mode.${gameModeSlug(mode)}`
              const label = Object.prototype.hasOwnProperty.call(translations[locale], modeKey)
                ? t(modeKey as TranslationKey)
                : t('profile.mode.other', { id: mode })
              return <div key={mode}>
                <dt>{label}</dt>
                <dd>{number.format(games)}</dd>
              </div>
            })}
          </dl>
        )}
      </section>
      <section aria-labelledby="profile-positions-title">
        <h3 id="profile-positions-title">{t('profile.distribution.positions')}</h3>
        {positionsState !== 'ready' ? <p role="status">{t(`profile.positionsState.${positionsState}`)}</p>
        : sample.total === 0 ? <p>{t('profile.distribution.positionsUnavailable')}</p> : (
          <>
            <p className="profile-distribution__scope">
              {t('profile.distribution.positionsScope', { count: number.format(known), total: number.format(sample.total) })}
            </p>
            <dl>
              {sample.positions.map(({ key, count }) => (
                <div key={key}>
                  <dt>{t(`profile.trends.position.${POSITION_LABELS[key]}`)}</dt>
                  <dd>{number.format(count)}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </section>
    </div>
  )
}
