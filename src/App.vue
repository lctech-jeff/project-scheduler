<script setup lang="ts">
import { computed, provide, ref, useId, watch } from 'vue'
import AppLayout from './components/AppLayout.vue'
import BlockerGraph from './components/BlockerGraph.vue'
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
const relationsHeadingId = useId()
const tableHeadingId = useId()
const showRestored = ref(scheduler.restoredFromStorage)

/** 甘特圖與關係圖共用的選取項目 */
const selectedId = ref<string | null>(null)
// 選取的項目被刪掉就取消選取：範例項目的 id 固定，只遮住不清掉的話，載入範例後選取會跑回來
watch(
  () => scheduler.state.modules.some(m => m.id === selectedId.value),
  exists => {
    if (!exists) selectedId.value = null
  },
)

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
  <AppLayout>
    <template #actions>
      <button type="button" class="btn btn-chrome" @click="sampleDialog?.open()">載入範例專案</button>
      <button type="button" class="btn btn-chrome-danger" @click="clearDialog?.open()">清空全部</button>
    </template>

    <template #notices>
      <p
        v-if="!scheduler.storageWritable.value"
        role="status"
        class="rounded-inset border-caution-line bg-caution-soft text-caution-ink border px-4 py-2.5 text-sm"
      >
        這個瀏覽器不允許儲存資料，重新整理後設定會消失。需要保留時請用「複製模組 CSV」備份。
      </p>
      <div
        v-if="showRestored"
        class="rounded-inset border-line bg-surface text-ink-soft flex items-center justify-between gap-2 border px-4 py-2 text-sm"
      >
        <p role="status">已還原上次儲存的排程</p>
        <button type="button" class="text-muted hover:text-ink text-xs" @click="showRestored = false">知道了</button>
      </div>
    </template>

    <template #settings><SettingsPanel /></template>
    <template #form><ModuleForm /></template>
    <template #list><ModuleList /></template>

    <template #alert>
      <p
        v-if="!scheduler.outcome.value.ok"
        role="alert"
        class="rounded-inset border-critical-line bg-critical-soft text-critical-ink border px-4 py-3 text-sm"
      >
        前置阻擋形成循環，無法排程：{{ cycleNames }}。請在前置阻擋關係圖或模組清單移除其中一個阻擋。
      </p>
    </template>

    <template #kpi><KpiCards v-bind="kpi" /></template>

    <template #gantt>
      <section :aria-labelledby="ganttHeadingId" class="card">
        <div class="mb-4 flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h2 :id="ganttHeadingId" class="text-ink text-base font-bold">排程甘特圖</h2>
            <p class="text-muted text-xs">每一欄是一個工作天，放假的日子不列出；點項目名稱標出它的前置與下游</p>
          </div>
          <ul class="flex flex-wrap items-center gap-3 text-xs font-medium" aria-label="圖例">
            <li v-for="role in ROLES" :key="role" class="flex items-center gap-1.5">
              <span
                class="inline-block h-1.5 w-[18px] rounded-full"
                :class="ROLE_STYLES[role].bar"
                aria-hidden="true"
              ></span
              >{{ STAGE_LABELS[role] }}
            </li>
          </ul>
        </div>
        <GanttChart
          v-if="scheduler.outcome.value.ok"
          v-model:selected="selectedId"
          :modules="scheduler.state.modules"
          :schedule="scheduler.outcome.value.schedule"
          :dates="scheduler.dates.value"
          :priority-count="scheduler.state.priorityCount"
        />
      </section>
    </template>

    <template #relations>
      <section :aria-labelledby="relationsHeadingId" class="card">
        <div class="mb-4">
          <h2 :id="relationsHeadingId" class="text-ink text-base font-bold">前置阻擋關係圖</h2>
          <p class="text-muted text-xs">箭頭從前置指向在等它的項目；點項目後勾選它要等誰、誰在等它</p>
        </div>
        <BlockerGraph v-model:selected="selectedId" />
      </section>
    </template>

    <template #table>
      <section :aria-labelledby="tableHeadingId" class="card">
        <div class="mb-4 flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-center">
          <h2 :id="tableHeadingId" class="text-ink text-base font-bold">各模組詳細日程表</h2>
          <CopyButton label="複製日程 CSV" :get-text="scheduler.scheduleCsv" />
        </div>
        <ScheduleTable
          v-if="scheduler.outcome.value.ok"
          :modules="scheduler.state.modules"
          :schedule="scheduler.outcome.value.schedule"
          :dates="scheduler.dates.value"
        />
      </section>
    </template>
  </AppLayout>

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
</template>
