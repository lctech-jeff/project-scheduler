import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { modulesToCsv, parseModulesCsv } from '../src/domain/csv'

const root = resolve(import.meta.dirname, '..')
const read = (path: string) => readFileSync(resolve(root, path), 'utf8')

const DOCS = ['AGENTS.md', 'README.md', 'docs/decisions.md']

/** 反引號裡看起來像 repo 內路徑的字串（含 / 或副檔名，排除網址路徑與時區名稱） */
function repoPaths(markdown: string): string[] {
  return [...markdown.matchAll(/`([^`\s]+)`/g)]
    .map(match => match[1]!)
    .filter(text => /^[\w.-]+(\/[\w.-]+)*\.\w+$|^[\w.-]+\/[\w.-]+/.test(text))
    .filter(text => !text.startsWith('/') && !/^[A-Z][a-z]+\/[A-Z]/.test(text))
}

/** src 與 tests 底下所有 .ts、.vue 的內容，串成一個字串 */
function sourceText(): string {
  return ['src', 'tests']
    .flatMap(dir =>
      readdirSync(resolve(root, dir), { recursive: true, encoding: 'utf8' })
        .filter(file => /\.(ts|vue)$/.test(file))
        .map(file => read(`${dir}/${file}`)),
    )
    .join('\n')
}

describe('文件', () => {
  const source = sourceText()

  it.each(DOCS)('%s 提到的 repo 內路徑都存在', doc => {
    const paths = repoPaths(read(doc))

    expect(paths.length).toBeGreaterThan(0)
    expect(paths.filter(path => !existsSync(resolve(root, path)))).toEqual([])
  })

  it.each(DOCS)('%s 提到的常數都在程式裡宣告', doc => {
    const names = [...read(doc).matchAll(/`([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)`/g)].map(match => match[1]!)

    expect(names.filter(name => !new RegExp(`\\bconst ${name}\\b`).test(source))).toEqual([])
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

  it('README 的網站網址與 vite base 一致', () => {
    const base = /base: '([^']+)'/.exec(read('vite.config.ts'))?.[1]

    expect(read('README.md')).toContain(`https://lctech-jeff.github.io${base}`)
  })

  it('README 的 CSV 範例與匯出的標題列相同，而且可以原樣匯入', () => {
    const example = /```csv\n([\s\S]*?)```/.exec(read('README.md'))?.[1]?.trimEnd()
    let id = 0

    expect(example?.split('\n')[0]).toBe(modulesToCsv([]))
    const result = parseModulesCsv(example ?? '', () => `m${++id}`)
    expect(result).toMatchObject({ ok: true, warnings: [] })
    expect(result.ok && modulesToCsv(result.modules, result.priorityCount)).toBe(example)
  })
})
