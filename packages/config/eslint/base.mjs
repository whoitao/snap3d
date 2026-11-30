import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'

const ignores = [
  '**/dist/**',
  '**/.next/**',
  '**/.astro/**',
  '**/node_modules/**',
  '**/coverage/**',
  '**/*.d.ts',
]

/**
 * Base flat ESLint config shared by every workspace package.
 */
export default tseslint.config(
  { ignores },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{js,mjs,cjs,ts,tsx}'],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.browser,
      },
    },
  },
  {
    // Tailwind / PostCSS 等配置文件需要 CommonJS 写法
    files: ['**/*.cjs'],
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
)
