import { memo } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n/I18nContext'
import type { TranslationKey } from '../i18n/translations'
import { isOpenableHistoryItem } from '../lib/historyFlow'
import type { HistoryReportItem } from '../lib/historyReports'
import type { MatchReportStatus } from '../lib/matchReports'
import './SavedReportRows.css'

const STATUS_KEYS: Record<MatchReportStatus, TranslationKey> = {
  ready: 'history.status.ready',
  partial: 'history.status.partial',
  pending: 'history.status.pending',
  error: 'history.status.error',
}

type Translate = ReturnType<typeof useI18n>['t']

/** Результат из сохранённого снимка матча. */
export function historyResultText(t: Translate, radiantWin: boolean | null): string {
  if (radiantWin === true) return t('history.result.radiant')
  if (radiantWin === false) return t('history.result.dire')
  return t('common.noData')
}

const SavedReportRow = memo(function SavedReportRow({ item }: { item: HistoryReportItem }) {
  const { t, formatDateTime } = useI18n()
  const title = t('history.matchTitle', { id: item.matchId })
  const savedAt = formatDateTime(item.createdAt)
  const result = item.radiantWin === null ? 'unknown' : item.radiantWin ? 'radiant' : 'dire'
  const status = t(STATUS_KEYS[item.status])

  return <li className="saved-report-row">
    {isOpenableHistoryItem(item) ? (
      <Link to={`/matches/${item.matchId}`} className="saved-report-row__match saved-report-row__link"
        aria-label={`${t('history.openReport')} · ${title}`}>
        {title}
        <span className="saved-report-row__arrow" aria-hidden="true">→</span>
      </Link>
    ) : <span className="saved-report-row__match">{title}</span>}
    {savedAt === null
      ? <span className="saved-report-row__date">{t('common.noData')}</span>
      : <time className="saved-report-row__date" dateTime={item.createdAt ?? undefined}>{savedAt}</time>}
    <span className="saved-report-row__result" data-side={result}>{historyResultText(t, item.radiantWin)}</span>
    <span className="saved-report-row__status" data-status={item.status}>{status}</span>
  </li>
})

export default function SavedReportRows({ items, compact = false }: { items: HistoryReportItem[]; compact?: boolean }) {
  const { t } = useI18n()
  return <div className={`saved-reports${compact ? ' saved-reports--compact' : ''}`}>
    <div className="saved-reports__columns" aria-hidden="true">
      <span>{t('history.matchLabel')}</span>
      <span>{t('history.savedAtLabel')}</span>
      <span>{t('history.resultLabel')}</span>
      <span>{t('history.reportLabel')}</span>
    </div>
    <ul className="saved-reports__list" role="list">
      {items.map(item => <SavedReportRow key={item.id} item={item} />)}
    </ul>
  </div>
}
