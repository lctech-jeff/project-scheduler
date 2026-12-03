<script setup lang="ts">
defineProps<{
  totalDays: number
  endDate: string
  bottleneck: string
  manDays: number
}>()
</script>

<!-- 放在深藍頁首裡，像站牌上的資訊欄：手機兩欄、桌機四欄，欄與欄之間用線隔開 -->
<template>
  <div class="border-chrome-line grid grid-cols-2 border-t sm:grid-cols-4">
    <div role="group" aria-label="預估總工作天" class="py-3 pr-4">
      <p class="text-chrome-muted text-xs">預估總工作天</p>
      <p class="text-on-chrome mt-0.5 text-3xl font-bold">
        <span>{{ totalDays }}</span> <span class="text-chrome-muted text-xs font-normal">天</span>
      </p>
    </div>
    <div role="group" aria-label="預計完工日" class="border-chrome-line border-l py-3 pl-4">
      <p class="text-chrome-muted text-xs">預計完工日</p>
      <p class="text-on-chrome mt-0.5 text-3xl font-bold whitespace-nowrap">{{ endDate }}</p>
    </div>
    <div
      role="group"
      aria-label="負擔最重的角色"
      class="border-chrome-line border-t py-3 pr-4 sm:border-t-0 sm:border-l sm:pl-4"
    >
      <p class="text-chrome-muted text-xs">負擔最重的角色</p>
      <p class="text-on-chrome mt-0.5 text-3xl font-bold whitespace-nowrap">{{ bottleneck }}</p>
    </div>
    <div role="group" aria-label="總人天" class="border-chrome-line border-t border-l py-3 pl-4 sm:border-t-0">
      <p class="text-chrome-muted text-xs">總人天</p>
      <p class="text-on-chrome mt-0.5 text-3xl font-bold">
        <span>{{ manDays }}</span> <span class="text-chrome-muted text-xs font-normal">人天</span>
      </p>
    </div>
  </div>
</template>
