import { cleanup, fireEvent, render, screen, within } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App.vue'
import { modulesToCsv } from './domain/csv'
import { createDefaultState, serializeState, STORAGE_KEY } from './domain/storage'
import type { WorkModule } from './domain/types'

const TODAY = '2026-12-03' // 週四

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  }
}

type FakeStorage = ReturnType<typeof memoryStorage>

/** 已經存了這些模組（其他設定用預設值）的 storage */
function storageWith(modules: WorkModule[]) {
  const storage = memoryStorage()
  storage.setItem(STORAGE_KEY, serializeState({ ...createDefaultState(TODAY), modules }))
  return storage
}

/** 帳號 API ← 登入頁 ← 會員中心：登入頁等帳號 API、會員中心等登入頁；活動頁跟誰都沒有關係 */
const CHAIN: WorkModule[] = [
  { id: 'account', name: '帳號 API', design: 0, be: 5, fe: 0, qa: 2, blockers: [] },
  { id: 'login', name: '登入頁', design: 3, be: 0, fe: 5, qa: 2, blockers: ['account'] },
  { id: 'member', name: '會員中心', design: 3, be: 3, fe: 5, qa: 2, blockers: ['login'] },
  { id: 'event', name: '活動頁', design: 3, be: 3, fe: 5, qa: 2, blockers: [] },
]

function renderApp(storage: Pick<Storage, 'getItem' | 'setItem'> = memoryStorage()) {
  const user = userEvent.setup()
  const utils = render(App, { props: { storage, today: TODAY } })
  return { user, storage, ...utils }
}

function moduleList() {
  return screen.getByRole('list', { name: '模組清單' })
}

function moduleNames() {
  return within(moduleList())
    .queryAllByRole('listitem')
    .map(item => item.getAttribute('aria-label'))
}

function savedState(storage: FakeStorage) {
  return JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null')
}

function moduleItem(name: string) {
  return within(moduleList()).getByRole('listitem', { name })
}

function relationGraph() {
  return within(screen.getByRole('region', { name: '前置阻擋關係圖' }))
}

function checkboxGroup(name: '要等這些項目完成（前置）' | '這些項目在等它（下游）') {
  return within(relationGraph().getByRole('group', { name }))
}

function totalDays() {
  return within(screen.getByRole('group', { name: '預估總工作天' }))
}

/** happy-dom 不排版，位置一律是 0：改成模組清單在 y=100～500，清單項目依序高 100、間隔 10 */
function stubListLayout() {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const index = [...document.querySelectorAll('[data-module-id]')].indexOf(this)
    return index === -1
      ? DOMRect.fromRect({ x: 0, y: 100, width: 320, height: 400 })
      : DOMRect.fromRect({ x: 0, y: 100 + index * 110, width: 320, height: 100 })
  })
}

function dragHandle(name: string) {
  return within(moduleItem(name)).getByTitle('拖曳調整優先順序')
}

describe('第一次開啟', () => {
  it('顯示三個範例工作項目、算出排程，並存進 localStorage', () => {
    const { storage } = renderApp()

    expect(moduleNames()).toEqual(['權限 API 重構', '會員中心改版', '活動報名頁'])
    expect(within(screen.getByRole('group', { name: '預估總工作天' })).getByText('21')).toBeTruthy()
    expect(savedState(storage as FakeStorage).modules).toHaveLength(3)
  })
})

