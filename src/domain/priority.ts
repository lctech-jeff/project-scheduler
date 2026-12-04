import type { WorkModule } from './types'

/** 模組清單與優先區：清單前 priorityCount 個模組是優先項目，依清單順序先排 */
export interface PriorityOrder {
  modules: WorkModule[]
  priorityCount: number
}

/**
 * 把模組移到優先區（prioritized）或其他區的第 position 個（從 0 起算），超出範圍就放在該區最後。
 * 找不到 id 時原樣回傳。
 */
export function placeModule(
  { modules, priorityCount }: PriorityOrder,
  id: string,
  prioritized: boolean,
  position: number,
): PriorityOrder {
  const index = modules.findIndex(m => m.id === id)
  if (index === -1) return { modules, priorityCount }

  const rest = modules.toSpliced(index, 1)
  const count = index < priorityCount ? priorityCount - 1 : priorityCount
  const [start, end] = prioritized ? [0, count] : [count, rest.length]
  const at = start + Math.min(Math.max(0, position), end - start)
  return { modules: rest.toSpliced(at, 0, modules[index]!), priorityCount: prioritized ? count + 1 : count }
}
