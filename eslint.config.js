import tseslint from 'typescript-eslint'
export default [{ignores:['node_modules/**','dist/**','.wrangler/**','test-results/**','playwright-report/**']},{files:['**/*.ts','**/*.tsx'],languageOptions:{parser:tseslint.parser},rules:{'no-debugger':'error','no-constant-condition':'error','no-duplicate-case':'error','no-unreachable':'error','no-dupe-keys':'error'}}]
