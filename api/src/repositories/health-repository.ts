import { prisma } from './prisma'

export interface DatabaseProbe {
  ping(): Promise<void>
}

export const databaseProbe: DatabaseProbe = {
  async ping() {
    await prisma.$queryRaw`SELECT 1`
  },
}
