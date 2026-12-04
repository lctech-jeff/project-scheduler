<script setup lang="ts">
defineProps<{ rank: number }>()
</script>

<!-- 優先項目的名次，畫成站牌上的路線編號；螢幕閱讀器念「優先第 N」 -->
<template>
  <span
    class="rounded-inset bg-chrome text-on-chrome inline-grid h-5 min-w-5 shrink-0 place-items-center px-1 text-[11px] leading-none font-bold"
  >
    <span aria-hidden="true">{{ rank }}</span>
    <span class="sr-only">優先第 {{ rank }}</span>
  </span>
</template>
