import type { WorkWeek } from './types'

/**
 * 日期一律用 YYYY-MM-DD 字串，運算時換成「1970-01-01 起算的第幾天」整數，
 * 不經過本地時區的 Date 解析，換時區也不會差一天。
 */

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const MS_PER_DAY = 86_400_000

function toDayNumber(date: string): number | null {
  const match = DATE_PATTERN.exec(date)
  if (!match) return null
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const ms = Date.UTC(year, month - 1, day)
  const check = new Date(ms)
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null
  return ms / MS_PER_DAY
}

function requireDayNumber(date: string): number {
  const day = toDayNumber(date)
  if (day === null) throw new RangeError(`無效的日期：${date}`)
  return day
}

function fromDayNumber(day: number): string {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10)
}

export function isValidDate(date: string): boolean {
  return toDayNumber(date) !== null
}

function isWorkday(day: number, workWeek: WorkWeek, holidays: Set<string>): boolean {
  const weekday = new Date(day * MS_PER_DAY).getUTCDay()
  if (weekday === 0) return false
  if (weekday === 6 && workWeek === 'five') return false
  return !holidays.has(fromDayNumber(day))
}

/** 從 startDate 起（不是工作日就往後找）列出前 count 個工作日，第 i 個就是「第 i 個工作天」 */
export function workdayDates(
  startDate: string,
  count: number,
  workWeek: WorkWeek,
  holidays: Iterable<string>,
): string[] {
  const holidaySet = new Set(holidays)
  const dates: string[] = []
  for (let day = requireDayNumber(startDate); dates.length < count; day++) {
    if (isWorkday(day, workWeek, holidaySet)) dates.push(fromDayNumber(day))
  }
  return dates
}

/** 兩個日期之間含頭尾的日曆天數 */
export function calendarDaysInclusive(from: string, to: string): number {
  return requireDayNumber(to) - requireDayNumber(from) + 1
}

/** 使用者所在時區的今天 */
export function todayString(now: Date = new Date()): string {
  const yyyy = now.getFullYear()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

export function formatMonthDay(date: string): string {
  return date.slice(5).replace('-', '/')
}

/** 把工作天區間換成日期文字，例如 12/07 ~ 12/09 (3d)；0 天回傳 - */
export function formatSpan(
  dates: string[],
  span: { start: number; end: number },
  style: 'short' | 'full' = 'short',
): string {
  const days = span.end - span.start
  if (days <= 0) return '-'
  const format = style === 'full' ? (date: string) => date : formatMonthDay
  const first = format(dates[span.start]!)
  if (days === 1) return `${first} (1d)`
  return `${first} ~ ${format(dates[span.end - 1]!)} (${days}d)`
}
