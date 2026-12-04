import { describe, expect, it } from 'vitest'
import { modulesToCsv, parseModulesCsv, scheduleToCsv } from './csv'
import { computeSchedule } from './schedule'
import type { WorkModule } from './types'

function sequentialIds() {
  let n = 0
  return () => `id${++n}`
}

function parse(text: string) {
  return parseModulesCsv(text, sequentialIds())
}

/** 匯入成功時回傳結果，失敗直接讓測試失敗 */
function parseOk(text: string) {
  const result = parse(text)
  if (!result.ok) throw new Error(`預期匯入成功，卻失敗：${result.error}`)
  return result
}

/** 用名稱表示阻擋關係，方便比對（匯入後的 id 是新產生的） */
function byName(modules: WorkModule[]) {
  const nameOf = new Map(modules.map(m => [m.id, m.name]))
  return modules.map(({ name, design, be, fe, qa, blockers }) => ({
    name,
    days: [design, be, fe, qa],
    blockers: blockers.map(id => nameOf.get(id)),
  }))
}

const MODULES: WorkModule[] = [
  { id: 'a', name: '登入, "新版"', design: 2, be: 3, fe: 4, qa: 1, blockers: [] },
  { id: 'b', name: '購物車', design: 0, be: 5, fe: 0, qa: 2, blockers: ['a'] },
  { id: 'c', name: '結帳', design: 1, be: 1, fe: 1, qa: 1, blockers: ['a', 'b'] },
]

describe('modulesToCsv / parseModulesCsv', () => {
  it('匯出後再匯入，名稱、工時、阻擋關係與優先順序不變（名稱含逗號與引號也一樣）', () => {
    const result = parseOk(modulesToCsv(MODULES, 2))

    expect(byName(result.modules)).toEqual(byName(MODULES))
    expect(result.priorityCount).toBe(2)
    expect(result.warnings).toEqual([])
  })

  it('匯出的最後一欄是優先順序：優先項目填名次，其他留空', () => {
    const lines = modulesToCsv(MODULES, 1).split('\n')

    expect(lines[0]).toBe('模組名稱,設計(天),後端(天),前端(天),QA(天),前置阻擋,優先順序')
    expect(lines[1]).toBe('"登入, ""新版""",2,3,4,1,,1')
    expect(lines[2]).toBe('購物車,0,5,0,2,"登入, ""新版""",')
  })

  it('匯入時優先項目依名次排到最前面，其他照原本的列順序', () => {
    const result = parseOk('A,1,1,1,1,,\nB,1,1,1,1,,2\nC,1,1,1,1,,\nD,1,1,1,1,,1')

    expect(result.modules.map(m => m.name)).toEqual(['D', 'B', 'A', 'C'])
    expect(result.priorityCount).toBe(2)
  })

  it('沒有優先順序欄的舊格式照樣匯入，全部不設優先', () => {
    const result = parseOk('A,1,1,1,1,\nB,1,1,1,1,A')

    expect(result.modules.map(m => m.name)).toEqual(['A', 'B'])
    expect(result.priorityCount).toBe(0)
  })

  it('優先順序不是正整數時當成不設優先，並提出警告', () => {
    const result = parseOk('A,1,1,1,1,,abc\nB,1,1,1,1,,0\nC,1,1,1,1,,1')

    expect(result.modules.map(m => m.name)).toEqual(['C', 'A', 'B'])
    expect(result.priorityCount).toBe(1)
    expect(result.warnings).toEqual([
      '「A」的優先順序「abc」不是正整數，已略過',
      '「B」的優先順序「0」不是正整數，已略過',
    ])
  })

  it('接受從 Google Sheets 複製的 Tab 分隔表格，略過標題列', () => {
    const text = ['工作項目\t設計\t後端\t前端\tQA\t前置阻擋', '首頁\t1\t2\t3\t1\t', '列表頁\t0\t2\t2\t1\t首頁'].join(
      '\n',
    )

    const result = parseOk(text)

    expect(byName(result.modules)).toEqual([
      { name: '首頁', days: [1, 2, 3, 1], blockers: [] },
      { name: '列表頁', days: [0, 2, 2, 1], blockers: ['首頁'] },
    ])
  })

  it('沒有標題列、Windows 換行、引號內含換行都能解析', () => {
    const text = '"多行\r\n名稱",1,1,1,1,\r\n第二項,2,2,2,2,'

    const result = parseOk(text)

    expect(byName(result.modules)).toEqual([
      { name: '多行\r\n名稱', days: [1, 1, 1, 1], blockers: [] },
      { name: '第二項', days: [2, 2, 2, 2], blockers: [] },
    ])
  })

  it('阻擋多項可用全形或半形分號分隔', () => {
    const result = parseOk('A,1,0,0,0,\nB,1,0,0,0,\nC,1,0,0,0,A；B')

    expect(byName(result.modules)[2]!.blockers).toEqual(['A', 'B'])
  })

  it('工時不是數字或是負數時當成 0', () => {
    const result = parseOk('A,abc,-3,2.7,')

    expect(byName(result.modules)[0]!.days).toEqual([0, 0, 2, 0])
  })

  it('找不到的前置阻擋名稱會略過並提出警告', () => {
    const result = parseOk('A,1,1,1,1,不存在的模組')

    expect(result.modules[0]!.blockers).toEqual([])
    expect(result.warnings).toEqual(['「A」的前置阻擋「不存在的模組」不在清單中，已略過'])
  })

  it('模組名稱重複時拒絕匯入（阻擋會對不到是哪一個）', () => {
    expect(parse('A,1,1,1,1,\nA,2,2,2,2,')).toEqual({ ok: false, error: '模組名稱重複：A' })
  })

  it('阻擋形成循環時拒絕匯入', () => {
    expect(parse('A,1,1,1,1,B\nB,1,1,1,1,A')).toEqual({ ok: false, error: '前置阻擋形成循環：A → B → A' })
  })

  it('沒有任何資料列時拒絕匯入', () => {
    expect(parse('模組名稱,設計(天),後端(天),前端(天),QA(天),前置阻擋\n\n')).toEqual({
      ok: false,
      error: '沒有可匯入的模組資料',
    })
  })
})

describe('scheduleToCsv', () => {
  it('每個模組一列：完整起訖日期、總跨度日曆天數與路徑屬性', () => {
    const modules: WorkModule[] = [
      { id: 'a', name: '首頁', design: 0, be: 2, fe: 0, qa: 1, blockers: [] },
      { id: 'b', name: '列表頁', design: 1, be: 0, fe: 0, qa: 0, blockers: [] },
    ]
    const outcome = computeSchedule(modules, { capacity: { design: 1, be: 1, fe: 1, qa: 1 }, mode: 'fast_track' })
    if (!outcome.ok) throw new Error('cycle')
    // 第 0~2 個工作天：週五、跨週末到週一、週二
    const dates = ['2026-12-04', '2026-12-07', '2026-12-08']

    const lines = scheduleToCsv(modules, outcome.schedule, dates).split('\n')

    expect(lines[0]).toBe('模組名稱,前置阻擋,設計時程,後端時程,前端時程,驗收時程,總跨度(日曆天),路徑屬性')
    expect(lines[1]).toBe('首頁,無,-,2026-12-04 ~ 2026-12-07 (2d),-,2026-12-08 (1d),5,關鍵路徑')
    expect(lines[2]).toBe('列表頁,無,2026-12-04 (1d),-,-,-,1,一般路徑')
  })
})
