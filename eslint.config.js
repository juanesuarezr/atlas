import hooks from 'eslint-plugin-react-hooks'
import ts from 'typescript-eslint'

export default ts.config({ ignores: ['dist', '.wrangler', 'node_modules', '.cache', 'public', 'data/*.json', 'test-results', 'playwright-report'] }, ...ts.configs.recommended, {
  plugins: { 'react-hooks': hooks },
  rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'warn', '@typescript-eslint/no-explicit-any': 'off', '@typescript-eslint/no-unused-expressions': 'off' },
})
