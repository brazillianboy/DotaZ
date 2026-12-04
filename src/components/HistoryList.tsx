import { useI18n } from '../i18n/I18nContext'
import type { HistoryReportItem } from '../lib/historyReports'
import SavedReportRows from './SavedReportRows'

interface HistoryListProps {
  items: HistoryReportItem[]
  hasMore: boolean
  loadingMore: boolean
  onLoadMore: () => void
  skippedCount: number
  loadMoreFailed?: boolean
}

export default function HistoryList({
  items, hasMore, loadingMore, onLoadMore, skippedCount, loadMoreFailed = false,
}: HistoryListProps) {
  const { t } = useI18n()
  return <div className="history" aria-busy={loadingMore}>
    {items.length > 0
      ? <SavedReportRows items={items} />
      : <p className="history__note">{t('history.empty')}</p>}

    {skippedCount > 0 && <p className="history__note">{t('history.skipped', { count: skippedCount })}</p>}

    {hasMore && (
      <div className="history__more">
        {loadMoreFailed && <p className="history__note" role="alert">{t('history.moreError')}</p>}
        <button type="button" className="saved-reports__control" onClick={onLoadMore} disabled={loadingMore}>
          {loadingMore ? t('history.loadingMore') : t(loadMoreFailed ? 'history.retry' : 'history.showMore')}
        </button>
      </div>
    )}
  </div>
}
