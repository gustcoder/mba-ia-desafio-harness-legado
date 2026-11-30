#!/usr/bin/env node
// Gates do Balcão: `npm run gates` na raiz.
// Roda todas as verificações (sem parar na primeira falha) e termina com a lista
// "ID arquivo [detalhe]", uma linha por violação. Sai com 1 se houver qualquer violação.
//
//   G1  tipos            tsc --noEmit em api/ e web/
//   G2  lint             ESLint (eslint.config.mjs) + busca de comentários de supressão
//   G3  testes unitários vitest em api/ (api/src/**/*.test.ts)
//   G4 G6 G7 G8 G9       dependency-cruiser (.dependency-cruiser.cjs)
//   G5  env              ESLint (no-restricted-syntax, mensagens "G5: ...")
//   G10 código morto     knip (knip.json)
//   R1  endereço fixo    ESLint (mensagens "R1: ...")
//   R2  HTTP só em web/src/api/  ESLint (mensagens "R2: ...")
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const rel = (p) => path.relative(ROOT, path.resolve(ROOT, p)).split(path.sep).join('/')
const bin = (dir, name) => path.join(ROOT, dir, 'node_modules', '.bin', name)

function run(cmd, args, cwd = ROOT) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' } })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (d) => (stdout += d))
    child.stderr.on('data', (d) => (stderr += d))
    child.on('error', (err) => resolve({ status: 127, stdout, stderr: stderr + String(err) }))
    child.on('close', (status) => resolve({ status: status ?? 1, stdout, stderr }))
  })
}

function tail(text, lines = 15) {
  return text.trim().split('\n').slice(-lines).join('\n')
}

// Cada verificação devolve { violations: [{ id, file, extra?, detail? }], error?: string }.
// `error` marca falha da própria ferramenta: vira violação para nunca passar em silêncio.

async function tipos(pkg) {
  const res = await run(bin(pkg, 'tsc'), ['--noEmit', '--pretty', 'false', '-p', '.'], path.join(ROOT, pkg))
  const violations = []
  for (const line of res.stdout.split('\n')) {
    const m = line.match(/^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/)
    if (m) violations.push({ id: 'G1', file: rel(path.join(pkg, m[1])), detail: `${m[2]}:${m[3]} ${m[4]} ${m[5]}` })
    else if (/error TS\d+/.test(line)) violations.push({ id: 'G1', file: `${pkg}/tsconfig.json`, detail: line.trim() })
  }
  if (res.status !== 0 && violations.length === 0) return { violations, error: `tsc em ${pkg} falhou:\n${tail(res.stdout + res.stderr)}` }
  return { violations }
}

async function lint() {
  const res = await run(bin('.', 'eslint'), ['api', 'web', '--format', 'json', '--max-warnings', '0'])
  let results
  try {
    results = JSON.parse(res.stdout)
  } catch {
    return { violations: [], error: `ESLint não rodou:\n${tail(res.stdout + res.stderr)}` }
  }
  const violations = []
  for (const r of results) {
    for (const msg of r.messages) {
      const m = msg.message.match(/^(G\d+|R\d+):/)
      violations.push({
        id: m ? m[1] : 'G2',
        file: rel(r.filePath),
        detail: `${msg.line ?? 0}:${msg.column ?? 0} ${msg.message}${msg.ruleId ? ` (${msg.ruleId})` : ''}`,
      })
    }
  }
  if (res.status !== 0 && violations.length === 0) return { violations, error: `ESLint falhou:\n${tail(res.stdout + res.stderr)}` }
  return { violations }
}

function walk(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.(ts|tsx|js|jsx|mts|cts|mjs|cjs)$/.test(name)) out.push(full)
  }
  return out
}

async function supressoes() {
  const violations = []
  const re = /eslint-disable|@ts-ignore|@ts-expect-error|@ts-nocheck/
  for (const file of [...walk(path.join(ROOT, 'api/src')), ...walk(path.join(ROOT, 'web/src'))]) {
    readFileSync(file, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (re.test(line)) violations.push({ id: 'G2', file: rel(file), detail: `${i + 1} comentário de supressão: corrija a violação em vez de escondê-la` })
      })
  }
  return { violations }
}

async function testes() {
  const dir = mkdtempSync(path.join(tmpdir(), 'balcao-gates-'))
  const out = path.join(dir, 'vitest.json')
  const res = await run(bin('api', 'vitest'), ['run', '--reporter=json', `--outputFile=${out}`], path.join(ROOT, 'api'))
  const violations = []
  try {
    const report = JSON.parse(readFileSync(out, 'utf8'))
    for (const file of report.testResults) {
      if (file.status === 'passed') continue
      const failed = file.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName)
      violations.push({
        id: 'G3',
        file: rel(file.name),
        detail: failed.length ? `falhou: ${failed.join('; ')}` : tail(file.message || 'arquivo de teste não rodou', 3),
      })
    }
  } catch {
    return { violations, error: `vitest não gerou relatório:\n${tail(res.stdout + res.stderr)}` }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  if (res.status !== 0 && violations.length === 0) return { violations, error: `vitest falhou:\n${tail(res.stdout + res.stderr)}` }
  return { violations }
}

