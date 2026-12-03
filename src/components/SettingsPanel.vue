<script setup lang="ts">
import { useId } from 'vue'
import { MAX_CAPACITY, useScheduler } from '../composables/useScheduler'
import { ROLES } from '../domain/types'
import HolidayEditor from './HolidayEditor.vue'
import NumberField from './NumberField.vue'
import { ROLE_STYLES, STAGE_LABELS } from './roleStyles'

const scheduler = useScheduler()
const headingId = useId()
const startId = useId()
const weekId = useId()
const modeId = useId()
const capacityIds = Object.fromEntries(ROLES.map(role => [role, useId()]))

function onStartDate(event: Event) {
  scheduler.setStartDate((event.target as HTMLInputElement).value)
}
</script>

<template>
  <section :aria-labelledby="headingId" class="settings-panel card">
    <h2 :id="headingId" class="card-title">
      <span class="title-mark bg-primary-bright h-5 w-1.5 rounded-full" aria-hidden="true"></span>
      排程設定
    </h2>

    <div class="mb-4 grid grid-cols-2 gap-3">
      <div>
        <label :for="startId" class="field-label">專案起始日</label>
        <input
          :id="startId"
          type="date"
          required
          :value="scheduler.state.startDate"
          class="field w-full"
          @input="onStartDate"
        />
      </div>
      <div>
        <label :for="weekId" class="field-label">工作制</label>
        <select :id="weekId" v-model="scheduler.state.workWeek" class="field w-full">
          <option value="five">週休二日</option>
          <option value="six">週休一日（只排除週日）</option>
        </select>
      </div>
    </div>

    <HolidayEditor class="mb-4" />

    <fieldset class="mb-4">
      <legend class="field-label">各角色同時處理上限（人）</legend>
      <div class="grid grid-cols-4 gap-2">
        <div v-for="role in ROLES" :key="role" class="rounded-inset border p-2" :class="ROLE_STYLES[role].chip">
          <label :for="capacityIds[role]" class="mb-1 block text-center text-xs font-semibold">
            <span aria-hidden="true">{{ ROLE_STYLES[role].icon }}</span>
            {{ role === 'qa' ? 'QA' : STAGE_LABELS[role] }}
          </label>
          <NumberField
            :id="capacityIds[role]"
            :model-value="scheduler.state.capacity[role]"
            :min="1"
            :max="MAX_CAPACITY"
            class="field w-full text-center font-bold"
            @update:model-value="scheduler.setCapacity(role, $event)"
          />
        </div>
      </div>
    </fieldset>

    <div>
      <label :for="modeId" class="field-label">跨模組阻擋解除時機</label>
      <select :id="modeId" v-model="scheduler.state.mode" class="field w-full">
        <option value="fast_track">重疊式開發（同階段接力）</option>
        <option value="strict">嚴格瀑布流（等前置驗收完成）</option>
      </select>
      <p class="text-muted mt-1.5 text-[11px] leading-relaxed">
        <template v-if="scheduler.state.mode === 'fast_track'">
          前置模組的設計完成，下游設計就能開始；後端、前端、驗收也各自等前置模組的同一階段。
        </template>
        <template v-else>前置模組全部驗收完成後，下游模組才開始任何階段。</template>
      </p>
    </div>
  </section>
</template>
