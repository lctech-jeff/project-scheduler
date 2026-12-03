<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useScheduler } from '../composables/useScheduler'
import { formatMonthDay } from '../domain/calendar'

const scheduler = useScheduler()
const newDate = ref('')
const newName = ref('')
const error = ref('')
const notice = ref('')
const headingId = useId()
const dateId = useId()
const nameId = useId()

const byYear = computed(() => {
  const groups = new Map<string, { date: string; name: string }[]>()
  for (const holiday of scheduler.state.holidays) {
    const year = holiday.date.slice(0, 4)
    groups.set(year, [...(groups.get(year) ?? []), holiday])
  }
  return [...groups.entries()]
})

function add() {
  notice.value = ''
  error.value = scheduler.addHoliday(newDate.value, newName.value) ?? ''
  if (!error.value) {
    newDate.value = ''
    newName.value = ''
  }
}

function addTaiwan() {
  error.value = ''
  const added = scheduler.addTaiwanHolidays()
  notice.value = added > 0 ? `已加入 ${added} 天台灣國定假日` : '台灣國定假日都已經在清單中'
}
</script>

<template>
  <section :aria-labelledby="headingId" class="rounded-xl border border-rose-100 bg-rose-50/50 p-3">
    <div class="mb-2 flex items-center justify-between gap-2">
      <h3 :id="headingId" class="text-xs font-semibold text-rose-900">
        國定假日／排除日（{{ scheduler.state.holidays.length }}）
      </h3>
      <button type="button" class="btn btn-ghost-rose" @click="addTaiwan">加入台灣國定假日</button>
    </div>

    <div class="mb-2 grid grid-cols-[minmax(0,1fr)_auto] gap-1.5">
      <label :for="dateId" class="sr-only">排除日期</label>
      <input :id="dateId" v-model="newDate" type="date" class="field col-span-2 text-xs" />
      <label :for="nameId" class="sr-only">名稱（選填）</label>
      <input :id="nameId" v-model="newName" type="text" placeholder="名稱（選填）" class="field min-w-0 text-xs" />
      <button type="button" class="btn btn-rose" @click="add">新增排除日</button>
    </div>
    <p v-if="error" role="alert" class="mb-2 text-xs text-rose-700">{{ error }}</p>
    <p role="status" class="text-xs text-slate-600" :class="{ 'mb-2': notice }">{{ notice }}</p>

    <p v-if="byYear.length === 0" class="text-xs text-slate-500 italic">尚未設定排除日</p>
    <div v-else class="max-h-32 space-y-1.5 overflow-y-auto pr-1">
      <div v-for="[year, holidays] in byYear" :key="year" class="flex flex-wrap items-center gap-1">
        <span class="w-9 shrink-0 text-[11px] font-semibold text-rose-900/70">{{ year }}</span>
        <ul :aria-label="`${year} 年排除日`" class="contents">
          <li
            v-for="holiday in holidays"
            :key="holiday.date"
            class="inline-flex items-center gap-1 rounded border border-rose-200 bg-white py-0.5 pr-0.5 pl-1.5 text-[11px] text-rose-800"
            :title="`${holiday.date} ${holiday.name}`"
          >
            <span>{{ formatMonthDay(holiday.date) }} {{ holiday.name }}</span>
            <button
              type="button"
              class="grid size-5 place-items-center rounded text-rose-400 hover:bg-rose-50 hover:text-rose-700"
              :aria-label="`移除 ${holiday.date} ${holiday.name}`"
              @click="scheduler.removeHoliday(holiday.date)"
            >
              <span aria-hidden="true">×</span>
            </button>
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>
