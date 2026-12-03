<script setup lang="ts">
import { clampInt } from '../composables/useScheduler'

const props = defineProps<{
  modelValue: number
  min: number
  max: number
}>()

const emit = defineEmits<{ 'update:modelValue': [value: number] }>()

// 欄位清空時先不改值，讓使用者可以重新輸入；離開欄位時還是空的就還原成目前的值
function onInput(event: Event) {
  const raw = (event.target as HTMLInputElement).value.trim()
  if (raw === '') return
  const value = Number(raw)
  if (Number.isFinite(value)) emit('update:modelValue', clampInt(value, props.min, props.max))
}

function onChange(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.value.trim() === '' || !Number.isFinite(Number(input.value))) input.value = String(props.modelValue)
}
</script>

<template>
  <input
    type="number"
    inputmode="numeric"
    :min="min"
    :max="max"
    step="1"
    :value="modelValue"
    @input="onInput"
    @change="onChange"
  />
</template>
