import { Link } from 'react-router-dom'

import { useI18n } from '../i18n/I18nContext'
import type { HistoryReportItem } from '../lib/historyReports'
import SavedReportRows from './SavedReportRows'

/** Состояние секции сохранённых анализов. */
export type SavedAnalysesState =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'error'; message: string }
  | { status: 'unavailable'; message: string }
  | { status: 'list'; items: HistoryReportItem[]; skipped: number }

interface ProfileSavedAnalysesProps {
  state: SavedAnalysesState
  onRetry: () => void
}

/**
 * Сохранённые анализы DotaZ в профиле (Task 20B).
 *
 * Используется существующий сервис истории (`loadHistoryPage` →
 * `createHistoryReportsService` → Supabase-адаптер): второй системы хранения нет,
 * владелец всегда берётся из сессии Supabase и дополнительно ограничен RLS.
 * Показываются только метаданные карточки; отчёты не изменяются и не пересчитываются.
 *
 * Пустая история, ошибка и загрузка — разные состояния и выглядят по-разному.
 */
export default function ProfileSavedAnalyses({ state, onRetry }: ProfileSavedAnalysesProps) {
  const { t } = useI18n()

  return (
    <section className="profile-section profile-saved" aria-labelledby="profile-saved-title">
      <header className="profile-saved__head">
        <h2 className="profile-section__title" id="profile-saved-title">
          {t('profile.saved.title')}
        </h2>
        <Link className="saved-reports__control" to="/history">
          {t('profile.saved.openHistory')} <span aria-hidden="true">→</span>
        </Link>
      </header>

      <div className="profile-saved__body" aria-busy={state.status === 'loading'}>
        {state.status === 'loading' && (
          <p className="profile-note" role="status" aria-live="polite">
            {t('profile.saved.loading')}
          </p>
        )}

        {state.status === 'unavailable' && (
          <p className="profile-note" role="note">
            {t('profile.saved.error')}
          </p>
        )}

        {state.status === 'error' && (
          <>
            <p className="profile-note profile-note--warn" role="alert">
              {t('profile.saved.error')}
            </p>
            <button type="button" className="saved-reports__control" onClick={onRetry}>
              {t('profile.retry')}
            </button>
          </>
        )}

        {state.status === 'empty' && (
          <p className="profile-note" role="status">{t('profile.saved.empty')}</p>
        )}

        {state.status === 'list' && (
          <>
            {state.items.length > 0 && <SavedReportRows items={state.items} compact />}
            {state.skipped > 0 && (
              <p className="profile-note">{t('history.skipped', { count: state.skipped })}</p>
            )}
          </>
        )}
      </div>
    </section>
  )
}
