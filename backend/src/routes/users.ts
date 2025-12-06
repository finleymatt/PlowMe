import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { db, users, addresses, subscriptions, serviceRequests, payments } from '../db/index.js';
import { eq, desc } from 'drizzle-orm';
import { authenticate } from '../middleware/auth.js';

const updateProfileSchema = z.object({
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  email: z.string().email().optional(),
  phone: z.string().min(10).optional(),
  avatarUrl: z.string().url().optional(),
});

const updatePushTokenSchema = z.object({
  pushToken: z.string(),
});

export async function userRoutes(fastify: FastifyInstance) {
  // Get current user profile
  fastify.get('/me', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const user = await db.query.users.findFirst({
      where: eq(users.id, request.user.userId),
      with: {
        addresses: {
          where: (addr, { eq }) => eq(addr.isActive, true),
        },
        subscriptions: {
          where: (sub, { eq }) => eq(sub.status, 'active'),
          with: {
            plan: true,
            address: true,
          }
        }
      }
    });

    if (!user) {
      return reply.status(404).send({
        success: false,
        error: 'User not found'
      });
    }

    return {
      success: true,
      data: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        firstName: user.firstName,
        lastName: user.lastName,
        avatarUrl: user.avatarUrl,
        role: user.role,
        emailVerified: user.emailVerified,
        phoneVerified: user.phoneVerified,
        addresses: user.addresses,
        subscriptions: user.subscriptions,
        hasPaymentMethod: !!user.defaultPaymentMethodId,
        createdAt: user.createdAt,
      }
    };
  });

  // Update profile
  fastify.patch('/me', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const body = updateProfileSchema.parse(request.body);

      const [updatedUser] = await db.update(users)
        .set({
          ...body,
          updatedAt: new Date(),
        })
        .where(eq(users.id, request.user.userId))
        .returning();

      return {
        success: true,
        data: {
          id: updatedUser.id,
          email: updatedUser.email,
          phone: updatedUser.phone,
          firstName: updatedUser.firstName,
          lastName: updatedUser.lastName,
          avatarUrl: updatedUser.avatarUrl,
        }
      };

    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          error: 'Validation error',
          details: error.errors
        });
      }
      throw error;
    }
  });

  // Update push token
  fastify.post('/me/push-token', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const body = updatePushTokenSchema.parse(request.body);

      await db.update(users)
        .set({
          pushToken: body.pushToken,
          updatedAt: new Date(),
        })
        .where(eq(users.id, request.user.userId));

      return {
        success: true,
        message: 'Push token updated'
      };

    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          error: 'Validation error'
        });
      }
      throw error;
    }
  });

  // Get service history
  fastify.get('/me/services', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { page = 1, limit = 20 } = request.query as { page?: number; limit?: number };
    const offset = (page - 1) * limit;

    const services = await db.query.serviceRequests.findMany({
      where: eq(serviceRequests.userId, request.user.userId),
      orderBy: desc(serviceRequests.createdAt),
      limit,
      offset,
      with: {
        address: true,
        driver: {
          with: {
            user: {
              columns: {
                firstName: true,
                lastName: true,
                avatarUrl: true,
              }
            }
          }
        },
        photos: true,
        rating: true,
      }
    });

    const total = await db.select().from(serviceRequests)
      .where(eq(serviceRequests.userId, request.user.userId));

    return {
      success: true,
      data: {
        items: services,
        total: total.length,
        page,
        limit,
        totalPages: Math.ceil(total.length / limit),
      }
    };
  });

  // Get payment history
  fastify.get('/me/payments', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { page = 1, limit = 20 } = request.query as { page?: number; limit?: number };
    const offset = (page - 1) * limit;

    const paymentsList = await db.query.payments.findMany({
      where: eq(payments.userId, request.user.userId),
      orderBy: desc(payments.createdAt),
      limit,
      offset,
    });

    return {
      success: true,
      data: {
        items: paymentsList,
        page,
        limit,
      }
    };
  });

  // Delete account (soft delete)
  fastify.delete('/me', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    await db.update(users)
      .set({
        isActive: false,
        updatedAt: new Date(),
      })
      .where(eq(users.id, request.user.userId));

    return {
      success: true,
      message: 'Account deleted successfully'
    };
  });
}