describe('localStorage 儲存當下結果', () => {
  it('修改後重新開啟，還原成修改後的設定與工時', async () => {
    const storage = memoryStorage()
    const first = renderApp(storage)
    const feInput = screen.getByRole('spinbutton', { name: '會員中心改版 的前端天數' })
    await first.user.clear(feInput)
    await first.user.type(feInput, '12')
    await fireEvent.update(screen.getByLabelText('專案起始日'), '2027-01-04')
    await first.user.selectOptions(screen.getByRole('combobox', { name: '跨模組阻擋解除時機' }), 'strict')
    await first.user.click(screen.getByRole('button', { name: '設為優先 活動報名頁' }))
    first.unmount()

    renderApp(storage)

    expect((screen.getByRole('spinbutton', { name: '會員中心改版 的前端天數' }) as HTMLInputElement).value).toBe('12')
    expect((screen.getByLabelText('專案起始日') as HTMLInputElement).value).toBe('2027-01-04')
    expect((screen.getByRole('combobox', { name: '跨模組阻擋解除時機' }) as HTMLSelectElement).value).toBe('strict')
    expect(moduleNames()[0]).toBe('活動報名頁')
    expect(within(moduleItem('活動報名頁')).getByText('優先第 1')).toBeTruthy()
    expect(screen.getByText('已還原上次儲存的排程')).toBeTruthy()
  })

  it('瀏覽器擋住儲存時提示重新整理後設定會消失', () => {
    renderApp({
      getItem: () => {
        throw new DOMException('blocked', 'SecurityError')
      },
      setItem: () => {
        throw new DOMException('blocked', 'SecurityError')
      },
    })

    expect(screen.getByText(/這個瀏覽器不允許儲存資料/)).toBeTruthy()
    expect(moduleNames()).toHaveLength(3)
  })
})

describe('新增工作項目', () => {
  it('填好名稱、工時與前置阻擋後加入清單與日程表', async () => {
    const { user } = renderApp()
    const form = screen.getByRole('form', { name: '新增工作項目' })

    await user.type(within(form).getByLabelText('名稱'), '付款流程')
    await user.click(within(form).getByRole('checkbox', { name: '活動報名頁' }))
    await user.click(within(form).getByRole('button', { name: '加入排程' }))

    expect(moduleNames()).toContain('付款流程')
    const row = screen.getByRole('row', { name: /^付款流程/ })
    expect(within(row).getByText('活動報名頁')).toBeTruthy()
  })

  it('名稱重複時顯示錯誤，不加入清單', async () => {
    const { user } = renderApp()
    const form = screen.getByRole('form', { name: '新增工作項目' })

    await user.type(within(form).getByLabelText('名稱'), '活動報名頁')
    await user.click(within(form).getByRole('button', { name: '加入排程' }))

    expect(within(form).getByRole('alert').textContent).toContain('已有同名的工作項目')
    expect(moduleNames()).toHaveLength(3)
  })
})

describe('前置阻擋', () => {
  it('會形成循環的阻擋會被拒絕並說明原因', async () => {
    const { user } = renderApp()
    const item = within(moduleList()).getByRole('listitem', { name: '權限 API 重構' })

    // 會員中心改版 已經被 權限 API 重構 阻擋，反過來設定會形成循環
    await user.selectOptions(
      within(item).getByRole('combobox', { name: '新增 權限 API 重構 的前置阻擋' }),
      '會員中心改版',
    )

    expect(within(item).getByRole('alert').textContent).toContain('循環')
    expect(within(item).queryByRole('button', { name: '移除前置阻擋 會員中心改版' })).toBeNull()
  })
})

