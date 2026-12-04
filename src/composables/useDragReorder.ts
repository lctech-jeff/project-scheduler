import { nextTick, onBeforeUnmount, shallowRef, type Ref } from 'vue'

/** 上下緣的 y，以清單內容的頂端為 0：清單捲動時不會變 */
export interface Box {
  top: number
  bottom: number
}

/** 拖曳開始時量的版面：依清單順序的每個優先項目，以及拖曳中的是第幾個 */
export interface DragGeometry {
  items: Box[]
  dragged: number
}

/** 拖曳中的樣子：放開後排第幾，以及每個優先項目的位移與名次（依原本的順序，名次從 0 起算） */
export interface DragLayout {
  position: number
  offsets: number[]
  ranks: number[]
}

/**
 * 拖曳中的卡片上緣想移到 top 時，放開後排第幾，以及每個優先項目要畫在哪裡。
 *
 * 卡片中線一進入相鄰的項目，那個項目就讓位或補位，不必等卡片整張蓋住它；
 * 超出範圍就排第一或最後，不會取消優先。卡片跟著指標，但不超出優先項目的範圍；
 * 其他項目讓位或補位的距離是卡片高度加上項目間距。
 */
export function dragLayout(top: number, { items, dragged }: DragGeometry): DragLayout {
  const box = items[dragged]!
  const height = box.bottom - box.top
  const center = top + height / 2
  // 排在卡片前面的：上面還沒被中線進入的項目，加上下面已經被中線進入的項目
  const position = items.filter((item, index) =>
    index < dragged ? item.bottom <= center : index > dragged && item.top < center,
  ).length
  const gap = items.length > 1 ? items[1]!.top - items[0]!.bottom : 0
  const ranks = items.map((_, index) => {
    if (index === dragged) return position
    const rest = index < dragged ? index : index - 1
    return rest < position ? rest : rest + 1
  })
  const clamped = Math.min(Math.max(top, items[0]!.top), items.at(-1)!.bottom - height)
  const offsets = ranks.map((rank, index) => (index === dragged ? clamped - box.top : (rank - index) * (height + gap)))
  return { position, offsets, ranks }
}

/** 指標移動超過這個距離（px）才開始拖曳：只點一下把手不會有任何變化 */
const DRAG_THRESHOLD = 4
/** 指標離清單或視窗上下緣這麼近（px）時自動捲動，越靠近越快 */
const SCROLL_EDGE = 40
const MAX_SCROLL_STEP = 16
/** 放開或放棄後滑到定位的時間（ms），跟 ModuleList 讓位的 duration-200 一致 */
const SETTLE_MS = 200

/** 拖曳中要畫在畫面上的東西：拖曳中的項目，以及 dragLayout 算出的位移與名次 */
export interface DragPreview extends DragLayout {
  id: string
}

function edgeStep(y: number, top: number, bottom: number): number {
  const step = (distance: number) => Math.min(MAX_SCROLL_STEP, Math.ceil((distance / SCROLL_EDGE) * MAX_SCROLL_STEP))
  if (y < top + SCROLL_EDGE) return -step(top + SCROLL_EDGE - y)
  if (y > bottom - SCROLL_EDGE) return step(y - (bottom - SCROLL_EDGE))
  return 0
}

/** 清單內容的頂端在視窗裡的 y */
function contentOrigin(list: HTMLElement): number {
  return list.getBoundingClientRect().top - list.scrollTop
}

const moduleElements = (list: HTMLElement) => [...list.querySelectorAll<HTMLElement>('[data-module-id]')]

/**
 * 用把手拖曳優先項目（清單最前面、帶 data-module-id 的元素）調整名次。
 * 把手的 pointerdown 交給 start，之後的指標事件由把手捕捉。拖曳中的卡片跟著指標，其他優先項目讓位；
 * 放開時呼叫 place，按 Esc 或指標被系統取消時放棄，兩種都讓卡片從畫面上的位置滑到定位。
 */
