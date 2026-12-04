<script setup lang="ts">
import { computed, nextTick, ref, useId } from 'vue'
import { useScheduler } from '../composables/useScheduler'
import { blockerRelations, layoutBlockerGraph, type GraphEdge, type GraphPoint } from '../domain/blockers'
import { wouldCreateCycle } from '../domain/schedule'
import type { WorkModule } from '../domain/types'
import RelationTag from './RelationTag.vue'

/** 選取的項目，跟甘特圖共用 */
const selected = defineModel<string | null>('selected', { default: null })

const scheduler = useScheduler()
const uid = useId()
const root = ref<HTMLElement>()
const inspectorHeading = ref<HTMLElement>()

const NODE_W = 148
const NODE_H = 34
const GAP_X = 64
const GAP_Y = 14
const PAD = 8
/** 箭頭線停在項目外框前這麼遠，留給箭頭尖端 */
const ARROW = 7

const modules = computed(() => scheduler.state.modules)
const layout = computed(() => layoutBlockerGraph(modules.value))
const relations = computed(() => blockerRelations(modules.value, selected.value))
const selectedModule = computed(() => modules.value.find(m => m.id === selected.value) ?? null)

const rowCount = computed(() => Math.max(0, ...layout.value.columns.map(column => column.length)))
const size = computed(() => {
  const columns = layout.value.columns.length
  return {
    width: PAD * 2 + columns * NODE_W + Math.max(0, columns - 1) * GAP_X,
    height: PAD * 2 + rowCount.value * NODE_H + Math.max(0, rowCount.value - 1) * GAP_Y,
  }
})

const left = (point: GraphPoint) => PAD + point.column * (NODE_W + GAP_X)
// 每一欄上下置中
const top = (point: GraphPoint) =>
  PAD + (point.index + (rowCount.value - layout.value.columns[point.column]!.length) / 2) * (NODE_H + GAP_Y)
const middle = (point: GraphPoint) => top(point) + NODE_H / 2

/** 箭頭從前置項目的右緣出發，經過中間欄的空位，停在下游項目的左緣；循環上由右往左的那條左右對調 */
function edgePath({ route }: GraphEdge): string {
  const forward = route.at(-1)!.column > route[0]!.column
  const exit = (point: GraphPoint) => (forward ? left(point) + NODE_W : left(point))
  const entry = (point: GraphPoint) => (forward ? left(point) : left(point) + NODE_W)
  const [first, ...rest] = route
  let x = exit(first!)
  let y = middle(first!)
  let d = `M ${x} ${y}`
  rest.forEach((point, i) => {
    const last = i === rest.length - 1
    const tx = entry(point) + (last ? (forward ? -ARROW : ARROW) : 0)
    const ty = middle(point)
    const dx = (tx - x) / 2
    d += ` C ${x + dx} ${y}, ${tx - dx} ${ty}, ${tx} ${ty}`
    if (!last) {
      x = exit(point)
      y = ty
      d += ` L ${x} ${y}`
    }
  })
  return d
}

type Tone = 'base' | 'on' | 'dim'
const TONES: Tone[] = ['base', 'on', 'dim']
// 沒有選取時的箭頭在白底上至少 3:1，看得出誰擋誰
const STROKES: Record<Tone, string> = { base: 'stroke-ink-soft/70', on: 'stroke-primary', dim: 'stroke-line' }
const FILLS: Record<Tone, string> = { base: 'fill-ink-soft/70', on: 'fill-primary', dim: 'fill-line' }

/** id 是選取的項目，或在它往上的前置鏈（blocker）、往下的下游鏈（dependent）上 */
function onChain(id: string, direction: 'blocker' | 'dependent'): boolean {
  const relation = relations.value.get(id)
  return id === selected.value || relation === direction || relation === `indirect-${direction}`
}

/** 選取項目時，它的前置鏈與下游鏈上的箭頭加深，其他的變淡；加深的畫在最上層 */
const edges = computed(() =>
  layout.value.edges
    .map(edge => {
      const tone: Tone =
        selected.value === null ? 'base' : onChain(edge.to, 'blocker') || onChain(edge.from, 'dependent') ? 'on' : 'dim'
      return { key: edge.key, d: edgePath(edge), tone }
    })
    .toSorted((a, b) => Number(a.tone === 'on') - Number(b.tone === 'on')),
)

