import type { ReactNode } from 'react'
import SpecularButton from './home/react-bits/SpecularButton'

import type { ReportSaveState } from '../lib/matchReportFlow'
import type { MatchReportView } from '../lib/matchReports'
import { localizeLimitation } from '../i18n/analysisText'
import { useI18n } from '../i18n/I18nContext'
import type { TranslationKey } from '../i18n/translations'

interface ReportPersistenceNoticeProps {
  view: MatchReportView
  save: ReportSaveState
  /** Ссылка на страницу входа (передаётся снаружи, чтобы компонент не зависел от роутера). */
  loginLink?: ReactNode
  /** Повторная попытка сохранения уже сформированного отчёта (без запроса к OpenDota). */
  onRetrySave?: () => void
  retrying?: boolean
}

interface SavePresentation {
  badge: TranslationKey
  badgeClass: string
  summary?: TranslationKey
}

/**
 * Ключи словаря для состояния сохранения. Формулировка «сохранено» используется
 * только тогда, когда запись действительно подтверждена базой данных.
 */
function describeSave(save: ReportSaveState): SavePresentation {
  switch (save.kind) {
    case 'stored':
      return {
        badge: 'persistence.stored.badge',
        badgeClass: 'badge badge--ok',
      }
    case 'saved':
      return {
        badge: 'persistence.saved.badge',
        badgeClass: 'badge badge--ok',
      }
    case 'conflict-resolved':
      return {
        badge: 'persistence.conflict.badge',
        badgeClass: 'badge badge--ok',
      }
    case 'guest':
      return {
        badge: 'persistence.guest.badge',
        badgeClass: 'badge badge--warn',
        summary: 'persistence.guest.summary',
      }
    case 'no-database':
      return {
        badge: 'persistence.noDatabase.badge',
        badgeClass: 'badge badge--warn',
      }
    case 'database-error':
      return {
        badge: 'persistence.failed.badge',
        badgeClass: 'badge badge--warn',
      }
    case 'unresolved':
      return {
        badge: 'persistence.unresolved.badge',
        badgeClass: 'badge badge--warn',
        summary: 'persistence.unresolved.summary',
      }
    case 'save-failed':
      return {
        badge: 'persistence.failed.badge',
        badgeClass: 'badge badge--warn',
      }
    case 'refreshed':
      return {
        badge: 'persistence.refreshed.badge',
        badgeClass: 'badge badge--ok',
      }
    case 'refresh-skipped':
      return {
        badge: 'persistence.refreshSkipped.badge',
        badgeClass: 'badge badge--warn',
        summary: save.reason === 'not-detailed' ? 'persistence.refreshSkipped.notDetailed' : undefined,
      }
    case 'refresh-failed':
      return {
        badge: 'persistence.failed.badge',
        badgeClass: 'badge badge--warn',
        summary: 'persistence.refreshFailed.summary',
      }
  }
}

/**
 * Панель состояния личного отчёта (Task 11).
 *
 * Сообщение «сохранено» показывается только при подтверждённой записи в базе.
 * Панель показывает статус, дату сохранения и доступные действия.
 */
export default function ReportPersistenceNotice({
  view,
  save,
  loginLink,
  onRetrySave,
  retrying = false,
}: ReportPersistenceNoticeProps) {
  const { t, locale, formatDateTime } = useI18n()
  const isPartial = view.status === 'partial'
  const presentation = describeSave(save)
  const savedAt = formatDateTime(view.updatedAt ?? view.createdAt)
  const canRetry =
    (save.kind === 'save-failed' || save.kind === 'database-error') && onRetrySave !== undefined

  return (
    <section className="report-notice panel" aria-labelledby="report-notice-title">
      <h2 className="match-section__title" id="report-notice-title">
        {t('persistence.title')}
      </h2>

      <p className={presentation.badgeClass}>{t(presentation.badge)}</p>
      {presentation.summary && <p className="stub__text">{t(presentation.summary)}</p>}

      {save.kind === 'guest' && loginLink !== undefined && (
        <p>{loginLink}</p>
      )}

      {isPartial && (
        <p className="report-notice__note" role="note">
          {t('persistence.partialNote')}
        </p>
      )}

      {view.id !== null && savedAt !== null && (
        <p className="stub__hint">{t('persistence.savedAt', { value: savedAt })}</p>
      )}

      {view.limitations.length > 0 && (
        <div className="report-notice__limitations">
          <h3 className="report-notice__subtitle">{t('persistence.limitationsTitle')}</h3>
          <ul className="stub__list">
            {view.limitations.map((limitation) => (
              <li key={limitation.code}>{localizeLimitation(limitation, locale).text}</li>
            ))}
          </ul>
        </div>
      )}

      {canRetry && (
        <div className="stub__actions">
          <SpecularButton size="sm" type="button" onClick={onRetrySave} disabled={retrying}>
            {retrying ? t('persistence.retrying') : t('persistence.retry')}
          </SpecularButton>
        </div>
      )}
    </section>
  )
}
