// Utilitários compartilhados por scripts/up.mjs e scripts/down.mjs.
// Só módulos nativos do Node: precisa rodar num clone limpo, antes de qualquer npm ci.
import { createHash } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const RUNTIME = path.join(ROOT, '.balcao')
const STATE_FILE = path.join(RUNTIME, 'state.env')
export const LOGS = path.join(RUNTIME, 'logs')
export const UPLOADS = path.join(RUNTIME, 'uploads')

// Portas de partida. A 3000 é de outro sistema da empresa e nunca é usada.
export const BASE_PORTS = { API_PORT: 4000, WEB_PORT: 5173, DB_PORT: 5432 }
const FORBIDDEN_PORTS = new Set([3000])

export function log(msg) {
  console.log(`[balcao] ${msg}`)
}

export function fail(msg) {
  console.error(`\n[balcao] ERRO: ${msg}`)
  process.exit(1)
}

// Identidade estável da cópia: nome da pasta + hash curto do caminho absoluto.
export function copyIdentity() {
  const base = path
    .basename(ROOT)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24) || 'copia'
  const hash = createHash('sha1').update(ROOT).digest('hex').slice(0, 6)
  const slug = `${base}-${hash}`
  return { slug, project: `balcao-${slug}`, dbName: `balcao_${slug.replace(/-/g, '_')}` }
}

export function readEnvFile(file) {
  const out = {}
  if (!existsSync(file)) return out
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
    if (m) out[m[1]] = m[2].replace(/^"(.*)"$/, '$1')
  }
  return out
}

export function readState() {
  return readEnvFile(STATE_FILE)
}

export function writeState(state) {
  mkdirSync(RUNTIME, { recursive: true })
  const body = Object.entries(state)
    .map(([k, v]) => `${k}=${v}`)
    .join('\n')
  writeFileSync(STATE_FILE, `# Estado desta cópia do Balcão (gerado pelo npm run up; não edite à mão)\n${body}\n`)
}

// Portas gravadas pelas OUTRAS worktrees do mesmo repositório (mesmo que estejam derrubadas).
export function portsReservedBySiblings() {
  const reserved = new Set()
  const res = spawnSync('git', ['worktree', 'list', '--porcelain'], { cwd: ROOT, encoding: 'utf8' })
  if (res.status !== 0) return reserved
  for (const line of res.stdout.split('\n')) {
    if (!line.startsWith('worktree ')) continue
    const dir = line.slice('worktree '.length).trim()
    if (path.resolve(dir) === ROOT) continue
    const st = readEnvFile(path.join(dir, '.balcao', 'state.env'))
    for (const key of Object.keys(BASE_PORTS)) if (st[key]) reserved.add(Number(st[key]))
  }
  return reserved
}

function canListen(port, host) {
  return new Promise((resolve) => {
    const srv = net.createServer()
    srv.once('error', (err) => resolve(err.code === 'EAFNOSUPPORT' || err.code === 'EADDRNOTAVAIL' ? 'n/a' : false))
    srv.listen({ port, host, exclusive: true }, () => srv.close(() => resolve(true)))
  })
}

function someoneAnswers(port, host) {
  return new Promise((resolve) => {
    const sock = net.connect({ port, host })
    const done = (v) => {
      sock.destroy()
      resolve(v)
    }
    sock.setTimeout(300, () => done(false))
    sock.once('connect', () => done(true))
    sock.once('error', () => done(false))
  })
}

export async function portIsFree(port) {
  if (FORBIDDEN_PORTS.has(port)) return false
  for (const host of ['0.0.0.0', '::']) {
    if ((await canListen(port, host)) === false) return false
  }
  for (const host of ['127.0.0.1', '::1']) {
    if (await someoneAnswers(port, host)) return false
  }
  return true
}

export async function findFreePort(start, taken) {
  for (let port = start; port < start + 200; port++) {
    if (taken.has(port) || FORBIDDEN_PORTS.has(port)) continue
    if (await portIsFree(port)) return port
  }
  fail(`nenhuma porta livre entre ${start} e ${start + 199}`)
}

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { stdio: 'inherit', ...opts })
  if (res.error) fail(`não consegui rodar ${cmd}: ${res.error.message}`)
  return res.status ?? 1
}

export function runOrFail(cmd, args, opts = {}, what = `${cmd} ${args.join(' ')}`) {
  if (run(cmd, args, opts) !== 0) fail(`${what} falhou (veja a saída acima).`)
}

export function capture(cmd, args, opts = {}) {
  return spawnSync(cmd, args, { encoding: 'utf8', ...opts })
}

export function compose(project, args, env = {}, opts = {}) {
  return spawnSync('docker', ['compose', '-p', project, '-f', path.join(ROOT, 'docker-compose.yml'), ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, ...env },
    ...opts,
  })
}

export function isAlive(pid) {
  if (!pid) return false
  try {
    process.kill(Number(pid), 0)
    return true
  } catch (err) {
    return err.code === 'EPERM'
  }
}

// Encerra o grupo de processos inteiro (npm -> sh -> tsx -> node), com SIGKILL se não sair.
export async function killGroup(pid, name) {
  if (!isAlive(pid)) return false
  const signal = (sig) => {
    try {
      process.kill(-Number(pid), sig)
    } catch {
      try {
        process.kill(Number(pid), sig)
      } catch {
        // já saiu
      }
    }
  }
  signal('SIGTERM')
  for (let i = 0; i < 50 && isAlive(pid); i++) await sleep(100)
  if (isAlive(pid)) {
    log(`${name} não saiu com SIGTERM; usando SIGKILL`)
    signal('SIGKILL')
  }
  return true
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export function hasDocker() {
  const v = capture('docker', ['compose', 'version'])
  if (v.error || v.status !== 0) return 'O comando `docker compose` não está disponível. Instale o Docker com o plugin compose.'
  const info = capture('docker', ['info', '--format', '{{.ServerVersion}}'])
  if (info.status !== 0) return 'O Docker está instalado, mas o daemon não responde. Inicie o Docker e rode de novo.'
  return null
}

export function gitConfig(args) {
  try {
    return execFileSync('git', ['config', ...args], { cwd: ROOT, encoding: 'utf8' }).trim()
  } catch {
    return ''
  }
}
