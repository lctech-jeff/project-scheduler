<script setup lang="ts">
defineProps<{
  totalDays: number
  endDate: string
  bottleneck: string
  manDays: number
}>()
</script>

<template>
  <div class="kpi-grid grid grid-cols-2 gap-3 sm:grid-cols-4">
    <div role="group" aria-label="預估總工作天" class="kpi card p-4">
      <p class="kpi-label text-muted text-xs font-medium">預估總工作天</p>
      <p class="kpi-value font-display text-ink-strong mt-1 text-2xl font-bold">
        <span>{{ totalDays }}</span> <span class="kpi-unit text-muted text-xs font-normal">天</span>
      </p>
    </div>
    <div role="group" aria-label="預計完工日" class="kpi card p-4">
      <p class="kpi-label text-muted text-xs font-medium">預計完工日</p>
      <p class="kpi-value font-display text-primary mt-1.5 text-base font-bold whitespace-nowrap tabular-nums">
        {{ endDate }}
      </p>
    </div>
    <div role="group" aria-label="負擔最重的角色" class="kpi card p-4">
      <p class="kpi-label text-muted text-xs font-medium">負擔最重的角色</p>
      <p class="kpi-value font-display text-caution-strong mt-1.5 text-base font-bold whitespace-nowrap">
        {{ bottleneck }}
      </p>
    </div>
    <div role="group" aria-label="總人天" class="kpi card p-4">
      <p class="kpi-label text-muted text-xs font-medium">總人天</p>
      <p class="kpi-value font-display text-positive mt-1 text-2xl font-bold">
        <span>{{ manDays }}</span> <span class="kpi-unit text-muted text-xs font-normal">人天</span>
      </p>
    </div>
  </div>
</template>
