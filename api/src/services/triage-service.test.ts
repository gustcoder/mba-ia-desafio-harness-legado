import { describe, expect, it, vi } from 'vitest'
import type { Ticket } from '../domain/ticket'
import type { TicketUpdate, TriageQueue } from '../repositories/ticket-repository'
import { TriageService } from './triage-service'

function queue(pending: Partial<Ticket>[]) {
  const updates: { id: string; data: TicketUpdate }[] = []
  const q: TriageQueue = {
    findPendingTriage: async () => pending as Ticket[],
    update: async (id, data) => {
      updates.push({ id, data })
      return { id } as Ticket
    },
  }
  return { q, updates }
}

describe('TriageService', () => {
  it('grava categoria e prioridade e marca como triado', async () => {
    const { q, updates } = queue([{ id: 't1', title: 'Fatura', description: 'Fatura em dobro' }])
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    await new TriageService(q, async () => ({ category: 'billing', priority: 'urgent' })).runOnce()
    log.mockRestore()
    expect(updates).toEqual([{ id: 't1', data: { category: 'billing', priority: 'urgent', triageStatus: 'done' } }])
  })

  it('marca como falha quando a classificação lança erro', async () => {
    const { q, updates } = queue([{ id: 't2', title: '[falha-ia]', description: 'qualquer coisa' }])
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    await new TriageService(q, async () => {
      throw new Error('classificacao falhou')
    }).runOnce()
    log.mockRestore()
    expect(updates).toEqual([{ id: 't2', data: { triageStatus: 'failed' } }])
  })
})
