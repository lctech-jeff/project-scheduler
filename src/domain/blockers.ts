import { existingBlockers } from './schedule'
import type { WorkModule } from './types'

/** 從選取的項目看，另一個項目跟它的阻擋關係 */
export type BlockerRelation = 'blocker' | 'dependent' | 'indirect-blocker' | 'indirect-dependent'

export const RELATION_LABELS: Record<BlockerRelation, string> = {
  blocker: '前置',
  dependent: '下游',
  'indirect-blocker': '間接前置',
  'indirect-dependent': '間接下游',
}

/** 關係圖的一格：一個項目，或留給跨欄箭頭穿過的空位 */
export type GraphSlot = { kind: 'module'; id: string } | { kind: 'waypoint'; edge: string }

/** 關係圖上的位置：第幾欄（由左到右）的第幾格（由上到下），都從 0 起算 */
export interface GraphPoint {
  column: number
  index: number
}

export interface GraphEdge {
  /** `前置 id>下游 id` */
  key: string
  /** 前置項目 */
  from: string
  /** 在等它的下游項目 */
  to: string
  /** 箭頭依序經過的格子：前置項目、跨過的每一欄留給這條箭頭的空位、下游項目 */
  route: GraphPoint[]
}

export interface BlockerGraphLayout {
  columns: GraphSlot[][]
  edges: GraphEdge[]
  /** 沒有任何阻擋關係的項目，依清單順序 */
  isolated: string[]
}

/** 同一欄的順序左右來回排幾輪 */
const SWEEPS = 2

function adjacency(modules: WorkModule[]) {
  const ids = new Set(modules.map(m => m.id))
  const blockersOf = new Map(modules.map(m => [m.id, existingBlockers(m, ids)]))
  const dependentsOf = new Map<string, string[]>(modules.map(m => [m.id, []]))
  for (const [id, blockers] of blockersOf) for (const blocker of blockers) dependentsOf.get(blocker)!.push(id)
  return { blockersOf, dependentsOf }
}

/** 從 start 順著 next 走得到的項目，不含 start；有循環也會停 */
function reachable(start: string, next: Map<string, string[]>): string[] {
  const seen = new Set<string>()
  const stack = [...next.get(start)!]
  while (stack.length > 0) {
    const id = stack.pop()!
    if (id === start || seen.has(id)) continue
    seen.add(id)
    stack.push(...next.get(id)!)
  }
  return [...seen]
}

/**
 * 其他項目跟 id 的阻擋關係：id 直接要等的是前置、直接在等 id 的是下游，
 * 順著前置往上追到的是間接前置、順著下游往下追到的是間接下游，沒有關係的不列。
 * 符合好幾種時取最前面的那種（前置、下游、間接前置、間接下游）。沒有選取（null）或找不到 id 時都沒有關係。
 */
export function blockerRelations(modules: WorkModule[], id: string | null): Map<string, BlockerRelation> {
  const relations = new Map<string, BlockerRelation>()
  if (id === null) return relations
  const { blockersOf, dependentsOf } = adjacency(modules)
  if (!blockersOf.has(id)) return relations

  const mark = (others: string[], relation: BlockerRelation) => {
    for (const other of others) if (!relations.has(other)) relations.set(other, relation)
  }
  mark(blockersOf.get(id)!, 'blocker')
  mark(dependentsOf.get(id)!, 'dependent')
  mark(reachable(id, blockersOf), 'indirect-blocker')
  mark(reachable(id, dependentsOf), 'indirect-dependent')
  return relations
}

/** 有選取時，跟選取的項目沒有阻擋關係的其他項目，甘特圖與關係圖都把它變淡。relations 是同一個選取的 blockerRelations */
export function isUnrelated(id: string, selected: string | null, relations: Map<string, BlockerRelation>): boolean {
  return selected !== null && id !== selected && !relations.has(id)
}

const edgeKey = (from: string, to: string) => `${from}>${to}`

/**
 * 選取 id 時，它往上的前置鏈與往下的下游鏈上的箭頭（key 同 GraphEdge）。沒有選取或找不到 id 時沒有。
 * 看的是追得到的項目，不是關係標籤：循環上的項目同時是前置與下游，標籤只留一種，通往間接下游的箭頭照樣算。
 */
