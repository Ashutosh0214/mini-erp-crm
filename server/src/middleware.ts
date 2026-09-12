import { RequestHandler, ErrorRequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { Prisma, Role } from '@prisma/client';
import { ZodError } from 'zod';
import { prisma } from './db';
export class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }
export const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32) throw new Error('JWT_SECRET must contain at least 32 characters');
declare global { namespace Express { interface Request { user: { id: string; role: Role }; } } }
export const authenticate: RequestHandler = async (req, _res, next) => {
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) throw new HttpError(401, 'Bearer token required');
  let payload: jwt.JwtPayload | string;
  try { payload = jwt.verify(token, jwtSecret!, { algorithms: ['HS256'] }); }
  catch { throw new HttpError(401, 'Invalid or expired token'); }
  if (typeof payload === 'string' || !payload.sub) throw new HttpError(401, 'Invalid token');
  const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true, role: true } });
  if (!user) throw new HttpError(401, 'Invalid token');
  req.user = { id: user.id, role: user.role };
  next();
};
export const allow = (...roles: Role[]): RequestHandler => (req, _res, next) => {
  if (req.user.role !== 'Admin' && !roles.includes(req.user.role) && !(req.user.role === 'Operations' && roles.includes('Warehouse'))) throw new HttpError(403, 'Insufficient permissions');
  next();
};
export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof ZodError) { res.status(400).json({ message: 'Validation failed', errors: error.issues }); return; }
  if (error instanceof HttpError) { res.status(error.status).json({ message: error.message }); return; }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    const mapping: Record<string, [number, string]> = { P2002: [409, 'Unique value already exists'], P2025: [404, 'Record not found'], P2003: [400, 'Referenced record does not exist'], P2034: [409, 'Concurrent update conflict; retry the request'], P2020: [400, 'Numeric value is out of range'] };
    const result = mapping[error.code];
    if (result) { res.status(result[0]).json({ message: result[1] }); return; }
  }
  if (error?.type === 'entity.parse.failed') { res.status(400).json({ message: 'Invalid JSON body' }); return; }
  if (error?.type === 'entity.too.large') { res.status(413).json({ message: 'Request body too large' }); return; }
  console.error(error);
  res.status(500).json({ message: 'Internal server error' });
};
