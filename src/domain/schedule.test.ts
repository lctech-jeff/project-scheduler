import { describe, expect, it } from 'vitest'
import { computeSchedule, findBlockerCycle, summarizeWorkload, wouldCreateCycle } from './schedule'
import { ROLES, type Capacity, type DependencyMode, type Role, type Schedule, type WorkModule } from './types'

type Days = [design: number, be: number, fe: number, qa: number]

function mod(id: string, [design, be, fe, qa]: Days, blockers: string[] = []): WorkModule {
  return { id, name: id, design, be, fe, qa, blockers }
}

const ONE: Capacity = { design: 1, be: 1, fe: 1, qa: 1 }
const AMPLE: Capacity = { design: 9, be: 9, fe: 9, qa: 9 }

function run(
  modules: WorkModule[],
  capacity: Capacity = AMPLE,
  mode: DependencyMode = 'fast_track',
  priorityCount = 0,
): Schedule {
  const outcome = computeSchedule(modules, { capacity, mode, priorityCount })
  if (!outcome.ok) throw new Error(`unexpected cycle: ${outcome.cycle.join(' → ')}`)
  return outcome.schedule
}

function span(schedule: Schedule, id: string, role: Role): [number, number] {
  const found = schedule.modules.find(m => m.id === id)
  if (!found) throw new Error(`no module ${id}`)
  return [found.spans[role].start, found.spans[role].end]
}

/** 模組最後一個階段在第幾個工作天結束 */
function finish(schedule: Schedule, id: string): number {
  return Math.max(...ROLES.map(role => span(schedule, id, role)[1]))
}

/**
 * 固定種子的隨機專案：3–8 個模組，每個階段 1/4 機率略過、其他 1–8 天，
 * 每個模組 1/4 機率被先產生的模組擋住，產生後打亂清單順序；各角色 1–2 人，1/5 是嚴格瀑布流。
 */
function randomProjects(seed: number, count: number) {
  let state = seed
  // mulberry32
  const random = () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1))
  const days = () => (random() < 0.25 ? 0 : int(1, 8))

  return Array.from({ length: count }, () => {
    const size = int(3, 8)
    const modules = Array.from({ length: size }, (_, i) =>
      mod(
        `m${i}`,
        [days(), days(), days(), days()],
        Array.from({ length: i }, (_blocker, j) => `m${j}`).filter(() => random() < 0.25),
      ),
    )
    const shuffled = modules
      .map(m => ({ m, key: random() }))
      .toSorted((a, b) => a.key - b.key)
      .map(({ m }) => m)
    const capacity: Capacity = { design: int(1, 2), be: int(1, 2), fe: int(1, 2), qa: int(1, 2) }
    const mode: DependencyMode = random() < 0.8 ? 'fast_track' : 'strict'
    return { modules: shuffled, capacity, mode }
  })
}

describe('computeSchedule：單一模組的階段順序', () => {
  it('設計完成後後端與前端並行，兩者都完成才進 QA', () => {
    const s = run([mod('A', [2, 3, 5, 1])])

    expect(span(s, 'A', 'design')).toEqual([0, 2])
    expect(span(s, 'A', 'be')).toEqual([2, 5])
    expect(span(s, 'A', 'fe')).toEqual([2, 7])
    expect(span(s, 'A', 'qa')).toEqual([7, 8])
    expect(s.totalDays).toBe(8)
  })

  it('前端最早只能在後端開工當天開始（SS 相依）', () => {
    // 後端排隊等到第 4 天才開工，前端雖然有人力也要跟著等
    const s = run([mod('X', [0, 4, 0, 0]), mod('A', [0, 2, 2, 0])], { ...AMPLE, be: 1 })

    expect(span(s, 'A', 'be')[0]).toBe(4)
    expect(span(s, 'A', 'fe')[0]).toBe(4)
  })

  it('0 天的階段不占用該角色人力', () => {
    // X 的後端是 0 天，不應擋住 Y 的後端
    const s = run([mod('X', [0, 0, 3, 0]), mod('Y', [0, 2, 0, 0])], ONE)

    expect(span(s, 'X', 'fe')).toEqual([0, 3])
    expect(span(s, 'Y', 'be')).toEqual([0, 2])
  })

  it('沒有模組時總工期為 0', () => {
    expect(run([]).totalDays).toBe(0)
  })
})

