import { describe, expect, it } from 'vitest'

import { HERO_CATALOG } from '../lib/heroCatalog'

import {
  ABILITY_DESCRIPTIONS_RU,
  ABILITY_NAMES_RU,
  DICTIONARY_META_KEY,
  FACET_DESCRIPTIONS_RU,
  FACET_TITLES_RU,
  PROPERTY_LABELS_RU,
  TALENT_NAMES_RU,
  TYPE_LABELS_RU,
  hasAbilityDescriptionRu,
  hasAbilityNameRu,
  localizedTypeLabel,
} from './abilityLocalization'

/**
 * Аудит русской локализации способностей (Task 19).
 *
 * Форма словарей и минимальное покрытие после завершения Task 19L.
 * Минимумы учитывают все ключи словарей, в том числе сохранённые ключи
 * из прежних версий OpenDota. Текущее покрытие по каждому герою сверяет
 * скрипт scripts/audit-ability-localization.mjs.
 */

const COVERAGE_FLOOR = {
  abilityNames: 787,
  abilityDescriptions: 756,
  talents: 1044,
  propertyLabels: 2915,
  facetTitles: 18,
  facetDescriptions: 18,
} as const

const CYRILLIC = /[А-Яа-яЁё]/

/**
 * Имена собственные, которые сознательно не переводятся и не транслитерируются:
 * сферы Invoker — это названия, а не термины. Оставляем оригинал, чтобы не
 * выдумывать «официальную» транслитерацию.
 */
const PROPER_NAMES = new Set(['invoker_quas', 'invoker_wex', 'invoker_exort'])

const DICTIONARIES: ReadonlyArray<[string, Readonly<Record<string, string>>]> = [
  ['ability-names', ABILITY_NAMES_RU],
  ['ability-descriptions', ABILITY_DESCRIPTIONS_RU],
  ['talent-names', TALENT_NAMES_RU],
  ['facet-titles', FACET_TITLES_RU],
  ['facet-descriptions', FACET_DESCRIPTIONS_RU],
  ['property-labels', PROPERTY_LABELS_RU],
  ['type-labels', TYPE_LABELS_RU],
]

describe('словари русской локализации: форма данных', () => {
  it('у каждого словаря есть служебный блок метаданных, который не является переводом', () => {
    for (const [name, dictionary] of DICTIONARIES) {
      expect(dictionary, name).toHaveProperty(DICTIONARY_META_KEY)
    }
  })

  it('нет пустых и нестроковых переводов', () => {
    for (const [name, dictionary] of DICTIONARIES) {
      for (const [key, value] of Object.entries(dictionary)) {
        if (key === DICTIONARY_META_KEY) {
          continue
        }
        expect(typeof value, `${name}:${key}`).toBe('string')
        expect(value.trim().length, `${name}:${key}`).toBeGreaterThan(0)
      }
    }
  })

  it('перевод не совпадает с ключом, а подписи свойств сохраняют двоеточие', () => {
    for (const [name, dictionary] of DICTIONARIES) {
      for (const [key, value] of Object.entries(dictionary)) {
        if (key === DICTIONARY_META_KEY) {
          continue
        }
        if (name === 'property-labels') {
          expect(value.endsWith(':'), `property-labels:${key}`).toBe(true)
        }
        expect(key, `${name}:${key}`).not.toBe(value)
      }
    }
  })

  it('русские значения действительно на кириллице', () => {
    for (const [name, dictionary] of DICTIONARIES) {
      for (const [key, value] of Object.entries(dictionary)) {
        if (key === DICTIONARY_META_KEY) {
          continue
        }
        // Имена собственные (сферы Invoker) остаются в оригинале осознанно.
        if (name === 'ability-names' && PROPER_NAMES.has(key)) {
          expect(value, `${name}:${key}`).toMatch(/^(Quas|Wex|Exort)$/)
          continue
        }
        expect(CYRILLIC.test(value), `${name}:${key} => ${value}`).toBe(true)
      }
    }
  })
})

