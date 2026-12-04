<script setup lang="ts">
import { computed } from 'vue'
import { blockerRelations } from '../domain/blockers'
import { formatMonthDay, formatSpan } from '../domain/calendar'
import { ROLES, type Role, type Schedule, type WorkModule } from '../domain/types'
import PriorityBadge from './PriorityBadge.vue'
import RelationTag from './RelationTag.vue'
import { STAGE_LABELS } from './roleStyles'

const props = defineProps<{
  modules: WorkModule[]
  schedule: Schedule
  dates: string[]
  /** 清單前幾個模組是優先項目，名稱前標名次 */
  priorityCount: number
}>()

/** 選取的項目：其他項目標出跟它的關係，沒有關係的變淡 */
const selected = defineModel<string | null>('selected', { default: null })

const relations = computed(() => blockerRelations(props.modules, selected.value))

function toggle(id: string) {
  selected.value = selected.value === id ? null : id
}

const LABEL_WIDTH = 190
const BAR_HEIGHT = 22
const TRACK_HEIGHT = 20

const totalDays = computed(() => props.schedule.totalDays)
const dayWidth = computed(() => (totalDays.value > 60 ? 24 : totalDays.value > 35 ? 30 : 38))

function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay()
}

const days = computed(() =>
  props.dates.slice(0, totalDays.value).map((date, index, all) => {
    const previous = all[index - 1]
    // 星期幾比前一個工作天小（或相同），代表跨過週末，是新的一週
    const newWeek = previous === undefined || weekday(date) <= weekday(previous)
    const showMonth = newWeek || date.endsWith('-01')
    return { date, index, newWeek, label: showMonth ? formatMonthDay(date) : date.slice(8) }
  }),
)

interface Bar {
  role: Role
  left: number
  width: number
  top: number
  height: number
  text: string
  label: string
}

const rows = computed(() =>
  props.modules.map((module, index) => {
    const scheduled = props.schedule.modules[index]!
    // 前後端都有工時時分成上下兩軌，設計與驗收置中
    const dual = module.be > 0 && module.fe > 0
    const height = dual ? 56 : 40
    const placement = (role: Role) => {
      if (dual && role === 'be') return { top: 6, height: TRACK_HEIGHT }
      if (dual && role === 'fe') return { top: 30, height: TRACK_HEIGHT }
      return { top: (height - BAR_HEIGHT) / 2, height: BAR_HEIGHT }
    }

    const bars: Bar[] = ROLES.flatMap(role => {
      const span = scheduled.spans[role]
      const length = span.end - span.start
      if (length <= 0) return []
      const width = Math.max(6, length * dayWidth.value - 4)
      const text = width >= 44 ? `${STAGE_LABELS[role]} ${length}d` : width >= 20 ? `${length}d` : ''
      const label = `${module.name} ${STAGE_LABELS[role]} ${formatSpan(props.dates, span)}`
      return [
        {
          role,
          left: span.start * dayWidth.value + 2,
          width,
          ...placement(role),
          text,
          label,
        },
      ]
    })

    const rank = index < props.priorityCount ? index + 1 : null
    const relation = relations.value.get(module.id) ?? null
    const isSelected = module.id === selected.value
    const dimmed = selected.value !== null && !isSelected && relation === null
    return { id: module.id, name: module.name, rank, height, bars, relation, selected: isSelected, dimmed }
  }),
)
</script>

<!--
  時刻表式甘特圖：表頭是深藍的工作天列，每段工作畫成一條兩端有站點的路線，
  文字標在路線上方。關鍵路徑只在詳細日程表標示，這裡不另外標。
  點項目名稱選取它：其他項目的名稱旁標出跟它的關係，沒有關係的項目變淡；選取狀態跟關係圖共用。
  overflow-anchor: none：調整優先順序時列會重排，瀏覽器若拿某一列當捲動錨點，整頁會跟著那一列捲走。
-->
<template>
  <div v-if="totalDays === 0" class="text-muted py-12 text-center text-xs">新增工作項目後會在這裡畫出甘特圖</div>
  <div v-else class="border-line bg-surface overflow-x-auto border [overflow-anchor:none]">
    <div :style="{ minWidth: `${LABEL_WIDTH + totalDays * dayWidth}px` }">
      <div class="border-chrome-line bg-chrome text-on-chrome sticky top-0 z-20 flex border-b">
        <div
          class="border-chrome-line bg-chrome sticky left-0 z-30 flex shrink-0 items-center border-r px-3 py-2 text-xs font-bold"
          :style="{ width: `${LABEL_WIDTH}px` }"
        >
          工作項目／工作天
        </div>
        <div class="flex">
          <div
            v-for="day in days"
            :key="day.index"
            class="border-chrome-line shrink-0 border-r py-1.5 text-center select-none"
            :class="{ 'border-l-chrome-muted bg-chrome-raised border-l-2': day.newWeek && day.index > 0 }"
            :style="{ width: `${dayWidth}px` }"
            :title="`第 ${day.index + 1} 個工作天（${day.date}）`"
          >
            <div class="text-[10px] leading-tight font-bold">D{{ day.index + 1 }}</div>
            <div class="text-chrome-muted mt-0.5 text-[9px] leading-tight">{{ day.label }}</div>
          </div>
        </div>
      </div>

      <div
        v-for="row in rows"
        :key="row.id"
        class="border-line/80 flex border-b transition"
        :class="row.selected ? 'bg-primary-soft' : 'hover:bg-sunken'"
        :style="{ height: `${row.height}px` }"
      >
        <div
          class="border-line sticky left-0 z-10 flex shrink-0 items-center gap-1.5 border-r px-3 backdrop-blur-sm"
          :class="row.selected ? 'bg-primary-soft' : 'bg-surface/95'"
          :style="{ width: `${LABEL_WIDTH}px` }"
        >
          <PriorityBadge v-if="row.rank" :rank="row.rank" />
          <button
            type="button"
            class="rounded-control focus-visible:outline-primary flex min-w-0 items-center gap-1.5 text-left text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
            :class="row.dimmed ? 'text-muted' : 'text-ink'"
            :aria-pressed="row.selected"
            @click="toggle(row.id)"
          >
            <span class="truncate" :title="row.name">{{ row.name }}</span>
            <RelationTag v-if="row.relation" :relation="row.relation" />
          </button>
        </div>
        <div
          class="gantt-grid relative shrink-0 transition-opacity"
          :class="{ 'opacity-35': row.dimmed }"
          :style="{ width: `${totalDays * dayWidth}px`, backgroundSize: `${dayWidth}px 100%` }"
        >
          <div
            v-for="bar in row.bars"
            :key="bar.role"
            role="img"
            :aria-label="bar.label"
            :title="bar.label"
            class="absolute pl-2 text-[11px] leading-[11px] font-semibold whitespace-nowrap text-(--bar-ink)"
            :style="{
              left: `${bar.left}px`,
              width: `${bar.width}px`,
              top: `${bar.top}px`,
              height: `${bar.height}px`,
              '--bar': `var(--color-${bar.role})`,
              '--bar-ink': `var(--color-${bar.role}-ink)`,
            }"
          >
            {{ bar.text }}
            <span class="absolute inset-x-[5px] bottom-0.5 h-1.5 rounded-full bg-(--bar)" aria-hidden="true"></span>
            <span
              class="bg-surface absolute -bottom-px left-0 size-3 rounded-full border-3 border-(--bar)"
              aria-hidden="true"
            ></span>
            <span
              class="bg-surface absolute right-0 -bottom-px size-3 rounded-full border-3 border-(--bar)"
              aria-hidden="true"
            ></span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
