#!/usr/bin/env node
// `npm run down`: derruba só o que o `npm run up` DESTA cópia iniciou (front, worker, API e o
// container do Postgres dela). Outras cópias não são tocadas. O volume do banco e os anexos ficam,
// então a próxima subida encontra os dados. `npm run down -- --volumes` apaga o banco também.
import { rmSync } from 'node:fs'
import { UPLOADS, compose, copyIdentity, hasDocker, killGroup, log, readState, writeState } from './lib/copia.mjs'

const wipe = process.argv.includes('--volumes')
const id = copyIdentity()
const state = { COPY: id.slug, PROJECT: id.project, DB_NAME: id.dbName, ...readState() }

for (const [key, name] of [
  ['WEB_PID', 'front'],
  ['WORKER_PID', 'worker'],
  ['API_PID', 'API'],
]) {
  if (await killGroup(state[key], name)) log(`${name} parado (pid ${state[key]})`)
  delete state[key]
}
writeState(state)

const dockerProblem = hasDocker()
if (dockerProblem) {
  log(`${dockerProblem} O container ${state.PROJECT} não foi parado.`)
  process.exit(1)
}
const res = compose(state.PROJECT, ['down', ...(wipe ? ['--volumes'] : [])], {
  BALCAO_DB_PORT: String(state.DB_PORT ?? 5432),
  BALCAO_DB_NAME: state.DB_NAME,
})
if (res.status !== 0) {
  console.error(res.stdout + res.stderr)
  process.exit(1)
}
log(`Postgres da cópia parado (projeto ${state.PROJECT}${wipe ? ', volume apagado' : ', volume mantido'})`)
if (wipe) {
  rmSync(UPLOADS, { recursive: true, force: true })
  log('anexos apagados')
}
log(`cópia ${state.COPY} derrubada`)
