import type { Role } from '../domain/types'

/** 各角色在甘特圖、標籤與表格用的顏色，色值在 style.css 的 --color-<角色> token */
export const ROLE_STYLES: Record<Role, { bar: string; chip: string; text: string; icon: string }> = {
  design: {
    bar: 'bg-design',
    chip: 'bg-design-soft border-design-line text-design-ink',
    text: 'text-design-ink',
    icon: '🎨',
  },
  be: { bar: 'bg-be', chip: 'bg-be-soft border-be-line text-be-ink', text: 'text-be-ink', icon: '⚙️' },
  fe: { bar: 'bg-fe', chip: 'bg-fe-soft border-fe-line text-fe-ink', text: 'text-fe-ink', icon: '🖥️' },
  qa: { bar: 'bg-qa', chip: 'bg-qa-soft border-qa-line text-qa-ink', text: 'text-qa-ink', icon: '✅' },
}

export const STAGE_LABELS: Record<Role, string> = {
  design: '設計',
  be: '後端',
  fe: '前端',
  qa: '驗收',
}
