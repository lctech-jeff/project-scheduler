<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { copyText } from '../utils/clipboard'

const props = defineProps<{
  label: string
  getText: () => string
}>()

const message = ref('')
let timer: ReturnType<typeof setTimeout> | undefined

async function copy() {
  const text = props.getText()
  if (!text) return
  const ok = await copyText(text)
  clearTimeout(timer)
  message.value = ok ? '已複製' : '複製失敗：瀏覽器不允許存取剪貼簿'
  timer = setTimeout(() => (message.value = ''), 2500)
}

onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <span class="relative inline-flex items-center gap-2">
    <button type="button" class="btn btn-secondary" @click="copy">{{ label }}</button>
    <!-- 狀態文字放在按鈕外面，螢幕閱讀器才會讀出 -->
    <span
      role="status"
      class="text-xs font-medium text-emerald-700 transition-opacity"
      :class="message ? 'opacity-100' : 'opacity-0'"
    >
      {{ message }}
    </span>
  </span>
</template>