describe('前置阻擋關係', () => {
  it('在甘特圖點項目名稱，標出它的前置、下游與間接關係；再點一次取消', async () => {
    const { user } = renderApp(storageWith(CHAIN))
    const gantt = within(screen.getByRole('region', { name: '排程甘特圖' }))

    await user.click(gantt.getByRole('button', { name: '帳號 API' }))
    expect(gantt.getByRole('button', { pressed: true }).textContent).toContain('帳號 API')
    expect(gantt.getByRole('button', { name: '登入頁 下游' })).toBeTruthy()
    expect(gantt.getByRole('button', { name: '會員中心 間接下游' })).toBeTruthy()
    expect(gantt.getByRole('button', { name: '活動頁' })).toBeTruthy()

    await user.click(gantt.getByRole('button', { name: '會員中心 間接下游' }))
    expect(gantt.getByRole('button', { name: '登入頁 前置' })).toBeTruthy()
    expect(gantt.getByRole('button', { name: '帳號 API 間接前置' })).toBeTruthy()

    await user.click(gantt.getByRole('button', { name: '會員中心' }))
    expect(gantt.queryAllByRole('button', { pressed: true })).toEqual([])
    expect(gantt.getByRole('button', { name: '帳號 API' })).toBeTruthy()
  })

  it('在甘特圖選的項目，在關係圖右側勾選它要等誰、誰在等它；取消勾選就移除', async () => {
    const { user } = renderApp(storageWith(CHAIN))
    const gantt = within(screen.getByRole('region', { name: '排程甘特圖' }))

    await user.click(gantt.getByRole('button', { name: '活動頁' }))
    expect(relationGraph().getByRole('heading', { name: '活動頁' })).toBeTruthy()

    await user.click(checkboxGroup('要等這些項目完成（前置）').getByRole('checkbox', { name: '帳號 API' }))
    expect(within(moduleItem('活動頁')).getByRole('button', { name: '移除前置阻擋 帳號 API' })).toBeTruthy()
    expect(relationGraph().getByRole('button', { name: '帳號 API 前置' })).toBeTruthy()

    await user.click(checkboxGroup('這些項目在等它（下游）').getByRole('checkbox', { name: '會員中心' }))
    expect(within(moduleItem('會員中心')).getByRole('button', { name: '移除前置阻擋 活動頁' })).toBeTruthy()
    expect(gantt.getByRole('button', { name: '會員中心 下游' })).toBeTruthy()

    await user.click(checkboxGroup('要等這些項目完成（前置）').getByRole('checkbox', { name: '帳號 API' }))
    expect(within(moduleItem('活動頁')).queryByRole('button', { name: '移除前置阻擋 帳號 API' })).toBeNull()
  })

  it('會形成循環的選項先停用並標出「會循環」，移除造成循環的阻擋後就能勾選', async () => {
    const { user } = renderApp(storageWith(CHAIN))
    const node = relationGraph().getByRole('button', { name: '帳號 API' })

    await user.click(node)
    // 用滑鼠選取時焦點留在原地，畫面不跳動
    expect(document.activeElement).toBe(node)
    // 會員中心經由登入頁在等帳號 API，帳號 API 再等它就循環了
    expect(
      (
        checkboxGroup('要等這些項目完成（前置）').getByRole('checkbox', {
          name: '會員中心 會循環',
        }) as HTMLInputElement
      ).disabled,
    ).toBe(true)
    expect(
      (checkboxGroup('要等這些項目完成（前置）').getByRole('checkbox', { name: '活動頁' }) as HTMLInputElement)
        .disabled,
    ).toBe(false)

    await user.click(checkboxGroup('這些項目在等它（下游）').getByRole('checkbox', { name: '登入頁' }))

    expect(
      (checkboxGroup('要等這些項目完成（前置）').getByRole('checkbox', { name: '會員中心' }) as HTMLInputElement)
        .disabled,
    ).toBe(false)
  })

  it('只用鍵盤：選取關係圖上的項目後焦點移到右側，勾選前置，按完成焦點回到那個項目', async () => {
    const { user } = renderApp(storageWith(CHAIN))

    relationGraph().getByRole('button', { name: '活動頁' }).focus()
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(relationGraph().getByRole('heading', { name: '活動頁' }))
    const gantt = within(screen.getByRole('region', { name: '排程甘特圖' }))
    expect(gantt.getByRole('button', { name: '活動頁', pressed: true })).toBeTruthy()

    await user.tab()
    expect(document.activeElement).toBe(relationGraph().getByRole('button', { name: '完成' }))
    await user.tab()
    await user.keyboard(' ')
    expect(within(moduleItem('活動頁')).getByRole('button', { name: '移除前置阻擋 帳號 API' })).toBeTruthy()

    await user.tab({ shift: true })
    await user.keyboard('{Enter}')
    // 活動頁有了前置，從「沒有阻擋關係」移進關係圖，焦點跟著回到它
    expect(document.activeElement).toBe(relationGraph().getByRole('button', { name: '活動頁' }))
    expect(relationGraph().queryByRole('heading', { name: '活動頁' })).toBeNull()
  })

  it('選取的項目被刪掉就取消選取；之後載入範例讓同一個項目回來，也不會再被選取', async () => {
    const { user } = renderApp()
    const gantt = within(screen.getByRole('region', { name: '排程甘特圖' }))

    await user.click(gantt.getByRole('button', { name: '活動報名頁' }))
    await user.click(screen.getByRole('button', { name: '刪除 活動報名頁' }))
    await user.click(screen.getByRole('button', { name: '載入範例專案' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '載入範例' }))

    expect(moduleNames()).toContain('活動報名頁')
    expect(gantt.queryAllByRole('button', { pressed: true })).toEqual([])
    expect(relationGraph().queryByRole('heading', { name: '活動報名頁' })).toBeNull()
  })

  it('存下的資料有循環阻擋時照樣畫出關係圖，在那裡取消勾選就能解開', async () => {
    const cyclic: WorkModule[] = [
      { ...CHAIN[0]!, blockers: ['login'] },
      { ...CHAIN[1]!, blockers: ['account'] },
    ]
    const { user } = renderApp(storageWith(cyclic))
    expect(screen.getByRole('alert').textContent).toContain('循環')

    await user.click(relationGraph().getByRole('button', { name: '登入頁' }))
    await user.click(checkboxGroup('要等這些項目完成（前置）').getByRole('checkbox', { name: '帳號 API' }))

    expect(screen.queryByRole('alert')).toBeNull()
    expect(
      within(screen.getByRole('region', { name: '排程甘特圖' })).getByRole('button', { name: '登入頁' }),
    ).toBeTruthy()
  })
})

