// Composition root: liga config, repositórios e integrações aos services.
// http/ e jobs/ pegam os services daqui; só este arquivo conhece as implementações concretas.
import { appConfig } from './config/app'
import { classifyTicket, suggestReply } from './integrations/ai-client'
import { attachmentRepository } from './repositories/attachment-repository'
import { databaseProbe } from './repositories/health-repository'
import { replyRepository } from './repositories/reply-repository'
import { ticketRepository } from './repositories/ticket-repository'
import { userRepository } from './repositories/user-repository'
import { AttachmentService } from './services/attachment-service'
import { AuthService } from './services/auth-service'
import { HealthService } from './services/health-service'
import { ReplySuggestionService } from './services/reply-suggestion-service'
import { StatsService } from './services/stats-service'
import { TicketService } from './services/ticket-service'
import { TriageService } from './services/triage-service'

export const ticketService = new TicketService(ticketRepository, replyRepository)
export const attachmentService = new AttachmentService(attachmentRepository, ticketService, appConfig.uploadDir)
export const authService = new AuthService(userRepository)
export const statsService = new StatsService(ticketRepository)
export const healthService = new HealthService(databaseProbe)
export const replySuggestionService = new ReplySuggestionService(ticketService, userRepository, suggestReply)
export const triageService = new TriageService(ticketRepository, classifyTicket)
