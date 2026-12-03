import { describe, expect, it } from 'vitest'
import { calendarDaysInclusive, formatSpan, isValidDate, todayString, workdayDates } from './calendar'

// package.json 的 test 指令會在 Asia/Taipei 與 America/Los_Angeles 各跑一次這些測試

describe('workdayDates', () => {
  it('週休二日：跳過週六、週日', () => {
    // 2026-12-04 是週五
    expect(workdayDates('2026-12-04', 3, 'five', [])).toEqual(['2026-12-04', '2026-12-07', '2026-12-08'])
  })

  it('起始日不是工作日時，從下一個工作日開始算', () => {
    expect(workdayDates('2026-12-05', 1, 'five', [])).toEqual(['2026-12-07'])
  })

  it('週休一日：只跳過週日', () => {
    expect(workdayDates('2026-12-04', 3, 'six', [])).toEqual(['2026-12-04', '2026-12-05', '2026-12-07'])
  })

  it('兩種工作制都跳過假日，跨年也正確', () => {
    const holidays = ['2026-12-25', '2027-01-01']

    expect(workdayDates('2026-12-24', 6, 'five', holidays)).toEqual([
      '2026-12-24',
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-04',
    ])
    expect(workdayDates('2026-12-24', 7, 'six', holidays)).toEqual([
      '2026-12-24',
      '2026-12-26',
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-02',
    ])
  })
})

describe('isValidDate', () => {
  it('只接受存在的 YYYY-MM-DD 日期', () => {
    expect(isValidDate('2028-02-29')).toBe(true)
    expect(isValidDate('2027-02-29')).toBe(false)
    expect(isValidDate('2027-13-01')).toBe(false)
    expect(isValidDate('2027-1-1')).toBe(false)
    expect(isValidDate('')).toBe(false)
  })
})

describe('calendarDaysInclusive', () => {
  it('計算含頭尾的日曆天數，跨年也正確', () => {
    expect(calendarDaysInclusive('2026-12-28', '2027-01-04')).toBe(8)
    expect(calendarDaysInclusive('2027-03-01', '2027-03-01')).toBe(1)
  })
})

describe('todayString', () => {
  it('用使用者所在時區的日期，不是 UTC 日期', () => {
    // 本地時間晚上 11:30：在 UTC-8 的時區，UTC 已經是隔天
    expect(todayString(new Date(2026, 11, 3, 23, 30))).toBe('2026-12-03')
  })
})

describe('formatSpan', () => {
  const dates = ['2026-12-04', '2026-12-07', '2026-12-08', '2026-12-09']

  it('多天顯示起訖與工作天數，一天只顯示當天，0 天顯示 -', () => {
    expect(formatSpan(dates, { start: 1, end: 4 })).toBe('12/07 ~ 12/09 (3d)')
    expect(formatSpan(dates, { start: 0, end: 1 })).toBe('12/04 (1d)')
    expect(formatSpan(dates, { start: 2, end: 2 })).toBe('-')
  })

  it('可以改用完整日期，給匯出用', () => {
    expect(formatSpan(dates, { start: 1, end: 4 }, 'full')).toBe('2026-12-07 ~ 2026-12-09 (3d)')
  })
})
