import { describe, expect, it } from 'vitest'
import {
  BATCHES,
  CAMP_BATCHES,
  DEFAULT_BATCH,
  LEGACY_BATCHES,
  batchLabel,
  buildSurveyLink,
  normalizeBatch,
} from '../src/data/survey'

describe('梯次定義', () => {
  it('建立 5 個新梯次', () => {
    expect(CAMP_BATCHES).toHaveLength(5)
  })

  it('梯次識別碼與開營日期一致', () => {
    expect(CAMP_BATCHES.map((b) => b.id)).toEqual([
      '2026-12-08',
      '2026-12-22',
      '2027-01-05',
      '2027-01-19',
      '2027-02-16',
    ])
  })

  it('每個梯次都有名稱與起訖日期', () => {
    for (const b of CAMP_BATCHES) {
      expect(b.name.length).toBeGreaterThan(0)
      expect(b.startDate).toMatch(/^\d{4}\/\d{2}\/\d{2}/)
      expect(b.endDate).toMatch(/^\d{4}\/\d{2}\/\d{2}/)
    }
  })

  it('舊梯次全部保留，且新舊合計為 BATCHES', () => {
    expect(LEGACY_BATCHES).toEqual(['2026-10-06', '2026-10-20', '2026-11-10'])
    expect(BATCHES).toEqual([...LEGACY_BATCHES, ...CAMP_BATCHES.map((b) => b.id)])
    expect(BATCHES).toHaveLength(8)
    // 無重複
    expect(new Set(BATCHES).size).toBe(BATCHES.length)
  })

  it('梯次名稱查表', () => {
    expect(batchLabel('2026-12-08')).toBe('十二月第一梯次')
    expect(batchLabel('2027-02-16')).toBe('二月梯次')
    // 舊梯次／未知值回傳原識別碼
    expect(batchLabel('2026-10-06')).toBe('2026-10-06')
    expect(batchLabel('unknown')).toBe('unknown')
  })
})

describe('normalizeBatch', () => {
  it('保留 YYYY-MM-DD 識別碼', () => {
    expect(normalizeBatch('2026-12-08')).toBe('2026-12-08')
    expect(normalizeBatch('2027-02-16')).toBe('2027-02-16')
  })

  it('相容 8 碼日期寫法 ?batch=20261208', () => {
    expect(normalizeBatch('20261208')).toBe('2026-12-08')
    expect(normalizeBatch('20261222')).toBe('2026-12-22')
    expect(normalizeBatch('20270105')).toBe('2027-01-05')
    expect(normalizeBatch('20270119')).toBe('2027-01-19')
    expect(normalizeBatch('20270216')).toBe('2027-02-16')
  })

  it('空白、無效值回傳預設梯次（向下相容舊連結）', () => {
    expect(normalizeBatch(null)).toBe(DEFAULT_BATCH)
    expect(normalizeBatch(undefined)).toBe(DEFAULT_BATCH)
    expect(normalizeBatch('')).toBe(DEFAULT_BATCH)
    expect(normalizeBatch('   ')).toBe(DEFAULT_BATCH)
    expect(normalizeBatch('abc')).toBe(DEFAULT_BATCH)
    expect(normalizeBatch('2026/12/08')).toBe(DEFAULT_BATCH)
    expect(DEFAULT_BATCH).toBe('2026-10-06')
  })
})

describe('buildSurveyLink', () => {
  it('連結帶有專案與梯次參數（HashRouter 格式）', () => {
    const link = buildSurveyLink('2026-12-08')
    expect(link).toContain('#/?project=7day_english_camp&batch=2026-12-08')
    expect(link.endsWith('batch=2026-12-08')).toBe(true)
  })

  it('5 個梯次連結皆不重複', () => {
    const links = CAMP_BATCHES.map((b) => buildSurveyLink(b.id))
    expect(new Set(links).size).toBe(5)
    for (const l of links) expect(l).toMatch(/https?:\/\//)
  })
})
