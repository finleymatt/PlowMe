import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { db, users, payments, serviceRequests } from '../db/index.js';
import { eq, and, desc } from 'drizzle-orm';
import { authenticate } from '../middleware/auth.js';
import { paymentService } from '../services/payment.js';

const addPaymentMethodSchema = z.object({
  paymentMethodId: z.string(),
  setAsDefault: z.boolean().default(true),
});

const createPaymentIntentSchema = z.object({
  serviceRequestId: z.string().uuid(),
  paymentMethodId: z.string().optional(),
});

export async function paymentRoutes(fastify: FastifyInstance) {
  // Get payment methods
  fastify.get('/methods', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const user = await db.query.users.findFirst({
      where: eq(users.id, request.user.userId)
    });

    if (!user?.stripeCustomerId) {
      return {
        success: true,
        data: []
      };
    }

    const methods = await paymentService.getPaymentMethods(user.stripeCustomerId);

    return {
      success: true,
      data: methods.map(method => ({
        id: method.id,
        brand: method.card?.brand,
        last4: method.card?.last4,
        expMonth: method.card?.exp_month,
        expYear: method.card?.exp_year,
        isDefault: method.id === user.defaultPaymentMethodId,
      }))
    };
  });

  // Add payment method
  fastify.post('/methods', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const body = addPaymentMethodSchema.parse(request.body);

      let user = await db.query.users.findFirst({
        where: eq(users.id, request.user.userId)
      });

      // Create Stripe customer if needed
      if (!user?.stripeCustomerId) {
        const customer = await paymentService.createCustomer({
          email: user?.email || undefined,
          phone: user?.phone || undefined,
          name: `${user?.firstName} ${user?.lastName}`,
          userId: request.user.userId,
        });

        await db.update(users)
          .set({ stripeCustomerId: customer.id })
          .where(eq(users.id, request.user.userId));

        user = await db.query.users.findFirst({
          where: eq(users.id, request.user.userId)
        });
      }

      // Attach payment method to customer
      await paymentService.attachPaymentMethod(
        body.paymentMethodId,
        user!.stripeCustomerId!
      );

      // Set as default if requested
      if (body.setAsDefault) {
        await db.update(users)
          .set({ defaultPaymentMethodId: body.paymentMethodId })
          .where(eq(users.id, request.user.userId));

        await paymentService.setDefaultPaymentMethod(
          user!.stripeCustomerId!,
          body.paymentMethodId
        );
      }

      return {
        success: true,
        message: 'Payment method added'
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

  // Remove payment method
  fastify.delete('/methods/:id', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };

    const user = await db.query.users.findFirst({
      where: eq(users.id, request.user.userId)
    });

    if (!user?.stripeCustomerId) {
      return reply.status(400).send({
        success: false,
        error: 'No payment methods found'
      });
    }

    await paymentService.detachPaymentMethod(id);

    // Clear default if this was the default
    if (user.defaultPaymentMethodId === id) {
      await db.update(users)
        .set({ defaultPaymentMethodId: null })
        .where(eq(users.id, request.user.userId));
    }

    return {
      success: true,
      message: 'Payment method removed'
    };
  });

  // Set default payment method
  fastify.post('/methods/:id/default', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };

    const user = await db.query.users.findFirst({
      where: eq(users.id, request.user.userId)
    });

    if (!user?.stripeCustomerId) {
      return reply.status(400).send({
        success: false,
        error: 'No Stripe customer found'
      });
    }

    await paymentService.setDefaultPaymentMethod(user.stripeCustomerId, id);

    await db.update(users)
      .set({ defaultPaymentMethodId: id })
      .where(eq(users.id, request.user.userId));

    return {
      success: true,
      message: 'Default payment method updated'
    };
  });

  // Create payment intent for service
  fastify.post('/intent', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const body = createPaymentIntentSchema.parse(request.body);

      const service = await db.query.serviceRequests.findFirst({
        where: and(
          eq(serviceRequests.id, body.serviceRequestId),
          eq(serviceRequests.userId, request.user.userId)
        )
      });

      if (!service) {
        return reply.status(404).send({
          success: false,
          error: 'Service request not found'
        });
      }

      const user = await db.query.users.findFirst({
        where: eq(users.id, request.user.userId)
      });

      if (!user?.stripeCustomerId) {
        return reply.status(400).send({
          success: false,
          error: 'No payment method configured'
        });
      }

      const amount = parseFloat(service.estimatedPrice?.toString() || '0');
      if (amount <= 0) {
        return reply.status(400).send({
          success: false,
          error: 'Invalid amount'
        });
      }

      const paymentIntent = await paymentService.createPaymentIntent({
        amount,
        customerId: user.stripeCustomerId,
        paymentMethodId: body.paymentMethodId || user.defaultPaymentMethodId || undefined,
        metadata: {
          type: 'service',
          serviceRequestId: body.serviceRequestId,
          userId: request.user.userId,
        }
      });

      // Record payment
      await db.insert(payments).values({
        userId: request.user.userId,
        serviceRequestId: body.serviceRequestId,
        stripePaymentIntentId: paymentIntent.id,
        amount: amount.toString(),
        status: 'pending',
      });

      return {
        success: true,
        data: {
          clientSecret: paymentIntent.client_secret,
          paymentIntentId: paymentIntent.id,
        }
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

  // Get payment history
  fastify.get('/history', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { page = 1, limit = 20 } = request.query as { page?: number; limit?: number };

    const paymentsList = await db.query.payments.findMany({
      where: eq(payments.userId, request.user.userId),
      orderBy: desc(payments.createdAt),
      limit,
      offset: (page - 1) * limit,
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

  // Get receipt
  fastify.get('/:id/receipt', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };

    const payment = await db.query.payments.findFirst({
      where: and(
        eq(payments.id, id),
        eq(payments.userId, request.user.userId)
      )
    });

    if (!payment) {
      return reply.status(404).send({
        success: false,
        error: 'Payment not found'
      });
    }

    if (payment.receiptUrl) {
      return {
        success: true,
        data: { receiptUrl: payment.receiptUrl }
      };
    }

    // Get receipt from Stripe if available
    if (payment.stripeChargeId) {
      const receipt = await paymentService.getReceipt(payment.stripeChargeId);
      return {
        success: true,
        data: { receiptUrl: receipt }
      };
    }

    return reply.status(404).send({
      success: false,
      error: 'Receipt not available'
    });
  });

  // Setup intent for Apple Pay / Google Pay
  fastify.post('/setup-intent', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    let user = await db.query.users.findFirst({
      where: eq(users.id, request.user.userId)
    });

    if (!user?.stripeCustomerId) {
      const customer = await paymentService.createCustomer({
        email: user?.email || undefined,
        phone: user?.phone || undefined,
        name: `${user?.firstName} ${user?.lastName}`,
        userId: request.user.userId,
      });

      await db.update(users)
        .set({ stripeCustomerId: customer.id })
        .where(eq(users.id, request.user.userId));

      user = await db.query.users.findFirst({
        where: eq(users.id, request.user.userId)
      });
    }

    const setupIntent = await paymentService.createSetupIntent(user!.stripeCustomerId!);

    return {
      success: true,
      data: {
        clientSecret: setupIntent.client_secret,
      }
    };
  });
}
