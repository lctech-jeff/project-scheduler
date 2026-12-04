import { describe, expect, it } from 'vitest'
import { dropLine, dropPlacement, type DragGeometry } from './useDragReorder'

/**
 * 四個依序疊起來的清單項目：每個高 100、間隔 10。
 * 優先項目與其他項目之間有分隔線，多佔 11；清單上下各留 6 的內距。
 */
function geometry(priorityCount: number, dragged: number): DragGeometry {
  const items = Array.from({ length: 4 }, (_, index) => {
    const top = index * 110 + (priorityCount > 0 && index >= priorityCount ? 11 : 0)
    return { top, bottom: top + 100 }
  })
  return { list: { top: -6, bottom: items[3]!.bottom + 6 }, items, priorityCount, dragged }
}

describe('dropPlacement：放開的位置換算成優先順序', () => {
  it('在優先項目之間：依指標在其他優先項目中線的上下決定名次，拖曳中的項目本身不算', () => {
    expect(dropPlacement(200, geometry(3, 0))).toEqual({ prioritized: true, position: 1 })
    expect(dropPlacement(30, geometry(3, 2))).toEqual({ prioritized: true, position: 0 })
  })

  it('在原本的位置放開，順序不變', () => {
    expect(dropPlacement(115, geometry(3, 1))).toBeNull()
  })

  it('其他項目之間沒有順序：在分隔線以下怎麼移動都不變', () => {
    expect(dropPlacement(240, geometry(2, 3))).toBeNull()
  })

  it('其他項目拖過分隔線，照放開的位置排進優先項目', () => {
    expect(dropPlacement(215, geometry(2, 3))).toEqual({ prioritized: true, position: 2 })
    expect(dropPlacement(100, geometry(2, 3))).toEqual({ prioritized: true, position: 1 })
  })

  it('優先項目拖過分隔線就取消優先，排到其他項目的第一個，跟按「取消優先」一樣', () => {
    expect(dropPlacement(400, geometry(2, 0))).toEqual({ prioritized: false, position: 0 })
  })

  it('沒有優先項目時以清單上緣為界：拖到清單上方才設為優先第 1，拖到第一個項目上也不變', () => {
    expect(dropPlacement(-7, geometry(0, 2))).toEqual({ prioritized: true, position: 0 })
    expect(dropPlacement(10, geometry(0, 2))).toBeNull()
  })

  it('全部都是優先項目時以清單下緣為界：拖到清單下方才取消優先', () => {
    expect(dropPlacement(437, geometry(4, 1))).toEqual({ prioritized: false, position: 0 })
    expect(dropPlacement(420, geometry(4, 1))).toEqual({ prioritized: true, position: 3 })
  })
})

describe('dropLine：插入線畫在放開後的位置', () => {
  it('畫在同一區下一個項目的上方：取消優先時畫在分隔線下方', () => {
    expect(dropLine({ prioritized: true, position: 1 }, geometry(3, 0), 10)).toBe(215)
    expect(dropLine({ prioritized: false, position: 0 }, geometry(2, 0), 10)).toBe(226)
  })

  it('排在優先項目最後時，畫在最後一個優先項目下方、分隔線上方', () => {
    expect(dropLine({ prioritized: true, position: 2 }, geometry(2, 3), 10)).toBe(215)
  })

  it('要排進的那一區沒有其他項目時不畫線，改由清單外的提示區標示', () => {
    expect(dropLine({ prioritized: true, position: 0 }, geometry(0, 2), 10)).toBeNull()
    expect(dropLine({ prioritized: false, position: 0 }, geometry(4, 1), 10)).toBeNull()
  })
})
