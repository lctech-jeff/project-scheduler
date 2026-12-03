<script setup lang="ts">
import { ref, useId } from 'vue'

defineProps<{
  title: string
  message: string
  confirmLabel: string
}>()

const emit = defineEmits<{ confirm: [] }>()

const dialog = ref<HTMLDialogElement>()
const titleId = useId()

function open() {
  dialog.value?.showModal()
}

function cancel() {
  dialog.value?.close()
}

function confirm() {
  dialog.value?.close()
  emit('confirm')
}

defineExpose({ open })
</script>

<template>
  <dialog ref="dialog" :aria-labelledby="titleId" class="confirm-dialog">
    <h1 :id="titleId" class="text-ink-strong text-base font-bold">{{ title }}</h1>
    <p class="text-ink-soft mt-2 text-sm">{{ message }}</p>
    <div class="mt-5 flex justify-end gap-2">
      <!-- 危險操作的預設焦點放在安全的選項 -->
      <button type="button" class="btn btn-secondary" autofocus @click="cancel">取消</button>
      <button type="button" class="btn btn-danger" @click="confirm">{{ confirmLabel }}</button>
    </div>
  </dialog>
</template>
