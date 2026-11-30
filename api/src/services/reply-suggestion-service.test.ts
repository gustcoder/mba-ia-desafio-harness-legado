import { describe, expect, it } from 'vitest'
import type { CurrentUser, Ticket } from '../domain/ticket'
import type { User } from '../domain/user'
import type { UserRepository } from '../repositories/user-repository'
import { ReplySuggestionService, SuggestReply } from './reply-suggestion-service'
import type { TicketService } from './ticket-service'

const ticket = { id: 't1', customerId: 'c1', title: 'Erro no login', description: 'Não consigo entrar' } as Ticket
const tickets = { getById: async () => ticket } as unknown as TicketService

function users(found: Partial<User> | null): UserRepository {
  return {
    findById: async () => found as User | null,
    findByEmail: async () => null,
    create: async () => {
      throw new Error('não usado')
    },
  }
}

const echo: SuggestReply = async (input) => `${input.customerName}|${input.title}|${input.description}`
const agent: CurrentUser = { id: 'a1', role: 'agent' }

describe('ReplySuggestionService', () => {
  it('não deixa cliente pedir sugestão', async () => {
    const service = new ReplySuggestionService(tickets, users(null), echo)
    await expect(service.suggestFor({ id: 'c1', role: 'customer' }, 't1')).rejects.toMatchObject({ status: 403, code: 'forbidden' })
  })

  it('usa o nome do cliente do chamado', async () => {
    const service = new ReplySuggestionService(tickets, users({ name: 'Maria' }), echo)
    expect(await service.suggestFor(agent, 't1')).toBe('Maria|Erro no login|Não consigo entrar')
  })

  it('usa "cliente" quando o cliente não existe mais', async () => {
    const service = new ReplySuggestionService(tickets, users(null), echo)
    expect(await service.suggestFor(agent, 't1')).toBe('cliente|Erro no login|Não consigo entrar')
  })
})