describe('computeSchedule：角色人力上限', () => {
  it('同角色超過上限時排隊，上限足夠時同時進行', () => {
    const modules = [mod('A', [0, 3, 0, 0]), mod('B', [0, 3, 0, 0])]

    const queued = run(modules, ONE)
    expect([span(queued, 'A', 'be'), span(queued, 'B', 'be')]).toEqual([
      [0, 3],
      [3, 6],
    ])

    const parallel = run(modules, { ...ONE, be: 2 })
    expect([span(parallel, 'A', 'be'), span(parallel, 'B', 'be')]).toEqual([
      [0, 3],
      [0, 3],
    ])
  })

  it('只排進連續工期都有空的時段，不塞進太短的空檔', () => {
    // 後端先被 A 占 [0,2)、C 占 [3,6)，第 2 天只有 1 天空檔，B 的 2 天後端要排到第 6 天
    const s = run([mod('A', [0, 2, 0, 0]), mod('B', [0, 2, 0, 0]), mod('C', [3, 3, 0, 0])], ONE)

    expect(span(s, 'A', 'be')).toEqual([0, 2])
    expect(span(s, 'C', 'be')).toEqual([3, 6])
    expect(span(s, 'B', 'be')).toEqual([6, 8])
  })
})

describe('computeSchedule：搶人力的優先順序', () => {
  it('浮時較小（較接近關鍵路徑）的先排，即使在清單後面', () => {
    // B 後面還有 5 天 QA，是關鍵路徑；A 有浮時
    const s = run([mod('A', [0, 3, 0, 0]), mod('B', [0, 3, 0, 5])], ONE)

    expect(span(s, 'B', 'be')).toEqual([0, 3])
    expect(span(s, 'A', 'be')).toEqual([3, 6])
  })

  it('浮時相同時工期短的先排', () => {
    // 兩條路徑都是 5 天，浮時同為 0；B 的後端比較短
    const s = run([mod('A', [0, 4, 0, 1]), mod('B', [0, 2, 0, 3])], { ...ONE, qa: 2 })

    expect(span(s, 'B', 'be')).toEqual([0, 2])
    expect(span(s, 'A', 'be')).toEqual([2, 6])
  })

  it('浮時與工期都相同時依清單順序', () => {
    const s = run([mod('A', [0, 2, 0, 0]), mod('B', [0, 2, 0, 0])], ONE)

    expect(span(s, 'A', 'be')).toEqual([0, 2])
    expect(span(s, 'B', 'be')).toEqual([2, 4])
  })

  it('前置模組略過的階段（0 天）不會讓關鍵工作排在有浮時的工作後面', () => {
    // A 沒有前端，但 B 的前端仍要等 A 的 0 天前端節點；那個節點浮時很大，
    // 若照浮時排序晚排，C 有浮時的前端會先搶走前端人力，把 B 的關鍵前端擠到後面
    const s = run([mod('A', [0, 6, 0, 2]), mod('B', [5, 4, 8, 3], ['A']), mod('C', [3, 3, 9, 2])], ONE)

    expect(span(s, 'B', 'fe')).toEqual([6, 14])
    expect(span(s, 'C', 'fe')).toEqual([14, 23])
    expect(s.totalDays).toBe(25)
  })

  it('0 天節點先排反而拉長總工期時，維持規格的排序', () => {
    // 這組資料若 0 天節點先排會是 24 天，照 最小浮時 → 最短工期 → 清單順序 排是 19 天
    const s = run([mod('A', [3, 4, 0, 0]), mod('B', [0, 5, 5, 6]), mod('C', [0, 4, 6, 1], ['A'])], ONE)

    expect(s.totalDays).toBe(19)
  })
})

