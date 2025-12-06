import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { db, subscriptions, subscriptionPlans, addresses, users } from '../db/index.js';
import { eq, and, desc } from 'drizzle-orm';
import { authenticate } from '../middleware/auth.js';
import { paymentService } from '../services/payment.js';

const createSubscriptionSchema = z.object({
  planId: z.string().uuid(),
  addressId: z.string().uuid(),
  paymentMethodId: z.string().optional(),
  snowfallThreshold: z.number().min(0.5).max(6).optional(),
  autoDispatch: z.boolean().default(true),
});

const updateSubscriptionSchema = z.object({
  snowfallThreshold: z.number().min(0.5).max(6).optional(),
  autoDispatch: z.boolean().optional(),
});

export async function subscriptionRoutes(fastify: FastifyInstance) {
  // Get available plans
  fastify.get('/plans', async (request: FastifyRequest, reply: FastifyReply) => {
    const plans = await db.query.subscriptionPlans.findMany({
      where: eq(subscriptionPlans.isActive, true),
      orderBy: subscriptionPlans.priceMonthly,
    });

    return {
      success: true,
      data: plans
    };
  });

  // Get plan by ID
  fastify.get('/plans/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };

    const plan = await db.query.subscriptionPlans.findFirst({
      where: eq(subscriptionPlans.id, id)
    });

    if (!plan) {
      return reply.status(404).send({
        success: false,
        error: 'Plan not found'
      });
    }

    return {
      success: true,
      data: plan
    };
  });

  // Get user's subscriptions
  fastify.get('/', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const userSubscriptions = await db.query.subscriptions.findMany({
      where: eq(subscriptions.userId, request.user.userId),
      orderBy: desc(subscriptions.createdAt),
      with: {
        plan: true,
        address: true,
      }
    });

    return {
      success: true,
      data: userSubscriptions
    };
  });

  // Get subscription by ID
  fastify.get('/:id', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };

    const subscription = await db.query.subscriptions.findFirst({
      where: and(
        eq(subscriptions.id, id),
        eq(subscriptions.userId, request.user.userId)
      ),
      with: {
        plan: true,
        address: true,
      }
    });

    if (!subscription) {
      return reply.status(404).send({
        success: false,
        error: 'Subscription not found'
      });
    }

    return {
      success: true,
      data: subscription
    };
  });

  // Create subscription
  fastify.post('/', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const body = createSubscriptionSchema.parse(request.body);

      // Verify plan exists
      const plan = await db.query.subscriptionPlans.findFirst({
        where: and(
          eq(subscriptionPlans.id, body.planId),
          eq(subscriptionPlans.isActive, true)
        )
      });

      if (!plan) {
        return reply.status(404).send({
          success: false,
          error: 'Plan not found'
        });
      }

      // Verify address belongs to user
      const address = await db.query.addresses.findFirst({
        where: and(
          eq(addresses.id, body.addressId),
          eq(addresses.userId, request.user.userId)
        )
      });

      if (!address) {
        return reply.status(404).send({
          success: false,
          error: 'Address not found'
        });
      }

      // Check if already subscribed for this address
      const existingSubscription = await db.query.subscriptions.findFirst({
        where: and(
          eq(subscriptions.userId, request.user.userId),
          eq(subscriptions.addressId, body.addressId),
          eq(subscriptions.status, 'active')
        )
      });

      if (existingSubscription) {
        return reply.status(400).send({
          success: false,
          error: 'Active subscription already exists for this address'
        });
      }

      // Get or create Stripe customer
      const user = await db.query.users.findFirst({
        where: eq(users.id, request.user.userId)
      });

      let stripeCustomerId = user?.stripeCustomerId;
      if (!stripeCustomerId) {
        const customer = await paymentService.createCustomer({
          email: user?.email || undefined,
          phone: user?.phone || undefined,
          name: `${user?.firstName} ${user?.lastName}`,
          userId: request.user.userId,
        });
        stripeCustomerId = customer.id;

        await db.update(users)
          .set({ stripeCustomerId })
          .where(eq(users.id, request.user.userId));
      }

      // Create Stripe subscription
      const stripeSubscription = await paymentService.createSubscription({
        customerId: stripeCustomerId,
        priceId: plan.stripePriceId!,
        paymentMethodId: body.paymentMethodId,
      });

      // Create local subscription record
      const now = new Date();
      const periodEnd = new Date();
      periodEnd.setMonth(periodEnd.getMonth() + 1);

      const [newSubscription] = await db.insert(subscriptions).values({
        userId: request.user.userId,
        planId: body.planId,
        addressId: body.addressId,
        stripeSubscriptionId: stripeSubscription.id,
        status: 'active',
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        snowfallThreshold: body.snowfallThreshold?.toString() || plan.snowfallThreshold?.toString(),
        autoDispatch: body.autoDispatch,
      }).returning();

      return {
        success: true,
        data: {
          subscription: newSubscription,
          clientSecret: stripeSubscription.latest_invoice?.payment_intent?.client_secret,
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

  // Update subscription settings
  fastify.patch('/:id', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const { id } = request.params as { id: string };
      const body = updateSubscriptionSchema.parse(request.body);

      const subscription = await db.query.subscriptions.findFirst({
        where: and(
          eq(subscriptions.id, id),
          eq(subscriptions.userId, request.user.userId)
        )
      });

      if (!subscription) {
        return reply.status(404).send({
          success: false,
          error: 'Subscription not found'
        });
      }

      const [updated] = await db.update(subscriptions)
        .set({
          snowfallThreshold: body.snowfallThreshold?.toString(),
          autoDispatch: body.autoDispatch,
          updatedAt: new Date(),
        })
        .where(eq(subscriptions.id, id))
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

  // Pause subscription
  fastify.post('/:id/pause', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };

    const subscription = await db.query.subscriptions.findFirst({
      where: and(
        eq(subscriptions.id, id),
        eq(subscriptions.userId, request.user.userId),
        eq(subscriptions.status, 'active')
      )
    });

    if (!subscription) {
      return reply.status(404).send({
        success: false,
        error: 'Active subscription not found'
      });
    }

    // Pause in Stripe
    if (subscription.stripeSubscriptionId) {
      await paymentService.pauseSubscription(subscription.stripeSubscriptionId);
    }

    await db.update(subscriptions)
      .set({
        status: 'paused',
        updatedAt: new Date(),
      })
      .where(eq(subscriptions.id, id));

    return {
      success: true,
      message: 'Subscription paused'
    };
  });

  // Resume subscription
  fastify.post('/:id/resume', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };

    const subscription = await db.query.subscriptions.findFirst({
      where: and(
        eq(subscriptions.id, id),
        eq(subscriptions.userId, request.user.userId),
        eq(subscriptions.status, 'paused')
      )
    });

    if (!subscription) {
      return reply.status(404).send({
        success: false,
        error: 'Paused subscription not found'
      });
    }

    // Resume in Stripe
    if (subscription.stripeSubscriptionId) {
      await paymentService.resumeSubscription(subscription.stripeSubscriptionId);
    }

    await db.update(subscriptions)
      .set({
        status: 'active',
        updatedAt: new Date(),
      })
      .where(eq(subscriptions.id, id));

    return {
      success: true,
      message: 'Subscription resumed'
    };
  });

  // Cancel subscription
  fastify.post('/:id/cancel', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };

    const subscription = await db.query.subscriptions.findFirst({
      where: and(
        eq(subscriptions.id, id),
        eq(subscriptions.userId, request.user.userId)
      )
    });

    if (!subscription || subscription.status === 'cancelled') {
      return reply.status(404).send({
        success: false,
        error: 'Subscription not found or already cancelled'
      });
    }

    // Cancel in Stripe
    if (subscription.stripeSubscriptionId) {
      await paymentService.cancelSubscription(subscription.stripeSubscriptionId);
    }

    await db.update(subscriptions)
      .set({
        status: 'cancelled',
        cancelledAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(subscriptions.id, id));

    return {
      success: true,
      message: 'Subscription cancelled'
    };
  });

  // Upgrade/downgrade subscription
  fastify.post('/:id/change-plan', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const { planId } = request.body as { planId: string };

    const subscription = await db.query.subscriptions.findFirst({
      where: and(
        eq(subscriptions.id, id),
        eq(subscriptions.userId, request.user.userId),
        eq(subscriptions.status, 'active')
      )
    });

    if (!subscription) {
      return reply.status(404).send({
        success: false,
        error: 'Active subscription not found'
      });
    }

    const newPlan = await db.query.subscriptionPlans.findFirst({
      where: and(
        eq(subscriptionPlans.id, planId),
        eq(subscriptionPlans.isActive, true)
      )
    });

    if (!newPlan) {
      return reply.status(404).send({
        success: false,
        error: 'Plan not found'
      });
    }

    // Update in Stripe
    if (subscription.stripeSubscriptionId && newPlan.stripePriceId) {
      await paymentService.updateSubscriptionPlan(
        subscription.stripeSubscriptionId,
        newPlan.stripePriceId
      );
    }

    await db.update(subscriptions)
      .set({
        planId,
        snowfallThreshold: newPlan.snowfallThreshold,
        updatedAt: new Date(),
      })
      .where(eq(subscriptions.id, id));

    return {
      success: true,
      message: 'Plan updated successfully'
    };
  });
}
