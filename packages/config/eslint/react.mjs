import reactHooks from 'eslint-plugin-react-hooks'

import base from './base.mjs'

/**
 * Base config plus React rules, used by the Next.js admin app.
 */
export default [
  ...base,
  {
    files: ['**/*.{jsx,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
]
