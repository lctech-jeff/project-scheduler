<script setup lang="ts">
import { computed, provide, ref, useId } from 'vue'
import ConfirmDialog from './components/ConfirmDialog.vue'
import CopyButton from './components/CopyButton.vue'
import GanttChart from './components/GanttChart.vue'
import KpiCards from './components/KpiCards.vue'
import ModuleForm from './components/ModuleForm.vue'
import ModuleList from './components/ModuleList.vue'
import { ROLE_STYLES, STAGE_LABELS } from './components/roleStyles'
import ScheduleTable from './components/ScheduleTable.vue'
import SettingsPanel from './components/SettingsPanel.vue'
import { createScheduler, schedulerKey, type StorageLike } from './composables/useScheduler'
import { ROLES } from './domain/types'

const props = defineProps<{
  storage?: StorageLike
  today: string
}>()

const scheduler = createScheduler(props.storage, props.today)
provide(schedulerKey, scheduler)

const clearDialog = ref<InstanceType<typeof ConfirmDialog>>()
const sampleDialog = ref<InstanceType<typeof ConfirmDialog>>()
const ganttHeadingId = useId()
const tableHeadingId = useId()
const showRestored = ref(scheduler.restoredFromStorage)

const cycleNames = computed(() => {
  const outcome = scheduler.outcome.value
  if (outcome.ok) return ''
  return [...outcome.cycle, outcome.cycle[0]!].map(scheduler.nameOf).join(' → ')
})

const kpi = computed(() => {
  const outcome = scheduler.outcome.value
  const totalDays = outcome.ok ? outcome.schedule.totalDays : 0
  const { manDays, bottleneck } = scheduler.workload.value
  return {
    totalDays,
    endDate: totalDays > 0 ? (scheduler.dates.value[totalDays - 1] ?? '-') : '-',
    bottleneck: bottleneck
      ? `${ROLE_STYLES[bottleneck].icon} ${bottleneck === 'qa' ? 'QA' : STAGE_LABELS[bottleneck]}`
      : '-',
    manDays,
  }
})
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <header class="sticky top-0 z-40 bg-slate-900 text-white shadow-md">
      <div
        class="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-4 sm:flex-row sm:px-6 lg:px-8"
      >
        <div class="flex items-center gap-3">
          <div class="rounded-lg bg-indigo-500 p-2 shadow-inner" aria-hidden="true">
            <svg class="size-6" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h7M4 12h11M4 18h5M14 6h6M18 12h2M12 18h8" />
            </svg>
          </div>
          <div>
            <h1 class="text-xl font-bold tracking-tight">開發工作排程器</h1>
            <p class="text-xs text-slate-400">設計 → 後端／前端並行 → QA 驗收，依人力上限與前置阻擋自動排程</p>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" class="btn btn-dark" @click="sampleDialog?.open()">載入範例專案</button>
          <button type="button" class="btn btn-dark-danger" @click="clearDialog?.open()">清空全部</button>
        </div>
      </div>
    </header>

    <div class="mx-auto w-full max-w-7xl space-y-2 px-4 pt-4 empty:hidden sm:px-6 lg:px-8">
      <p
        v-if="!scheduler.storageWritable.value"
        role="status"
        class="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900"
      >
        這個瀏覽器不允許儲存資料，重新整理後設定會消失。需要保留時請用「複製模組 CSV」備份。
      </p>
      <div
        v-if="showRestored"
        class="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm text-slate-600"
      >
        <p role="status">已還原上次儲存的排程</p>
        <button type="button" class="text-xs text-slate-500 hover:text-slate-800" @click="showRestored = false">
          知道了
        </button>
      </div>
    </div>

    <main
      class="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[22rem_minmax(0,1fr)] lg:px-8"
    >
      <div class="space-y-6">
        <SettingsPanel />
        <ModuleForm />
        <ModuleList />
      </div>

      <div class="min-w-0 space-y-6">
        <p
          v-if="!scheduler.outcome.value.ok"
          role="alert"
          class="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          前置阻擋形成循環，無法排程：{{ cycleNames }}。請在模組清單移除其中一個阻擋。
        </p>

        <KpiCards v-bind="kpi" />

        <section :aria-labelledby="ganttHeadingId" class="card">
          <div class="mb-4 flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <h2 :id="ganttHeadingId" class="text-base font-bold text-slate-800">排程甘特圖</h2>
              <p class="text-xs text-slate-500">以工作天為單位；紅框是關鍵路徑上的工作，延誤會直接推遲完工日</p>
            </div>
            <ul class="flex flex-wrap items-center gap-3 text-xs font-medium" aria-label="圖例">
              <li v-for="role in ROLES" :key="role" class="flex items-center gap-1.5">
                <span class="inline-block size-3 rounded-sm" :class="ROLE_STYLES[role].bar" aria-hidden="true"></span
                >{{ STAGE_LABELS[role] }}
              </li>
              <li class="flex items-center gap-1.5">
                <span class="inline-block size-3 rounded-sm ring-2 ring-rose-500" aria-hidden="true"></span>關鍵路徑
              </li>
            </ul>
          </div>
          <GanttChart
            v-if="scheduler.outcome.value.ok"
            :modules="scheduler.state.modules"
            :schedule="scheduler.outcome.value.schedule"
            :dates="scheduler.dates.value"
          />
        </section>

        <section :aria-labelledby="tableHeadingId" class="card">
          <div class="mb-4 flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-center">
            <h2 :id="tableHeadingId" class="text-base font-bold text-slate-800">各模組詳細日程表</h2>
            <CopyButton label="複製日程 CSV" :get-text="scheduler.scheduleCsv" />
          </div>
          <ScheduleTable
            v-if="scheduler.outcome.value.ok"
            :modules="scheduler.state.modules"
            :schedule="scheduler.outcome.value.schedule"
            :dates="scheduler.dates.value"
          />
        </section>
      </div>
    </main>

    <ConfirmDialog
      ref="clearDialog"
      title="要清空所有工作項目嗎？"
      message="模組清單與前置阻擋會全部刪除，排程設定與排除日會保留。清空前可以先用「複製模組 CSV」備份。"
      confirm-label="清空"
      @confirm="scheduler.clearModules()"
    />
    <ConfirmDialog
      ref="sampleDialog"
      title="要用範例資料取代目前的清單嗎？"
      message="目前的模組清單會被三個範例工作項目取代。需要保留時請先用「複製模組 CSV」備份。"
      confirm-label="載入範例"
      @confirm="scheduler.loadSample()"
    />
  </div>
</template>
