import type { DatabaseProbe } from '../repositories/health-repository'

export class HealthService {
  constructor(private db: DatabaseProbe) {}

  // true se o banco responde. O erro é logado, como antes.
  async databaseIsUp() {
    try {
      await this.db.ping()
      return true
    } catch (err) {
      console.log('health: banco fora', err)
      return false
    }
  }
}