describe('CSV 匯入', () => {
  it('匯入成功時取代整份清單；格式有誤時顯示錯誤並保留原清單', async () => {
    const { user } = renderApp()
    await user.click(screen.getByRole('button', { name: '匯入 CSV' }))
    const textarea = screen.getByLabelText('CSV 內容')

    await fireEvent.update(textarea, 'A,1,1,1,1,\nA,2,2,2,2,')
    await user.click(screen.getByRole('button', { name: '匯入並取代清單' }))
    expect(screen.getByRole('alert').textContent).toContain('模組名稱重複：A')
    expect(moduleNames()).toHaveLength(3)

    await fireEvent.update(textarea, '模組名稱,設計(天),後端(天),前端(天),QA(天),前置阻擋\nA,1,1,1,1,\nB,1,1,1,1,A')
    await user.click(screen.getByRole('button', { name: '匯入並取代清單' }))
    expect(moduleNames()).toEqual(['A', 'B'])
  })

  it('匯入有優先順序的 CSV，優先項目排到最前面；複製模組 CSV 帶著優先順序', async () => {
    const { user } = renderApp()
    await user.click(screen.getByRole('button', { name: '匯入 CSV' }))

    await fireEvent.update(screen.getByLabelText('CSV 內容'), 'A,1,1,1,1,,\nB,1,1,1,1,,1')
    await user.click(screen.getByRole('button', { name: '匯入並取代清單' }))
    await user.click(screen.getByRole('button', { name: '複製模組 CSV' }))

    expect(moduleNames()).toEqual(['B', 'A'])
    expect(within(moduleItem('B')).getByText('優先第 1')).toBeTruthy()
    expect((await navigator.clipboard.readText()).split('\n').slice(1)).toEqual(['B,1,1,1,1,,1', 'A,1,1,1,1,,'])
  })

  it('匯入面板照匯出的欄位順序說明每一欄', async () => {
    const { user } = renderApp()
    await user.click(screen.getByRole('button', { name: '匯入 CSV' }))
    const help = screen.getByText(/欄位依序/).textContent ?? ''

    // 匯出的標題列寫「設計(天)」，說明把單位合在一起寫
    const columns = modulesToCsv([])
      .split(',')
      .map(column => column.replace('(天)', ''))
    expect(columns.filter(column => !help.includes(column))).toEqual([])
    const positions = columns.map(column => help.indexOf(column))
    expect(positions).toEqual(positions.toSorted((a, b) => a - b))
  })
})

