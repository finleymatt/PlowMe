import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { db, users, drivers, driverLocations, driverServiceAreas, serviceRequests, driverPayouts, ratings } from '../db/index.js';
import { eq, desc, and, sql } from 'drizzle-orm';
import { authenticate, requireDriver } from '../middleware/auth.js';

const registerDriverSchema = z.object({
  vehicleType: z.enum(['pickup_truck', 'atv', 'skid_steer', 'tractor']),
  vehicleMake: z.string().optional(),
  vehicleModel: z.string().optional(),
  vehicleYear: z.number().optional(),
  vehiclePlate: z.string(),
  licenseNumber: z.string().optional(),
  serviceRadius: z.number().min(1).max(50).default(15),
  serviceAreas: z.array(z.string()), // zip codes
});

const updateLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  heading: z.number().optional(),
  speed: z.number().optional(),
  accuracy: z.number().optional(),
});

const updateStatusSchema = z.object({
  status: z.enum(['offline', 'available', 'busy']),
});

const acceptJobSchema = z.object({
  serviceRequestId: z.string().uuid(),
});

const updateJobStatusSchema = z.object({
  status: z.enum(['en_route', 'arrived', 'in_progress', 'completed']),
});

export async function driverRoutes(fastify: FastifyInstance) {
  // Register as driver
  fastify.post('/register', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const body = registerDriverSchema.parse(request.body);

      // Check if already a driver
      const existingDriver = await db.query.drivers.findFirst({
        where: eq(drivers.userId, request.user.userId)
      });

      if (existingDriver) {
        return reply.status(400).send({
          success: false,
          error: 'Already registered as a driver'
        });
      }

      // Create driver profile
      const [newDriver] = await db.insert(drivers).values({
        userId: request.user.userId,
        vehicleType: body.vehicleType,
        vehicleMake: body.vehicleMake,
        vehicleModel: body.vehicleModel,
        vehicleYear: body.vehicleYear,
        vehiclePlate: body.vehiclePlate,
        licenseNumber: body.licenseNumber,
        serviceRadius: body.serviceRadius,
      }).returning();

      // Add service areas
      if (body.serviceAreas.length > 0) {
        await db.insert(driverServiceAreas).values(
          body.serviceAreas.map(zipCode => ({
            driverId: newDriver.id,
            zipCode,
          }))
        );
      }

      // Update user role
      await db.update(users)
        .set({ role: 'driver', updatedAt: new Date() })
        .where(eq(users.id, request.user.userId));

      return {
        success: true,
        data: newDriver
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

  // Get driver profile
  fastify.get('/me', { preHandler: [requireDriver] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const driver = await db.query.drivers.findFirst({
      where: eq(drivers.userId, request.user.userId),
      with: {
        user: {
          columns: {
            email: true,
            phone: true,
            firstName: true,
            lastName: true,
            avatarUrl: true,
          }
        },
        location: true,
        serviceAreas: true,
      }
    });

    if (!driver) {
      return reply.status(404).send({
        success: false,
        error: 'Driver profile not found'
      });
    }

    return {
      success: true,
      data: driver
    };
  });

  // Update location
  fastify.post('/location', { preHandler: [requireDriver] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const body = updateLocationSchema.parse(request.body);

      const driver = await db.query.drivers.findFirst({
        where: eq(drivers.userId, request.user.userId)
      });

      if (!driver) {
        return reply.status(404).send({
          success: false,
          error: 'Driver not found'
        });
      }

      // Upsert location
      await db.insert(driverLocations)
        .values({
          driverId: driver.id,
          latitude: body.latitude,
          longitude: body.longitude,
          heading: body.heading,
          speed: body.speed,
          accuracy: body.accuracy,
          lastUpdated: new Date(),
        })
        .onConflictDoUpdate({
          target: driverLocations.driverId,
          set: {
            latitude: body.latitude,
            longitude: body.longitude,
            heading: body.heading,
            speed: body.speed,
            accuracy: body.accuracy,
            lastUpdated: new Date(),
          }
        });

      // Emit to Socket.io for real-time tracking
      if (driver.status === 'on_job') {
        const activeJob = await db.query.serviceRequests.findFirst({
          where: and(
            eq(serviceRequests.driverId, driver.id),
            sql`${serviceRequests.status} IN ('driver_assigned', 'en_route', 'arrived', 'in_progress')`
          )
        });

        if (activeJob) {
          fastify.io.to(`service:${activeJob.id}`).emit('driver:location', {
            driverId: driver.id,
            latitude: body.latitude,
            longitude: body.longitude,
            heading: body.heading,
            speed: body.speed,
            lastUpdated: new Date(),
          });
        }
      }

      return {
        success: true,
        message: 'Location updated'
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

  // Update availability status
  fastify.patch('/status', { preHandler: [requireDriver] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const body = updateStatusSchema.parse(request.body);

      const driver = await db.query.drivers.findFirst({
        where: eq(drivers.userId, request.user.userId)
      });

      if (!driver) {
        return reply.status(404).send({
          success: false,
          error: 'Driver not found'
        });
      }

      // Can't change status if on a job
      if (driver.status === 'on_job' && body.status !== 'on_job') {
        return reply.status(400).send({
          success: false,
          error: 'Cannot change status while on a job'
        });
      }

      await db.update(drivers)
        .set({
          status: body.status,
          updatedAt: new Date(),
        })
        .where(eq(drivers.id, driver.id));

      return {
        success: true,
        message: `Status updated to ${body.status}`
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

  // Get available jobs
  fastify.get('/jobs/available', { preHandler: [requireDriver] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const driver = await db.query.drivers.findFirst({
      where: eq(drivers.userId, request.user.userId),
      with: {
        location: true,
        serviceAreas: true,
      }
    });

    if (!driver || !driver.location) {
      return reply.status(400).send({
        success: false,
        error: 'Driver location not set'
      });
    }

    // Get pending requests in driver's service areas
    const availableJobs = await db.query.serviceRequests.findMany({
      where: eq(serviceRequests.status, 'requested'),
      with: {
        address: true,
        user: {
          columns: {
            firstName: true,
            lastName: true,
          }
        }
      },
      orderBy: desc(serviceRequests.createdAt),
    });

    // Filter by distance and calculate ETA
    const jobsWithDistance = availableJobs.map(job => {
      const distance = calculateDistance(
        driver.location!.latitude,
        driver.location!.longitude,
        job.address.latitude,
        job.address.longitude
      );

      return {
        ...job,
        distance: Math.round(distance * 10) / 10,
        estimatedArrival: Math.round(distance / 30 * 60), // Rough ETA in minutes
      };
    }).filter(job => job.distance <= driver.serviceRadius);

    return {
      success: true,
      data: jobsWithDistance.sort((a, b) => a.distance - b.distance)
    };
  });

  // Accept job
  fastify.post('/jobs/accept', { preHandler: [requireDriver] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const body = acceptJobSchema.parse(request.body);

      const driver = await db.query.drivers.findFirst({
        where: eq(drivers.userId, request.user.userId)
      });

      if (!driver) {
        return reply.status(404).send({
          success: false,
          error: 'Driver not found'
        });
      }

      if (driver.status !== 'available') {
        return reply.status(400).send({
          success: false,
          error: 'Must be available to accept jobs'
        });
      }

      // Get the job
      const job = await db.query.serviceRequests.findFirst({
        where: and(
          eq(serviceRequests.id, body.serviceRequestId),
          eq(serviceRequests.status, 'requested')
        )
      });

      if (!job) {
        return reply.status(404).send({
          success: false,
          error: 'Job not found or already taken'
        });
      }

      // Assign job to driver
      const now = new Date();
      await db.update(serviceRequests)
        .set({
          driverId: driver.id,
          status: 'driver_assigned',
          driverAssignedAt: now,
          updatedAt: now,
        })
        .where(eq(serviceRequests.id, job.id));

      // Update driver status
      await db.update(drivers)
        .set({ status: 'on_job', updatedAt: now })
        .where(eq(drivers.id, driver.id));

      // Notify customer via Socket.io
      fastify.io.to(`user:${job.userId}`).emit('service:assigned', {
        requestId: job.id,
        driverId: driver.id,
      });

      return {
        success: true,
        message: 'Job accepted',
        data: { serviceRequestId: job.id }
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

  // Update job status
  fastify.patch('/jobs/:jobId/status', { preHandler: [requireDriver] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const { jobId } = request.params as { jobId: string };
      const body = updateJobStatusSchema.parse(request.body);

      const driver = await db.query.drivers.findFirst({
        where: eq(drivers.userId, request.user.userId)
      });

      if (!driver) {
        return reply.status(404).send({
          success: false,
          error: 'Driver not found'
        });
      }

      const job = await db.query.serviceRequests.findFirst({
        where: and(
          eq(serviceRequests.id, jobId),
          eq(serviceRequests.driverId, driver.id)
        )
      });

      if (!job) {
        return reply.status(404).send({
          success: false,
          error: 'Job not found'
        });
      }

      const now = new Date();
      const updateData: Record<string, unknown> = {
        status: body.status,
        updatedAt: now,
      };

      // Set timestamps based on status
      switch (body.status) {
        case 'en_route':
          break;
        case 'arrived':
          updateData.arrivedAt = now;
          break;
        case 'in_progress':
          updateData.startedAt = now;
          break;
        case 'completed':
          updateData.completedAt = now;
          // Update driver stats
          await db.update(drivers)
            .set({
              status: 'available',
              totalJobs: sql`${drivers.totalJobs} + 1`,
              totalEarnings: sql`${drivers.totalEarnings} + ${job.driverEarnings || 0}`,
              updatedAt: now,
            })
            .where(eq(drivers.id, driver.id));
          break;
      }

      await db.update(serviceRequests)
        .set(updateData)
        .where(eq(serviceRequests.id, jobId));

      // Notify customer
      fastify.io.to(`service:${jobId}`).emit('service:status', {
        requestId: jobId,
        status: body.status,
      });

      return {
        success: true,
        message: `Job status updated to ${body.status}`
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

  // Get active job
  fastify.get('/jobs/active', { preHandler: [requireDriver] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const driver = await db.query.drivers.findFirst({
      where: eq(drivers.userId, request.user.userId)
    });

    if (!driver) {
      return reply.status(404).send({
        success: false,
        error: 'Driver not found'
      });
    }

    const activeJob = await db.query.serviceRequests.findFirst({
      where: and(
        eq(serviceRequests.driverId, driver.id),
        sql`${serviceRequests.status} IN ('driver_assigned', 'en_route', 'arrived', 'in_progress')`
      ),
      with: {
        address: true,
        user: {
          columns: {
            firstName: true,
            lastName: true,
            phone: true,
          }
        }
      }
    });

    return {
      success: true,
      data: activeJob || null
    };
  });

  // Get job history
  fastify.get('/jobs/history', { preHandler: [requireDriver] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { page = 1, limit = 20 } = request.query as { page?: number; limit?: number };

    const driver = await db.query.drivers.findFirst({
      where: eq(drivers.userId, request.user.userId)
    });

    if (!driver) {
      return reply.status(404).send({
        success: false,
        error: 'Driver not found'
      });
    }

    const jobs = await db.query.serviceRequests.findMany({
      where: eq(serviceRequests.driverId, driver.id),
      orderBy: desc(serviceRequests.createdAt),
      limit,
      offset: (page - 1) * limit,
      with: {
        address: true,
        photos: true,
        rating: true,
      }
    });

    return {
      success: true,
      data: {
        items: jobs,
        page,
        limit,
      }
    };
  });

  // Get earnings dashboard
  fastify.get('/earnings', { preHandler: [requireDriver] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const driver = await db.query.drivers.findFirst({
      where: eq(drivers.userId, request.user.userId)
    });

    if (!driver) {
      return reply.status(404).send({
        success: false,
        error: 'Driver not found'
      });
    }

    // Get recent payouts
    const payouts = await db.query.driverPayouts.findMany({
      where: eq(driverPayouts.driverId, driver.id),
      orderBy: desc(driverPayouts.createdAt),
      limit: 10,
    });

    // Get this week's stats
    const weekStart = new Date();
    weekStart.setDate(weekStart.getDate() - weekStart.getDay());
    weekStart.setHours(0, 0, 0, 0);

    const weeklyJobs = await db.query.serviceRequests.findMany({
      where: and(
        eq(serviceRequests.driverId, driver.id),
        eq(serviceRequests.status, 'completed'),
        sql`${serviceRequests.completedAt} >= ${weekStart}`
      )
    });

    const weeklyEarnings = weeklyJobs.reduce((sum, job) => sum + parseFloat(job.driverEarnings?.toString() || '0'), 0);

    return {
      success: true,
      data: {
        totalEarnings: parseFloat(driver.totalEarnings?.toString() || '0'),
        totalJobs: driver.totalJobs,
        rating: parseFloat(driver.rating?.toString() || '5'),
        weeklyEarnings,
        weeklyJobs: weeklyJobs.length,
        recentPayouts: payouts,
      }
    };
  });
}

// Helper function to calculate distance between two points (Haversine formula)
function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 3959; // Earth's radius in miles
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function toRad(deg: number): number {
  return deg * (Math.PI / 180);
}
