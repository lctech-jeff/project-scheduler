<script setup lang="ts">
import { computed } from 'vue'
import { formatMonthDay, formatSpan } from '../domain/calendar'
import { ROLES, type Role, type Schedule, type WorkModule } from '../domain/types'
import { ROLE_STYLES, STAGE_LABELS } from './roleStyles'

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

<template>
  <div v-if="totalDays === 0" class="py-12 text-center text-xs text-slate-500">新增工作項目後會在這裡畫出甘特圖</div>
  <div v-else class="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50/50">
    <div :style="{ minWidth: `${LABEL_WIDTH + totalDays * dayWidth}px` }">
      <div class="sticky top-0 z-20 flex border-b border-slate-200 bg-slate-100">
        <div
          class="sticky left-0 z-30 flex shrink-0 items-center border-r border-slate-200 bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700"
          :style="{ width: `${LABEL_WIDTH}px` }"
        >
          工作項目／工作天
        </div>
        <div class="flex">
          <div
            v-for="day in days"
            :key="day.index"
            class="shrink-0 border-r border-slate-200 py-1.5 text-center select-none"
            :class="{ 'border-l-2 border-l-slate-300 bg-indigo-50/60': day.newWeek && day.index > 0 }"
            :style="{ width: `${dayWidth}px` }"
            :title="`第 ${day.index + 1} 個工作天（${day.date}）`"
          >
            <div class="text-[10px] leading-tight font-bold text-slate-600">D{{ day.index + 1 }}</div>
            <div class="mt-0.5 text-[9px] leading-tight text-slate-500">{{ day.label }}</div>
          </div>
        </div>
      </div>

      <div
        v-for="row in rows"
        :key="row.id"
        class="flex border-b border-slate-200/80 transition hover:bg-slate-100/60"
        :style="{ height: `${row.height}px` }"
      >
        <div
          class="sticky left-0 z-10 flex shrink-0 items-center gap-1.5 border-r border-slate-200 bg-white/95 px-3 backdrop-blur-sm"
          :style="{ width: `${LABEL_WIDTH}px` }"
        >
          <span
            class="size-2 shrink-0 rounded-full"
            :class="row.critical ? 'bg-rose-500' : 'bg-slate-300'"
            :title="row.critical ? '關鍵路徑' : '一般路徑'"
            aria-hidden="true"
          ></span>
          <span class="truncate text-xs font-semibold text-slate-800" :title="row.name">{{ row.name }}</span>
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
            class="absolute flex items-center justify-center overflow-hidden rounded-md px-1 text-[10px] font-semibold whitespace-nowrap text-white shadow-sm transition hover:brightness-110"
            :class="[ROLE_STYLES[bar.role].bar, { 'ring-2 ring-rose-500 ring-offset-1': bar.critical }]"
            :style="{ left: `${bar.left}px`, width: `${bar.width}px`, top: `${bar.top}px`, height: `${bar.height}px` }"
          >
            {{ bar.text }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
