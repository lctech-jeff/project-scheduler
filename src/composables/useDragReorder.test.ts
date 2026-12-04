import { describe, expect, it } from 'vitest'
import { dragLayout, type DragGeometry } from './useDragReorder'

/** 依序疊起來的優先項目，間距 10；名稱換行、前置阻擋會讓項目高度不一 */
function geometry(heights: number[], dragged: number): DragGeometry {
  let top = 0
  const items = heights.map(height => {
    const box = { top, bottom: top + height }
    top = box.bottom + 10
    return box
  })
  return { items, dragged }
}

const FOUR = [100, 100, 100, 100]

describe('dragLayout：拖曳中的卡片位置換算成名次與每個項目的位移', () => {
  it('卡片中線還沒進入相鄰項目，就留在原本的名次：卡片跟著指標，其他項目不動', () => {
    expect(dragLayout(150, geometry(FOUR, 1))).toEqual({ position: 1, offsets: [0, 40, 0, 0], ranks: [0, 1, 2, 3] })
  })

  it('往下拖：卡片中線一進入下面的項目，那個項目就往上補位，距離是卡片高度加上間距', () => {
    // 卡片中線 290：已經進入第 3 個項目（260～360），還沒到它的中線
    expect(dragLayout(220, geometry([140, 100, 100, 100], 0))).toEqual({
      position: 2,
      offsets: [220, -150, -150, 0],
      ranks: [2, 0, 1, 3],
    })
  })

  it('往上拖：卡片中線一進入上面的項目，那個項目就往下讓位', () => {
    // 卡片中線 80：已經進入第 1 個項目（0～100），還沒到它的中線
    expect(dragLayout(50, geometry([100, 100, 60], 2))).toEqual({
      position: 0,
      offsets: [70, 70, -170],
      ranks: [1, 2, 0],
    })
  })

  it('拖到優先項目的範圍外：名次停在第一或最後，不會取消優先；卡片停在範圍的邊上', () => {
    const above = dragLayout(-500, geometry(FOUR, 2))
    expect([above.position, above.offsets[2]]).toEqual([0, -220])

    const below = dragLayout(5000, geometry(FOUR, 0))
    expect([below.position, below.offsets[0]]).toEqual([3, 330])
  })
})
