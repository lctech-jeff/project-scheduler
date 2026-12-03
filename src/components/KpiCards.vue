<script setup lang="ts">
defineProps<{
  totalDays: number
  endDate: string
  bottleneck: string
  manDays: number
}>()
</script>

<template>
  <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
    <div role="group" aria-label="預估總工作天" class="card p-4">
      <p class="text-xs font-medium text-slate-500">預估總工作天</p>
      <p class="mt-1 text-2xl font-bold text-slate-900">
        <span>{{ totalDays }}</span> <span class="text-xs font-normal text-slate-500">天</span>
      </p>
    </div>
    <div role="group" aria-label="預計完工日" class="card p-4">
      <p class="text-xs font-medium text-slate-500">預計完工日</p>
      <p class="mt-1.5 text-base font-bold whitespace-nowrap text-indigo-600 tabular-nums">{{ endDate }}</p>
    </div>
    <div role="group" aria-label="負擔最重的角色" class="card p-4">
      <p class="text-xs font-medium text-slate-500">負擔最重的角色</p>
      <p class="mt-1.5 text-base font-bold whitespace-nowrap text-amber-600">{{ bottleneck }}</p>
    </div>
    <div role="group" aria-label="總人天" class="card p-4">
      <p class="text-xs font-medium text-slate-500">總人天</p>
      <p class="mt-1 text-2xl font-bold text-emerald-600">
        <span>{{ manDays }}</span> <span class="text-xs font-normal text-slate-500">人天</span>
      </p>
    </div>
  </div>
</template>
