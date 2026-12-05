import {
  ROLES,
  type Capacity,
  type DependencyMode,
  type ModuleSchedule,
  type Role,
  type ScheduleOutcome,
  type Span,
  type WorkModule,
} from './types'

/**
 * 排程引擎：每個模組拆成設計、後端、前端、QA 四個子任務，
 * 先用 CPM 算出不考慮人力時的浮時（決定關鍵路徑與搶人力的順序），
 * 再用 Serial SGS 依各角色人力上限排進「第幾個工作天」：使用者指定的優先項目先排，其他照浮時。
 * 換算成日曆日期交給 calendar.ts。
 */

interface Task {
  key: string
  modId: string
  role: Role
  dur: number
  /** Finish-to-Start：這些任務完成後才能開始 */
  fs: string[]
  /** Start-to-Start：這些任務開始後才能開始 */
  ss: string[]
}

const taskKey = (modId: string, role: Role) => `${modId}:${role}`

function toDays(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0
}

function toCapacity(value: number): number {
  return Number.isFinite(value) ? Math.max(1, Math.floor(value)) : 1
}

/** 模組的前置阻擋，去掉重複與指向不存在模組的 */
export function existingBlockers(module: WorkModule, ids: Set<string>): string[] {
  return [...new Set(module.blockers)].filter(id => ids.has(id))
}

/**
 * 找出阻擋關係裡的循環。回傳循環上的模組 id，每一個都被下一個阻擋（最後一個被第一個阻擋）；沒有循環回傳 null。
 * 指向不存在模組的阻擋不算。
 */
export function findBlockerCycle(modules: WorkModule[]): string[] | null {
  const ids = new Set(modules.map(m => m.id))
  const blockersOf = new Map(modules.map(m => [m.id, existingBlockers(m, ids)]))
  const state = new Map<string, 'visiting' | 'done'>()
  const path: string[] = []

  const visit = (id: string): string[] | null => {
    state.set(id, 'visiting')
    path.push(id)
    for (const blocker of blockersOf.get(id) ?? []) {
      const seen = state.get(blocker)
      if (seen === 'visiting') return path.slice(path.indexOf(blocker))
      if (seen === undefined) {
        const cycle = visit(blocker)
        if (cycle) return cycle
      }
    }
    path.pop()
    state.set(id, 'done')
    return null
  }

  for (const m of modules) {
    if (state.has(m.id)) continue
    const cycle = visit(m.id)
    if (cycle) return cycle
  }
  return null
}

/** 把 blockerId 加成 modId 的前置阻擋，會不會形成循環 */
export function wouldCreateCycle(modules: WorkModule[], modId: string, blockerId: string): boolean {
  if (modId === blockerId) return true
  const byId = new Map(modules.map(m => [m.id, m]))
  const visited = new Set<string>()
  const stack = [blockerId]
  while (stack.length > 0) {
    const current = stack.pop()!
    if (current === modId) return true
    if (visited.has(current)) continue
    visited.add(current)
    stack.push(...(byId.get(current)?.blockers ?? []))
  }
  return false
}

function buildTasks(modules: WorkModule[], mode: DependencyMode): Task[] {
  const byId = new Map(modules.map(m => [m.id, m]))
  const ids = new Set(byId.keys())

  return modules.flatMap(m => {
    const own = (role: Role) => taskKey(m.id, role)
    const fs: Record<Role, string[]> = {
      design: [],
      be: [own('design')],
      fe: [own('design')],
      qa: [own('be'), own('fe')],
    }

    for (const blockerId of existingBlockers(m, ids)) {
      const blocker = byId.get(blockerId)!
      if (mode === 'strict') {
        fs.design.push(taskKey(blockerId, 'qa'))
        continue
      }
      // 同階段接力；前置模組只有前端（後端 0 天）時，下游後端改等它的前端
      fs.design.push(taskKey(blockerId, 'design'))
      fs.be.push(taskKey(blockerId, toDays(blocker.be) === 0 && toDays(blocker.fe) > 0 ? 'fe' : 'be'))
      fs.fe.push(taskKey(blockerId, 'fe'))
      fs.qa.push(taskKey(blockerId, 'qa'))
    }

    return ROLES.map(role => ({
      key: own(role),
      modId: m.id,
      role,
      dur: toDays(m[role]),
      fs: fs[role],
      // 前端最早在後端開工當天開始，避免前端先做完卻等不到後端整合
      ss: role === 'fe' ? [own('be')] : [],
    }))
  })
}

