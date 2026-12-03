<script setup lang="ts">
import { computed } from 'vue'
import { formatMonthDay, formatSpan } from '../domain/calendar'
import { ROLES, type Role, type Schedule, type WorkModule } from '../domain/types'
import { STAGE_LABELS } from './roleStyles'

const props = defineProps<{
  modules: WorkModule[]
  schedule: Schedule
  dates: string[]
}>()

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
  critical: boolean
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
      const label = `${module.name} ${STAGE_LABELS[role]} ${formatSpan(props.dates, span)}${span.critical ? '，關鍵路徑' : ''}`
      return [
        {
          role,
          left: span.start * dayWidth.value + 2,
          width,
          ...placement(role),
          text,
          label,
          critical: span.critical,
        },
      ]
    })

    return { id: module.id, name: module.name, critical: scheduled.critical, height, bars }
  }),
)
</script>

<!--
  時刻表式甘特圖：表頭是深藍的工作天列，每段工作畫成一條兩端有站點的路線，
  文字標在路線上方；關鍵路徑在路線外圍加紅框。
-->
<template>
  <div v-if="totalDays === 0" class="text-muted py-12 text-center text-xs">新增工作項目後會在這裡畫出甘特圖</div>
  <div v-else class="border-line bg-surface overflow-x-auto border">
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
        class="border-line/80 hover:bg-sunken flex border-b transition"
        :style="{ height: `${row.height}px` }"
      >
        <div
          class="border-line bg-surface/95 sticky left-0 z-10 flex shrink-0 items-center gap-1.5 border-r px-3 backdrop-blur-sm"
          :style="{ width: `${LABEL_WIDTH}px` }"
        >
          <span
            class="size-2 shrink-0 rounded-full"
            :class="row.critical ? 'bg-critical' : 'bg-line-strong'"
            :title="row.critical ? '關鍵路徑' : '一般路徑'"
            aria-hidden="true"
          ></span>
          <span class="text-ink truncate text-xs font-semibold" :title="row.name">{{ row.name }}</span>
        </div>
        <div
          class="gantt-grid relative shrink-0"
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
            <span
              class="absolute inset-x-[5px] bottom-0.5 h-1.5 rounded-full bg-(--bar)"
              :class="{ 'ring-critical ring-offset-surface ring-[1.5px] ring-offset-2': bar.critical }"
              aria-hidden="true"
            ></span>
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
