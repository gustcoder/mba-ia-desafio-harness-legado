import { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { appConfig } from '../../config/app'
import { AppError } from '../../domain/errors'
import type { CurrentUser, Role } from '../../domain/ticket'

declare module 'express-serve-static-core' {
  interface Request {
    user?: CurrentUser
  }
}

const secret = appConfig.jwtSecret

export function signToken(user: { id: string; role: string }) {
  return jwt.sign({ sub: user.id, role: user.role }, secret, { expiresIn: '8h' })
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'unauthorized', message: 'Token ausente' })
  }
  try {
    const payload = jwt.verify(header.slice(7), secret) as jwt.JwtPayload
    req.user = { id: payload.sub as string, role: payload.role as Role }
    next()
  } catch {
    return res.status(401).json({ error: 'unauthorized', message: 'Token inválido' })
  }
}

export function requireRole(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = req.user
    if (!user || !roles.includes(user.role)) {
      return res.status(403).json({ error: 'forbidden', message: 'Sem permissão' })
    }
    next()
  }
}

// Usuário autenticado de uma rota protegida por requireAuth.
export function currentUser(req: Request): CurrentUser {
  if (!req.user) throw new AppError(401, 'unauthorized', 'Token ausente')
  return req.user
}
