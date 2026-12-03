import { describe, expect, it } from 'vitest'
import { isValidDate } from './calendar'
import { TAIWAN_HOLIDAYS } from './holidays'

describe('TAIWAN_HOLIDAYS', () => {
  it('日期都存在、依序排列且不重複', () => {
    const dates = TAIWAN_HOLIDAYS.map(h => h.date)

    expect(dates.every(isValidDate)).toBe(true)
    expect(dates).toEqual([...new Set(dates)].toSorted())
  })

  it('不收週日：兩種工作制本來就不在週日排工作', () => {
    const sundays = TAIWAN_HOLIDAYS.filter(h => new Date(`${h.date}T00:00:00Z`).getUTCDay() === 0)

    expect(sundays).toEqual([])
  })
})
