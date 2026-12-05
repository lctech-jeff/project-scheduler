<script setup lang="ts">
import { RELATION_LABELS, type BlockerRelation } from '../domain/blockers'

defineProps<{ relation: BlockerRelation }>()

// 直接關係用實心與外框區分方向，間接關係一律用淺灰
const TAG_STYLES: Record<BlockerRelation, string> = {
  blocker: 'border-primary bg-primary text-on-primary',
  dependent: 'border-primary bg-surface text-ink',
  'indirect-blocker': 'border-transparent bg-sunken-strong text-ink-soft',
  'indirect-dependent': 'border-transparent bg-sunken-strong text-ink-soft',
}
</script>

<!-- 選取一個項目後，標在其他項目名稱旁的關係；放在名稱按鈕裡，螢幕閱讀器會連同名稱一起念 -->
<template>
  <span
    class="rounded-inset shrink-0 border px-1 py-px text-[10px] leading-tight font-bold whitespace-nowrap"
    :class="TAG_STYLES[relation]"
    >{{ RELATION_LABELS[relation] }}</span
  >
</template>
