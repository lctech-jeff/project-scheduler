import { formatSpan } from './calendar'
import { moduleDateRange } from './report'
import { findBlockerCycle } from './schedule'
import { ROLES, type Schedule, type WorkModule } from './types'

const MODULE_HEADER = ['模組名稱', '設計(天)', '後端(天)', '前端(天)', 'QA(天)', '前置阻擋', '優先順序']
const HEADER_FIRST_CELLS = new Set(['模組名稱', '工作項目'])

function escapeCell(value: string | number): string {
  const text = String(value)
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

function toCsvLine(cells: (string | number)[]): string {
  return cells.map(escapeCell).join(',')
}

/** 解析 CSV／TSV：支援引號包住的逗號、換行與跳脫的雙引號 */
function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        cell += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === delimiter) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += ch
    }
  }
  row.push(cell)
  rows.push(row)
  return rows
}

function toDays(cell: string | undefined): number {
  const value = Number.parseInt(cell ?? '', 10)
  return Number.isFinite(value) ? Math.max(0, value) : 0
}

/** priorityCount：清單前幾個模組是優先項目，最後一欄填它們的名次 */
export function modulesToCsv(modules: WorkModule[], priorityCount = 0): string {
  const nameOf = new Map(modules.map(m => [m.id, m.name]))
  const lines = modules.map((m, index) =>
    toCsvLine([
      m.name,
      ...ROLES.map(role => m[role]),
      m.blockers
        .map(id => nameOf.get(id))
        .filter(name => name !== undefined)
        .join('; '),
      index < priorityCount ? index + 1 : '',
    ]),
  )
  return [toCsvLine(MODULE_HEADER), ...lines].join('\n')
}

export type CsvImportResult =
  | { ok: true; modules: WorkModule[]; priorityCount: number; warnings: string[] }
  | { ok: false; error: string }

/**
 * 匯入模組清單：欄位依序是 名稱、設計、後端、前端、QA、前置阻擋（多項以分號分隔，填模組名稱）、
 * 優先順序（正整數，留空代表不設優先；沒有這一欄的舊格式全部不設優先）。
 * 優先項目依名次排到清單最前面，其他照原本的列順序。有 Tab 就當成 Google Sheets 複製的 TSV，否則當 CSV。
 */
export function parseModulesCsv(text: string, makeId: () => string): CsvImportResult {
  const delimiter = text.includes('\t') ? '\t' : ','
  const rows = parseDelimited(text.replace(/^﻿/, ''), delimiter)
  if (HEADER_FIRST_CELLS.has(rows[0]?.[0]?.trim() ?? '')) rows.shift()

  const items = rows.map(cells => ({ cells, name: cells[0]?.trim() ?? '' })).filter(item => item.name !== '')
  if (items.length === 0) return { ok: false, error: '沒有可匯入的模組資料' }

  const idByName = new Map<string, string>()
  for (const { name } of items) {
    if (idByName.has(name)) return { ok: false, error: `模組名稱重複：${name}` }
    idByName.set(name, makeId())
  }

  const warnings: string[] = []
  const parsed = items.map(({ cells, name }) => {
    const blockerNames = (cells[5] ?? '')
      .split(/[;；]/)
      .map(s => s.trim())
      .filter(Boolean)
    const blockers: string[] = []
    for (const blockerName of blockerNames) {
      const id = idByName.get(blockerName)
      if (id) blockers.push(id)
      else warnings.push(`「${name}」的前置阻擋「${blockerName}」不在清單中，已略過`)
    }

    const priorityText = cells[6]?.trim() ?? ''
    let priority: number | null = null
    if (/^\d+$/.test(priorityText) && Number(priorityText) > 0) priority = Number(priorityText)
    else if (priorityText !== '') warnings.push(`「${name}」的優先順序「${priorityText}」不是正整數，已略過`)

    const module: WorkModule = {
      id: idByName.get(name)!,
      name,
      design: toDays(cells[1]),
      be: toDays(cells[2]),
      fe: toDays(cells[3]),
      qa: toDays(cells[4]),
      blockers: [...new Set(blockers)],
    }
    return { module, priority }
  })

  const modules = parsed.map(row => row.module)
  const cycle = findBlockerCycle(modules)
  if (cycle) {
    const nameOf = new Map(modules.map(m => [m.id, m.name]))
    const names = [...cycle, cycle[0]!].map(id => nameOf.get(id))
    return { ok: false, error: `前置阻擋形成循環：${names.join(' → ')}` }
  }

  // sort 是穩定排序：名次相同時維持原本的列順序
  const prioritized = parsed.filter(row => row.priority !== null).toSorted((a, b) => a.priority! - b.priority!)
  const others = parsed.filter(row => row.priority === null)
  return {
    ok: true,
    modules: [...prioritized, ...others].map(row => row.module),
    priorityCount: prioritized.length,
    warnings,
  }
}

/** 詳細日程表：日期用完整的 YYYY-MM-DD，貼到試算表時不會因為跨年而混淆 */
export function scheduleToCsv(modules: WorkModule[], schedule: Schedule, dates: string[]): string {
  const nameOf = new Map(modules.map(m => [m.id, m.name]))
  const lines = modules.map((m, index) => {
    const ms = schedule.modules[index]!
    const blockers = m.blockers
      .map(id => nameOf.get(id))
      .filter(name => name !== undefined)
      .join('; ')
    return toCsvLine([
      m.name,
      blockers || '無',
      ...ROLES.map(role => formatSpan(dates, ms.spans[role], 'full')),
      moduleDateRange(ms, dates)?.calendarDays ?? '-',
      ms.critical ? '關鍵路徑' : '一般路徑',
    ])
  })
  return [
    toCsvLine(['模組名稱', '前置阻擋', '設計時程', '後端時程', '前端時程', '驗收時程', '總跨度(日曆天)', '路徑屬性']),
    ...lines,
  ].join('\n')
}
