// Configuração da API e do worker que não depende do banco.
// Único lugar (junto com env.ts) onde process.env é lido (regra G5).
// Os defaults reproduzem o comportamento antigo; `npm run up` preenche tudo por cópia.
const read = (name: string) => process.env[name] || undefined

export const appConfig = {
  port: Number(read('PORT') ?? 4000),
  jwtSecret: read('JWT_SECRET') ?? 'dev-secret',
  aiMode: read('AI_MODE') === 'openai' ? 'openai' : 'fake',
  openaiApiKey: process.env.OPENAI_API_KEY,
  uploadDir: read('UPLOAD_DIR') ?? '/tmp/balcao/uploads',
  triageIntervalMs: Number(read('TRIAGE_INTERVAL_MS') ?? 2000),
  corsOrigin: read('CORS_ORIGIN') ?? 'http://localhost:5173',
} as const
