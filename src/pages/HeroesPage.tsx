import { memo, useEffect, useId, useMemo, useRef, useState } from 'react'

import RadioSelector from '../components/RadioSelector'
import SpecularButton from '../components/home/react-bits/SpecularButton'
import { useI18n } from '../i18n/I18nContext'
import type { Locale } from '../i18n/translations'
import { heroCatalogEntries, type HeroCatalogEntry } from '../lib/heroes'
import {
  HERO_ATTRIBUTE_FILTERS,
  HERO_SORT_MODES,
  filterHeroes,
  sortHeroes,
  type HeroAttributeFilter,
  type HeroRateSnapshot,
  type HeroSortMode,
} from '../lib/heroSearch'
import { heroRateMap, loadHeroStatsCatalog, type HeroStatsCatalog } from '../lib/heroStats'
import '../styles/heroes.css'

const roleKeys = {
  Carry: 'heroes.roles.carry',
  Disabler: 'heroes.roles.disabler',
  Durable: 'heroes.roles.durable',
  Escape: 'heroes.roles.escape',
  Initiator: 'heroes.roles.initiator',
  Nuker: 'heroes.roles.nuker',
  Pusher: 'heroes.roles.pusher',
  Support: 'heroes.roles.support',
} as const

type StatsState = 'loading' | 'ready' | 'error'
const percentFormatters = new Map<Locale, Intl.NumberFormat>()

function HeroPortrait({ entry, preview = false }: { entry: HeroCatalogEntry; preview?: boolean }) {
  const { t } = useI18n()
  const [failed, setFailed] = useState(false)
  return failed ? (
    <span className="hero-portrait hero-portrait--fallback" aria-hidden="true">
      {t('heroes.imageFallback')}
    </span>
  ) : (
    <img
      className="hero-portrait"
      src={entry.imageUrl}
      alt=""
      width={256}
      height={144}
      loading={preview ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
    />
  )
}

interface HeroMetricsProps {
  rates: HeroRateSnapshot | undefined
  showMissing?: boolean
}

const HeroMetrics = memo(function HeroMetrics({ rates, showMissing = false }: HeroMetricsProps) {
  const { locale, t } = useI18n()
  let formatter = percentFormatters.get(locale)
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      style: 'percent',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
    percentFormatters.set(locale, formatter)
  }
  const format = formatter.format
  const metrics = [
    ['heroes.card.winRate', rates?.winRate ?? null],
    ['heroes.card.pickRate', rates?.pickRate ?? null],
  ] as const

  return (
    <dl className="hero-metrics">
      {metrics.map(([key, rate]) => (showMissing || rate !== null) && (
        <div key={key}>
          <dt>{t(key)}</dt>
          <dd>{rate === null ? t('heroes.preview.noData') : format(rate / 100)}</dd>
        </div>
      ))}
    </dl>
  )
})

