import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copyText } from './clipboard'

describe('copyText', () => {
  let copied: string | undefined

  beforeEach(() => {
    copied = undefined
    // 嵌在別人網站的 iframe 時，Async Clipboard 可能沒有權限
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new DOMException('denied', 'NotAllowedError'))
  })

  afterEach(() => {
    vi.restoreAllMocks()
    Reflect.deleteProperty(document, 'execCommand')
  })

  function stubExecCommand(result: () => boolean) {
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: vi.fn<() => boolean>(() => {
        copied = document.querySelector('textarea')?.value
        return result()
      }),
    })
  }

  it('Async Clipboard 被擋時改用 execCommand 複製同一段文字，複製完不留下暫用的輸入框', async () => {
    stubExecCommand(() => true)

    expect(await copyText('模組名稱,設計時程')).toBe(true)
    expect(copied).toBe('模組名稱,設計時程')
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('兩種方式都失敗時回報失敗，不當成已複製', async () => {
    stubExecCommand(() => {
      throw new Error('not supported')
    })

    expect(await copyText('模組名稱')).toBe(false)
    expect(document.querySelector('textarea')).toBeNull()
  })
})
