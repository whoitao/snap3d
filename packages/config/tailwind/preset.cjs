/**
 * Tailwind preset mapped from the OceanCyber Design Token source
 * (packages/ui/tokens.json), following PRD 2.1.2 - 2.1.4.
 *
 * Component code must reference these tokens instead of inventing
 *近似色 / 任意圆角 / 非 4px 倍数间距.
 */
// 通过相对路径读取 Design Token 单一来源，避免 config 与 ui 形成 workspace 循环依赖
const tokens = require('../../ui/tokens.json')

/** PRD 2.1.3 字号与行高，行高不进 CSS Variable，仅用于 Tailwind fontSize 映射 */
const lineHeights = {
  display: '1.25',
  'article-title': '1.3',
  section: '1.35',
  'card-title': '1.4',
  'body-lg': '1.75',
  body: '1.6',
  caption: '1.5',
  micro: '1.5',
}

const fontSize = Object.fromEntries(
  Object.entries(tokens.font)
    .filter(([name]) => name.startsWith('size-'))
    .map(([name, value]) => {
      const scale = name.slice('size-'.length)
      return [scale, [value, { lineHeight: lineHeights[scale] }]]
    }),
)

const fontFamily = (stack) => stack.split(',').map((family) => family.trim().replace(/^"|"$/g, ''))

/** @type {import('tailwindcss').Config} */
module.exports = {
  theme: {
    extend: {
      colors: {
        brand: {
          50: 'var(--oc-color-brand-50)',
          500: 'var(--oc-color-brand-500)',
          600: 'var(--oc-color-brand-600)',
        },
        accent: {
          400: 'var(--oc-color-accent-400)',
        },
        page: 'var(--oc-color-bg-page)',
        surface: 'var(--oc-color-bg-surface)',
        ink: {
          DEFAULT: 'var(--oc-color-text-primary)',
          secondary: 'var(--oc-color-text-secondary)',
        },
        line: {
          DEFAULT: 'var(--oc-color-border-default)',
          active: 'var(--oc-color-border-active)',
        },
        success: 'var(--oc-color-success-600)',
        warning: 'var(--oc-color-warning-600)',
        danger: 'var(--oc-color-danger-600)',
      },
      fontFamily: {
        sans: fontFamily(tokens.font.sans),
        mono: fontFamily(tokens.font.mono),
      },
      fontSize,
      spacing: {
        unit: tokens.space.unit,
        1: tokens.space['1'],
        2: tokens.space['2'],
        3: tokens.space['3'],
        4: tokens.space['4'],
        5: tokens.space['5'],
        6: tokens.space['6'],
        8: tokens.space['8'],
        12: tokens.space['12'],
        16: tokens.space['16'],
        20: tokens.space['20'],
      },
      borderRadius: {
        sm: tokens.radius.sm,
        md: tokens.radius.md,
        lg: tokens.radius.lg,
        xl: tokens.radius.xl,
        '2xl': tokens.radius['2xl'],
        full: tokens.radius.full,
      },
      maxWidth: {
        content: tokens.layout['max-width'],
      },
      height: {
        header: tokens.layout['header-height'],
      },
      boxShadow: {
        card: tokens.shadow.card,
      },
    },
  },
}
