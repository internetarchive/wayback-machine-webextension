import neostandard from 'neostandard'
import globals from 'globals'

export default [
  ...neostandard(),
  {
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.webextensions,
        ...globals.worker,
        $: 'readonly'
      }
    },
    rules: {
      '@stylistic/indent': ['warn', 2, { SwitchCase: 1, MemberExpression: 'off' }],
      '@stylistic/brace-style': 'off',
      camelcase: 'off',
      '@stylistic/space-before-function-paren': 'off',
      'prefer-const': 'off',
      '@stylistic/quote-props': 'off',
      'one-var': 'off',
      '@stylistic/padded-blocks': 'off',
      'dot-notation': 'off',
      '@stylistic/semi': 'off'
    }
  }
]
