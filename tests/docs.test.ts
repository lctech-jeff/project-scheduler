import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..')
const read = (path: string) => readFileSync(resolve(root, path), 'utf8')

const DOCS = ['AGENTS.md', 'docs/decisions.md']

/** 反引號裡看起來像 repo 內路徑的字串（含 / 或副檔名，排除網址路徑與時區名稱） */
function repoPaths(markdown: string): string[] {
  return [...markdown.matchAll(/`([^`\s]+)`/g)]
    .map(match => match[1]!)
    .filter(text => /^[\w.-]+(\/[\w.-]+)*\.\w+$|^[\w.-]+\/[\w.-]+/.test(text))
    .filter(text => !text.startsWith('/') && !/^[A-Z][a-z]+\/[A-Z]/.test(text))
}

describe('文件', () => {
  it.each(DOCS)('%s 提到的 repo 內路徑都存在', doc => {
    const paths = repoPaths(read(doc))

    expect(paths.length).toBeGreaterThan(0)
    expect(paths.filter(path => !existsSync(resolve(root, path)))).toEqual([])
  })

  it('AGENTS.md 寫的 localStorage key 與程式一致', () => {
    const key = /STORAGE_KEY = '([^']+)'/.exec(read('src/domain/storage.ts'))?.[1]

    expect(key).toBeDefined()
    expect(read('AGENTS.md')).toContain(`\`${key}\``)
  })

  it('AGENTS.md 寫的網址路徑與 vite base 一致', () => {
    const base = /base: '([^']+)'/.exec(read('vite.config.ts'))?.[1]

    expect(base).toBeDefined()
    expect(read('AGENTS.md')).toContain(`\`${base}\``)
  })
})
