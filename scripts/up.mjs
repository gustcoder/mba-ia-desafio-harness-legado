#!/usr/bin/env node
// `npm run up`: sobe ESTA cópia do Balcão inteira (Postgres, migrations, seed, API, worker e front).
// Idempotente: rodar de novo sem derrubar mantém o que já está no ar e não duplica a seed.
// Cada cópia (clone ou worktree) tem portas, banco, pasta de anexos e processos próprios.
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  BASE_PORTS,
  LOGS,
  ROOT,
  RUNTIME,
  UPLOADS,
  capture,
  compose,
  copyIdentity,
  fail,
  findFreePort,
  gitConfig,
  hasDocker,
  isAlive,
  killGroup,
  log,
  portIsFree,
  portsReservedBySiblings,
  readEnvFile,
  readState,
  runOrFail,
  sleep,
  writeState,
} from './lib/copia.mjs'

const API_DIR = path.join(ROOT, 'api')
const WEB_DIR = path.join(ROOT, 'web')

async function main() {
  const [major] = process.versions.node.split('.').map(Number)
  if (major < 22) fail(`Node ${process.versions.node} encontrado; o Balcão precisa do Node 22 ou superior.`)
  const dockerProblem = hasDocker()
  if (dockerProblem) fail(dockerProblem)

  mkdirSync(LOGS, { recursive: true })
  mkdirSync(UPLOADS, { recursive: true })

  const id = copyIdentity()
  const state = { COPY: id.slug, PROJECT: id.project, DB_NAME: id.dbName, ...readState() }
  log(`cópia ${state.COPY} em ${ROOT}`)

  // 1. Hook do Git (gates antes de cada commit). Caminho relativo: vale para cada worktree.
  if (gitConfig(['core.hooksPath']) !== '.githooks') {
    gitConfig(['core.hooksPath', '.githooks'])
    log('hook de pre-commit ativado (core.hooksPath=.githooks)')
  }

  // 2. Dependências, respeitando os lockfiles (npm ci). Só reinstala se o lockfile mudou.
  const pending = ['.', 'api', 'web'].filter((dir) => depsOutdated(dir))
  let restartAll = false
  if (pending.length) {
    restartAll = true
    await stopProcesses(state)
    for (const dir of pending) {
      log(`instalando dependências em ${dir} (npm ci)`)
      runOrFail('npm', ['ci', '--no-audit', '--no-fund'], { cwd: path.join(ROOT, dir) }, `npm ci em ${dir}`)
      writeFileSync(stampFile(dir), lockHash(dir))
    }
  }

  // 3. Portas: reusa as da subida anterior; senão, a primeira livre a partir das padrão.
  const taken = portsReservedBySiblings()
  for (const key of ['API_PORT', 'WEB_PORT']) {
    const pidKey = key === 'API_PORT' ? 'API_PID' : 'WEB_PID'
    const current = Number(state[key])
    const ours = current && isAlive(state[pidKey])
    if (current && !taken.has(current) && (ours || (await portIsFree(current)))) {
      taken.add(current)
      continue
    }
    if (ours) await killGroup(state[pidKey], key === 'API_PORT' ? 'API' : 'front')
    state[key] = await findFreePort(BASE_PORTS[key], taken)
    taken.add(state[key])
  }
  writeState(state)

  // 4. Postgres desta cópia (container e volume próprios).
  const dbChanged = await startDatabase(state, taken)
  restartAll = restartAll || dbChanged
  writeState(state)

  // 5. api/.env desta cópia: só as chaves da cópia são reescritas; o resto (ex.: AI_MODE) é preservado.
  const appEnv = {
    DATABASE_URL: `postgresql://balcao:balcao@localhost:${state.DB_PORT}/${state.DB_NAME}`,
    DATABASE_URL_TEST: `postgresql://balcao:balcao@localhost:${state.DB_PORT}/balcao_test`,
    PORT: String(state.API_PORT),
    UPLOAD_DIR: UPLOADS,
    CORS_ORIGIN: `http://localhost:${state.WEB_PORT}`,
  }
  // Atenção: não usar `restartAll ||= writeApiEnv(...)`: o curto-circuito pula a escrita do .env.
  const envChanged = writeApiEnv(appEnv)
  restartAll = restartAll || envChanged
  const env = { ...process.env, ...readEnvFile(path.join(API_DIR, '.env')) }

  // 6. Prisma: client, migrations e seed (a seed é idempotente).
  log('gerando o Prisma Client')
  runOrFail('npx', ['--no-install', 'prisma', 'generate'], { cwd: API_DIR, env, stdio: ['ignore', 'ignore', 'inherit'] }, 'prisma generate')
  log('aplicando migrations')
  let migrated = false
  for (let i = 0; i < 10 && !migrated; i++) {
    const res = capture('npx', ['--no-install', 'prisma', 'migrate', 'deploy'], { cwd: API_DIR, env })
    migrated = res.status === 0
    if (!migrated) {
      if (i === 9) fail(`prisma migrate deploy falhou:\n${res.stdout}${res.stderr}`)
      await sleep(1500)
    }
  }
  log('carregando a seed')
  runOrFail('npm', ['run', '--silent', 'seed'], { cwd: API_DIR, env }, 'seed')

  // 7. Processos: API, worker e front, nessa ordem. Os que já estão no ar e saudáveis continuam.
  if (restartAll) await stopProcesses(state)
  const apiUrl = `http://localhost:${state.API_PORT}`
  const webUrl = `http://localhost:${state.WEB_PORT}`

  if (!(isAlive(state.API_PID) && (await responds(`${apiUrl}/api/health`)))) {
    await killGroup(state.API_PID, 'API')
    state.API_PID = start('api', 'npm', ['run', 'dev'], API_DIR, env)
    writeState(state)
    await waitFor(`${apiUrl}/api/health`, 'api', state.API_PID)
  }
  log(`API no ar: ${apiUrl}`)

  if (!isAlive(state.WORKER_PID)) {
    state.WORKER_PID = start('worker', 'npm', ['run', 'worker'], API_DIR, env)
    writeState(state)
    await sleep(2000)
    if (!isAlive(state.WORKER_PID)) fail(`o worker saiu logo depois de subir.\n${tailLog('worker')}`)
  }
  log('worker de triagem no ar')

  if (!(isAlive(state.WEB_PID) && (await responds(webUrl)))) {
    await killGroup(state.WEB_PID, 'front')
    const webEnv = { ...process.env, VITE_API_URL: apiUrl }
    state.WEB_PID = start('web', 'npm', ['run', 'dev', '--', '--port', String(state.WEB_PORT), '--strictPort'], WEB_DIR, webEnv)
    writeState(state)
    await waitFor(webUrl, 'web', state.WEB_PID)
  }
  log(`front no ar: ${webUrl}`)
  writeState(state)

  console.log(`
Balcão no ar (cópia ${state.COPY})
  API:      ${apiUrl}   (saúde: ${apiUrl}/api/health)
  Front:    ${webUrl}
  Banco:    postgresql://balcao:balcao@localhost:${state.DB_PORT}/${state.DB_NAME}   (container do projeto ${state.PROJECT})
  Anexos:   ${UPLOADS}
  Logs:     ${LOGS}
  IA:       ${env.AI_MODE === 'openai' ? 'openai' : 'fake'}

Derrubar esta cópia: npm run down
Contas: admin@balcao.dev / Admin@123, agente@balcao.dev / Agente@123, cliente@balcao.dev / Cliente@123`)
}