describe('computeSchedule：指定優先', () => {
  it('優先項目在人力不足時先拿到人力，即使浮時比較大', () => {
    // 跟「浮時較小的先排」同一組資料：A 有浮時，設成優先後換 A 先排
    const s = run([mod('A', [0, 3, 0, 0]), mod('B', [0, 3, 0, 5])], ONE, 'fast_track', 1)

    expect(span(s, 'A', 'be')).toEqual([0, 3])
    expect(span(s, 'B', 'be')).toEqual([3, 6])
  })

  it('優先項目之間照清單順序，不看浮時', () => {
    // 兩個都設成優先：排在前面的 A 先拿到後端人力，即使 B 是關鍵路徑
    const s = run([mod('A', [0, 3, 0, 0]), mod('B', [0, 3, 0, 5])], ONE, 'fast_track', 2)

    expect(span(s, 'A', 'be')).toEqual([0, 3])
  })

  it('擋住優先項目的前置項目跟著提前，優先項目不會卡在等它', () => {
    // X 優先、要等 A 的後端。A 沒設優先，若不跟著提前，浮時較小的 C 會先搶走唯一的後端人力
    const s = run(
      [mod('X', [0, 2, 0, 0], ['A']), mod('A', [0, 3, 0, 0]), mod('C', [0, 3, 0, 10])],
      { ...AMPLE, be: 1 },
      'fast_track',
      1,
    )

    expect(span(s, 'A', 'be')).toEqual([0, 3])
    expect(span(s, 'X', 'be')).toEqual([3, 5])
  })

  it('同時擋住好幾個優先項目的前置項目，照其中最前面的名次排', () => {
    // A 擋住優先第 1 的 X 與優先第 3 的 Y：A 要照第 1 名排，不能被 Y 的名次蓋掉而排到優先第 2 的 Z 後面
    const s = run(
      [mod('X', [0, 1, 0, 0], ['A']), mod('Z', [0, 3, 0, 0]), mod('Y', [0, 1, 0, 0], ['A']), mod('A', [0, 3, 0, 0])],
      { ...AMPLE, be: 1 },
      'fast_track',
      3,
    )

    expect(span(s, 'A', 'be')).toEqual([0, 3])
    expect(span(s, 'X', 'be')).toEqual([3, 4])
  })

  it('兩種排法取優先項目較早完工的那種，總工期其次', () => {
    // 照規格排序總工期 14 天，但優先的 D 第 14 天才完工；0 天節點先排的總工期 15 天，D 第 12 天就完工
    const s = run(
      [mod('D', [0, 0, 1, 1], ['B', 'C']), mod('A', [0, 2, 4, 3]), mod('C', [4, 0, 4, 1]), mod('B', [1, 5, 0, 4])],
      { design: 2, be: 2, fe: 2, qa: 1 },
      'fast_track',
      1,
    )

    expect(finish(s, 'D')).toBe(12)
    expect(s.totalDays).toBe(15)
  })

  it('排第一的優先項目，完工不會比沒指定優先時晚', () => {
    const later = randomProjects(20261204, 300).filter(({ modules, capacity, mode }) => {
      const top = modules[0]!.id
      return finish(run(modules, capacity, mode, 1), top) > finish(run(modules, capacity, mode), top)
    })

    expect(later).toEqual([])
  })
})

