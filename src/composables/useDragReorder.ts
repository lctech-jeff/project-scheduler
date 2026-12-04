import { onBeforeUnmount, shallowRef, type Ref } from 'vue'

/** 上下緣的 y（視窗座標） */
export interface Box {
  top: number
  bottom: number
}

/** 排進優先區或其他區的第 position 個（從 0 起算），跟 placeModule 的參數一樣 */
export interface Placement {
  prioritized: boolean
  position: number
}

/** 拖曳當下的版面：清單看得到的範圍、依清單順序的每個項目、優先項目數，以及拖曳中的是第幾個 */
export interface DragGeometry {
  list: Box
  items: Box[]
  priorityCount: number
  dragged: number
}

const middle = (box: Box) => (box.top + box.bottom) / 2

/**
 * 清單裡缺了哪一區：沒有優先項目時，優先區在清單上方；全部都是優先項目時，其他項目區在清單下方。
 * 兩區都有項目時回傳 null，以兩區之間的分隔線為界。
 */
export function outsideZone({ items, priorityCount }: DragGeometry): 'above' | 'below' | null {
  if (priorityCount === 0) return 'above'
  if (priorityCount === items.length) return 'below'
  return null
}

/**
 * 指標在 y 放開時，拖曳中的項目要排到哪裡；跟原本一樣時回傳 null。
 *
 * 優先項目與其他項目以分隔線為界；缺了其中一區時，以清單上緣或下緣為界（見 outsideZone）。
 * 分界以上照指標在其他優先項目中線的上下決定名次。分界以下的其他項目之間沒有順序：
 * 原本是優先的排到其他項目的第一個（跟按「取消優先」一樣），原本就不是的放回原位。
 * 這樣拖曳做得到的事，按鈕都做得到，用鍵盤的人不會少一種操作。
 */
export function dropPlacement(y: number, geometry: DragGeometry): Placement | null {
  const { list, items, priorityCount, dragged } = geometry
  const from: Placement =
    dragged < priorityCount
      ? { prioritized: true, position: dragged }
      : { prioritized: false, position: dragged - priorityCount }
  const zone = outsideZone(geometry)
  const boundary =
    zone === 'above'
      ? list.top
      : zone === 'below'
        ? list.bottom
        : (items[priorityCount - 1]!.bottom + items[priorityCount]!.top) / 2
  const to: Placement =
    y < boundary
      ? {
          prioritized: true,
          position: items.filter((box, index) => index < priorityCount && index !== dragged && middle(box) < y).length,
        }
      : { prioritized: false, position: from.prioritized ? 0 : from.position }
  return to.prioritized === from.prioritized && to.position === from.position ? null : to
}

/**
 * 插入線的 y：畫在放開後同一區下一個項目的上方，排在該區最後時畫在前一個項目的下方；gap 是項目間距。
 * 要排進的那一區沒有其他項目時回傳 null，由清單外的提示區標示。
 */
export function dropLine(
  { prioritized, position }: Placement,
  { items, priorityCount, dragged }: DragGeometry,
  gap: number,
): number | null {
  const others = items.filter((_, index) => index !== dragged)
  const count = dragged < priorityCount ? priorityCount - 1 : priorityCount
  const group = prioritized ? others.slice(0, count) : others.slice(count)
  const next = group[position]
  if (next) return next.top - gap / 2
  const previous = group[position - 1]
  return previous ? previous.bottom + gap / 2 : null
}

/** 指標移動超過這個距離（px）才開始拖曳：只點一下把手不會有任何變化 */
const DRAG_THRESHOLD = 4
/** 指標離清單或視窗上下緣這麼近（px）時自動捲動，越靠近越快 */
const SCROLL_EDGE = 40
const MAX_SCROLL_STEP = 16
/** 清單項目的間距（px），跟 ModuleList 清單的 space-y-2.5 一致 */
const ITEM_GAP = 10

/** 拖曳中要畫在畫面上的東西 */
export interface DragPreview {
  id: string
  /** 放開後的位置；null 代表放回原位 */
  placement: Placement | null
  /** 插入線在清單內容裡的 y */
  lineTop: number | null
  /** 清單外要顯示的放置區，見 outsideZone */
  zone: ReturnType<typeof outsideZone>
  /** 指標位置，提示文字跟著它 */
  x: number
  y: number
}

function edgeStep(y: number, top: number, bottom: number): number {
  const step = (distance: number) => Math.min(MAX_SCROLL_STEP, Math.ceil((distance / SCROLL_EDGE) * MAX_SCROLL_STEP))
  if (y < top + SCROLL_EDGE) return -step(top + SCROLL_EDGE - y)
  if (y > bottom - SCROLL_EDGE) return step(y - (bottom - SCROLL_EDGE))
  return 0
}

