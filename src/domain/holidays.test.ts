import { describe, expect, it } from 'vitest'
import { isValidDate } from './calendar'
import { COMPANY_DAYS_OFF, TAIWAN_HOLIDAYS } from './holidays'

describe.each([
  ['TAIWAN_HOLIDAYS', TAIWAN_HOLIDAYS],
  ['COMPANY_DAYS_OFF', COMPANY_DAYS_OFF],
])('%s', (_, days) => {
  it('日期都存在、依序排列且不重複', () => {
    const dates = days.map(h => h.date)

    expect(dates.every(isValidDate)).toBe(true)
    expect(dates).toEqual([...new Set(dates)].toSorted())
  })

  it('不收週日：兩種工作制本來就不在週日排工作', () => {
    const sundays = days.filter(h => new Date(`${h.date}T00:00:00Z`).getUTCDay() === 0)

    expect(sundays).toEqual([])
  })
})

it('公司活動日不與國定假日同一天', () => {
  const national = new Set(TAIWAN_HOLIDAYS.map(h => h.date))

  expect(COMPANY_DAYS_OFF.filter(day => national.has(day.date))).toEqual([])
})
