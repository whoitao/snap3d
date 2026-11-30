import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import tokens from '../tokens.json'

type TokenGroup = Record<string, string>

const cssPath = fileURLToPath(new URL('./tokens.css', import.meta.url))

const normalize = (value: string) =>
  value.replace(/\s+/g, ' ').replace(/['"]/g, '"').trim().toLowerCase()

const flatten = (group: TokenGroup, prefix: string): Record<string, string> =>
  Object.fromEntries(
    Object.entries(group).map(([name, value]) => [`--oc-${prefix}-${name}`, normalize(value)]),
  )

const readCssVariables = (): Record<string, string> => {
  const css = readFileSync(cssPath, 'utf8')
  const variables: Record<string, string> = {}
  const pattern = /(--oc-[a-z0-9-]+)\s*:\s*([^;]+);/g

  for (const match of css.matchAll(pattern)) {
    const [, name, value] = match
    if (name && value) {
      variables[name] = normalize(value)
    }
  }

  return variables
}

const expectedVariables = {
  ...flatten(tokens.color, 'color'),
  ...flatten(tokens.font, 'font'),
  ...flatten(tokens.space, 'space'),
  ...flatten(tokens.radius, 'radius'),
  ...flatten(tokens.layout, 'layout'),
  ...flatten(tokens.grid, 'grid'),
  ...flatten(tokens.shadow, 'shadow'),
}

describe('design tokens', () => {
  it('每一条 tokens.json 都在 tokens.css 中暴露了同名 CSS Variable', () => {
    const cssVariables = readCssVariables()

    expect(Object.keys(cssVariables).sort()).toEqual(Object.keys(expectedVariables).sort())
  })

  it('tokens.css 的取值与 tokens.json 保持一致', () => {
    const cssVariables = readCssVariables()

    for (const [name, value] of Object.entries(expectedVariables)) {
      expect(cssVariables[name], name).toBe(value)
    }
  })

  it('包含 PRD 约定的关键 Token', () => {
    const cssVariables = readCssVariables()

    expect(cssVariables['--oc-color-brand-500']).toBe('#0284c7')
    expect(cssVariables['--oc-layout-max-width']).toBe('1280px')
    expect(cssVariables['--oc-font-size-display']).toBe('46px')
    expect(cssVariables['--oc-space-unit']).toBe('4px')
  })
})
