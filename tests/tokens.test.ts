import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..')
const read = (path: string) => readFileSync(resolve(root, path), 'utf8')

/** src/style.css 的 @theme 裡寫成十六進位的色彩 token */
function themeColors(): Map<string, string> {
  const theme = /@theme\s*\{([\s\S]*?)\n\}/.exec(read('src/style.css'))?.[1] ?? ''
  return new Map(
    [...theme.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map(match => [match[1]!, match[2]!.toLowerCase()]),
  )
}

/** WCAG 2 的相對亮度 */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map(start => Number.parseInt(hex.slice(start, start + 2), 16) / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].toSorted((x, y) => y - x)
  return (light! + 0.05) / (dark! + 0.05)
}

const ROLES = ['design', 'be', 'fe', 'qa']

/** 元件裡實際出現的「文字色 / 底色」組合 */
const TEXT_PAIRS: [string, string][] = [
  ['ink', 'surface'],
  ['ink', 'canvas'],
  ['ink', 'primary-soft'],
  ['ink', 'sunken'],
  ['ink-mid', 'surface'],
  ['ink-soft', 'surface'],
  ['ink-soft', 'sunken-strong'],
  ['ink', 'sunken-strong'],
  ['ink-mid', 'sunken-strong'],
  ['on-primary', 'ink-soft'],
  ['muted', 'surface'],
  ['muted', 'sunken'],
  ['on-chrome', 'chrome'],
  ['chrome-muted', 'chrome'],
  ['on-chrome', 'chrome-raised'],
  ['on-primary', 'primary'],
  ['on-primary', 'danger'],
  ['on-primary', 'holiday'],
  ['on-primary', 'caution-strong'],
  ['critical-ink', 'critical-soft'],
  ['critical-ink', 'surface'],
  ['holiday-ink', 'holiday-soft'],
  ['holiday-ink', 'surface'],
  ['caution-ink', 'caution-soft'],
  ['caution-strong', 'caution-soft'],
  ['positive', 'surface'],
  ...ROLES.flatMap((role): [string, string][] => [
    [`${role}-ink`, 'surface'],
    [`${role}-ink`, `${role}-soft`],
    // 甘特圖選取的那一列
    [`${role}-ink`, 'primary-soft'],
  ]),
]

const PALETTE =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black'

function componentFiles(): string[] {
  const dir = 'src/components'
  return [
    'src/App.vue',
    ...readdirSync(resolve(root, dir))
      .filter(file => /\.(vue|ts)$/.test(file))
      .map(file => join(dir, file)),
  ]
}

describe('色彩 token', () => {
  it.each(TEXT_PAIRS)('%s 寫在 %s 上的對比至少 4.5:1', (text, background) => {
    const colors = themeColors()

    expect([colors.get(text), colors.get(background)]).toEqual([expect.any(String), expect.any(String)])
    expect(contrast(colors.get(text)!, colors.get(background)!)).toBeGreaterThanOrEqual(4.5)
  })

  it('元件不直接寫 Tailwind 調色盤的色名，顏色一律用 token', () => {
    const pattern = new RegExp(
      `\\b(?:bg|text|border|ring|divide|outline|fill|stroke|accent|from|via|to)-(?:[lrtbxy]-)?(?:${PALETTE})\\b`,
      'g',
    )
    const offenders = componentFiles().flatMap(file =>
      [...read(file).matchAll(pattern)].map(match => `${file}: ${match[0]}`),
    )

    expect(offenders).toEqual([])
  })
})
