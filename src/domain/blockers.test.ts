import { describe, expect, it } from 'vitest'
import { blockerRelations, chainEdges, isUnrelated, layoutBlockerGraph, type BlockerGraphLayout } from './blockers'
import type { WorkModule } from './types'

const mod = (id: string, blockers: string[] = []): WorkModule => ({
  id,
  name: id,
  design: 1,
  be: 1,
  fe: 1,
  qa: 1,
  blockers,
})

/** 相鄰兩欄之間交叉的箭頭有幾對 */
function crossings(layout: BlockerGraphLayout): number {
  const segments = layout.edges.flatMap(edge => edge.route.slice(1).map((to, i) => ({ from: edge.route[i]!, to })))
  let count = 0
  segments.forEach((a, i) => {
    for (const b of segments.slice(i + 1)) {
      if (a.from.column !== b.from.column || a.to.column !== b.to.column) continue
      if ((a.from.index - b.from.index) * (a.to.index - b.to.index) < 0) count++
    }
  })
  return count
}

const moduleIds = (layout: BlockerGraphLayout) =>
  layout.columns.map(column => column.flatMap(slot => (slot.kind === 'module' ? [slot.id] : [])))

describe('blockerRelations', () => {
  // A ← B ← C：B 等 A、C 等 B；D 跟誰都沒有關係
  const chain = [mod('A'), mod('B', ['A']), mod('C', ['B']), mod('D')]

  it('直接要等的是前置、直接在等它的是下游，再往上、往下追到的是間接；沒有關係的不列', () => {
    expect(blockerRelations(chain, 'B')).toEqual(
      new Map([
        ['A', 'blocker'],
        ['C', 'dependent'],
      ]),
    )
    expect(blockerRelations(chain, 'C')).toEqual(
      new Map([
        ['B', 'blocker'],
        ['A', 'indirect-blocker'],
      ]),
    )
    expect(blockerRelations(chain, 'A')).toEqual(
      new Map([
        ['B', 'dependent'],
        ['C', 'indirect-dependent'],
      ]),
    )
  })

  it('同時是直接與間接前置時，算直接前置', () => {
    const diamond = [mod('A'), mod('B', ['A']), mod('C', ['A', 'B'])]

    expect(blockerRelations(diamond, 'C').get('A')).toBe('blocker')
  })
})

describe('isUnrelated', () => {
  it('有選取時，跟它沒有阻擋關係的其他項目才算無關；選取的項目本身、沒有選取時都不算', () => {
    const modules = [mod('A'), mod('B', ['A']), mod('C')]
    const unrelatedTo = (selected: string | null) =>
      ['A', 'B', 'C'].filter(id => isUnrelated(id, selected, blockerRelations(modules, selected)))

    expect(unrelatedTo('A')).toEqual(['C'])
    expect(unrelatedTo(null)).toEqual([])
  })
})

describe('chainEdges', () => {
  it('選取項目時，算它往上的前置鏈與往下的下游鏈上的箭頭；前置的其他下游不算', () => {
    // A ← B ← C，A ← D ← E：選 B 時，A → D → E 是 A 的另一條下游，不在 B 的鏈上
    const modules = [mod('A'), mod('B', ['A']), mod('C', ['B']), mod('D', ['A']), mod('E', ['D'])]

    expect(chainEdges(modules, 'B')).toEqual(new Set(['A>B', 'B>C']))
    expect(chainEdges(modules, 'A')).toEqual(new Set(['A>B', 'B>C', 'A>D', 'D>E']))
    expect(chainEdges(modules, null)).toEqual(new Set())
  })
})

describe('layoutBlockerGraph', () => {
  it('依最長的前置鏈分欄，每個項目都在它的前置右邊；沒有任何阻擋關係的項目另外列出', () => {
    // D 直接等 A，也經由 B、C 間接等 A：最長的鏈是 A → B → C → D
    const layout = layoutBlockerGraph([mod('A'), mod('B', ['A']), mod('C', ['B']), mod('D', ['A', 'C']), mod('E')])

    expect(moduleIds(layout)).toEqual([['A'], ['B'], ['C'], ['D']])
    expect(layout.isolated).toEqual(['E'])
  })

  it('跨欄的箭頭在中間每一欄都有自己的位置，不會從其他項目後面穿過', () => {
    // C 等 B、B 等 A，C 也直接等 A：A → C 跨過 B 那一欄
    const layout = layoutBlockerGraph([mod('A'), mod('B', ['A']), mod('C', ['B', 'A'])])
    const route = layout.edges.find(edge => edge.from === 'A' && edge.to === 'C')!.route

    expect(route.map(point => point.column)).toEqual([0, 1, 2])
    expect(layout.columns[1]![route[1]!.index]).toEqual({ kind: 'waypoint', edge: 'A>C' })
  })

  it('同一欄的順序照相鄰欄排，箭頭不交叉', () => {
    // 照清單順序，第二欄會是 Y1、Y2，X2 → Y1 與 X1 → Y2 兩條箭頭交叉
    const layout = layoutBlockerGraph([mod('X1'), mod('X2'), mod('Y1', ['X2']), mod('Y2', ['X1'])])

    expect(crossings(layout)).toBe(0)
  })
})

describe('阻擋形成循環時（存下的舊資料可能會）', () => {
  it('關係與分欄都算得出來，不會卡住；每個項目只出現一次', () => {
    const cyclic = [mod('A', ['B']), mod('B', ['A']), mod('C', ['A'])]
    const layout = layoutBlockerGraph(cyclic)

    expect([...moduleIds(layout).flat(), ...layout.isolated].toSorted()).toEqual(['A', 'B', 'C'])
    expect(blockerRelations(cyclic, 'C').get('A')).toBe('blocker')
  })

  it('選取循環上的項目時，通往間接下游的箭頭也在鏈上', () => {
    // S 等 X、X 等 S、Y 等 X：X 同時是 S 的前置與下游，Y 經由 X 在等 S
    const cyclic = [mod('S', ['X']), mod('X', ['S']), mod('Y', ['X'])]

    expect(chainEdges(cyclic, 'S')).toEqual(new Set(['X>S', 'S>X', 'X>Y']))
  })

  it('循環上由右往左連的箭頭，同樣在中間每一欄都有自己的位置', () => {
    // A 等 C、C 等 B、B 等 A：B、C、A 依序排成三欄，B 等 A 那條從最右欄連回最左欄
    const layout = layoutBlockerGraph([mod('A', ['C']), mod('B', ['A']), mod('C', ['B'])])
    const route = layout.edges.find(edge => edge.from === 'A' && edge.to === 'B')!.route

    expect(route.map(point => point.column)).toEqual([2, 1, 0])
    expect(layout.columns[1]![route[1]!.index]).toEqual({ kind: 'waypoint', edge: 'A>B' })
  })
})
