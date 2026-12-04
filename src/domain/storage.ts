import { isValidDate } from './calendar'
import { byDate, COMPANY_DAYS_OFF, TAIWAN_HOLIDAYS } from './holidays'
import { ROLES, type Capacity, type DependencyMode, type Holiday, type WorkModule, type WorkWeek } from './types'

/** 畫面上所有可調整的設定；排程結果每次由這些資料重新計算，不另外儲存 */
export interface SchedulerState {
  startDate: string
  workWeek: WorkWeek
  capacity: Capacity
  mode: DependencyMode
  holidays: Holiday[]
  modules: WorkModule[]
  /**
   * 清單前幾個模組是使用者指定的優先項目，依清單順序先排；其他照浮時排。
   * 刪除、匯入、重新排序這類改動 modules 的操作，要一起調整這個數字，不然會有項目被誤當成優先或失去優先。
   */
  priorityCount: number
}

export const STORAGE_KEY = 'project-scheduler:v1'

/** 虛擬的範例工作項目：示範前後端並行、略過的階段（0 天）與跨模組阻擋 */
export const SAMPLE_MODULES: readonly WorkModule[] = [
  { id: 'sample-1', name: '權限 API 重構', design: 0, be: 6, fe: 0, qa: 2, blockers: [] },
  { id: 'sample-2', name: '會員中心改版', design: 5, be: 4, fe: 8, qa: 3, blockers: ['sample-1'] },
  { id: 'sample-3', name: '活動報名頁', design: 3, be: 3, fe: 5, qa: 2, blockers: [] },
]

const DEFAULT_CAPACITY: Capacity = { design: 1, be: 1, fe: 1, qa: 1 }
const MAX_CAPACITY = 99
const MAX_DAYS = 999

export function cloneSampleModules(): WorkModule[] {
  return structuredClone([...SAMPLE_MODULES])
}

/** 預設的專案起始日：當月 1 日 */
function defaultStartDate(today: string): string {
  return `${today.slice(0, 8)}01`
}

/** 預設排除日：國定假日加上公司共同的休假日 */
function defaultHolidays(): Holiday[] {
  return structuredClone([...TAIWAN_HOLIDAYS, ...COMPANY_DAYS_OFF]).toSorted(byDate)
}

export function createDefaultState(today: string): SchedulerState {
  return {
    startDate: defaultStartDate(today),
    workWeek: 'five',
    capacity: { ...DEFAULT_CAPACITY },
    mode: 'fast_track',
    holidays: defaultHolidays(),
    modules: cloneSampleModules(),
    priorityCount: 0,
  }
}

export function serializeState(state: SchedulerState): string {
  return JSON.stringify(state)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isIntegerBetween(value: unknown, min: number, max: number): value is number {
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max
}

function restoreCapacity(value: unknown): Capacity {
  const source = isRecord(value) ? value : {}
  return Object.fromEntries(
    ROLES.map(role => [role, isIntegerBetween(source[role], 1, MAX_CAPACITY) ? source[role] : DEFAULT_CAPACITY[role]]),
  ) as Capacity
}

function restoreHolidays(value: unknown): Holiday[] {
  if (!Array.isArray(value)) return defaultHolidays()
  const unique = new Map<string, Holiday>()
  for (const item of value) {
    if (isRecord(item) && typeof item.date === 'string' && isValidDate(item.date) && typeof item.name === 'string') {
      unique.set(item.date, { date: item.date, name: item.name })
    }
  }
  return [...unique.values()].toSorted(byDate)
}

function restoreModules(value: unknown): WorkModule[] {
  if (!Array.isArray(value)) return cloneSampleModules()
  const modules: WorkModule[] = []
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== 'string' || typeof item.name !== 'string') continue
    if (!ROLES.every(role => isIntegerBetween(item[role], 0, MAX_DAYS))) continue
    const blockers = Array.isArray(item.blockers) ? item.blockers.filter((b): b is string => typeof b === 'string') : []
    modules.push({
      id: item.id,
      name: item.name,
      design: item.design as number,
      be: item.be as number,
      fe: item.fe as number,
      qa: item.qa as number,
      blockers,
    })
  }
  const ids = new Set(modules.map(m => m.id))
  for (const m of modules) m.blockers = [...new Set(m.blockers)].filter(id => ids.has(id) && id !== m.id)
  return modules
}

/** 還原存下的狀態；不是 JSON 物件回傳 null，個別欄位不合法時只有該欄位退回預設 */
export function restoreState(raw: string | null, today: string): SchedulerState | null {
  if (raw === null) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isRecord(parsed)) return null

  const modules = restoreModules(parsed.modules)
  return {
    startDate:
      typeof parsed.startDate === 'string' && isValidDate(parsed.startDate)
        ? parsed.startDate
        : defaultStartDate(today),
    workWeek: parsed.workWeek === 'six' ? 'six' : 'five',
    capacity: restoreCapacity(parsed.capacity),
    mode: parsed.mode === 'strict' ? 'strict' : 'fast_track',
    holidays: restoreHolidays(parsed.holidays),
    modules,
    // 舊版存檔沒有這個欄位：全部不設優先
    priorityCount: isIntegerBetween(parsed.priorityCount, 0, modules.length) ? parsed.priorityCount : 0,
  }
}

type ReadableStorage = Pick<Storage, 'getItem'>
type WritableStorage = Pick<Storage, 'setItem'>

/** 嵌在別人網站的 iframe 或無痕模式時，瀏覽器可能擋住 localStorage：讀不到就當作沒有存檔 */
export function loadState(storage: ReadableStorage | undefined, today: string): SchedulerState | null {
  try {
    return restoreState(storage?.getItem(STORAGE_KEY) ?? null, today)
  } catch {
    return null
  }
}

export function saveState(storage: WritableStorage | undefined, state: SchedulerState): boolean {
  if (!storage) return false
  try {
    storage.setItem(STORAGE_KEY, serializeState(state))
    return true
  } catch {
    return false
  }
}

/** 取得 localStorage；連存取 window.localStorage 都會丟錯的環境回傳 undefined */
export function browserStorage(): Storage | undefined {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}
