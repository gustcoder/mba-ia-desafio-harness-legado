// Configuração de lint do Balcão. Rodada pelo `npm run gates` (scripts/gates.mjs).
// Cada mensagem de regra do harness começa com o ID dela ("G5: ...", "R1: ..."):
// o gates.mjs usa esse prefixo para montar a lista final. Mensagens sem prefixo viram G2.
import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// G5: process.env só em api/src/config/ e import.meta.env só em web/src/config/.
const g5Api = [
  { selector: "MemberExpression[object.name='process'][property.name='env']", message: 'G5: process.env só pode aparecer em api/src/config/.' },
  { selector: "MemberExpression[object.name='process'][property.value='env']", message: 'G5: process.env só pode aparecer em api/src/config/.' },
  { selector: "MemberExpression[object.property.name='process'][property.name='env']", message: 'G5: process.env só pode aparecer em api/src/config/.' },
  { selector: "MemberExpression[object.property.name='process'][property.value='env']", message: 'G5: process.env só pode aparecer em api/src/config/.' },
  { selector: "VariableDeclarator[init.name='process'] > ObjectPattern > Property[key.name='env']", message: 'G5: process.env só pode aparecer em api/src/config/.' },
  { selector: "VariableDeclarator[init.property.name='process'] > ObjectPattern > Property[key.name='env']", message: 'G5: process.env só pode aparecer em api/src/config/.' },
  { selector: "ImportDeclaration[source.value=/^(node:)?process$/] > ImportSpecifier[imported.name='env']", message: 'G5: process.env só pode aparecer em api/src/config/.' },
]
const g5Web = [
  { selector: "MemberExpression[object.type='MetaProperty'][property.name='env']", message: 'G5: import.meta.env só pode aparecer em web/src/config/.' },
  { selector: "MemberExpression[object.type='MetaProperty'][property.value='env']", message: 'G5: import.meta.env só pode aparecer em web/src/config/.' },
  { selector: "VariableDeclarator[init.type='MetaProperty'] > ObjectPattern > Property[key.name='env']", message: 'G5: import.meta.env só pode aparecer em web/src/config/.' },
]

// R1 (regra própria): nenhum endereço fixo (host local, porta em URL ou pasta em /tmp) fora de config/.
const r1Msg = 'R1: endereço fixo (localhost, porta ou /tmp) só pode aparecer em config/. Leia do config da cópia.'
const r1 = [
  { selector: 'Literal[value=/localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0|\\[::1\\]/]', message: r1Msg },
  { selector: 'TemplateElement[value.raw=/localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0|\\[::1\\]/]', message: r1Msg },
  { selector: 'Literal[value=/:\\/\\/[^/]*:\\d{2,5}/]', message: r1Msg },
  { selector: 'TemplateElement[value.raw=/:\\/\\/[^/]*:\\d{2,5}/]', message: r1Msg },
  { selector: 'Literal[value=/^\\/tmp(\\/|$)/]', message: r1Msg },
  { selector: 'TemplateElement[value.raw=/^\\/tmp(\\/|$)/]', message: r1Msg },
]

// R2 (regra própria): no front, só web/src/api/ fala HTTP com a API.
const r2Msg = 'R2: chamada HTTP só dentro de web/src/api/. Use (ou crie) uma função lá.'
const r2 = [
  { selector: "CallExpression[callee.name='fetch']", message: r2Msg },
  { selector: "CallExpression[callee.property.name='fetch']", message: r2Msg },
  { selector: "NewExpression[callee.name='XMLHttpRequest']", message: r2Msg },
  { selector: "NewExpression[callee.property.name='XMLHttpRequest']", message: r2Msg },
  { selector: "NewExpression[callee.name='EventSource']", message: r2Msg },
  { selector: "ImportDeclaration[source.value=/^(axios|ky|ofetch|node-fetch|cross-fetch|undici)(\\/|$)/]", message: r2Msg },
]

const restricted = (...lists) => ['error', ...lists.flat()]

export default tseslint.config(
  {
    ignores: ['**/node_modules/**', '**/dist/**', 'kit-gates/**', 'blackbox/**', '.balcao/**'],
  },
  {
    // Comentário de supressão não desliga nada: as violações têm que ser corrigidas.
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' },
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { args: 'all', argsIgnorePattern: '^_', caughtErrors: 'all', ignoreRestSiblings: false }],
      '@typescript-eslint/ban-ts-comment': ['error', { 'ts-expect-error': true, 'ts-ignore': true, 'ts-nocheck': true, 'ts-check': false }],
    },
  },
  {
    files: ['api/**/*.{ts,mts,js,mjs}'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['web/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['web/vite.config.ts'],
    languageOptions: { globals: globals.node },
  },
  // Regras de código-fonte. A ordem importa: o último bloco que casa define no-restricted-syntax.
  {
    files: ['api/src/**/*.ts'],
    rules: { 'no-restricted-syntax': restricted(g5Api, r1) },
  },
  {
    files: ['api/src/config/**/*.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
  {
    files: ['web/src/**/*.{ts,tsx}'],
    rules: { 'no-restricted-syntax': restricted(g5Web, r1, r2) },
  },
  {
    files: ['web/src/api/**/*.{ts,tsx}'],
    rules: { 'no-restricted-syntax': restricted(g5Web, r1) },
  },
  {
    files: ['web/src/config/**/*.{ts,tsx}'],
    rules: { 'no-restricted-syntax': restricted(r2) },
  },
)
