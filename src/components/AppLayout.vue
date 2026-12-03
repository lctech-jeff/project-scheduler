<script setup lang="ts">
/** 頁首與兩欄版面：左欄放輸入，右欄放排程結果。內容由 App.vue 以 slot 傳入 */
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <header class="bg-chrome text-on-chrome sticky top-0 z-40 shadow-md">
      <div
        class="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-4 sm:flex-row sm:px-6 lg:px-8"
      >
        <div class="flex items-center gap-3">
          <div class="rounded-control bg-primary-bright p-2 shadow-inner" aria-hidden="true">
            <svg class="size-6" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h7M4 12h11M4 18h5M14 6h6M18 12h2M12 18h8" />
            </svg>
          </div>
          <div>
            <h1 class="font-display text-xl font-bold tracking-tight">開發工作排程器</h1>
            <p class="text-chrome-muted text-xs">設計 → 後端／前端並行 → QA 驗收，依人力上限與前置阻擋自動排程</p>
          </div>
        </div>
        <div class="flex items-center gap-2"><slot name="actions" /></div>
      </div>
    </header>

    <div class="mx-auto w-full max-w-7xl space-y-2 px-4 pt-4 empty:hidden sm:px-6 lg:px-8"><slot name="notices" /></div>

    <main
      class="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[22rem_minmax(0,1fr)] lg:px-8"
    >
      <div class="space-y-6">
        <slot name="settings" />
        <slot name="form" />
        <slot name="list" />
      </div>

      <div class="min-w-0 space-y-6">
        <slot name="alert" />
        <slot name="kpi" />
        <slot name="gantt" />
        <slot name="table" />
      </div>
    </main>
  </div>
</template>
