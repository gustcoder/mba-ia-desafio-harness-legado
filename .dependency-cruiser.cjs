// Regras de dependência do Balcão (G4, G6, G7, G8, G9). Rodadas pelo `npm run gates`.
// O nome de cada regra começa com o ID dela; o scripts/gates.mjs usa esse prefixo.
// tsPreCompilationDeps: true faz o cruiser enxergar também `import type` e `export type ... from`.
const PRISMA = '(^|/)(@prisma/client|\\.prisma/client)(/|$)'
const EXPRESS_MULTER = '(^|/)(@types/)?(express|express-serve-static-core|multer)(/|$)'
const OPENAI = '(^|/)openai(/|$)'

module.exports = {
  forbidden: [
    {
      name: 'G4-http-sem-prisma',
      comment: 'api/src/http/ não importa @prisma/client: rotas falam com services.',
      severity: 'error',
      from: { path: '^api/src/http/' },
      to: { path: PRISMA },
    },
    {
      name: 'G4-http-sem-repositories',
      comment: 'api/src/http/ não importa api/src/repositories/: rotas falam com services.',
      severity: 'error',
      from: { path: '^api/src/http/' },
      to: { path: '^api/src/repositories/' },
    },
    {
      name: 'G6-services-sem-express',
      comment: 'api/src/services/ não conhece express nem multer, nem por import type.',
      severity: 'error',
      from: { path: '^api/src/services/' },
      to: { path: EXPRESS_MULTER },
    },
    {
      name: 'G6-services-sem-http',
      comment: 'api/src/services/ não importa api/src/http/, nem por import type.',
      severity: 'error',
      from: { path: '^api/src/services/' },
      to: { path: '^api/src/http/' },
    },
    {
      name: 'G7-openai-so-em-integrations',
      comment: 'O pacote openai só é importado em api/src/integrations/.',
      severity: 'error',
      from: { path: '^(api|web)/', pathNot: '^api/src/integrations/' },
      to: { path: OPENAI },
    },
    {
      name: 'G8-web-sem-api',
      comment: 'Nada em web/ importa arquivos de api/, nem por import type.',
      severity: 'error',
      from: { path: '^web/' },
      to: { path: '^api/' },
    },
    {
      name: 'G9-sem-ciclo',
      comment: 'Nenhum import circular em api/src/ nem em web/src/.',
      severity: 'error',
      from: { path: '^(api|web)/src/' },
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    // Não excluir node_modules aqui: o exclude tira o pacote também como DESTINO e desliga G4/G6/G7 sem aviso.
    exclude: { path: '(^|/)dist/' },
    tsPreCompilationDeps: true,
    detectJSDocImports: true,
    moduleSystems: ['es6', 'cjs', 'tsd'],
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.tsx', '.d.ts', '.js', '.mjs', '.cjs', '.json'],
    },
  },
}