const NODE_STYLES = {
  selected: 'border-primary bg-primary-soft text-ink',
  normal: 'border-line-strong bg-surface text-ink hover:bg-sunken',
  dimmed: 'border-line bg-surface text-muted hover:bg-sunken',
}

function nodeOf(id: string) {
  const relation = relations.value.get(id) ?? null
  const emphasis: keyof typeof NODE_STYLES =
    id === selected.value ? 'selected' : selected.value !== null && relation === null ? 'dimmed' : 'normal'
  return { id, name: scheduler.nameOf(id), relation, emphasis }
}

const nodes = computed(() =>
  layout.value.columns.flatMap((column, c) =>
    column.flatMap((slot, index) =>
      slot.kind === 'module'
        ? [{ ...nodeOf(slot.id), x: left({ column: c, index }), y: top({ column: c, index }) }]
        : [],
    ),
  ),
)
const isolated = computed(() => layout.value.isolated.map(nodeOf))

/** 用鍵盤選取時，焦點移到右側的勾選區，才不用 Tab 過整張圖；滑鼠點的不移，畫面不跳動 */
async function onNodeClick(id: string, event: MouseEvent) {
  const next = selected.value === id ? null : id
  selected.value = next
  if (next === null || event.detail !== 0) return
  await nextTick()
  inspectorHeading.value?.focus()
}

/**
 * 關係圖比卡片寬時在卡片裡橫向捲動。項目只露出一角時，Chrome 的 focus() 只捲直向、不會把它往旁邊捲出來，
 * 所以焦點進來時（Tab 或 focus()）自己把整個項目捲出來。
 */
