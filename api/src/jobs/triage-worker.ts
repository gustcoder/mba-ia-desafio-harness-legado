import { appConfig } from '../config/app'
import { triageService } from '../container'

const interval = appConfig.triageIntervalMs

async function loop() {
  try {
    await triageService.runOnce()
  } catch (err) {
    console.log('erro no worker', err)
  }
  setTimeout(loop, interval)
}

console.log(`worker de triagem rodando a cada ${interval}ms`)
loop()
