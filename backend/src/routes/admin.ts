import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { db, users, drivers, subscriptions, serviceRequests, payments, subscriptionPlans, pricingConfig } from '../db/index.js';
import { eq, desc, sql, and, count } from 'drizzle-orm';
import { requireAdmin } from '../middleware/auth.js';

const updatePricingSchema = z.object({
  basePrice: z.number().positive().optional(),
  pricePerInch: z.number().positive().optional(),
  saltingAddon: z.number().positive().optional(),
  pathClearingAddon: z.number().positive().optional(),
  rushFeeMultiplier: z.number().min(1).optional(),
  nightFeeMultiplier: z.number().min(1).optional(),
});

const createPlanSchema = z.object({
  name: z.string().min(1),
  tier: z.enum(['basic', 'standard', 'premium']),
  description: z.string().optional(),
  priceMonthly: z.number().positive(),
  priceSeason: z.number().positive().optional(),
  snowfallThreshold: z.number().min(0.5).max(6).default(2),
  maxProperties: z.number().int().positive().default(1),
  priorityLevel: z.number().int().positive().default(1),
  includesSalting: z.boolean().default(false),
  includesPathClearing: z.boolean().default(false),
});

export async function adminRoutes(fastify: FastifyInstance) {
  // Dashboard stats
  fastify.get('/dashboard', { preHandler: [requireAdmin] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    // Get counts
    const [
      totalUsers,
      totalDrivers,
      activeSubscriptions,
      todayServices,
      monthRevenue,
    ] = await Promise.all([
      db.select({ count: count() }).from(users).where(eq(users.isActive, true)),
      db.select({ count: count() }).from(drivers).where(eq(drivers.isActive, true)),
      db.select({ count: count() }).from(subscriptions).where(eq(subscriptions.status, 'active')),
      db.select({ count: count() }).from(serviceRequests).where(
        sql`${serviceRequests.createdAt} >= ${todayStart}`
      ),
      db.select({
        total: sql<number>`COALESCE(SUM(${payments.amount}), 0)`
      }).from(payments).where(
        and(
          eq(payments.status, 'completed'),
          sql`${payments.createdAt} >= ${monthStart}`
        )
      ),
    ]);

    // Recent activity
    const recentServices = await db.query.serviceRequests.findMany({
      orderBy: desc(serviceRequests.createdAt),
      limit: 10,
      with: {
        user: {
          columns: {
            firstName: true,
            lastName: true,
          }
        },
        driver: {
          with: {
            user: {
              columns: {
                firstName: true,
                lastName: true,
              }
            }
          }
        },
        address: true,
      }
    });

    return {
      success: true,
      data: {
        stats: {
          totalUsers: totalUsers[0].count,
          totalDrivers: totalDrivers[0].count,
          activeSubscriptions: activeSubscriptions[0].count,
          todayServices: todayServices[0].count,
          monthRevenue: monthRevenue[0].total,
        },
        recentServices,
      }
    };
  });

  // Get all users
  fastify.get('/users', { preHandler: [requireAdmin] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { page = 1, limit = 50, role, search } = request.query as {
      page?: number;
      limit?: number;
      role?: string;
      search?: string;
    };

    let query = db.query.users.findMany({
      orderBy: desc(users.createdAt),
      limit,
      offset: (page - 1) * limit,
      with: {
        addresses: true,
        subscriptions: {
          with: {
            plan: true,
          }
        }
      }
    });

    const allUsers = await query;

    return {
      success: true,
      data: {
        items: allUsers,
        page,
        limit,
      }
    };
  });

  // Get user by ID
  fastify.get('/users/:id', { preHandler: [requireAdmin] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };

    const user = await db.query.users.findFirst({
      where: eq(users.id, id),
      with: {
        addresses: true,
        subscriptions: {
          with: {
            plan: true,
            address: true,
          }
        },
        driver: {
          with: {
            location: true,
            serviceAreas: true,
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

    // Get service history
    const services = await db.query.serviceRequests.findMany({
      where: eq(serviceRequests.userId, id),
      orderBy: desc(serviceRequests.createdAt),
      limit: 20,
    });

    // Get payments
    const userPayments = await db.query.payments.findMany({
      where: eq(payments.userId, id),
      orderBy: desc(payments.createdAt),
      limit: 20,
    });

    return {
      success: true,
      data: {
        user,
        services,
        payments: userPayments,
      }
    };
  });

  // Update user
  fastify.patch('/users/:id', { preHandler: [requireAdmin] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const updates = request.body as Partial<typeof users.$inferSelect>;

    const [updated] = await db.update(users)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();

    return {
      success: true,
      data: updated
    };
  });

  // Get all drivers
  fastify.get('/drivers', { preHandler: [requireAdmin] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { page = 1, limit = 50, status } = request.query as {
      page?: number;
      limit?: number;
      status?: string;
    };

    const allDrivers = await db.query.drivers.findMany({
      orderBy: desc(drivers.createdAt),
      limit,
      offset: (page - 1) * limit,
      with: {
        user: {
          columns: {
            email: true,
            phone: true,
            firstName: true,
            lastName: true,
          }
        },
        location: true,
      }
    });

    return {
      success: true,
      data: {
        items: allDrivers,
        page,
        limit,
      }
    };
  });

  // Verify driver
  fastify.post('/drivers/:id/verify', { preHandler: [requireAdmin] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };

    await db.update(drivers)
      .set({
        isVerified: true,
        updatedAt: new Date(),
      })
      .where(eq(drivers.id, id));

    return {
      success: true,
      message: 'Driver verified'
    };
  });

  // Suspend driver
  fastify.post('/drivers/:id/suspend', { preHandler: [requireAdmin] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };

    await db.update(drivers)
      .set({
        isActive: false,
        status: 'offline',
        updatedAt: new Date(),
      })
      .where(eq(drivers.id, id));

    return {
      success: true,
      message: 'Driver suspended'
    };
  });

  // Get all services
  fastify.get('/services', { preHandler: [requireAdmin] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { page = 1, limit = 50, status } = request.query as {
      page?: number;
      limit?: number;
      status?: string;
    };

    const allServices = await db.query.serviceRequests.findMany({
      orderBy: desc(serviceRequests.createdAt),
      limit,
      offset: (page - 1) * limit,
      with: {
        user: {
          columns: {
            firstName: true,
            lastName: true,
            email: true,
          }
        },
        driver: {
          with: {
            user: {
              columns: {
                firstName: true,
                lastName: true,
              }
            }
          }
        },
        address: true,
      }
    });

    return {
      success: true,
      data: {
        items: allServices,
        page,
        limit,
      }
    };
  });

  // Get pricing config
  fastify.get('/pricing', { preHandler: [requireAdmin] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const pricing = await db.query.pricingConfig.findMany();

    return {
      success: true,
      data: pricing
    };
  });

  // Update pricing
  fastify.patch('/pricing/:size', { preHandler: [requireAdmin] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const { size } = request.params as { size: string };
      const body = updatePricingSchema.parse(request.body);

      const [updated] = await db.update(pricingConfig)
        .set({
          basePrice: body.basePrice?.toString(),
          pricePerInch: body.pricePerInch?.toString(),
          saltingAddon: body.saltingAddon?.toString(),
          pathClearingAddon: body.pathClearingAddon?.toString(),
          rushFeeMultiplier: body.rushFeeMultiplier?.toString(),
          nightFeeMultiplier: body.nightFeeMultiplier?.toString(),
          updatedAt: new Date(),
        })
        .where(eq(pricingConfig.drivewaySizeEnum, size as typeof pricingConfig.drivewaySizeEnum.enumValues[number]))
        .returning();

      return {
        success: true,
        data: updated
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

  // Get subscription plans
  fastify.get('/plans', { preHandler: [requireAdmin] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const plans = await db.query.subscriptionPlans.findMany({
      orderBy: subscriptionPlans.priceMonthly,
    });

    return {
      success: true,
      data: plans
    };
  });

  // Create subscription plan
  fastify.post('/plans', { preHandler: [requireAdmin] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const body = createPlanSchema.parse(request.body);

      const [newPlan] = await db.insert(subscriptionPlans).values({
        name: body.name,
        tier: body.tier,
        description: body.description,
        priceMonthly: body.priceMonthly.toString(),
        priceSeason: body.priceSeason?.toString(),
        snowfallThreshold: body.snowfallThreshold.toString(),
        maxProperties: body.maxProperties,
        priorityLevel: body.priorityLevel,
        includesSalting: body.includesSalting,
        includesPathClearing: body.includesPathClearing,
      }).returning();

      return {
        success: true,
        data: newPlan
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

  // Update subscription plan
  fastify.patch('/plans/:id', { preHandler: [requireAdmin] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const updates = request.body as Partial<typeof subscriptionPlans.$inferSelect>;

    const [updated] = await db.update(subscriptionPlans)
      .set(updates)
      .where(eq(subscriptionPlans.id, id))
      .returning();

    return {
      success: true,
      data: updated
    };
  });

  // Deactivate plan
  fastify.post('/plans/:id/deactivate', { preHandler: [requireAdmin] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };

    await db.update(subscriptionPlans)
      .set({ isActive: false })
      .where(eq(subscriptionPlans.id, id));

    return {
      success: true,
      message: 'Plan deactivated'
    };
  });

  // Revenue report
  fastify.get('/reports/revenue', { preHandler: [requireAdmin] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { startDate, endDate } = request.query as { startDate?: string; endDate?: string };

    const start = startDate ? new Date(startDate) : new Date(new Date().setMonth(new Date().getMonth() - 1));
    const end = endDate ? new Date(endDate) : new Date();

    const revenue = await db.select({
      date: sql<string>`DATE(${payments.createdAt})`,
      total: sql<number>`SUM(${payments.amount})`,
      count: count(),
    })
      .from(payments)
      .where(
        and(
          eq(payments.status, 'completed'),
          sql`${payments.createdAt} >= ${start}`,
          sql`${payments.createdAt} <= ${end}`
        )
      )
      .groupBy(sql`DATE(${payments.createdAt})`)
      .orderBy(sql`DATE(${payments.createdAt})`);

    return {
      success: true,
      data: revenue
    };
  });
}