/** Kahn 拓撲排序；同時就緒的任務維持模組清單順序 */
function topologicalOrder(tasks: Task[]): Task[] {
  const successors = new Map(tasks.map(t => [t.key, [] as Task[]]))
  const inDegree = new Map<string, number>()
  for (const t of tasks) {
    const preds = [...t.fs, ...t.ss]
    inDegree.set(t.key, preds.length)
    for (const p of preds) successors.get(p)!.push(t)
  }

  const order: Task[] = []
  const queue = tasks.filter(t => inDegree.get(t.key) === 0)
  while (queue.length > 0) {
    const current = queue.shift()!
    order.push(current)
    for (const next of successors.get(current.key)!) {
      const remaining = inDegree.get(next.key)! - 1
      inDegree.set(next.key, remaining)
      if (remaining === 0) queue.push(next)
    }
  }
  return order
}

/** CPM 前推與逆推，回傳每個任務的總浮時（LS − ES） */
function totalFloat(tasks: Task[]): Map<string, number> {
  const order = topologicalOrder(tasks)
  const es = new Map<string, number>()
  const ef = new Map<string, number>()
  for (const t of order) {
    const start = Math.max(0, ...t.fs.map(p => ef.get(p)!), ...t.ss.map(p => es.get(p)!))
    es.set(t.key, start)
    ef.set(t.key, start + t.dur)
  }
  const projectEnd = Math.max(0, ...ef.values())

  const fsSuccessors = new Map(tasks.map(t => [t.key, [] as string[]]))
  const ssSuccessors = new Map(tasks.map(t => [t.key, [] as string[]]))
  for (const t of tasks) {
    for (const p of t.fs) fsSuccessors.get(p)!.push(t.key)
    for (const p of t.ss) ssSuccessors.get(p)!.push(t.key)
  }

  const ls = new Map<string, number>()
  const float = new Map<string, number>()
  for (const t of order.toReversed()) {
    let latestStart = projectEnd - t.dur
    for (const s of fsSuccessors.get(t.key)!) latestStart = Math.min(latestStart, ls.get(s)! - t.dur)
    for (const s of ssSuccessors.get(t.key)!) latestStart = Math.min(latestStart, ls.get(s)!)
    ls.set(t.key, latestStart)
    float.set(t.key, latestStart - es.get(t.key)!)
  }
  return float
}

/**
 * 優先名次：清單前 priorityCount 個模組依序是 0、1、2…，其他模組都是 modules.length，交給浮時決定。
 * 優先模組的前置阻擋（一路往上追）跟著拿到它的名次，不然優先模組會卡在等沒排上的前置模組。
 */
function priorityRanks(modules: WorkModule[], priorityCount: number): Map<string, number> {
  const byId = new Map(modules.map(m => [m.id, m]))
  const rank = new Map(modules.map(m => [m.id, modules.length]))
  modules.slice(0, priorityCount).forEach((module, index) => {
    const stack = [module.id]
    while (stack.length > 0) {
      const id = stack.pop()!
      if (!byId.has(id) || rank.get(id)! <= index) continue
      rank.set(id, index)
      stack.push(...byId.get(id)!.blockers)
    }
  })
  return rank
}

type TaskTimes = Map<string, { start: number; end: number }>

/**
 * Serial SGS：每輪從「前置都已排定」的任務中，依 優先名次 → 最小浮時 → 最短工期 → 清單順序 挑一個，
 * 排進最早一段連續 dur 個工作天、該角色每天都還有人力的區間。
 * zeroFirst 時，0 天（略過）的任務一就緒就先排：它不占人力、時間只取決於前置任務，
 * 先排掉才不會因為自己浮時大而晚排，擋住接在後面的關鍵任務。
 */