function boxOf(element: Element): Box {
  const rect = element.getBoundingClientRect()
  return { top: rect.top, bottom: rect.bottom }
}

/**
 * 用把手拖曳清單項目（帶 data-module-id 的元素）調整優先順序。
 * 把手的 pointerdown 交給 start，之後的指標事件由把手捕捉；放開時呼叫 place，
 * 按 Esc、指標被系統取消或元件卸載時放棄這次拖曳。版面每次都重新量，捲動後也對得上。
 */
export function useDragReorder(options: {
  list: Ref<HTMLElement | undefined>
  priorityCount: () => number
  place: (id: string, placement: Placement) => void
}) {
  const preview = shallowRef<DragPreview | null>(null)
  let session: {
    id: string
    pointerId: number
    handle: HTMLElement
    startY: number
    x: number
    y: number
    active: boolean
  } | null = null
  let frame = 0

  function geometry(id: string): DragGeometry | null {
    const list = options.list.value
    if (!list) return null
    const elements = [...list.querySelectorAll<HTMLElement>('[data-module-id]')]
    const dragged = elements.findIndex(element => element.dataset.moduleId === id)
    if (dragged === -1) return null
    return { list: boxOf(list), items: elements.map(boxOf), priorityCount: options.priorityCount(), dragged }
  }

  function refresh() {
    const list = options.list.value
    const current = session && geometry(session.id)
    if (!session || !list || !current) return teardown()
    const placement = dropPlacement(session.y, current)
    const line = placement && dropLine(placement, current, ITEM_GAP)
    preview.value = {
      id: session.id,
      placement,
      lineTop: line === null ? null : line - current.list.top + list.scrollTop,
      zone: outsideZone(current),
      x: session.x,
      y: session.y,
    }
  }

  /** 指標靠近清單看得到的上下緣時捲動清單，清單捲到底了再捲動整頁；有捲動就回傳 true */
  function autoScroll(): boolean {
    const list = options.list.value
    if (!session || !list) return false
    const rect = list.getBoundingClientRect()
    const listStep = edgeStep(session.y, Math.max(rect.top, 0), Math.min(rect.bottom, window.innerHeight))
    if (listStep === 0) return false
    const listBefore = list.scrollTop
    list.scrollTop += listStep
    if (list.scrollTop !== listBefore) return true
    const pageBefore = window.scrollY
    window.scrollBy(0, edgeStep(session.y, 0, window.innerHeight))
    return window.scrollY !== pageBefore
  }

  function tick() {
    frame = requestAnimationFrame(tick)
    if (autoScroll()) refresh()
  }

  function onMove(event: PointerEvent) {
    if (!session || event.pointerId !== session.pointerId) return
    session.x = event.clientX
    session.y = event.clientY
    if (!session.active) {
      if (Math.abs(event.clientY - session.startY) < DRAG_THRESHOLD) return
      session.active = true
      window.addEventListener('keydown', onKeydown)
      frame = requestAnimationFrame(tick)
    }
    refresh()
  }

  function onUp(event: PointerEvent) {
    if (!session || event.pointerId !== session.pointerId) return
    const { id, active } = session
    const current = active ? geometry(id) : null
    const placement = current && dropPlacement(event.clientY, current)
    teardown()
    if (placement) options.place(id, placement)
  }

  function onPointerCancel(event: PointerEvent) {
    if (event.pointerId === session?.pointerId) teardown()
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return
    event.preventDefault()
    teardown()
  }

  function teardown() {
    if (session) {
      const { handle, pointerId } = session
      handle.removeEventListener('pointermove', onMove)
      handle.removeEventListener('pointerup', onUp)
      handle.removeEventListener('pointercancel', onPointerCancel)
      handle.removeEventListener('lostpointercapture', onPointerCancel)
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId)
    }
    session = null
    window.removeEventListener('keydown', onKeydown)
    cancelAnimationFrame(frame)
    preview.value = null
  }

  function start(event: PointerEvent, id: string) {
    if (session || event.button !== 0) return
    // 不讓按下把手時選到文字或移動焦點
    event.preventDefault()
    const handle = event.currentTarget as HTMLElement
    handle.setPointerCapture(event.pointerId)
    handle.addEventListener('pointermove', onMove)
    handle.addEventListener('pointerup', onUp)
    handle.addEventListener('pointercancel', onPointerCancel)
    handle.addEventListener('lostpointercapture', onPointerCancel)
    session = {
      id,
      pointerId: event.pointerId,
      handle,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      active: false,
    }
  }

  onBeforeUnmount(teardown)

  return { preview, start }
}
