import { computed, nextTick, onBeforeUnmount, shallowRef, type CSSProperties, type Ref } from 'vue'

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
/** 其他項目讓位，以及放開或放棄後滑到定位，用同一組時間（ms）與緩動 */
const MOTION_MS = 200
const EASING = 'cubic-bezier(0.2, 0, 0, 1)'
/** 拖曳中與滑回定位的卡片蓋在其他項目上面 */
const LIFTED_Z = 10
/** 拖曳中的卡片跟著指標的位移寫在它自己的這個 CSS 變數：指標每次移動不必重畫整份清單 */
const OFFSET_VAR = '--drag-offset'

/**
 * 拖曳中要畫在畫面上的東西：拖曳中的項目，以及每個優先項目的位移與名次（從 0 起算）。
 * 只在放開後會排第幾改變時更新；拖曳中的卡片本身的位移另外寫在 OFFSET_VAR。
 */
interface DragView {
  id: string
  position: number
  items: Map<string, { offset: number; rank: number }>
  /** 系統沒開「減少動態效果」：讓位與滑到定位要播動畫 */
  motion: boolean
}

function edgeStep(y: number, top: number, bottom: number): number {
  const step = (distance: number) => Math.min(MAX_SCROLL_STEP, Math.ceil((distance / SCROLL_EDGE) * MAX_SCROLL_STEP))
  if (y < top + SCROLL_EDGE) return -step(top + SCROLL_EDGE - y)
  if (y > bottom - SCROLL_EDGE) return step(y - (bottom - SCROLL_EDGE))
  return 0
}

/** 清單內容的頂端在視窗裡的 y */
function contentOrigin(list: HTMLElement, rect = list.getBoundingClientRect()): number {
  return rect.top - list.scrollTop
}

const moduleElements = (list: HTMLElement) => [...list.querySelectorAll<HTMLElement>('[data-module-id]')]

/**
 * 用把手拖曳優先項目（清單最前面、帶 data-module-id 的元素）調整名次。
 * 把手的 pointerdown 交給 start，之後的指標事件由把手捕捉。拖曳中的卡片跟著指標，其他優先項目讓位；
 * 放開時呼叫 place，按 Esc 或指標被系統取消時放棄，兩種都讓卡片從畫面上的位置滑到定位。
 * 清單項目綁 itemStyle 與 rankOf 畫出拖曳中的位置與名次。
 */
