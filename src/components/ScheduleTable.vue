<script setup lang="ts">
import { computed } from 'vue'
import { formatMonthDay, formatSpan } from '../domain/calendar'
import { moduleDateRange } from '../domain/report'
import { ROLES, type Schedule, type WorkModule } from '../domain/types'
import { ROLE_STYLES, STAGE_LABELS } from './roleStyles'

const props = defineProps<{
  modules: WorkModule[]
  schedule: Schedule
  dates: string[]
}>()

const rows = computed(() => {
  const nameOf = new Map(props.modules.map(m => [m.id, m.name]))
  return props.modules.map((module, index) => {
    const scheduled = props.schedule.modules[index]!
    const range = moduleDateRange(scheduled, props.dates)
    return {
      id: module.id,
      name: module.name,
      blockers: module.blockers.map(id => nameOf.get(id)).filter(name => name !== undefined),
      stages: ROLES.map(role => ({ role, text: formatSpan(props.dates, scheduled.spans[role]) })),
      range,
      critical: scheduled.critical,
    }
  })
})
</script>

<template>
  <div class="overflow-x-auto">
    <table class="w-full min-w-[56rem] border-collapse text-left text-sm">
      <caption class="sr-only">
        各模組詳細日程表
      </caption>
      <thead>
        <tr class="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
          <th scope="col" class="rounded-tl-lg px-3 py-3 whitespace-nowrap">工作項目</th>
          <th scope="col" class="px-3 py-3 whitespace-nowrap">前置阻擋</th>
          <th
            v-for="role in ROLES"
            :key="role"
            scope="col"
            class="px-3 py-3 whitespace-nowrap"
            :class="ROLE_STYLES[role].text"
          >
            <span aria-hidden="true">{{ ROLE_STYLES[role].icon }}</span> {{ STAGE_LABELS[role] }}
          </th>
          <th scope="col" class="px-3 py-3 whitespace-nowrap">總跨度</th>
          <th scope="col" class="rounded-tr-lg px-3 py-3 text-right whitespace-nowrap">路徑</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100 text-xs sm:text-sm">
        <tr v-if="rows.length === 0">
          <td colspan="8" class="py-8 text-center text-xs text-slate-500">尚無排程資料</td>
        </tr>
        <tr v-for="row in rows" :key="row.id" class="transition hover:bg-slate-50/80">
          <th scope="row" class="max-w-56 min-w-36 px-3 py-3 font-bold text-slate-800">{{ row.name }}</th>
          <td class="min-w-24 px-3 py-3 text-xs text-slate-600">{{ row.blockers.join('、') || '-' }}</td>
          <td
            v-for="stage in row.stages"
            :key="stage.role"
            class="px-3 py-3 text-xs font-medium whitespace-nowrap"
            :class="ROLE_STYLES[stage.role].text"
          >
            {{ stage.text }}
          </td>
          <td class="px-3 py-3 text-xs whitespace-nowrap text-slate-700">
            <template v-if="row.range">
              <span class="font-semibold">{{ row.range.calendarDays }} 天</span>
              <span class="block text-[11px] text-slate-500"
                >{{ formatMonthDay(row.range.first) }} ~ {{ formatMonthDay(row.range.last) }}</span
              >
            </template>
            <template v-else>-</template>
          </td>
          <td class="px-3 py-3 text-right whitespace-nowrap">
            <span
              class="inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
              :class="row.critical ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-600'"
            >
              {{ row.critical ? '關鍵路徑' : '一般路徑' }}
            </span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