describe('computeSchedule：跨模組阻擋', () => {
  it('重疊式開發：下游各階段只等前置模組的同一階段', () => {
    const s = run([mod('A', [2, 4, 2, 1]), mod('B', [1, 2, 2, 1], ['A'])])

    expect(span(s, 'B', 'design')).toEqual([2, 3])
    expect(span(s, 'B', 'be')).toEqual([6, 8]) // 等 A 後端 [2,6)
    expect(span(s, 'B', 'fe')).toEqual([6, 8]) // 等 A 前端 [2,4)，再加上 SS 等自己的後端
    expect(span(s, 'B', 'qa')).toEqual([8, 9])
  })

  it('重疊式開發：前置模組沒有設計階段，後端一樣擋住下游後端', () => {
    const s = run([mod('A', [0, 5, 0, 0]), mod('B', [2, 3, 3, 1], ['A'])])

    expect(span(s, 'B', 'design')).toEqual([0, 2])
    expect(span(s, 'B', 'be')).toEqual([5, 8])
  })

  it('重疊式開發：前置模組只有前端時，下游後端改等它的前端', () => {
    const s = run([mod('A', [0, 0, 4, 0]), mod('B', [0, 2, 0, 0], ['A'])])

    expect(span(s, 'B', 'be')).toEqual([4, 6])
  })

  it('嚴格瀑布流：前置模組 QA 完成後下游才開始任何階段', () => {
    const s = run([mod('A', [2, 4, 2, 1]), mod('B', [1, 2, 2, 1], ['A'])], AMPLE, 'strict')

    expect(span(s, 'A', 'qa')).toEqual([6, 7])
    expect(span(s, 'B', 'design')).toEqual([7, 8])
  })

  it('指向不存在模組的阻擋會被忽略', () => {
    const s = run([mod('A', [1, 0, 0, 0], ['ghost'])])

    expect(span(s, 'A', 'design')).toEqual([0, 1])
  })

  it('阻擋形成循環時回報循環上的模組，不產出排程', () => {
    const outcome = computeSchedule(
      [mod('A', [1, 1, 1, 1], ['C']), mod('B', [1, 1, 1, 1], ['A']), mod('C', [1, 1, 1, 1], ['B'])],
      {
        capacity: AMPLE,
        mode: 'fast_track',
      },
    )

    expect(outcome).toEqual({ ok: false, cycle: ['A', 'C', 'B'] })
  })
})

describe('computeSchedule：關鍵路徑', () => {
  it('最長路徑上的階段標為關鍵，有浮時的模組不是', () => {
    const s = run([mod('A', [0, 2, 0, 0]), mod('B', [0, 5, 0, 1])])
    const a = s.modules.find(m => m.id === 'A')!
    const b = s.modules.find(m => m.id === 'B')!

    expect(b.critical).toBe(true)
    expect(b.spans.be.critical).toBe(true)
    expect(b.spans.qa.critical).toBe(true)
    expect(a.critical).toBe(false)
  })

  it('0 天（略過）的階段不會讓模組變成關鍵路徑', () => {
    // A 沒有設計階段，但它 0 天的設計節點接在 B 的關鍵設計前面
    const s = run([mod('A', [0, 1, 1, 1]), mod('B', [10, 1, 1, 1], ['A'])])
    const a = s.modules.find(m => m.id === 'A')!

    expect(s.modules.find(m => m.id === 'B')!.critical).toBe(true)
    expect(a.critical).toBe(false)
    expect(a.spans.design.critical).toBe(false)
  })
})

describe('findBlockerCycle / wouldCreateCycle', () => {
  it('沒有循環時回傳 null', () => {
    expect(findBlockerCycle([mod('A', [1, 0, 0, 0]), mod('B', [1, 0, 0, 0], ['A'])])).toBeNull()
  })

  it('模組阻擋自己也算循環', () => {
    expect(findBlockerCycle([mod('A', [1, 0, 0, 0], ['A'])])).toEqual(['A'])
  })

  it('新增阻擋前判斷會不會形成循環', () => {
    const modules = [mod('A', [1, 0, 0, 0]), mod('B', [1, 0, 0, 0], ['A']), mod('C', [1, 0, 0, 0], ['B'])]

    expect(wouldCreateCycle(modules, 'A', 'C')).toBe(true) // C 已間接依賴 A
    expect(wouldCreateCycle(modules, 'C', 'A')).toBe(false)
    expect(wouldCreateCycle(modules, 'A', 'A')).toBe(true)
  })
})

describe('summarizeWorkload', () => {
  it('總人天是四個角色工時的總和，瓶頸是「工時 ÷ 人力上限」最大的角色', () => {
    const modules = [mod('A', [2, 6, 4, 1]), mod('B', [2, 6, 4, 1])]

    expect(summarizeWorkload(modules, ONE)).toEqual({ manDays: 26, bottleneck: 'be' })
    // 後端加人後，負擔最重的變成前端
    expect(summarizeWorkload(modules, { ...ONE, be: 4 }).bottleneck).toBe('fe')
  })

  it('沒有任何工時時沒有瓶頸', () => {
    expect(summarizeWorkload([], ONE)).toEqual({ manDays: 0, bottleneck: null })
  })
})
