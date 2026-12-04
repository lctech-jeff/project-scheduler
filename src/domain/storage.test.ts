import { describe, expect, it } from 'vitest'
import { COMPANY_DAYS_OFF, TAIWAN_HOLIDAYS } from './holidays'
import { computeSchedule } from './schedule'
import {
  createDefaultState,
  loadState,
  restoreState,
  saveState,
  SAMPLE_MODULES,
  serializeState,
  type SchedulerState,
} from './storage'

const TODAY = '2026-12-03'

const STATE: SchedulerState = {
  startDate: '2027-01-04',
  workWeek: 'six',
  capacity: { design: 1, be: 2, fe: 3, qa: 1 },
  mode: 'strict',
  holidays: [{ date: '2027-01-01', name: '開國紀念日' }],
  modules: [
    { id: 'a', name: '首頁', design: 1, be: 2, fe: 3, qa: 1, blockers: [] },
    { id: 'b', name: '列表頁', design: 0, be: 2, fe: 2, qa: 1, blockers: ['a'] },
  ],
  priorityCount: 1,
}

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  }
}

const throwingStorage = {
  getItem: () => {
    throw new DOMException('blocked', 'SecurityError')
  },
  setItem: () => {
    throw new DOMException('full', 'QuotaExceededError')
  },
}

describe('restoreState', () => {
  it('存下的狀態可以完整還原', () => {
    expect(restoreState(serializeState(STATE), TODAY)).toEqual(STATE)
  })

  it('沒有資料或不是 JSON 物件時回傳 null', () => {
    expect(restoreState(null, TODAY)).toBeNull()
    expect(restoreState('{壞掉', TODAY)).toBeNull()
    expect(restoreState('[]', TODAY)).toBeNull()
  })

  it('個別欄位壞掉時只有那個欄位退回預設，其他照存的還原', () => {
    const raw = JSON.stringify({
      startDate: '2027-02-30',
      workWeek: 'seven',
      capacity: { design: 2, be: 0, fe: 'x' },
      mode: 'fast_track',
      holidays: [{ date: '2027/01/01', name: 'x' }, { date: '2027-01-01', name: '開國紀念日' }, 'oops'],
      modules: [
        { id: 'a', name: '首頁', design: 1, be: 2, fe: 3, qa: 1, blockers: ['ghost'] },
        { id: 'b', name: 42 },
      ],
      priorityCount: 2,
    })

    expect(restoreState(raw, TODAY)).toEqual({
      startDate: '2026-12-01',
      workWeek: 'five',
      capacity: { design: 2, be: 1, fe: 1, qa: 1 },
      mode: 'fast_track',
      holidays: [{ date: '2027-01-01', name: '開國紀念日' }],
      modules: [{ id: 'a', name: '首頁', design: 1, be: 2, fe: 3, qa: 1, blockers: [] }],
      priorityCount: 0,
    })
  })

  it('舊版存檔沒有優先欄位時，全部不設優先', () => {
    const { priorityCount: _, ...saved } = STATE

    expect(restoreState(JSON.stringify(saved), TODAY)).toEqual({ ...STATE, priorityCount: 0 })
  })
})

describe('loadState / saveState', () => {
  it('存進 storage 後讀得回來', () => {
    const storage = memoryStorage()

    expect(saveState(storage, STATE)).toBe(true)
    expect(loadState(storage, TODAY)).toEqual(STATE)
  })

  it('瀏覽器擋住 storage 時不丟錯：讀取回傳 null、寫入回傳 false', () => {
    expect(loadState(throwingStorage, TODAY)).toBeNull()
    expect(saveState(throwingStorage, STATE)).toBe(false)
    expect(loadState(undefined, TODAY)).toBeNull()
  })
})

describe('createDefaultState', () => {
  it('第一次使用：從當月 1 日開始、三個可以排程的範例工作項目', () => {
    const state = createDefaultState(TODAY)

    expect(state.startDate).toBe('2026-12-01')
    expect(state.modules).toHaveLength(3)
    expect(computeSchedule(state.modules, { capacity: state.capacity, mode: state.mode }).ok).toBe(true)
  })

  it('預設排除日是國定假日加上公司活動日、依日期排列；排除日欄位壞掉時也退回這一份', () => {
    const expected = [...TAIWAN_HOLIDAYS, ...COMPANY_DAYS_OFF].map(h => h.date).toSorted()

    expect(createDefaultState(TODAY).holidays.map(h => h.date)).toEqual(expected)
    expect(restoreState(JSON.stringify({ holidays: 'broken' }), TODAY)?.holidays.map(h => h.date)).toEqual(expected)
  })

  it('範例資料同時示範前後端並行、略過的階段與前置阻擋', () => {
    expect(SAMPLE_MODULES.some(m => m.be > 0 && m.fe > 0)).toBe(true)
    expect(SAMPLE_MODULES.some(m => m.design === 0 || m.fe === 0)).toBe(true)
    expect(SAMPLE_MODULES.some(m => m.blockers.length > 0)).toBe(true)
  })
})