/** 依序把活動報名頁、會員中心改版設為優先：清單變成 活動報名頁、會員中心改版、權限 API 重構 */
async function prioritizeTwo(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: '設為優先 活動報名頁' }))
  await user.click(screen.getByRole('button', { name: '設為優先 會員中心改版' }))
}

describe('優先順序', () => {
  it('設為優先的項目排到最前面、先拿到人力；取消優先後回到自動安排', async () => {
    const { user } = renderApp()

    await user.click(screen.getByRole('button', { name: '設為優先 活動報名頁' }))

    const gantt = screen.getByRole('region', { name: '排程甘特圖' })
    expect(moduleNames()).toEqual(['活動報名頁', '權限 API 重構', '會員中心改版'])
    expect(within(gantt).getAllByRole('img')[0]?.getAttribute('aria-label')).toMatch(/^活動報名頁 /)
    expect(within(gantt).getByText('優先第 1')).toBeTruthy()
    // 原本第 21 個工作天才完工，設成優先後第 10 個工作天（12/14）完工，總工期多 2 天
    expect(within(gantt).getByRole('img', { name: '活動報名頁 驗收 12/11 ~ 12/14 (2d)' })).toBeTruthy()
    expect(totalDays().getByText('23')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: '取消優先 活動報名頁' }))

    expect(within(gantt).queryByText('優先第 1')).toBeNull()
    expect(totalDays().getByText('21')).toBeTruthy()
  })

  it('優先項目之間用上移、下移調整順序', async () => {
    const { user } = renderApp()
    await prioritizeTwo(user)
    expect(moduleNames()).toEqual(['活動報名頁', '會員中心改版', '權限 API 重構'])

    await user.click(screen.getByRole('button', { name: '上移 會員中心改版' }))
    expect(moduleNames()).toEqual(['會員中心改版', '活動報名頁', '權限 API 重構'])
    expect(within(moduleItem('會員中心改版')).getByText('優先第 1')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: '下移 會員中心改版' }))
    expect(moduleNames()).toEqual(['活動報名頁', '會員中心改版', '權限 API 重構'])
  })

  it('用鍵盤設為優先、上移後，焦點留在同一個項目上', async () => {
    const { user } = renderApp()

    screen.getByRole('button', { name: '設為優先 活動報名頁' }).focus()
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '取消優先 活動報名頁' }))

    await user.click(screen.getByRole('button', { name: '設為優先 會員中心改版' }))
    screen.getByRole('button', { name: '上移 會員中心改版' }).focus()
    await user.keyboard('{Enter}')
    // 移到第一位後上移不能再按，焦點換到下移
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '下移 會員中心改版' }))
  })

  it('刪除優先項目後，後面的優先項目名次往前補，其他項目仍是自動安排', async () => {
    const { user } = renderApp()
    await prioritizeTwo(user)

    await user.click(screen.getByRole('button', { name: '刪除 活動報名頁' }))

    expect(moduleNames()).toEqual(['會員中心改版', '權限 API 重構'])
    expect(within(moduleItem('會員中心改版')).getByText('優先第 1')).toBeTruthy()
    expect(screen.getByRole('button', { name: '設為優先 權限 API 重構' })).toBeTruthy()
  })

  it('刪除其他項目時，優先項目的名次不變', async () => {
    const { user } = renderApp()
    await user.click(screen.getByRole('button', { name: '設為優先 活動報名頁' }))

    // 被刪的是緊接在優先項目後面的第一個其他項目
    await user.click(screen.getByRole('button', { name: '刪除 權限 API 重構' }))

    expect(within(moduleItem('活動報名頁')).getByText('優先第 1')).toBeTruthy()
    expect(screen.getByRole('button', { name: '設為優先 會員中心改版' })).toBeTruthy()
  })

  it('載入範例或清空之後沒有優先項目，新加入的項目也不會變成優先', async () => {
    const { user } = renderApp()
    await user.click(screen.getByRole('button', { name: '設為優先 活動報名頁' }))

    await user.click(screen.getByRole('button', { name: '載入範例專案' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '載入範例' }))
    expect(within(moduleList()).queryAllByText(/^優先第/)).toEqual([])

    await user.click(screen.getByRole('button', { name: '設為優先 活動報名頁' }))
    await user.click(screen.getByRole('button', { name: '清空全部' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '清空' }))
    const form = screen.getByRole('form', { name: '新增工作項目' })
    await user.type(within(form).getByLabelText('名稱'), '付款流程')
    await user.click(within(form).getByRole('button', { name: '加入排程' }))

    expect(screen.getByRole('button', { name: '設為優先 付款流程' })).toBeTruthy()
  })
})

