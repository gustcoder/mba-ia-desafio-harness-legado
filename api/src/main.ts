import { appConfig } from './config/app'
import { app } from './http/app'

const port = appConfig.port

app.listen(port, () => {
  console.log(`API rodando na porta ${port}`)
})
