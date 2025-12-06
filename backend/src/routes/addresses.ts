import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { db, addresses } from '../db/index.js';
import { eq, and, desc } from 'drizzle-orm';
import { authenticate } from '../middleware/auth.js';

const createAddressSchema = z.object({
  label: z.string().optional(),
  streetAddress: z.string().min(1),
  unit: z.string().optional(),
  city: z.string().min(1),
  state: z.string().min(2),
  zipCode: z.string().min(5),
  country: z.string().default('USA'),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  drivewaySizeEnum: z.enum(['small', 'medium', 'large', 'extra_large', 'commercial']).default('medium'),
  drivewaySqFt: z.number().optional(),
  specialInstructions: z.string().optional(),
  gateCode: z.string().optional(),
  isDefault: z.boolean().default(false),
});

const updateAddressSchema = createAddressSchema.partial();

export async function addressRoutes(fastify: FastifyInstance) {
  // Get all addresses
  fastify.get('/', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const userAddresses = await db.query.addresses.findMany({
      where: and(
        eq(addresses.userId, request.user.userId),
        eq(addresses.isActive, true)
      ),
      orderBy: [desc(addresses.isDefault), desc(addresses.createdAt)],
    });

    return {
      success: true,
      data: userAddresses
    };
  });

  // Get address by ID
  fastify.get('/:id', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };

    const address = await db.query.addresses.findFirst({
      where: and(
        eq(addresses.id, id),
        eq(addresses.userId, request.user.userId),
        eq(addresses.isActive, true)
      )
    });

    if (!address) {
      return reply.status(404).send({
        success: false,
        error: 'Address not found'
      });
    }

    return {
      success: true,
      data: address
    };
  });

  // Create address
  fastify.post('/', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const body = createAddressSchema.parse(request.body);

      // If this is being set as default, unset other defaults
      if (body.isDefault) {
        await db.update(addresses)
          .set({ isDefault: false })
          .where(eq(addresses.userId, request.user.userId));
      }

      const [newAddress] = await db.insert(addresses).values({
        userId: request.user.userId,
        label: body.label,
        streetAddress: body.streetAddress,
        unit: body.unit,
        city: body.city,
        state: body.state,
        zipCode: body.zipCode,
        country: body.country,
        latitude: body.latitude,
        longitude: body.longitude,
        drivewaySizeEnum: body.drivewaySizeEnum,
        drivewaySqFt: body.drivewaySqFt,
        specialInstructions: body.specialInstructions,
        gateCode: body.gateCode,
        isDefault: body.isDefault,
      }).returning();

      return {
        success: true,
        data: newAddress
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

  // Update address
  fastify.patch('/:id', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const { id } = request.params as { id: string };
      const body = updateAddressSchema.parse(request.body);

      const address = await db.query.addresses.findFirst({
        where: and(
          eq(addresses.id, id),
          eq(addresses.userId, request.user.userId),
          eq(addresses.isActive, true)
        )
      });

      if (!address) {
        return reply.status(404).send({
          success: false,
          error: 'Address not found'
        });
      }

      // If setting as default, unset other defaults
      if (body.isDefault) {
        await db.update(addresses)
          .set({ isDefault: false })
          .where(and(
            eq(addresses.userId, request.user.userId),
            eq(addresses.isActive, true)
          ));
      }

      const [updated] = await db.update(addresses)
        .set({
          ...body,
          updatedAt: new Date(),
        })
        .where(eq(addresses.id, id))
        .returning();

      return {
        success: true,
        data: updated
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

  // Delete address (soft delete)
  fastify.delete('/:id', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };

    const address = await db.query.addresses.findFirst({
      where: and(
        eq(addresses.id, id),
        eq(addresses.userId, request.user.userId)
      )
    });

    if (!address) {
      return reply.status(404).send({
        success: false,
        error: 'Address not found'
      });
    }

    await db.update(addresses)
      .set({
        isActive: false,
        updatedAt: new Date(),
      })
      .where(eq(addresses.id, id));

    return {
      success: true,
      message: 'Address deleted'
    };
  });

  // Set default address
  fastify.post('/:id/default', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };

    const address = await db.query.addresses.findFirst({
      where: and(
        eq(addresses.id, id),
        eq(addresses.userId, request.user.userId),
        eq(addresses.isActive, true)
      )
    });

    if (!address) {
      return reply.status(404).send({
        success: false,
        error: 'Address not found'
      });
    }

    // Unset all defaults
    await db.update(addresses)
      .set({ isDefault: false })
      .where(eq(addresses.userId, request.user.userId));

    // Set this as default
    await db.update(addresses)
      .set({ isDefault: true, updatedAt: new Date() })
      .where(eq(addresses.id, id));

    return {
      success: true,
      message: 'Default address updated'
    };
  });

  // Geocode address (helper endpoint)
  fastify.post('/geocode', { preHandler: [authenticate] }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { address: addressString } = request.body as { address: string };

    // In production, call Google Maps or Mapbox geocoding API
    // For now, return a placeholder
    return {
      success: true,
      data: {
        latitude: 42.3601,
        longitude: -71.0589,
        formattedAddress: addressString,
      }
    };
  });
}
