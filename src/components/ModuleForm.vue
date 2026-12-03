<script setup lang="ts">
import { reactive, ref, useId } from 'vue'
import { MAX_DAYS, useScheduler } from '../composables/useScheduler'
import { ROLES } from '../domain/types'
import NumberField from './NumberField.vue'
import { ROLE_STYLES } from './roleStyles'

const scheduler = useScheduler()
const headingId = useId()
const nameId = useId()
const dayIds = Object.fromEntries(ROLES.map(role => [role, useId()]))
const DAY_LABELS = { design: '設計（天）', be: '後端（天）', fe: '前端（天）', qa: 'QA（天）' }

const draft = reactive({ name: '', design: 5, be: 5, fe: 5, qa: 3, blockers: [] as string[] })
const error = ref('')

function submit() {
  error.value = scheduler.addModule(draft) ?? ''
  if (!error.value) {
    draft.name = ''
    draft.blockers = []
  }
}
</script>

<template>
  <section class="module-form card">
    <h2 :id="headingId" class="card-title">
      <span class="title-mark bg-positive h-5 w-1.5 rounded-full" aria-hidden="true"></span>
      新增工作項目
    </h2>

    <form :aria-labelledby="headingId" class="space-y-3.5" novalidate @submit.prevent="submit">
      <div>
        <label :for="nameId" class="field-label">名稱</label>
        <input
          :id="nameId"
          v-model="draft.name"
          type="text"
          required
          placeholder="例如：會員登入、金流串接…"
          class="field w-full"
        />
      </div>

      <div class="grid grid-cols-4 gap-1.5">
        <div v-for="role in ROLES" :key="role">
          <label :for="dayIds[role]" class="mb-1 block text-[11px] font-medium" :class="ROLE_STYLES[role].text">{{
            DAY_LABELS[role]
          }}</label>
          <NumberField
            :id="dayIds[role]"
            v-model="draft[role]"
            :min="0"
            :max="MAX_DAYS"
            class="field w-full px-1.5 text-center font-semibold"
          />
        </div>
      </div>

      <fieldset>
        <legend class="field-label">前置阻擋（要等哪些項目）</legend>
        <div
          class="rounded-inset border-line bg-sunken text-ink-mid max-h-32 space-y-1 overflow-y-auto border p-2 text-xs"
        >
          <p v-if="scheduler.state.modules.length === 0" class="text-muted italic">目前沒有其他工作項目</p>
          <label
            v-for="m in scheduler.state.modules"
            :key="m.id"
            class="hover:bg-sunken-strong flex cursor-pointer items-center gap-2 rounded p-1"
          >
            <input v-model="draft.blockers" type="checkbox" :value="m.id" class="accent-primary" />
            <span class="truncate font-medium">{{ m.name }}</span>
            <span class="text-muted ml-auto shrink-0 text-[10px]" aria-hidden="true"
              >設{{ m.design }}／後{{ m.be }}／前{{ m.fe }}／驗{{ m.qa }}</span
            >
          </label>
        </div>
      </fieldset>

      <p v-if="error" role="alert" class="text-critical-ink text-xs font-medium">{{ error }}</p>

      <button type="submit" class="btn btn-primary w-full py-2.5">加入排程</button>
    </form>
  </section>
</template>
