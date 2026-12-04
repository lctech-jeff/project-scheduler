<script setup lang="ts">
/**
 * 時刻表版面：排程結果是主角。KPI 在深藍頁首，甘特圖滿版放在最上面，接著是前置阻擋關係圖，
 * 設定、新增與清單排成三欄放在下面。內容由 App.vue 以 slot 傳入。
 */
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <header class="bg-chrome text-on-chrome">
      <div class="mx-auto max-w-7xl px-4 pt-5 sm:px-6 lg:px-8">
        <div class="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
          <div class="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h1 class="text-2xl font-bold tracking-tight">開發工作排程器</h1>
            <p class="text-chrome-muted text-sm">設計 → 後端／前端並行 → 驗收，依人力上限自動排程</p>
          </div>
          <div class="flex items-center gap-2"><slot name="actions" /></div>
        </div>
        <div class="mt-4"><slot name="kpi" /></div>
      </div>
    </header>

    <div class="mx-auto w-full max-w-7xl space-y-2 px-4 pt-4 empty:hidden sm:px-6 lg:px-8"><slot name="notices" /></div>

    <main class="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <slot name="alert" />
      <slot name="gantt" />
      <slot name="relations" />
      <div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <slot name="settings" />
        <slot name="form" />
        <slot name="list" />
      </div>
      <slot name="table" />
    </main>
  </div>
</template>