function revealFocused(event: FocusEvent) {
  ;(event.target as HTMLElement).scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

/** 收起勾選區，焦點回到剛才選取的項目（它可能已經從「沒有阻擋關係」移進關係圖） */
async function finish() {
  const id = selected.value
  selected.value = null
  await nextTick()
  const buttons = root.value?.querySelectorAll<HTMLElement>('[data-node-id]') ?? []
  ;[...buttons].find(button => button.dataset.nodeId === id)?.focus()
}

interface CheckOption {
  id: string
  name: string
  /** 勾選代表 waiting 要等 blocker 完成 */
  waiting: string
  blocker: string
  checked: boolean
  cyclic: boolean
}

const checkGroups = computed(() => {
  const target = selectedModule.value
  if (!target) return []
  const others = modules.value.filter(m => m.id !== target.id)
  const group = (key: string, legend: string, pair: (other: WorkModule) => [WorkModule, WorkModule]) => ({
    key,
    legend,
    options: others.map((other): CheckOption => {
      const [waiting, blocker] = pair(other)
      const checked = waiting.blockers.includes(blocker.id)
      const cyclic = !checked && wouldCreateCycle(modules.value, waiting.id, blocker.id)
      return { id: other.id, name: other.name, waiting: waiting.id, blocker: blocker.id, checked, cyclic }
    }),
  })
  return [
    group('up', '要等這些項目完成（前置）', other => [target, other]),
    group('down', '這些項目在等它（下游）', other => [other, target]),
  ]
})

function setBlocker(option: CheckOption, on: boolean) {
  if (on) scheduler.addBlocker(option.waiting, option.blocker)
  else scheduler.removeBlocker(option.waiting, option.blocker)
}
</script>

<!--
  前置阻擋關係圖：項目依最長的前置鏈分欄，箭頭從前置指向在等它的項目。
  點項目選取它（跟甘特圖共用），右側勾選它要等誰、誰在等它；會形成循環的選項先停用。
  拖曳只用來排優先名次（D8），這裡的操作都是按鈕與勾選框。
-->
<template>
  <div ref="root" class="flex flex-col gap-4 lg:flex-row lg:items-start">
    <div class="min-w-0 flex-1">
      <p v-if="modules.length === 0" class="text-muted py-8 text-center text-xs">新增工作項目後會在這裡畫出關係圖</p>
      <div v-else-if="nodes.length > 0" class="overflow-x-auto" @focusin="revealFocused">
        <div class="relative" :style="{ width: `${size.width}px`, height: `${size.height}px` }">
          <svg class="absolute inset-0" :width="size.width" :height="size.height" aria-hidden="true">
            <defs>
              <marker
                v-for="tone in TONES"
                :id="`${uid}-${tone}`"
                :key="tone"
                viewBox="0 0 8 8"
                refX="1"
                refY="4"
                markerWidth="8"
                markerHeight="8"
                markerUnits="userSpaceOnUse"
                orient="auto"
              >
                <path d="M 0 0 L 8 4 L 0 8 z" :class="FILLS[tone]" />
              </marker>
            </defs>
            <path
              v-for="edge in edges"
              :key="edge.key"
              :d="edge.d"
              fill="none"
              :class="STROKES[edge.tone]"
              :stroke-width="edge.tone === 'on' ? 2 : 1.5"
              :marker-end="`url(#${uid}-${edge.tone})`"
            />
          </svg>
          <button
            v-for="node in nodes"
            :key="node.id"
            type="button"
            :data-node-id="node.id"
            class="rounded-control focus-visible:outline-primary absolute flex items-center gap-1.5 border px-2 text-left text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2"
            :class="NODE_STYLES[node.emphasis]"
            :style="{ left: `${node.x}px`, top: `${node.y}px`, width: `${NODE_W}px`, height: `${NODE_H}px` }"
            :aria-pressed="node.emphasis === 'selected'"
            @click="onNodeClick(node.id, $event)"
          >
            <span class="min-w-0 flex-1 truncate" :title="node.name">{{ node.name }}</span>
            <RelationTag v-if="node.relation" :relation="node.relation" />
          </button>
        </div>
      </div>
      <p v-else class="text-muted text-xs">還沒有任何前置阻擋。點下面的項目，就能勾選它要等誰。</p>

      <div v-if="isolated.length > 0" class="mt-3 flex flex-wrap items-center gap-2">
        <span class="text-muted text-xs">沒有阻擋關係：</span>
        <button
          v-for="node in isolated"
          :key="node.id"
          type="button"
          :data-node-id="node.id"
          class="rounded-control focus-visible:outline-primary border px-2 py-1 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2"
          :class="NODE_STYLES[node.emphasis]"
          :aria-pressed="node.emphasis === 'selected'"
          @click="onNodeClick(node.id, $event)"
        >
          {{ node.name }}
        </button>
      </div>
    </div>

    <div v-if="selectedModule" class="rounded-inset border-line border p-4 lg:w-72 lg:shrink-0">
      <div class="flex items-center justify-between gap-2">
        <h3 ref="inspectorHeading" tabindex="-1" class="text-ink min-w-0 truncate text-sm font-bold">
          {{ selectedModule.name }}
        </h3>
        <button type="button" class="btn btn-secondary btn-sm" @click="finish">完成</button>
      </div>
      <fieldset v-for="group in checkGroups" :key="group.key" class="mt-4">
        <legend class="field-label">{{ group.legend }}</legend>
        <div class="space-y-1">
          <label
            v-for="option in group.options"
            :key="option.id"
            :for="`${uid}-${group.key}-${option.id}`"
            class="flex items-center gap-2 py-0.5 text-xs"
            :class="option.cyclic ? 'text-muted' : 'text-ink'"
          >
            <input
              :id="`${uid}-${group.key}-${option.id}`"
              type="checkbox"
              :checked="option.checked"
              :disabled="option.cyclic"
              @change="setBlocker(option, ($event.target as HTMLInputElement).checked)"
            />
            <span class="min-w-0 truncate">{{ option.name }}</span>
            <span v-if="option.cyclic" class="ml-auto shrink-0 text-[11px]">會循環</span>
          </label>
        </div>
      </fieldset>
    </div>
    <p
      v-else-if="modules.length > 0"
      class="rounded-inset border-line text-muted border border-dashed p-4 text-xs lg:w-72 lg:shrink-0"
    >
      點關係圖或甘特圖上的項目，就能在這裡勾選它要等誰、誰在等它。
    </p>
  </div>
</template>
