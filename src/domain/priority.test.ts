import { describe, expect, it } from 'vitest'
import { placeModule, type PriorityOrder } from './priority'
import type { WorkModule } from './types'

const mod = (id: string): WorkModule => ({ id, name: id, design: 1, be: 1, fe: 1, qa: 1, blockers: [] })

/** A、B 是優先項目，C、D 是其他項目 */
const ORDER: PriorityOrder = { modules: ['A', 'B', 'C', 'D'].map(mod), priorityCount: 2 }

function place(id: string, prioritized: boolean, position: number) {
  const { modules, priorityCount } = placeModule(ORDER, id, prioritized, position)
  return { ids: modules.map(m => m.id), priorityCount }
}

describe('placeModule：把模組移到優先區或其他區的指定位置', () => {
  it('其他項目設為優先：插到優先區的指定位置，優先數加一', () => {
    expect(place('D', true, 1)).toEqual({ ids: ['A', 'D', 'B', 'C'], priorityCount: 3 })
  })

  it('優先項目取消優先：移到其他區的指定位置，優先數減一', () => {
    expect(place('A', false, 0)).toEqual({ ids: ['B', 'A', 'C', 'D'], priorityCount: 1 })
    expect(place('A', false, 1)).toEqual({ ids: ['B', 'C', 'A', 'D'], priorityCount: 1 })
  })

  it('在同一區裡移動：只換位置，優先數不變', () => {
    expect(place('B', true, 0)).toEqual({ ids: ['B', 'A', 'C', 'D'], priorityCount: 2 })
    expect(place('C', false, 1)).toEqual({ ids: ['A', 'B', 'D', 'C'], priorityCount: 2 })
  })

  it('位置超出範圍時放在該區的最前面或最後面，不會跑到另一區', () => {
    expect(place('A', true, Infinity)).toEqual({ ids: ['B', 'A', 'C', 'D'], priorityCount: 2 })
    expect(place('D', true, -1)).toEqual({ ids: ['D', 'A', 'B', 'C'], priorityCount: 3 })
    expect(place('A', false, 99)).toEqual({ ids: ['B', 'C', 'D', 'A'], priorityCount: 1 })
  })

  it('找不到 id 時原樣回傳', () => {
    expect(place('X', true, 0)).toEqual({ ids: ['A', 'B', 'C', 'D'], priorityCount: 2 })
  })
})
