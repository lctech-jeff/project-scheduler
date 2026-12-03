export const ROLES = ['design', 'be', 'fe', 'qa'] as const
export type Role = (typeof ROLES)[number]

export const ROLE_LABELS: Record<Role, string> = {
  design: '設計',
  be: '後端',
  fe: '前端',
  qa: 'QA',
}

/** 一個工作項目（模組）：四個角色各自的預計工作天數，0 天代表略過該階段 */
export interface WorkModule extends Record<Role, number> {
  id: string
  name: string
  /** 前置阻擋模組的 id */
  blockers: string[]
}

/** fast_track：同階段接力；strict：前置模組 QA 完成後下游才開始 */
export type DependencyMode = 'fast_track' | 'strict'

/** 各角色同時能處理的工作數上限 */
export type Capacity = Record<Role, number>

/** 以「第幾個工作天」表示的區間，start 含、end 不含 */
export interface Span {
  start: number
  end: number
  /** 這段工作沒有浮時（CPM 總浮時為 0）；0 天的階段一律為 false */
  critical: boolean
}

export interface ModuleSchedule {
  id: string
  spans: Record<Role, Span>
  /** 任一個有工時的階段落在關鍵路徑上 */
  critical: boolean
}

export interface Schedule {
  totalDays: number
  modules: ModuleSchedule[]
}

export type ScheduleOutcome =
  | { ok: true; schedule: Schedule }
  /** 阻擋關係形成循環時無法排程，cycle 依序列出循環上的模組 id */
  | { ok: false; cycle: string[] }

export interface Holiday {
  /** YYYY-MM-DD */
  date: string
  name: string
}

/** five：週休二日；six：週休一日（只排除週日）。兩者都排除假日清單 */
export type WorkWeek = 'five' | 'six'