function lockHash(dir) {
  return createHash('sha1')
    .update(readFileSync(path.join(ROOT, dir, 'package-lock.json')))
    .digest('hex')
}

function stampFile(dir) {
  return path.join(RUNTIME, `deps-${dir === '.' ? 'raiz' : dir}.sha1`)
}

function depsOutdated(dir) {
  if (!existsSync(path.join(ROOT, dir, 'node_modules'))) return true
  return !existsSync(stampFile(dir)) || readFileSync(stampFile(dir), 'utf8') !== lockHash(dir)
}

async function stopProcesses(state) {
  for (const [key, name] of [
    ['WEB_PID', 'front'],
    ['WORKER_PID', 'worker'],
    ['API_PID', 'API'],
  ]) {
    if (await killGroup(state[key], name)) log(`${name} parado para reiniciar`)
    delete state[key]
  }
}

async function startDatabase(state, taken) {
  const before = state.DB_PORT
  const running = () => {
    const res = compose(state.PROJECT, ['ps', '--status', 'running', '--quiet', 'db'])
    return res.status === 0 && res.stdout.trim() !== ''
  }
  let port = Number(state.DB_PORT)
  if (!(port && !taken.has(port) && (running() || (await portIsFree(port))))) {
    port = await findFreePort(BASE_PORTS.DB_PORT, taken)
  }
  for (let attempt = 0; ; attempt++) {
    state.DB_PORT = port
    const env = { BALCAO_DB_PORT: String(port), BALCAO_DB_NAME: state.DB_NAME }
    log(`subindo o Postgres (projeto ${state.PROJECT}, porta ${port})`)
    const res = compose(state.PROJECT, ['up', '-d', 'db'], env)
    if (res.status === 0) break
    const out = `${res.stdout}${res.stderr}`
    if (attempt < 5 && /port is already allocated|address already in use|bind/i.test(out)) {
      taken.add(port)
      port = await findFreePort(port + 1, taken)
      continue
    }
    fail(`docker compose up falhou:\n${out}`)
  }
  taken.add(port)
  // Espera o Postgres aceitar conexão TCP (durante a inicialização ele só ouve o socket local).
  for (let i = 0; i < 120; i++) {
    const res = compose(state.PROJECT, ['exec', '-T', 'db', 'pg_isready', '-h', '127.0.0.1', '-U', 'balcao', '-d', state.DB_NAME])
    if (res.status === 0) return String(before) !== String(port)
    await sleep(500)
  }
  fail(`o Postgres não ficou pronto em 60s. Veja: docker compose -p ${state.PROJECT} logs db`)
}

