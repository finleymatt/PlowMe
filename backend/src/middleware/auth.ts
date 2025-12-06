import { FastifyRequest, FastifyReply } from 'fastify';
import { JWTPayload } from '../types/index.js';

declare module 'fastify' {
  interface FastifyRequest {
    user: JWTPayload;
  }
}

export async function authenticate(request: FastifyRequest, reply: FastifyReply) {
  try {
    const token = request.headers.authorization?.replace('Bearer ', '');

    if (!token) {
      return reply.status(401).send({
        success: false,
        error: 'Authentication required'
      });
    }

    const decoded = await request.jwtVerify<JWTPayload>();
    request.user = decoded;

  } catch (error) {
    return reply.status(401).send({
      success: false,
      error: 'Invalid or expired token'
    });
  }
}

export async function optionalAuth(request: FastifyRequest, reply: FastifyReply) {
  try {
    const token = request.headers.authorization?.replace('Bearer ', '');

    if (token) {
      const decoded = await request.jwtVerify<JWTPayload>();
      request.user = decoded;
    }
  } catch {
    // Token invalid, but that's okay for optional auth
  }
}

export async function requireRole(...roles: Array<'customer' | 'driver' | 'admin'>) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    await authenticate(request, reply);

    if (!request.user || !roles.includes(request.user.role)) {
      return reply.status(403).send({
        success: false,
        error: 'Insufficient permissions'
      });
    }
  };
}

export async function requireDriver(request: FastifyRequest, reply: FastifyReply) {
  await authenticate(request, reply);

  if (request.user?.role !== 'driver' && request.user?.role !== 'admin') {
    return reply.status(403).send({
      success: false,
      error: 'Driver access required'
    });
  }
}

export async function requireAdmin(request: FastifyRequest, reply: FastifyReply) {
  await authenticate(request, reply);

  if (request.user?.role !== 'admin') {
    return reply.status(403).send({
      success: false,
      error: 'Admin access required'
    });
  }
}
