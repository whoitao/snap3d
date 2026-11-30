import tokens from '../tokens.json'

export type DesignTokens = typeof tokens

/**
 * Snap3D Design Token，Web 与 Admin 共用（沿用 OceanCyber 的视觉体系）。
 * CSS 侧请引入 `@snap3d/ui/tokens.css` 使用同名 CSS Variables。
 */
export const designTokens: DesignTokens = tokens

export interface ColorToken {
  name: string
  variable: string
  value: string
}

export const colorTokens: ColorToken[] = Object.entries(designTokens.color).map(
  ([name, value]) => ({
    name,
    variable: `--oc-color-${name}`,
    value,
  }),
)

export const fontSizeTokens = Object.fromEntries(
  Object.entries(designTokens.font).filter(([name]) => name.startsWith('size-')),
)

export const layoutTokens = designTokens.layout