export default function HeroesPage() {
  const { t } = useI18n()
  const searchId = useId()
  const resultsId = useId()
  const previewId = useId()
  const previewHeadingId = useId()
  const searchRef = useRef<HTMLInputElement>(null)
  const previewRef = useRef<HTMLHeadingElement>(null)
  const focusPreview = useRef(false)
  const [entries] = useState(heroCatalogEntries)
  const [query, setQuery] = useState('')
  const [attribute, setAttribute] = useState<HeroAttributeFilter>('any')
  const [sortMode, setSortMode] = useState<HeroSortMode>('name')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [stats, setStats] = useState<HeroStatsCatalog | null>(null)
  const [statsState, setStatsState] = useState<StatsState>('loading')

  useEffect(() => {
    let active = true
    loadHeroStatsCatalog()
      .then((catalog) => {
        if (!active) return
        setStats(catalog)
        setStatsState(catalog === null ? 'error' : 'ready')
      })
      .catch(() => {
        if (active) setStatsState('error')
      })
    return () => {
      active = false
    }
  }, [])

  const rates = useMemo(() => heroRateMap(stats), [stats])
  const availableSortModes = useMemo(() => {
    const supported = new Set<HeroSortMode>(['name'])
    for (const { winRate, pickRate } of rates.values()) {
      if (winRate !== null) supported.add('winRate')
      if (pickRate !== null) supported.add('pickRate')
      if (supported.size === HERO_SORT_MODES.length) break
    }
    return HERO_SORT_MODES.filter((mode) => supported.has(mode))
  }, [rates])
  const attributeOptions = useMemo(
    () => HERO_ATTRIBUTE_FILTERS.map((value) => ({ value, label: t(`heroes.filter.${value}`) })),
    [t],
  )
  const sortOptions = useMemo(
    () => availableSortModes.map((value) => ({ value, label: t(`heroes.sort.${value}`) })),
    [availableSortModes, t],
  )
  const visible = useMemo(
    () => sortHeroes(filterHeroes(entries, { query, attribute }), sortMode, rates),
    [entries, query, attribute, sortMode, rates],
  )
  const selected = visible.find((entry) => entry.heroId === selectedId) ?? visible[0]
  const selectedRates = selected ? rates.get(selected.heroId) : undefined

  useEffect(() => {
    if (focusPreview.current) {
      focusPreview.current = false
      previewRef.current?.focus()
    }
  }, [selectedId])

  function selectHero(heroId: number, moveFocus: boolean) {
    if (moveFocus && selected?.heroId === heroId) {
      previewRef.current?.focus()
    } else {
      focusPreview.current = moveFocus
    }
    setSelectedId(heroId)
  }

  function clearSearch() {
    setQuery('')
    searchRef.current?.focus()
  }

  return (
    <section className="page page--heroes">
      <header className="page__header catalog-heading panel">
        <h1 className="page__title">{t('heroes.title')}</h1>
        <p className="page__subtitle">{t('heroes.description')}</p>
      </header>

      <div className="hero-filters panel">
        <form
          className="hero-search"
          role="search"
          aria-label={t('heroes.search.label')}
          onSubmit={(event) => {
            event.preventDefault()
            if (visible[0]) selectHero(visible[0].heroId, true)
          }}
        >
          <label htmlFor={searchId}>{t('heroes.search.label')}</label>
          <div className="hero-search__field">
            <span className="hero-search__icon" aria-hidden="true" />
            <input
              ref={searchRef}
              id={searchId}
              type="search"
              autoComplete="off"
              spellCheck={false}
              value={query}
              placeholder={t('heroes.search.placeholder')}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && query) {
                  event.preventDefault()
                  clearSearch()
                }
              }}
            />
            {query && (
              <button
                type="button"
                className="hero-search__clear"
                aria-label={t('heroes.search.clear')}
                title={t('heroes.search.clear')}
                onClick={clearSearch}
              >
                <span aria-hidden="true">×</span>
              </button>
            )}
          </div>
        </form>

        <RadioSelector
          variant="glass"
          legend={t('heroes.filter.legend')}
          value={attribute}
          options={attributeOptions}
          onChange={setAttribute}
        />

        <RadioSelector
          variant="panther"
          legend={t('heroes.sort.label')}
          value={sortMode}
          options={sortOptions}
          onChange={setSortMode}
        />
      </div>

      <div className="hero-catalog">
        {selected && (
          <aside className="hero-preview panel" id={previewId} aria-labelledby={previewHeadingId} aria-live="polite">
            <HeroPortrait key={selected.heroId} entry={selected} preview />
            <div className="hero-preview__body">
              <h2 id={previewHeadingId} ref={previewRef} tabIndex={-1} className="hero-preview__name" lang="en">
                {selected.name}
              </h2>
              <div className="hero-preview__tags">
                {selected.primaryAttr && (
                  <span className="hero-attribute" data-attribute={selected.primaryAttr}>
                    {t(`heroes.attr.${selected.primaryAttr}`)}
                  </span>
                )}
                {(selected.attackType === 'Melee' || selected.attackType === 'Ranged') && (
                  <span>{t(`heroes.attack.${selected.attackType}`)}</span>
                )}
              </div>
              {selected.roles.length > 0 && (
                <div className="hero-preview__roles">
                  <h3>{t('hero.attributes.roles')}</h3>
                  <ul>
                    {selected.roles.map((role) => (
                      <li key={role}>
                        {Object.prototype.hasOwnProperty.call(roleKeys, role) ? t(roleKeys[role as keyof typeof roleKeys]) : role}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {statsState === 'ready' && (
                <div className="hero-preview__stats">
                  <h3>{t('hero.stats.pub')}</h3>
                  <HeroMetrics rates={selectedRates} showMissing />
                  <p>{t('heroes.preview.source')}</p>
                </div>
              )}
              <SpecularButton
                to={`/heroes/${selected.heroId}`}
                className="hero-preview__action"
                size="sm"
                radius={10}
                lineColor="#ffd0d8"
                baseColor="#b7445b"
                proximity={48}
              >
                {t('heroes.card.open')} <span aria-hidden="true">↗</span>
              </SpecularButton>
            </div>
          </aside>
        )}

        <section className="hero-results" aria-labelledby={resultsId}>
          <header className="hero-results__heading">
            <h2 id={resultsId}>{t('heroes.results.title')}</h2>
            <span className="hero-results__count" role="status">
              {t('heroes.count', { count: visible.length, total: entries.length })}
            </span>
          </header>

          {statsState !== 'ready' && (
            <p className="catalog-status" role="status">
              {t(statsState === 'loading' ? 'heroes.loading' : 'heroes.statsUnavailable')}
            </p>
          )}

          {visible.length === 0 ? (
            <div className="catalog-empty panel" role="status">
              <p><strong>{t('heroes.empty')}</strong></p>
              <p>{t('heroes.emptyHint')}</p>
            </div>
          ) : (
            <ul className="hero-grid">
              {visible.map((entry) => {
                const entryRates = rates.get(entry.heroId)
                return (
                  <li className="hero-card" key={entry.heroId} data-hero-id={entry.heroId}>
                    <button
                      type="button"
                      className="hero-card__button"
                      aria-pressed={entry.heroId === selected?.heroId}
                      aria-controls={previewId}
                      onClick={(event) => selectHero(
                        entry.heroId,
                        event.detail === 0 || window.matchMedia('(max-width: 760px)').matches,
                      )}
                    >
                      <HeroPortrait entry={entry} />
                      <span className="hero-card__body">
                        <span className="hero-card__name" lang="en">{entry.name}</span>
                        {entry.primaryAttr && (
                          <span className="hero-attribute" data-attribute={entry.primaryAttr}>
                            {t(`heroes.attr.${entry.primaryAttr}`)}
                          </span>
                        )}
                      </span>
                    </button>
                    {entryRates && (entryRates.winRate !== null || entryRates.pickRate !== null) && (
                      <HeroMetrics rates={entryRates} />
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </section>
  )
}
