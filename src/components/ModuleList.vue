<script setup lang="ts">
import { computed, nextTick, reactive, ref, useId } from 'vue'
import { useDragReorder } from '../composables/useDragReorder'
import { MAX_DAYS, useScheduler } from '../composables/useScheduler'
import { ROLES, type WorkModule } from '../domain/types'
import CopyButton from './CopyButton.vue'
import NumberField from './NumberField.vue'
import PriorityBadge from './PriorityBadge.vue'
import { ROLE_STYLES, STAGE_LABELS } from './roleStyles'

const scheduler = useScheduler()
const headingId = useId()
const importPanelId = useId()
const csvId = useId()
const SHORT_LABELS = { design: '設', be: '後', fe: '前', qa: '驗' }
const DAY_NAMES = { design: '設計', be: '後端', fe: '前端', qa: 'QA' }

const blockerErrors = reactive<Record<string, string>>({})
const importOpen = ref(false)
const csvText = ref('')
const importError = ref('')
const importNotice = ref('')
const importWarnings = ref<string[]>([])
const listEl = ref<HTMLUListElement>()

type PriorityAction = 'up' | 'down' | 'prioritize' | 'deprioritize'

/**
 * 調整優先順序後，按下的按鈕會被換掉或移位，焦點會掉到頁面最上面。
 * 改完把焦點放回同一個項目上第一個還能按的按鈕，用鍵盤的人可以接著調整。
 */
async function reorder(id: string, change: () => void, focusOrder: PriorityAction[]) {
  change()
  await nextTick()
  const item = [...(listEl.value?.querySelectorAll<HTMLElement>('[data-module-id]') ?? [])].find(
    element => element.dataset.moduleId === id,
  )
  const target = focusOrder
    .map(action => item?.querySelector<HTMLButtonElement>(`[data-action="${action}"]`))
    .find(button => button && !button.disabled)
  target?.focus()
}

const { preview: dragPreview, start: startDrag } = useDragReorder({
  list: listEl,
  priorityCount: () => scheduler.state.priorityCount,
  place: (id, { prioritized, position }) => scheduler.placeInOrder(id, prioritized, position),
})

/** 跟著指標的提示：放開後會怎樣 */
const dragHint = computed(() => {
  const placement = dragPreview.value?.placement
  if (!placement) return '放回原位'
  return placement.prioritized ? `優先第 ${placement.position + 1}` : '取消優先'
})

/** 清單外的放置區：指標在區內時加深 */
function dropZoneClass(active: boolean) {
  return active ? 'border-primary-bright bg-primary-soft text-ink' : 'border-line-strong text-ink-mid'
}

function candidates(module: WorkModule) {
  return scheduler.state.modules.filter(m => m.id !== module.id && !module.blockers.includes(m.id))
}

function onAddBlocker(module: WorkModule, event: Event) {
  const select = event.target as HTMLSelectElement
  const blockerId = select.value
  select.value = ''
  if (!blockerId) return
  blockerErrors[module.id] = scheduler.addBlocker(module.id, blockerId) ?? ''
}

function onRemoveBlocker(module: WorkModule, blockerId: string) {
  blockerErrors[module.id] = ''
  scheduler.removeBlocker(module.id, blockerId)
}

function toggleImport() {
  importOpen.value = !importOpen.value
  importError.value = ''
}

function runImport() {
  const result = scheduler.importCsv(csvText.value)
  if (!result.ok) {
    importError.value = result.error
    return
  }
  importError.value = ''
  importWarnings.value = result.warnings
  importNotice.value = `已匯入 ${result.modules.length} 個工作項目`
  csvText.value = ''
  importOpen.value = false
}
</script>

