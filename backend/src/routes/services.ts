import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { db, serviceRequests, addresses, pricingConfig, subscriptions, ratings, tips, drivers, driverLocations, servicePhotos } from '../db/index.js';
import { eq, and, desc, sql } from 'drizzle-orm';
import { authenticate } from '../middleware/auth.js';
import { config } from '../config/index.js';
import { driverMatchingService } from '../services/driverMatching.js';
import { paymentService } from '../services/payment.js';
import { notificationService } from '../services/notification.js';
import { PriceEstimate } from '../types/index.js';

const createServiceSchema = z.object({
  addressId: z.string().uuid(),
  serviceType: z.enum(['subscription', 'on_demand']),
  subscriptionId: z.string().uuid().optional(),
  snowfallAmount: z.number().optional(),
  includeSalting: z.boolean().default(false),
  includePathClearing: z.boolean().default(false),
  isRush: z.boolean().default(false),
  scheduledFor: z.string().datetime().optional(),
  notes: z.string().optional(),
});

const estimatePriceSchema = z.object({
  addressId: z.string().uuid(),
  snowfallAmount: z.number().optional(),
  includeSalting: z.boolean().default(false),
  includePathClearing: z.boolean().default(false),
  isRush: z.boolean().default(false),
});

const rateServiceSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().optional(),
});

const tipSchema = z.object({
  amount: z.number().positive(),
});