describe('полнота ограниченных наборов', () => {
  it('подписи типов способностей покрывают все значения провайдера', () => {
    // В источнике 20 значений, но «Yes» встречается и в `dispellable`, и в `bkbpierce`,
    // поэтому уникальных ключей словаря 19 — и это не пробел в покрытии.
    const keys = Object.keys(TYPE_LABELS_RU).filter((key) => key !== DICTIONARY_META_KEY)
    expect(keys).toHaveLength(19)
    expect(keys).toContain('Yes')
  })

  it('значения типов, приходящие массивом, тоже переведены', () => {
    // Эти четыре значения провайдер отдаёт только внутри массивов `behavior`,
    // поэтому раньше они выпадали из подсчёта вместе с массивами.
    for (const value of ['Instant Cast', 'AOE', 'Autocast', 'Channeled']) {
      expect(Object.prototype.hasOwnProperty.call(TYPE_LABELS_RU, value), value).toBe(true)
      expect(CYRILLIC.test(localizedTypeLabel('ru', value)), value).toBe(true)
    }
  })

  it('все значения типов из ответа провайдера имеют русскую подпись', () => {
    const values = [
      'Attack Modifier',
      'Hidden',
      'No Target',
      'Passive',
      'Point Target',
      'Unit Target',
      'Magical',
      'Physical',
      'Pure',
      'Basic',
      'Building',
      'Hero',
      'Tree',
      'Strong Dispels Only',
      'Yes',
    ]
    for (const value of values) {
      expect(localizedTypeLabel('ru', value), value).not.toBe(value)
      expect(CYRILLIC.test(localizedTypeLabel('ru', value)), value).toBe(true)
    }
  })

  it('несколько значений типа через запятую переводятся по отдельности', () => {
    expect(localizedTypeLabel('ru', 'Attack Modifier, Hidden')).toBe('Модификатор атаки, Скрытая')
  })
})

describe('покрытие не опускается ниже зафиксированного уровня', () => {
  function size(dictionary: Readonly<Record<string, string>>): number {
    return Object.keys(dictionary).filter((key) => key !== DICTIONARY_META_KEY).length
  }

  it('названия способностей', () => {
    expect(size(ABILITY_NAMES_RU)).toBeGreaterThanOrEqual(COVERAGE_FLOOR.abilityNames)
  })

  it('описания способностей', () => {
    expect(size(ABILITY_DESCRIPTIONS_RU)).toBeGreaterThanOrEqual(COVERAGE_FLOOR.abilityDescriptions)
  })

  it('таланты', () => {
    expect(size(TALENT_NAMES_RU)).toBeGreaterThanOrEqual(COVERAGE_FLOOR.talents)
  })

  it('подписи свойств', () => {
    expect(size(PROPERTY_LABELS_RU)).toBeGreaterThanOrEqual(COVERAGE_FLOOR.propertyLabels)
  })

  it('названия и описания фасетов', () => {
    expect(size(FACET_TITLES_RU)).toBeGreaterThanOrEqual(COVERAGE_FLOOR.facetTitles)
    expect(size(FACET_DESCRIPTIONS_RU)).toBeGreaterThanOrEqual(COVERAGE_FLOOR.facetDescriptions)
  })

  it('слой локализации не менял справочник героев: 127 героев', () => {
    expect(Object.keys(HERO_CATALOG)).toHaveLength(127)
  })
})

describe('дефект Ancient Apparition остаётся закрытым', () => {
  const AA = [
    'ancient_apparition_cold_feet',
    'ancient_apparition_ice_vortex',
    'ancient_apparition_chilling_touch',
    'ancient_apparition_bone_chill',
    'ancient_apparition_ice_blast',
    'ancient_apparition_ice_blast_release',
  ]

  it('у всех шести способностей есть русское название', () => {
    for (const key of AA) {
      expect(hasAbilityNameRu(key), key).toBe(true)
    }
  })

  it('у всех шести способностей есть русское описание', () => {
    for (const key of AA) {
      expect(hasAbilityDescriptionRu(key), key).toBe(true)
    }
  })

  it('подписи свойств из скриншота переведены', () => {
    const labels = [
      'DAMAGE PER SECOND:',
      'BREAK DISTANCE:',
      'STUN DURATION:',
      'AREA OF EFFECT:',
      'CAST RANGE:',
      'DURATION:',
      'RADIUS:',
      'DRAG SPEED:',
      'MOVEMENT SLOW:',
      'DAMAGE:',
      'ATTACK RANGE BONUS:',
    ]
    for (const label of labels) {
      expect(PROPERTY_LABELS_RU[label], label).toBeDefined()
      expect(CYRILLIC.test(PROPERTY_LABELS_RU[label]), label).toBe(true)
    }
  })
})