export function chainEdges(modules: WorkModule[], id: string | null): Set<string> {
  const keys = new Set<string>()
  if (id === null) return keys
  const { blockersOf, dependentsOf } = adjacency(modules)
  if (!blockersOf.has(id)) return keys
  for (const to of [id, ...reachable(id, blockersOf)]) {
    for (const from of blockersOf.get(to)!) keys.add(edgeKey(from, to))
  }
  for (const from of [id, ...reachable(id, dependentsOf)]) {
    for (const to of dependentsOf.get(from)!) keys.add(edgeKey(from, to))
  }
  return keys
}

/**
 * 關係圖的分欄：項目放在「它最長的前置鏈有幾段」那一欄，所以一定在它所有前置的右邊；
 * 跨過好幾欄的箭頭在中間每一欄都佔一格空位，不會從其他項目後面穿過。
 * 同一欄先照清單順序，再依相鄰欄連過來的平均位置（barycenter）來回排，減少箭頭交叉。
 * 阻擋形成循環時（只有存下的舊資料會），循環上的一條箭頭由右往左連，同樣在中間每一欄佔一格空位。
 */
export function layoutBlockerGraph(modules: WorkModule[]): BlockerGraphLayout {
  const { blockersOf, dependentsOf } = adjacency(modules)
  const linked = modules.filter(m => blockersOf.get(m.id)!.length > 0 || dependentsOf.get(m.id)!.length > 0)
  const isolated = modules.filter(m => !linked.includes(m)).map(m => m.id)

  const depth = new Map<string, number>()
  const visiting = new Set<string>()
  const depthOf = (id: string): number => {
    const known = depth.get(id)
    if (known !== undefined) return known
    visiting.add(id)
    let value = 0
    for (const blocker of blockersOf.get(id)!) {
      // 正在算的項目是循環的一部分：這條阻擋改成由右往左連
      if (!visiting.has(blocker)) value = Math.max(value, depthOf(blocker) + 1)
    }
    visiting.delete(id)
    depth.set(id, value)
    return value
  }

  const columns: GraphSlot[][] = []
  const columnOf = new Map<GraphSlot, number>()
  const place = (slot: GraphSlot, column: number) => {
    ;(columns[column] ??= []).push(slot)
    columnOf.set(slot, column)
    return slot
  }
  const moduleSlot = new Map(linked.map(m => [m.id, place({ kind: 'module', id: m.id }, depthOf(m.id))]))

  const routes = linked.flatMap(m =>
    blockersOf.get(m.id)!.map(from => {
      const key = edgeKey(from, m.id)
      const [start, end] = [depthOf(from), depthOf(m.id)]
      const step = Math.sign(end - start)
      const waypoints = Array.from({ length: Math.abs(end - start) - 1 }, (_, i) =>
        place({ kind: 'waypoint', edge: key }, start + step * (i + 1)),
      )
      return { key, from, to: m.id, slots: [moduleSlot.get(from)!, ...waypoints, moduleSlot.get(m.id)!] }
    }),
  )

  const neighbors = new Map<GraphSlot, GraphSlot[]>([...columnOf.keys()].map(slot => [slot, []]))
  for (const { slots } of routes) {
    slots.slice(1).forEach((slot, i) => {
      neighbors.get(slot)!.push(slots[i]!)
      neighbors.get(slots[i]!)!.push(slot)
    })
  }

  // 欄位上下置中排列，所以用離中線的距離比較不同長度的欄
  const offset = (slot: GraphSlot) => {
    const column = columns[columnOf.get(slot)!]!
    return column.indexOf(slot) - (column.length - 1) / 2
  }
  const sortColumn = (column: number, side: -1 | 1) => {
    const keyed = columns[column]!.map(slot => {
      const near = neighbors.get(slot)!.filter(n => columnOf.get(n) === column + side)
      const key = near.length > 0 ? near.reduce((sum, n) => sum + offset(n), 0) / near.length : offset(slot)
      return { slot, key }
    })
    columns[column] = keyed.toSorted((a, b) => a.key - b.key).map(({ slot }) => slot)
  }
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    for (let column = 1; column < columns.length; column++) sortColumn(column, -1)
    for (let column = columns.length - 2; column >= 0; column--) sortColumn(column, 1)
  }

  const pointOf = (slot: GraphSlot): GraphPoint => {
    const column = columnOf.get(slot)!
    return { column, index: columns[column]!.indexOf(slot) }
  }
  return {
    columns,
    edges: routes.map(({ key, from, to, slots }) => ({ key, from, to, route: slots.map(pointOf) })),
    isolated,
  }
}