export async function serviceRoutes(fastify: FastifyInstance) {
  // Get price estimate
  fastify.post('/estimate', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const body = estimatePriceSchema.parse(request.body);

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

      const pricing = await db.query.pricingConfig.findFirst({
        where: eq(pricingConfig.drivewaySizeEnum, address.drivewaySizeEnum || 'medium')
      });

      if (!pricing) {
        return reply.status(500).send({
          success: false,
          error: 'Pricing not configured'
        });
      }

      const estimate = calculatePrice(pricing, body, address);

      return {
        success: true,
        data: estimate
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

  // Create service request
  fastify.post('/', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const body = createServiceSchema.parse(request.body);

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

      let estimatedPrice: PriceEstimate | null = null;
      let driverEarnings = 0;
      let platformFee = 0;

      // For on-demand, calculate price
      if (body.serviceType === 'on_demand') {
        const pricing = await db.query.pricingConfig.findFirst({
          where: eq(pricingConfig.drivewaySizeEnum, address.drivewaySizeEnum || 'medium')
        });

        if (pricing) {
          estimatedPrice = calculatePrice(pricing, body, address);
          driverEarnings = estimatedPrice.driverEarnings;
          platformFee = estimatedPrice.platformFee;
        }
      }

      // Verify subscription if provided
      if (body.subscriptionId) {
        const subscription = await db.query.subscriptions.findFirst({
          where: and(
            eq(subscriptions.id, body.subscriptionId),
            eq(subscriptions.userId, request.user.userId),
            eq(subscriptions.status, 'active')
          )
        });

        if (!subscription) {
          return reply.status(400).send({
            success: false,
            error: 'Invalid or inactive subscription'
          });
        }
      }

      // Create service request
      const [serviceRequest] = await db.insert(serviceRequests).values({
        userId: request.user.userId,
        addressId: body.addressId,
        serviceType: body.serviceType,
        subscriptionId: body.subscriptionId,
        snowfallAmount: body.snowfallAmount?.toString(),
        includeSalting: body.includeSalting,
        includePathClearing: body.includePathClearing,
        isRush: body.isRush,
        scheduledFor: body.scheduledFor ? new Date(body.scheduledFor) : null,
        notes: body.notes,
        estimatedPrice: estimatedPrice?.total.toString(),
        driverEarnings: driverEarnings.toString(),
        platformFee: platformFee.toString(),
        status: 'requested',
      }).returning();

      // Find and notify nearby drivers
      const nearbyDrivers = await driverMatchingService.findNearbyDrivers(
        address.latitude,
        address.longitude,
        body.isRush ? 3 : 5 // fewer options for rush
      );

      // Notify drivers about new job
      for (const driver of nearbyDrivers) {
        await notificationService.sendToDriver(driver.userId, {
          type: 'driver_assigned',
          title: 'New Job Available',
          body: `New ${body.isRush ? 'RUSH ' : ''}snow removal job ${driver.distance.toFixed(1)} miles away`,
          data: { serviceRequestId: serviceRequest.id },
        });
      }

      return {
        success: true,
        data: {
          ...serviceRequest,
          estimatedPrice: estimatedPrice,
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

  // Get service request by ID
  fastify.get('/:id', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };

    const service = await db.query.serviceRequests.findFirst({
      where: and(
        eq(serviceRequests.id, id),
        eq(serviceRequests.userId, request.user.userId)
      ),
      with: {
        address: true,
        driver: {
          with: {
            user: {
              columns: {
                firstName: true,
                lastName: true,
                avatarUrl: true,
                phone: true,
              }
            },
            location: true,
          }
        },
        photos: true,
        rating: true,
      }
    });

    if (!service) {
      return reply.status(404).send({
        success: false,
        error: 'Service request not found'
      });
    }

    return {
      success: true,
      data: service
    };
  });

  // Get active service request
  fastify.get('/active', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const activeService = await db.query.serviceRequests.findFirst({
      where: and(
        eq(serviceRequests.userId, request.user.userId),
        sql`${serviceRequests.status} IN ('requested', 'driver_assigned', 'en_route', 'arrived', 'in_progress')`
      ),
      with: {
        address: true,
        driver: {
          with: {
            user: {
              columns: {
                firstName: true,
                lastName: true,
                avatarUrl: true,
                phone: true,
              }
            },
            location: true,
          }
        },
      }
    });

    return {
      success: true,
      data: activeService || null
    };
  });

  // Cancel service request
  fastify.post('/:id/cancel', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const { reason } = (request.body as { reason?: string }) || {};

    const service = await db.query.serviceRequests.findFirst({
      where: and(
        eq(serviceRequests.id, id),
        eq(serviceRequests.userId, request.user.userId)
      )
    });

    if (!service) {
      return reply.status(404).send({
        success: false,
        error: 'Service request not found'
      });
    }

    // Can only cancel if not started
    if (['in_progress', 'completed', 'cancelled'].includes(service.status)) {
      return reply.status(400).send({
        success: false,
        error: 'Cannot cancel service in current status'
      });
    }

    const now = new Date();
    await db.update(serviceRequests)
      .set({
        status: 'cancelled',
        cancelledAt: now,
        cancellationReason: reason,
        updatedAt: now,
      })
      .where(eq(serviceRequests.id, id));

    // If driver was assigned, free them up
    if (service.driverId) {
      await db.update(drivers)
        .set({ status: 'available', updatedAt: now })
        .where(eq(drivers.id, service.driverId));

      // Notify driver
      const driver = await db.query.drivers.findFirst({
        where: eq(drivers.id, service.driverId)
      });
      if (driver) {
        await notificationService.sendToDriver(driver.userId, {
          type: 'service_completed',
          title: 'Job Cancelled',
          body: 'The customer has cancelled the service request',
          data: { serviceRequestId: id },
        });
      }
    }

    return {
      success: true,
      message: 'Service cancelled'
    };
  });

  // Rate service
  fastify.post('/:id/rate', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const { id } = request.params as { id: string };
      const body = rateServiceSchema.parse(request.body);

      const service = await db.query.serviceRequests.findFirst({
        where: and(
          eq(serviceRequests.id, id),
          eq(serviceRequests.userId, request.user.userId),
          eq(serviceRequests.status, 'completed')
        )
      });

      if (!service) {
        return reply.status(404).send({
          success: false,
          error: 'Completed service not found'
        });
      }

      if (!service.driverId) {
        return reply.status(400).send({
          success: false,
          error: 'No driver to rate'
        });
      }

      // Check if already rated
      const existingRating = await db.query.ratings.findFirst({
        where: eq(ratings.serviceRequestId, id)
      });

      if (existingRating) {
        return reply.status(400).send({
          success: false,
          error: 'Service already rated'
        });
      }

      // Create rating
      await db.insert(ratings).values({
        userId: request.user.userId,
        driverId: service.driverId,
        serviceRequestId: id,
        rating: body.rating,
        comment: body.comment,
      });

      // Update driver's average rating
      const driverRatings = await db.query.ratings.findMany({
        where: eq(ratings.driverId, service.driverId)
      });

      const avgRating = driverRatings.reduce((sum, r) => sum + r.rating, 0) / driverRatings.length;

      await db.update(drivers)
        .set({ rating: avgRating.toFixed(2) })
        .where(eq(drivers.id, service.driverId));

      return {
        success: true,
        message: 'Rating submitted'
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

  // Add tip
  fastify.post('/:id/tip', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const { id } = request.params as { id: string };
      const body = tipSchema.parse(request.body);

      const service = await db.query.serviceRequests.findFirst({
        where: and(
          eq(serviceRequests.id, id),
          eq(serviceRequests.userId, request.user.userId),
          eq(serviceRequests.status, 'completed')
        )
      });

      if (!service || !service.driverId) {
        return reply.status(404).send({
          success: false,
          error: 'Completed service with driver not found'
        });
      }

      // Check if already tipped
      const existingTip = await db.query.tips.findFirst({
        where: eq(tips.serviceRequestId, id)
      });

      if (existingTip) {
        return reply.status(400).send({
          success: false,
          error: 'Service already tipped'
        });
      }

      // Create payment intent for tip
      const paymentIntent = await paymentService.createPaymentIntent({
        amount: body.amount,
        customerId: request.user.userId,
        metadata: {
          type: 'tip',
          serviceRequestId: id,
          driverId: service.driverId,
        }
      });

      // Record tip
      await db.insert(tips).values({
        userId: request.user.userId,
        driverId: service.driverId,
        serviceRequestId: id,
        amount: body.amount.toString(),
        stripePaymentIntentId: paymentIntent.id,
        status: 'pending',
      });

      return {
        success: true,
        data: {
          clientSecret: paymentIntent.client_secret,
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

  // Upload service photo (for drivers)
  fastify.post('/:id/photos', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const { photoType, url } = request.body as { photoType: 'before' | 'after'; url: string };

    const service = await db.query.serviceRequests.findFirst({
      where: eq(serviceRequests.id, id)
    });

    if (!service) {
      return reply.status(404).send({
        success: false,
        error: 'Service not found'
      });
    }

    await db.insert(servicePhotos).values({
      serviceRequestId: id,
      photoType,
      url,
    });

    return {
      success: true,
      message: 'Photo uploaded'
    };
  });

  // Get service history
  fastify.get('/', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { page = 1, limit = 20, status } = request.query as { page?: number; limit?: number; status?: string };

    const whereConditions = [eq(serviceRequests.userId, request.user.userId)];
    if (status) {
      whereConditions.push(eq(serviceRequests.status, status as typeof serviceRequests.status.enumValues[number]));
    }

    const services = await db.query.serviceRequests.findMany({
      where: and(...whereConditions),
      orderBy: desc(serviceRequests.createdAt),
      limit,
      offset: (page - 1) * limit,
      with: {
        address: true,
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
        photos: true,
        rating: true,
      }
    });

    return {
      success: true,
      data: {
        items: services,
        page,
        limit,
      }
    };
  });
}

// Helper function to calculate price
function calculatePrice(
  pricing: typeof pricingConfig.$inferSelect,
  options: { snowfallAmount?: number; includeSalting: boolean; includePathClearing: boolean; isRush: boolean },
  address: typeof addresses.$inferSelect
): PriceEstimate {
  const basePrice = parseFloat(pricing.basePrice.toString());
  const pricePerInch = parseFloat(pricing.pricePerInch.toString());
  const saltingAddon = parseFloat(pricing.saltingAddon?.toString() || '15');
  const pathClearingAddon = parseFloat(pricing.pathClearingAddon?.toString() || '10');
  const rushMultiplier = parseFloat(pricing.rushFeeMultiplier?.toString() || '1.5');
  const nightMultiplier = parseFloat(pricing.nightFeeMultiplier?.toString() || '1.25');

  let subtotal = basePrice;

  // Add snowfall charge (over 2 inches)
  const snowfall = options.snowfallAmount || 0;
  const snowfallCharge = snowfall > 2 ? (snowfall - 2) * pricePerInch : 0;
  subtotal += snowfallCharge;

  // Add-ons
  const saltingFee = options.includeSalting ? saltingAddon : 0;
  const pathClearingFee = options.includePathClearing ? pathClearingAddon : 0;
  subtotal += saltingFee + pathClearingFee;

  // Rush fee
  const rushFee = options.isRush ? subtotal * (rushMultiplier - 1) : 0;
  subtotal += rushFee;

  // Night fee (between 10pm and 6am)
  const hour = new Date().getHours();
  const isNight = hour >= 22 || hour < 6;
  const nightFee = isNight ? subtotal * (nightMultiplier - 1) : 0;
  subtotal += nightFee;

  // Platform fee
  const platformFeeAmount = subtotal * (config.stripePlatformFeePercent / 100);
  const total = subtotal;
  const driverEarnings = total - platformFeeAmount;

  return {
    basePrice,
    sizeMultiplier: 1,
    snowfallCharge,
    saltingAddon: saltingFee,
    pathClearingAddon: pathClearingFee,
    rushFee,
    nightFee,
    subtotal,
    platformFee: platformFeeAmount,
    total: Math.round(total * 100) / 100,
    driverEarnings: Math.round(driverEarnings * 100) / 100,
  };
}