export function useDragReorder(options: {
  list: Ref<HTMLElement | undefined>
  priorityCount: () => number
  place: (id: string, position: number) => void
}) {
  const preview = shallowRef<DragView | null>(null)
  let session: {
    id: string
    pointerId: number
    handle: HTMLElement
    /** 拖曳中的清單項目 */
    element: HTMLElement
    /** 優先項目的 id，依清單順序 */
    ids: string[]
    /** 拖曳開始時量的版面：拖曳中項目會位移，不能再量 */
    geometry: DragGeometry
    /** 指標按下的位置與卡片上緣的距離 */
    grab: number
    startY: number
    y: number
    active: boolean
    motion: boolean
    /** 這次拖曳加上的監聽，abort 就全部移除 */
    listeners: AbortController
  } | null = null
  let frame = 0
  /** 還在跑的滑到定位動畫 */
  let settling: Animation[] = []

  /** 拖曳中的項目、優先項目的 id 與版面；拖曳的不是優先項目時回傳 null */
  function measure(list: HTMLElement, id: string) {
    const elements = moduleElements(list).slice(0, options.priorityCount())
    const dragged = elements.findIndex(element => element.dataset.moduleId === id)
    if (dragged === -1) return null
    const origin = contentOrigin(list)
    const items = elements.map(element => {
      const rect = element.getBoundingClientRect()
      return { top: rect.top - origin, bottom: rect.bottom - origin }
    })
    return {
      element: elements[dragged]!,
      ids: elements.map(element => element.dataset.moduleId!),
      geometry: { items, dragged },
    }
  }

  function currentLayout(): DragLayout | null {
    const list = options.list.value
    if (!session || !list) return null
    return dragLayout(session.y - contentOrigin(list) - session.grab, session.geometry)
  }

  /** 拖曳中的卡片每次都更新位移；放開後的名次變了才重畫清單，讓其他項目讓位、名次跟著變 */
  function refresh() {
    const layout = currentLayout()
    if (!session || !layout) return teardown()
    const { id, element, ids, geometry, motion } = session
    element.style.setProperty(OFFSET_VAR, `${layout.offsets[geometry.dragged]}px`)
    if (preview.value?.position === layout.position) return
    const items = new Map(
      ids.map((itemId, index) => [itemId, { offset: layout.offsets[index]!, rank: layout.ranks[index]! }]),
    )
    preview.value = { id, position: layout.position, items, motion }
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
    const origin = contentOrigin(list, rect)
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
      window.addEventListener('keydown', onKeydown, { signal: session.listeners.signal })
      frame = requestAnimationFrame(tick)
    }
    refresh()
  }

  function onUp(event: PointerEvent) {
    if (!session || event.pointerId !== session.pointerId) return
    if (!session.active) return teardown()
    session.y = event.clientY
    // 拖曳途中用鍵盤改了優先項目時，拖曳開始時量的版面已經不準，當成放棄
    const list = options.list.value
    const current = list ? moduleElements(list).slice(0, options.priorityCount()) : []
    const { ids } = session
    const unchanged =
      current.length === ids.length && current.every((element, index) => element.dataset.moduleId === ids[index])
    settle(unchanged ? currentLayout()?.position : undefined)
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
   * 結束拖曳；放開時傳入要排第幾，跟原本不同才呼叫 place，放棄時不傳。先記下每個項目在畫面上的位置，
   * 收掉拖曳中的樣子，等清單重畫後，讓位置變了的項目從記下的位置滑到新位置；拖曳中的卡片同時放下陰影。
   */
  function settle(position?: number) {
    const current = session
    const list = options.list.value
    if (!current || !list) return teardown()
    // 拖曳只會移動優先項目；Vue 依 key 重排時沿用同一個元素，所以用元素對應前後位置
    const priority = () => moduleElements(list).slice(0, options.priorityCount())
    const before = new Map(priority().map(element => [element, element.getBoundingClientRect().top]))
    const lifted = current.element
    const shadow = getComputedStyle(lifted).boxShadow
    teardown()
    if (position !== undefined && position !== current.geometry.dragged) options.place(current.id, position)
    if (!current.motion) return
    void nextTick(() => {
      // 先量完所有新位置再開始動畫：量一個、動一個，每量一次都要重算一次樣式
      const after = priority().map(element => [element, element.getBoundingClientRect().top] as const)
      for (const [element, top] of after) {
        const from = before.get(element)
        if (from === undefined) continue
        const offset = from - top
        const frames =
          element === lifted
            ? [
                { transform: `translateY(${offset}px)`, boxShadow: shadow, zIndex: LIFTED_Z },
                { transform: 'none', boxShadow: 'none', zIndex: LIFTED_Z },
              ]
            : [{ transform: `translateY(${offset}px)` }, { transform: 'none' }]
        if (element === lifted || Math.abs(offset) >= 1) {
          settling.push(element.animate(frames, { duration: MOTION_MS, easing: EASING }))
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
      // 先移除監聽，放掉捕捉時觸發的 lostpointercapture 才不會再進 onCancel
      session.listeners.abort()
      const { handle, pointerId, element } = session
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId)
      element.style.removeProperty(OFFSET_VAR)
    }
    session = null
    cancelAnimationFrame(frame)
    preview.value = null
  }

  function start(event: PointerEvent, id: string) {
    const list = options.list.value
    if (session || event.button !== 0 || !list) return
    // 上一次的滑到定位動畫還沒跑完時，量到的位置會偏掉
    stopSettling()
    const measured = measure(list, id)
    if (!measured) return
    // 不讓按下把手時選到文字或移動焦點
    event.preventDefault()
    const handle = event.currentTarget as HTMLElement
    handle.setPointerCapture(event.pointerId)
    const listeners = new AbortController()
    const { signal } = listeners
    handle.addEventListener('pointermove', onMove, { signal })
    handle.addEventListener('pointerup', onUp, { signal })
    handle.addEventListener('pointercancel', onCancel, { signal })
    handle.addEventListener('lostpointercapture', onCancel, { signal })
    const { element, ids, geometry } = measured
    session = {
      id,
      pointerId: event.pointerId,
      handle,
      element,
      ids,
      geometry,
      grab: event.clientY - contentOrigin(list) - geometry.items[geometry.dragged]!.top,
      startY: event.clientY,
      y: event.clientY,
      active: false,
      motion: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      listeners,
    }
  }

  /** 拖曳中的項目畫在哪裡：拖曳中的卡片浮在最上面跟著指標，其他優先項目滑開讓位；沒在拖曳時不加樣式 */
  function itemStyle(id: string): CSSProperties | undefined {
    const view = preview.value
    const item = view?.items.get(id)
    if (!view || !item) return undefined
    if (id === view.id) return { transform: `translateY(var(${OFFSET_VAR}))`, zIndex: LIFTED_Z }
    const transform = `translateY(${item.offset}px)`
    return view.motion ? { transform, transition: `transform ${MOTION_MS}ms ${EASING}` } : { transform }
  }

  onBeforeUnmount(() => {
    teardown()
    stopSettling()
  })

  return {
    start,
    /** 拖曳中的項目；沒在拖曳時是 undefined */
    draggingId: computed(() => preview.value?.id),
    itemStyle,
    /** 拖曳中這個項目會排第幾（從 0 起算）；沒在拖曳或不是優先項目時是 undefined */
    rankOf: (id: string) => preview.value?.items.get(id)?.rank,
  }
}