describe('拖曳排序', () => {
  it('有兩個以上的優先項目才能拖曳，而且只有優先項目有把手', async () => {
    const { user } = renderApp()
    expect(screen.queryAllByTitle('拖曳調整優先順序')).toEqual([])

    await user.click(screen.getByRole('button', { name: '設為優先 活動報名頁' }))
    expect(screen.queryAllByTitle('拖曳調整優先順序')).toEqual([])

    await user.click(screen.getByRole('button', { name: '設為優先 會員中心改版' }))
    expect(dragHandle('活動報名頁')).toBeTruthy()
    expect(dragHandle('會員中心改版')).toBeTruthy()
    expect(within(moduleItem('權限 API 重構')).queryByTitle('拖曳調整優先順序')).toBeNull()
  })

  it('把優先第 2 拖到最上面：拖曳中名次跟著變，放開後照新的名次排', async () => {
    const { user } = renderApp()
    await prioritizeTwo(user)
    stubListLayout()

    await fireEvent.pointerDown(dragHandle('會員中心改版'), { pointerId: 1, clientY: 220 })
    await fireEvent.pointerMove(dragHandle('會員中心改版'), { pointerId: 1, clientY: 80 })
    expect(within(moduleItem('會員中心改版')).getByText('優先第 1')).toBeTruthy()
    expect(within(moduleItem('活動報名頁')).getByText('優先第 2')).toBeTruthy()

    await fireEvent.pointerUp(dragHandle('會員中心改版'), { pointerId: 1, clientY: 80 })
    expect(moduleNames()).toEqual(['會員中心改版', '活動報名頁', '權限 API 重構'])
    expect(within(moduleItem('會員中心改版')).getByText('優先第 1')).toBeTruthy()
  })

  it('拖曳中按 Esc 就放棄，名次不變；之後還能再拖', async () => {
    const { user } = renderApp()
    await prioritizeTwo(user)
    stubListLayout()

    await fireEvent.pointerDown(dragHandle('會員中心改版'), { pointerId: 1, clientY: 220 })
    await fireEvent.pointerMove(dragHandle('會員中心改版'), { pointerId: 1, clientY: 80 })
    await user.keyboard('{Escape}')
    await fireEvent.pointerUp(dragHandle('會員中心改版'), { pointerId: 1, clientY: 80 })

    expect(moduleNames()).toEqual(['活動報名頁', '會員中心改版', '權限 API 重構'])
    expect(within(moduleItem('會員中心改版')).getByText('優先第 2')).toBeTruthy()

    await fireEvent.pointerDown(dragHandle('會員中心改版'), { pointerId: 2, clientY: 220 })
    await fireEvent.pointerMove(dragHandle('會員中心改版'), { pointerId: 2, clientY: 80 })
    await fireEvent.pointerUp(dragHandle('會員中心改版'), { pointerId: 2, clientY: 80 })
    expect(moduleNames()).toEqual(['會員中心改版', '活動報名頁', '權限 API 重構'])
  })

  it('拖曳途中用鍵盤改了優先項目，放開時當成放棄，不套用拖曳開始時算的名次', async () => {
    const { user } = renderApp()
    await prioritizeTwo(user)
    await user.click(screen.getByRole('button', { name: '設為優先 權限 API 重構' }))
    stubListLayout()

    await fireEvent.pointerDown(dragHandle('權限 API 重構'), { pointerId: 1, clientY: 330 })
    await fireEvent.pointerMove(dragHandle('權限 API 重構'), { pointerId: 1, clientY: 80 })
    screen.getByRole('button', { name: '取消優先 活動報名頁' }).focus()
    await user.keyboard('{Enter}')
    await fireEvent.pointerUp(dragHandle('權限 API 重構'), { pointerId: 1, clientY: 80 })

    expect(moduleNames()).toEqual(['會員中心改版', '權限 API 重構', '活動報名頁'])
  })
})

