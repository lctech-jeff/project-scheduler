import type { Role } from '../domain/types'

/** 各角色在甘特圖、標籤與表格用的顏色 */
export const ROLE_STYLES: Record<Role, { bar: string; chip: string; text: string; icon: string }> = {
  design: { bar: 'bg-sky-500', chip: 'bg-sky-50 border-sky-200 text-sky-800', text: 'text-sky-700', icon: '🎨' },
  be: {
    bar: 'bg-indigo-600',
    chip: 'bg-indigo-50 border-indigo-200 text-indigo-800',
    text: 'text-indigo-700',
    icon: '⚙️',
  },
  fe: {
    bar: 'bg-violet-500',
    chip: 'bg-violet-50 border-violet-200 text-violet-800',
    text: 'text-violet-700',
    icon: '🖥️',
  },
  qa: {
    bar: 'bg-emerald-500',
    chip: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    text: 'text-emerald-700',
    icon: '✅',
  },
}

export const STAGE_LABELS: Record<Role, string> = {
  design: '設計',
  be: '後端',
  fe: '前端',
  qa: '驗收',
}