async function dependencias() {
  const res = await run(bin('.', 'depcruise'), ['api', 'web', '--config', '.dependency-cruiser.cjs', '--output-type', 'json'])
  let report
  try {
    report = JSON.parse(res.stdout)
  } catch {
    return { violations: [], error: `dependency-cruiser não rodou:\n${tail(res.stdout + res.stderr)}` }
  }
  const violations = report.summary.violations.map((v) => ({
    id: v.rule.name.split('-')[0],
    file: v.from,
    detail: v.cycle ? `ciclo: ${[v.from, ...v.cycle.map((c) => c.name ?? c)].join(' → ')}` : `importa ${v.to} (${v.rule.name})`,
  }))
  if (res.status !== 0 && violations.length === 0) return { violations, error: `dependency-cruiser falhou:\n${tail(res.stdout + res.stderr)}` }
  return { violations }
}

const KNIP_TIPOS = {
  files: 'arquivo sem uso',
  dependencies: 'dependência sem uso',
  devDependencies: 'devDependency sem uso',
  optionalPeerDependencies: 'peerDependency opcional sem uso',
  unlisted: 'dependência usada e não declarada',
  binaries: 'binário não declarado',
  unresolved: 'import não resolvido',
  exports: 'export sem uso',
  nsExports: 'export sem uso (namespace)',
  types: 'tipo exportado sem uso',
  nsTypes: 'tipo exportado sem uso (namespace)',
  enumMembers: 'membro de enum sem uso',
  duplicates: 'export duplicado',
}

async function codigoMorto() {
  const res = await run(bin('.', 'knip'), ['--reporter', 'json', '--no-progress'])
  let report
  try {
    report = JSON.parse(res.stdout)
  } catch {
    return { violations: [], error: `knip não rodou:\n${tail(res.stdout + res.stderr)}` }
  }
  const violations = []
  for (const issue of report.issues) {
    for (const [tipo, label] of Object.entries(KNIP_TIPOS)) {
      for (const item of issue[tipo] ?? []) {
        const items = Array.isArray(item) ? item : [item]
        const name = items.map((i) => i.name).join(', ')
        violations.push({
          id: 'G10',
          file: rel(issue.file),
          extra: tipo === 'files' ? undefined : name,
          detail: `${label}${tipo === 'files' ? '' : `: ${name}`}`,
        })
      }
    }
  }
  if (res.status !== 0 && violations.length === 0) return { violations, error: `knip falhou:\n${tail(res.stdout + res.stderr)}` }
  return { violations }
}

const checks = [
  ['G1 tipos (api)', () => tipos('api')],
  ['G1 tipos (web)', () => tipos('web')],
  ['G2/G5/R1/R2 lint', lint],
  ['G2 supressões', supressoes],
  ['G3 testes unitários', testes],
  ['G4/G6/G7/G8/G9 dependências', dependencias],
  ['G10 código morto', codigoMorto],
]

const faltando = ['.', 'api', 'web'].filter((d) => !existsSync(path.join(ROOT, d, 'node_modules')))
if (faltando.length) {
  console.error(`Dependências não instaladas em: ${faltando.join(', ')}. Rode \`npm run up\` (ou \`npm ci\` nessas pastas).`)
  process.exit(1)
}

const inicio = Date.now()
const results = await Promise.all(
  checks.map(async ([nome, fn]) => {
    const t = Date.now()
    try {
      return { nome, ...(await fn()), ms: Date.now() - t }
    } catch (err) {
      return { nome, violations: [], error: String(err?.stack ?? err), ms: Date.now() - t }
    }
  }),
)

const all = []
console.log('Gates do Balcão\n')
for (const r of results) {
  const ok = r.violations.length === 0 && !r.error
  console.log(`${ok ? 'ok  ' : 'FALHA'} ${r.nome} (${(r.ms / 1000).toFixed(1)}s)`)
  for (const v of r.violations) console.log(`      ${v.id} ${v.file} ${v.detail ?? ''}`)
  if (r.error) {
    console.log(r.error.replace(/^/gm, '      '))
    all.push({ id: r.nome.split(' ')[0].split('/')[0], file: 'ferramenta', extra: 'erro ao rodar (veja acima)' })
  }
  all.push(...r.violations)
}

const linhas = [...new Set(all.map((v) => [v.id, v.file, v.extra].filter(Boolean).join(' ')))].sort((a, b) => {
  const [ia, ib] = [a, b].map((l) => l.split(' ')[0])
  const na = (s) => (s[0] === 'G' ? 0 : 100) + Number(s.slice(1)) || 0
  return na(ia) - na(ib) || a.localeCompare(b)
})

console.log(`\nTempo total: ${((Date.now() - inicio) / 1000).toFixed(1)}s`)
if (linhas.length === 0) {
  console.log('Gates: tudo passou.')
  process.exit(0)
}
console.log(`\nViolações (${linhas.length}):`)
for (const l of linhas) console.log(l)
process.exit(1)
