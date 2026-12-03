import { calendarDaysInclusive } from './calendar'
import { ROLES, type ModuleSchedule } from './types'

/** 模組從第一個有工時的階段開工，到最後一個階段完成的日期與日曆天數；沒有任何工時回傳 null */
export function moduleDateRange(
  schedule: ModuleSchedule,
  dates: string[],
): { first: string; last: string; calendarDays: number } | null {
  const spans = ROLES.map(role => schedule.spans[role]).filter(s => s.end > s.start)
  if (spans.length === 0) return null
  const first = dates[Math.min(...spans.map(s => s.start))]!
  const last = dates[Math.max(...spans.map(s => s.end)) - 1]!
  return { first, last, calendarDays: calendarDaysInclusive(first, last) }
}
