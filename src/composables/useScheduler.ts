import { computed, inject, reactive, ref, toRaw, watch, type InjectionKey } from 'vue'
import { isValidDate, workdayDates } from '../domain/calendar'
import { modulesToCsv, parseModulesCsv, scheduleToCsv, type CsvImportResult } from '../domain/csv'
import { byDate, TAIWAN_HOLIDAYS } from '../domain/holidays'
import { placeModule } from '../domain/priority'
import { computeSchedule, summarizeWorkload, wouldCreateCycle } from '../domain/schedule'
import { cloneSampleModules, createDefaultState, loadState, saveState, type SchedulerState } from '../domain/storage'
import { ROLES, type Role } from '../domain/types'

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

export const MAX_DAYS = 999
export const MAX_CAPACITY = 99

export interface NewModuleInput extends Record<Role, number> {
  name: string
  blockers: string[]
}

export function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, Math.floor(value)))
}

function createId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/** 排程器的狀態與操作：狀態一有變動就寫回 storage，排程結果由狀態即時推導 */
export function createScheduler(storage: StorageLike | undefined, today: string) {
  const restored = loadState(storage, today)
  const state = reactive<SchedulerState>(restored ?? createDefaultState(today))
  const restoredFromStorage = restored !== null
  const storageWritable = ref(saveState(storage, state))

  watch(
    state,
    () => {
      storageWritable.value = saveState(storage, toRaw(state))
    },
    { deep: true },
  )

  const outcome = computed(() =>
    computeSchedule(state.modules, { capacity: state.capacity, mode: state.mode, priorityCount: state.priorityCount }),
  )
  const dates = computed(() =>
    outcome.value.ok
      ? workdayDates(
          state.startDate,
          Math.max(1, outcome.value.schedule.totalDays),
          state.workWeek,
          state.holidays.map(h => h.date),
        )
      : [],
  )
  const workload = computed(() => summarizeWorkload(state.modules, state.capacity))

  const findModule = (id: string) => state.modules.find(m => m.id === id)
  const nameOf = (id: string) => findModule(id)?.name ?? ''

  function addModule(input: NewModuleInput): string | null {
    const name = input.name.trim()
    if (!name) return '請填寫名稱'
    if (state.modules.some(m => m.name === name)) return '已有同名的工作項目'
    if (ROLES.every(role => input[role] === 0)) return '四個階段的工時不能都是 0 天'
    const ids = new Set(state.modules.map(m => m.id))
    state.modules.push({
      id: createId(),
      name,
      design: clampInt(input.design, 0, MAX_DAYS),
      be: clampInt(input.be, 0, MAX_DAYS),
      fe: clampInt(input.fe, 0, MAX_DAYS),
      qa: clampInt(input.qa, 0, MAX_DAYS),
      blockers: input.blockers.filter(id => ids.has(id)),
    })
    return null
  }

  function removeModule(id: string) {
    const index = state.modules.findIndex(m => m.id === id)
    if (index !== -1 && index < state.priorityCount) state.priorityCount--
    state.modules = state.modules.filter(m => m.id !== id)
    for (const m of state.modules) m.blockers = m.blockers.filter(blocker => blocker !== id)
  }

  function setDuration(id: string, role: Role, days: number) {
    const module = findModule(id)
    if (module) module[role] = clampInt(days, 0, MAX_DAYS)
  }

  function addBlocker(id: string, blockerId: string): string | null {
    const module = findModule(id)
    if (!module || !findModule(blockerId) || module.blockers.includes(blockerId)) return null
    if (wouldCreateCycle(state.modules, id, blockerId)) {
      return `無法加入：「${nameOf(blockerId)}」已經要等「${module.name}」完成，會形成循環阻擋`
    }
    module.blockers.push(blockerId)
    return null
  }

  function removeBlocker(id: string, blockerId: string) {
    const module = findModule(id)
    if (module) module.blockers = module.blockers.filter(b => b !== blockerId)
  }

  /** 把模組移到優先區或其他區的第 position 個（從 0 起算），超出範圍就放在該區最後 */
  function placeInOrder(id: string, prioritized: boolean, position: number) {
    const next = placeModule({ modules: state.modules, priorityCount: state.priorityCount }, id, prioritized, position)
    state.modules = next.modules
    state.priorityCount = next.priorityCount
  }

  /** 設為優先：排在優先項目的最後 */
  function prioritize(id: string) {
    placeInOrder(id, true, Infinity)
  }

  /** 取消優先：排在其他項目的最前面 */
  function deprioritize(id: string) {
    placeInOrder(id, false, 0)
  }

  /** 優先項目移到第 position 名（從 0 起算），超出範圍就排第一或最後；不是優先項目時不動 */
  function movePriorityTo(id: string, position: number) {
    const index = state.modules.findIndex(m => m.id === id)
    if (index !== -1 && index < state.priorityCount) placeInOrder(id, true, position)
  }

  /** 優先項目往前（-1）或往後（1）移一位 */
  function movePriority(id: string, offset: -1 | 1) {
    movePriorityTo(id, state.modules.findIndex(m => m.id === id) + offset)
  }

  function setCapacity(role: Role, value: number) {
    state.capacity[role] = clampInt(value, 1, MAX_CAPACITY)
  }

  function setStartDate(date: string) {
    if (isValidDate(date)) state.startDate = date
  }

  function addHoliday(date: string, name: string): string | null {
    if (!isValidDate(date)) return '請選擇要排除的日期'
    if (state.holidays.some(h => h.date === date)) return '這一天已經在排除清單中'
    state.holidays = [...state.holidays, { date, name: name.trim() || '自訂休假' }].toSorted(byDate)
    return null
  }

  function removeHoliday(date: string) {
    state.holidays = state.holidays.filter(h => h.date !== date)
  }

  /** 把預設的台灣放假日補回清單，回傳新加入幾天 */
  function addTaiwanHolidays(): number {
    const existing = new Set(state.holidays.map(h => h.date))
    const missing = TAIWAN_HOLIDAYS.filter(h => !existing.has(h.date))
    state.holidays = [...state.holidays, ...structuredClone(missing)].toSorted(byDate)
    return missing.length
  }

  function loadSample() {
    state.modules = cloneSampleModules()
    state.priorityCount = 0
  }

  function clearModules() {
    state.modules = []
    state.priorityCount = 0
  }

  function importCsv(text: string): CsvImportResult {
    const result = parseModulesCsv(text, createId)
    if (result.ok) {
      state.modules = result.modules
      state.priorityCount = result.priorityCount
    }
    return result
  }

  return {
    state,
    restoredFromStorage,
    storageWritable,
    outcome,
    dates,
    workload,
    nameOf,
    addModule,
    removeModule,
    setDuration,
    addBlocker,
    removeBlocker,
    prioritize,
    deprioritize,
    movePriority,
    movePriorityTo,
    setCapacity,
    setStartDate,
    addHoliday,
    removeHoliday,
    addTaiwanHolidays,
    loadSample,
    clearModules,
    importCsv,
    modulesCsv: () => modulesToCsv(state.modules, state.priorityCount),
    scheduleCsv: () => (outcome.value.ok ? scheduleToCsv(state.modules, outcome.value.schedule, dates.value) : ''),
  }
}

export type Scheduler = ReturnType<typeof createScheduler>

export const schedulerKey: InjectionKey<Scheduler> = Symbol('scheduler')

export function useScheduler(): Scheduler {
  const scheduler = inject(schedulerKey)
  if (!scheduler) throw new Error('useScheduler 必須在 App 提供 scheduler 之後使用')
  return scheduler
}