function serialSchedule(
  tasks: Task[],
  float: Map<string, number>,
  rank: Map<string, number>,
  capacity: Capacity,
  zeroFirst: boolean,
): TaskTimes {
  const scheduled = new Map<string, { start: number; end: number }>()
  const usage: Record<Role, number[]> = { design: [], be: [], fe: [], qa: [] }

  while (scheduled.size < tasks.length) {
    const eligible = tasks.filter(
      t => !scheduled.has(t.key) && t.fs.every(p => scheduled.has(p)) && t.ss.every(p => scheduled.has(p)),
    )
    // sort 是穩定排序，規則都相同時保留清單順序
    eligible.sort(
      (a, b) =>
        (zeroFirst ? Number(a.dur > 0) - Number(b.dur > 0) : 0) ||
        rank.get(a.modId)! - rank.get(b.modId)! ||
        float.get(a.key)! - float.get(b.key)! ||
        a.dur - b.dur,
    )
    const task = eligible[0]!

    let start = Math.max(0, ...task.fs.map(p => scheduled.get(p)!.end), ...task.ss.map(p => scheduled.get(p)!.start))
    if (task.dur > 0) {
      const used = usage[task.role]
      const limit = toCapacity(capacity[task.role])
      let fits = false
      while (!fits) {
        fits = true
        for (let day = start; day < start + task.dur; day++) {
          if ((used[day] ?? 0) >= limit) {
            fits = false
            start = day + 1
            break
          }
        }
      }
      for (let day = start; day < start + task.dur; day++) used[day] = (used[day] ?? 0) + 1
    }
    scheduled.set(task.key, { start, end: start + task.dur })
  }
  return scheduled
}

function makespan(times: TaskTimes): number {
  return Math.max(0, ...[...times.values()].map(t => t.end))
}

function moduleFinish(times: TaskTimes, modId: string): number {
  return Math.max(...ROLES.map(role => times.get(taskKey(modId, role))!.end))
}

/** 依序比較，第一個不同的數字決定先後 */
function compareInOrder(a: number[], b: number[]): number {
  const index = a.findIndex((value, i) => value !== b[i])
  return index === -1 ? 0 : a[index]! - b[index]!
}

/** priorityCount：清單前幾個模組是使用者指定的優先項目，依清單順序先排；預設 0，全部照浮時排 */
export function computeSchedule(
  modules: WorkModule[],
  options: { capacity: Capacity; mode: DependencyMode; priorityCount?: number },
): ScheduleOutcome {
  const cycle = findBlockerCycle(modules)
  if (cycle) return { ok: false, cycle }

  const tasks = buildTasks(modules, options.mode)
  const float = totalFloat(tasks)
  const priorityCount = options.priorityCount ?? 0
  const rank = priorityRanks(modules, priorityCount)
  const byRule = serialSchedule(tasks, float, rank, options.capacity, false)
  const zeroFirst = serialSchedule(tasks, float, rank, options.capacity, true)
  // 兩種排法都是啟發式，各有排得比較好的情況：優先項目依序較早完工的勝出，再比總工期，都一樣時用規格的排序
  const priorityIds = modules.slice(0, priorityCount).map(m => m.id)
  const score = (times: TaskTimes) => [...priorityIds.map(id => moduleFinish(times, id)), makespan(times)]
  const scheduled = compareInOrder(score(zeroFirst), score(byRule)) < 0 ? zeroFirst : byRule
  const durationOf = new Map(tasks.map(t => [t.key, t.dur]))

  const scheduleModules: ModuleSchedule[] = modules.map(m => {
    const spans = Object.fromEntries(
      ROLES.map(role => {
        const key = taskKey(m.id, role)
        const { start, end } = scheduled.get(key)!
        // 0 天的階段是略過，不算關鍵路徑
        const critical = durationOf.get(key)! > 0 && float.get(key) === 0
        return [role, { start, end, critical } satisfies Span]
      }),
    ) as Record<Role, Span>
    return { id: m.id, spans, critical: ROLES.some(role => spans[role].critical) }
  })

  const totalDays = makespan(scheduled)
  return { ok: true, schedule: { totalDays, modules: scheduleModules } }
}

/** 總人天，以及「工時 ÷ 人力上限」最大的角色（同分取 ROLES 順序在前者） */
export function summarizeWorkload(
  modules: WorkModule[],
  capacity: Capacity,
): { manDays: number; bottleneck: Role | null } {
  const totals = Object.fromEntries(
    ROLES.map(role => [role, modules.reduce((sum, m) => sum + toDays(m[role]), 0)]),
  ) as Record<Role, number>
  const manDays = ROLES.reduce((sum, role) => sum + totals[role], 0)
  if (manDays === 0) return { manDays, bottleneck: null }

  let bottleneck: Role = ROLES[0]
  for (const role of ROLES) {
    if (totals[role] / toCapacity(capacity[role]) > totals[bottleneck] / toCapacity(capacity[bottleneck]))
      bottleneck = role
  }
  return { manDays, bottleneck }
}