export function useDragReorder(options: {
  list: Ref<HTMLElement | undefined>
  priorityCount: () => number
  place: (id: string, position: number) => void
}) {
  const preview = shallowRef<DragPreview | null>(null)
  let session: {
    id: string
    pointerId: number
    handle: HTMLElement
    /** 拖曳開始時量的版面：拖曳中項目會位移，不能再量 */
    geometry: DragGeometry
    /** 指標按下的位置與卡片上緣的距離 */
    grab: number
    startY: number
    y: number
    active: boolean
  } | null = null
  let frame = 0
  /** 還在跑的滑到定位動畫 */
  let settling: Animation[] = []

  /** 優先項目的版面；拖曳的不是優先項目時回傳 null */
  function measure(list: HTMLElement, id: string): DragGeometry | null {
    const elements = moduleElements(list).slice(0, options.priorityCount())
    const dragged = elements.findIndex(element => element.dataset.moduleId === id)
    if (dragged === -1) return null
    const origin = contentOrigin(list)
    const items = elements.map(element => {
      const rect = element.getBoundingClientRect()
      return { top: rect.top - origin, bottom: rect.bottom - origin }
    })
    return { items, dragged }
  }

  function currentLayout(): DragLayout | null {
    const list = options.list.value
    if (!session || !list) return null
    return dragLayout(session.y - contentOrigin(list) - session.grab, session.geometry)
  }

  function refresh() {
    const layout = currentLayout()
    if (!session || !layout) return teardown()
    preview.value = { id: session.id, ...layout }
  }

  /**
   * 指標靠近清單看得到的上下緣時捲動清單，清單捲到底了再捲動整頁；有捲動就回傳 true。
   * 優先項目在那個方向已經整段看得到時不捲：再捲只會捲到不能放的地方。
   */
  function autoScroll(): boolean {
    const list = options.list.value
    if (!session || !list) return false
    const rect = list.getBoundingClientRect()
    const top = Math.max(rect.top, 0)
    const bottom = Math.min(rect.bottom, window.innerHeight)
    const step = edgeStep(session.y, top, bottom)
    const origin = rect.top - list.scrollTop
    const { items } = session.geometry
    const hidden = step < 0 ? origin + items[0]!.top < top : origin + items.at(-1)!.bottom > bottom
    if (step === 0 || !hidden) return false
    const listBefore = list.scrollTop
    list.scrollTop += step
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
    if (!session.active) return teardown()
    session.y = event.clientY
    const layout = currentLayout()
    const { id, geometry } = session
    settle(layout && layout.position !== geometry.dragged ? () => options.place(id, layout.position) : undefined)
  }

  function onCancel(event: PointerEvent) {
    if (event.pointerId === session?.pointerId) settle()
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return
    event.preventDefault()
    settle()
  }

  /**
   * 結束拖曳並套用 change（放棄時不傳）。先記下每個項目在畫面上的位置，收掉拖曳中的樣子，
   * 等清單重畫後，讓位置變了的項目從記下的位置滑到新位置；拖曳中的卡片同時放下陰影。
   */
  function settle(change?: () => void) {
    const list = options.list.value
    const id = session?.id
    const elements = list ? moduleElements(list) : []
    const before = new Map(elements.map(element => [element.dataset.moduleId, element.getBoundingClientRect().top]))
    const lifted = elements.find(element => element.dataset.moduleId === id)
    const shadow = lifted ? getComputedStyle(lifted).boxShadow : 'none'
    teardown()
    change?.()
    if (!list || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    void nextTick(() => {
      for (const element of moduleElements(list)) {
        const from = before.get(element.dataset.moduleId)
        if (from === undefined) continue
        const offset = from - element.getBoundingClientRect().top
        const frames =
          element === lifted
            ? [
                // 拖曳中的卡片蓋在其他項目上面滑回去
                { transform: `translateY(${offset}px)`, boxShadow: shadow, zIndex: 10 },
                { transform: 'none', boxShadow: 'none', zIndex: 10 },
              ]
            : [{ transform: `translateY(${offset}px)` }, { transform: 'none' }]
        if (element === lifted || Math.abs(offset) >= 1) {
          settling.push(element.animate(frames, { duration: SETTLE_MS, easing: 'cubic-bezier(0.2, 0, 0, 1)' }))
        }
      }
    })
  }

  /** 直接跳到動畫終點 */
  function stopSettling() {
    for (const animation of settling) animation.finish()
    settling = []
  }

  function teardown() {
    if (session) {
      const { handle, pointerId } = session
      handle.removeEventListener('pointermove', onMove)
      handle.removeEventListener('pointerup', onUp)
      handle.removeEventListener('pointercancel', onCancel)
      handle.removeEventListener('lostpointercapture', onCancel)
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId)
    }
    session = null
    window.removeEventListener('keydown', onKeydown)
    cancelAnimationFrame(frame)
    preview.value = null
  }

  function start(event: PointerEvent, id: string) {
    const list = options.list.value
    if (session || event.button !== 0 || !list) return
    // 上一次的滑到定位動畫還沒跑完時，量到的位置會偏掉
    stopSettling()
    const geometry = measure(list, id)
    if (!geometry) return
    // 不讓按下把手時選到文字或移動焦點
    event.preventDefault()
    const handle = event.currentTarget as HTMLElement
    handle.setPointerCapture(event.pointerId)
    handle.addEventListener('pointermove', onMove)
    handle.addEventListener('pointerup', onUp)
    handle.addEventListener('pointercancel', onCancel)
    handle.addEventListener('lostpointercapture', onCancel)
    session = {
      id,
      pointerId: event.pointerId,
      handle,
      geometry,
      grab: event.clientY - contentOrigin(list) - geometry.items[geometry.dragged]!.top,
      startY: event.clientY,
      y: event.clientY,
      active: false,
    }
  }

  onBeforeUnmount(() => {
    teardown()
    stopSettling()
  })

  return { preview, start }
}
