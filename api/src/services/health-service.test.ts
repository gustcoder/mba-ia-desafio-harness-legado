import { describe, expect, it, vi } from 'vitest'
import { HealthService } from './health-service'

describe('HealthService', () => {
  it('diz que o banco está no ar quando o ping responde', async () => {
    expect(await new HealthService({ ping: async () => {} }).databaseIsUp()).toBe(true)
  })

  it('diz que o banco está fora quando o ping falha', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const service = new HealthService({
      ping: async () => {
        throw new Error('sem conexão')
      },
    })
    expect(await service.databaseIsUp()).toBe(false)
    log.mockRestore()
  })
})