<template>
  <section :aria-labelledby="headingId" class="card">
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 :id="headingId" class="card-title mb-0">
        <span class="bg-caution size-2.5 rounded-xs" aria-hidden="true"></span>
        模組清單（{{ scheduler.state.modules.length }}）
      </h2>
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          class="btn btn-secondary"
          :aria-expanded="importOpen"
          :aria-controls="importPanelId"
          @click="toggleImport"
        >
          匯入 CSV
        </button>
        <CopyButton label="複製模組 CSV" :get-text="scheduler.modulesCsv" />
      </div>
    </div>

    <div
      v-show="importOpen"
      :id="importPanelId"
      class="rounded-inset border-caution-line bg-caution-soft/60 mb-3 space-y-2 border p-3"
    >
      <label :for="csvId" class="text-caution-ink block text-[11px] font-semibold">CSV 內容</label>
      <p class="text-caution-ink/80 text-[11px]">
        可直接貼上 Google Sheets
        複製的表格。欄位依序：名稱、設計、後端、前端、QA（天）、前置阻擋（填名稱，多項用分號分隔）。
      </p>
      <textarea :id="csvId" v-model="csvText" rows="4" class="field w-full font-mono text-xs"></textarea>
      <p v-if="importError" role="alert" class="text-critical-ink text-xs font-medium">{{ importError }}</p>
      <div class="flex justify-end gap-1.5">
        <button type="button" class="btn btn-secondary" @click="toggleImport">取消</button>
        <button type="button" class="btn btn-caution" @click="runImport">匯入並取代清單</button>
      </div>
    </div>

    <div role="status" class="text-ink-soft text-xs">
      <p v-if="importNotice" class="mb-1">{{ importNotice }}</p>
      <ul v-if="importWarnings.length" class="text-caution-ink mb-2 list-disc space-y-0.5 pl-4">
        <li v-for="warning in importWarnings" :key="warning">{{ warning }}</li>
      </ul>
    </div>

    <p
      v-if="scheduler.state.modules.length === 0"
      class="rounded-inset border-line-strong text-muted border border-dashed py-6 text-center text-xs"
    >
      尚未新增任何工作項目
    </p>
    <!-- 沒有優先項目時，拖曳中把說明換成優先區：疊在說明上，不推動下面的項目 -->
    <div v-else class="relative mb-2">
      <p class="text-muted text-[11px]" :class="{ invisible: dragPreview?.zone === 'above' }">
        設為優先的項目照順序先排，其他依關鍵路徑自動安排。
      </p>
      <p
        v-if="dragPreview?.zone === 'above'"
        aria-hidden="true"
        class="rounded-inset absolute inset-x-0 -inset-y-1 grid place-items-center border border-dashed text-[11px] font-semibold"
        :class="dropZoneClass(dragPreview.placement?.prioritized === true)"
      >
        放到這裡設為優先
      </p>
    </div>
    <!--
      拖曳（useDragReorder）依賴這份清單的結構：項目帶 data-module-id；
      項目間距 space-y-2.5 對應 ITEM_GAP；py-1.5 讓最上與最下的插入線不被捲動區裁掉。
    -->
    <ul ref="listEl" aria-label="模組清單" class="relative max-h-[28rem] space-y-2.5 overflow-y-auto py-1.5 pr-1">
      <!-- 拖曳時的插入線，不佔版面 -->
      <li
        v-if="dragPreview && dragPreview.lineTop !== null"
        aria-hidden="true"
        class="bg-primary-bright pointer-events-none absolute inset-x-0 z-10 h-0.5 rounded-full"
        :style="{ top: `${dragPreview.lineTop - 1}px` }"
      ></li>
      <template v-for="(m, index) in scheduler.state.modules" :key="m.id">
        <!-- 優先項目與其他項目的分界 -->
        <li
          v-if="index > 0 && index === scheduler.state.priorityCount"
          aria-hidden="true"
          class="border-line-strong border-t border-dashed"
        ></li>
        <li
          :aria-label="m.name"
          :data-module-id="m.id"
          class="rounded-inset border-line bg-sunken hover:bg-sunken-strong/80 border p-3 transition"
          :class="{ 'opacity-40': dragPreview?.id === m.id }"
        >
          <div class="flex items-center gap-1.5">
            <!-- 只給滑鼠與觸控用；用鍵盤的人用旁邊的按鈕做一樣的事 -->
            <span
              aria-hidden="true"
              title="拖曳調整優先順序"
              class="text-muted hover:text-ink -ml-1.5 grid h-7 w-5 shrink-0 cursor-grab touch-none place-items-center select-none active:cursor-grabbing"
              @pointerdown="startDrag($event, m.id)"
            >
              <svg class="size-4" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <circle cx="5.5" cy="3.5" r="1.25" />
                <circle cx="10.5" cy="3.5" r="1.25" />
                <circle cx="5.5" cy="8" r="1.25" />
                <circle cx="10.5" cy="8" r="1.25" />
                <circle cx="5.5" cy="12.5" r="1.25" />
                <circle cx="10.5" cy="12.5" r="1.25" />
              </svg>
            </span>
            <PriorityBadge v-if="index < scheduler.state.priorityCount" :rank="index + 1" />
            <p
              class="text-ink line-clamp-2 min-w-0 flex-1 text-sm font-bold text-pretty wrap-break-word"
              :title="m.name"
            >
              {{ m.name }}
            </p>
            <template v-if="index < scheduler.state.priorityCount">
              <button
                type="button"
                class="icon-btn"
                :aria-label="`上移 ${m.name}`"
                :disabled="index === 0"
                data-action="up"
                @click="reorder(m.id, () => scheduler.movePriority(m.id, -1), ['up', 'down', 'deprioritize'])"
              >
                <svg
                  class="size-4"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path stroke-linecap="round" stroke-linejoin="round" d="M5 15l7-7 7 7" />
                </svg>
              </button>
              <button
                type="button"
                class="icon-btn"
                :aria-label="`下移 ${m.name}`"
                :disabled="index === scheduler.state.priorityCount - 1"
                data-action="down"
                @click="reorder(m.id, () => scheduler.movePriority(m.id, 1), ['down', 'up', 'deprioritize'])"
              >
                <svg
                  class="size-4"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              <button
                type="button"
                class="btn btn-ghost"
                :aria-label="`取消優先 ${m.name}`"
                data-action="deprioritize"
                @click="reorder(m.id, () => scheduler.deprioritize(m.id), ['prioritize'])"
              >
                取消優先
              </button>
            </template>
            <button
              v-else
              type="button"
              class="btn btn-ghost"
              :aria-label="`設為優先 ${m.name}`"
              data-action="prioritize"
              @click="reorder(m.id, () => scheduler.prioritize(m.id), ['deprioritize'])"
            >
              設為優先
            </button>
            <button
              type="button"
              class="rounded-control text-muted hover:bg-critical-soft hover:text-critical-ink grid size-7 shrink-0 place-items-center"
              :aria-label="`刪除 ${m.name}`"
              @click="scheduler.removeModule(m.id)"
            >
              <svg
                class="size-4"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                />
              </svg>
            </button>
          </div>

          <div class="mt-1.5 flex flex-wrap gap-1 text-xs">
            <label
              v-for="role in ROLES"
              :key="role"
              class="flex items-center gap-1 rounded border px-1.5 py-0.5"
              :class="ROLE_STYLES[role].chip"
              :title="STAGE_LABELS[role]"
            >
              <span aria-hidden="true">{{ SHORT_LABELS[role] }}</span>
              <NumberField
                :model-value="m[role]"
                :min="0"
                :max="MAX_DAYS"
                :aria-label="`${m.name} 的${DAY_NAMES[role]}天數`"
                class="bg-surface w-10 rounded border border-current/20 py-0.5 text-center text-xs font-semibold"
                @update:model-value="scheduler.setDuration(m.id, role, $event)"
              />
            </label>
          </div>

          <div class="border-line/70 mt-2 flex flex-wrap items-center gap-1 border-t pt-1.5">
            <span
              v-for="blockerId in m.blockers"
              :key="blockerId"
              class="border-caution-line bg-caution-soft text-caution-ink inline-flex items-center gap-1 rounded border py-0.5 pr-0.5 pl-1.5 text-[11px]"
            >
              <span><span aria-hidden="true">🔒</span> {{ scheduler.nameOf(blockerId) }}</span>
              <button
                type="button"
                class="text-caution-strong hover:bg-caution-line/50 hover:text-caution-ink grid size-5 place-items-center rounded"
                :aria-label="`移除前置阻擋 ${scheduler.nameOf(blockerId)}`"
                @click="onRemoveBlocker(m, blockerId)"
              >
                <span aria-hidden="true">×</span>
              </button>
            </span>
            <select
              v-if="candidates(m).length > 0"
              :aria-label="`新增 ${m.name} 的前置阻擋`"
              class="border-line-strong bg-surface text-ink-mid hover:border-primary max-w-40 truncate rounded border px-1.5 py-0.5 text-[11px]"
              @change="onAddBlocker(m, $event)"
            >
              <option value="">＋ 前置阻擋…</option>
              <option v-for="c in candidates(m)" :key="c.id" :value="c.id">{{ c.name }}</option>
            </select>
          </div>
          <p v-if="blockerErrors[m.id]" role="alert" class="text-critical-ink mt-1.5 text-xs font-medium">
            {{ blockerErrors[m.id] }}
          </p>
        </li>
      </template>
    </ul>
    <!-- 全部都是優先項目時，拖曳中在清單下方顯示其他項目的放置區 -->
    <p
      v-if="dragPreview?.zone === 'below'"
      aria-hidden="true"
      class="rounded-inset mt-2 grid h-7 place-items-center border border-dashed text-[11px] font-semibold"
      :class="dropZoneClass(dragPreview.placement?.prioritized === false)"
    >
      放到這裡取消優先
    </p>
    <p
      v-if="dragPreview"
      aria-hidden="true"
      class="rounded-control bg-chrome text-on-chrome pointer-events-none fixed z-50 px-2 py-1 text-xs font-semibold whitespace-nowrap shadow-lg"
      :style="{ left: `${dragPreview.x + 14}px`, top: `${dragPreview.y - 30}px` }"
    >
      {{ dragHint }}
    </p>
  </section>
</template>