describe('會覆蓋資料的操作要先確認', () => {
  it('清空全部：按取消不動，按清空才清掉', async () => {
    const { user } = renderApp()

    await user.click(screen.getByRole('button', { name: '清空全部' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '取消' }))
    expect(moduleNames()).toHaveLength(3)

    await user.click(screen.getByRole('button', { name: '清空全部' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '清空' }))
    expect(moduleNames()).toEqual([])
  })
})

describe('甘特圖與日程表', () => {
  it('甘特圖不標關鍵路徑，日程表標出關鍵路徑與一般路徑', () => {
    renderApp()

    const gantt = screen.getByRole('region', { name: '排程甘特圖' })
    expect(within(gantt).getByRole('img', { name: '權限 API 重構 後端 12/01 ~ 12/08 (6d)' })).toBeTruthy()
    expect(within(gantt).queryAllByText(/關鍵路徑/)).toEqual([])
    expect(within(gantt).queryAllByTitle(/關鍵路徑/)).toEqual([])
    expect(within(gantt).queryAllByRole('img', { name: /關鍵路徑/ })).toEqual([])

    expect(within(screen.getByRole('row', { name: /^權限 API 重構/ })).getByText('關鍵路徑')).toBeTruthy()
    expect(within(screen.getByRole('row', { name: /^活動報名頁/ })).getByText('一般路徑')).toBeTruthy()
  })

  it('新增排除日後，排在那天的工作往後順延', async () => {
    const { user } = renderApp()

    await fireEvent.update(screen.getByLabelText('排除日期'), TODAY)
    await user.click(screen.getByRole('button', { name: '新增排除日' }))

    expect(screen.getByRole('img', { name: '權限 API 重構 後端 12/01 ~ 12/09 (6d)' })).toBeTruthy()
  })

  it('複製日程表 CSV 到剪貼簿並顯示已複製', async () => {
    const { user } = renderApp()

    await user.click(screen.getByRole('button', { name: '複製日程 CSV' }))

    expect(await navigator.clipboard.readText()).toMatch(/^模組名稱,前置阻擋,設計時程/)
    expect(await screen.findByText('已複製')).toBeTruthy()
  })
})

describe('版面', () => {
  it('頁首顯示總工作天與完工日，排程結果排在輸入區前面', () => {
    renderApp()

    const banner = screen.getByRole('banner')
    expect(within(within(banner).getByRole('group', { name: '預估總工作天' })).getByText('21')).toBeTruthy()
    expect(within(within(banner).getByRole('group', { name: '預計完工日' })).getByText('2026-12-30')).toBeTruthy()
    const gantt = screen.getByRole('heading', { name: '排程甘特圖' })
    const settings = screen.getByRole('heading', { name: '排程設定' })
    expect(gantt.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })
})