function writeApiEnv(managed) {
  const file = path.join(API_DIR, '.env')
  const source = existsSync(file) ? file : path.join(API_DIR, '.env.example')
  const original = existsSync(file) ? readFileSync(file, 'utf8') : ''
  const lines = readFileSync(source, 'utf8').split('\n')
  const seen = new Set()
  const out = lines.map((line) => {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/)
    if (m && m[1] in managed) {
      seen.add(m[1])
      return `${m[1]}=${managed[m[1]]}`
    }
    return line
  })
  while (out.length && out[out.length - 1] === '') out.pop()
  for (const [k, v] of Object.entries(managed)) if (!seen.has(k)) out.push(`${k}=${v}`)
  const next = out.join('\n') + '\n'
  if (next === original) return false
  writeFileSync(file, next)
  log(original ? 'api/.env atualizado para esta cópia' : 'api/.env criado a partir do .env.example')
  return Boolean(original)
}

function start(name, cmd, args, cwd, env) {
  const out = openSync(path.join(LOGS, `${name}.log`), 'a')
  const child = spawn(cmd, args, { cwd, env, detached: true, stdio: ['ignore', out, out] })
  child.unref()
  log(`${name} iniciado (pid ${child.pid}, log em .balcao/logs/${name}.log)`)
  return child.pid
}

async function responds(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2000) })
    return res.ok
  } catch {
    return false
  }
}

async function waitFor(url, name, pid) {
  for (let i = 0; i < 180; i++) {
    if (await responds(url)) return
    if (!isAlive(pid)) fail(`${name} saiu antes de responder em ${url}.\n${tailLog(name)}`)
    await sleep(500)
  }
  fail(`${name} não respondeu em ${url} em 90s.\n${tailLog(name)}`)
}

function tailLog(name) {
  const file = path.join(LOGS, `${name}.log`)
  if (!existsSync(file)) return ''
  return `Últimas linhas de ${file}:\n${readFileSync(file, 'utf8').split('\n').slice(-20).join('\n')}`
}

main().catch((err) => fail(err?.stack ?? String(err)))
