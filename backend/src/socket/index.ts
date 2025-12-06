import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { db, drivers, driverLocations, serviceRequests } from '../db/index.js';
import { eq, and, sql } from 'drizzle-orm';
import { config } from '../config/index.js';
import { JWTPayload, Coordinates } from '../types/index.js';

interface AuthenticatedSocket extends Socket {
  user?: JWTPayload;
  driverId?: string;
}

export function setupSocketHandlers(io: Server): void {
  // Authentication middleware
  io.use((socket: AuthenticatedSocket, next) => {
    const token = socket.handshake.auth.token || socket.handshake.query.token;

    if (!token) {
      return next(new Error('Authentication required'));
    }

    try {
      const decoded = jwt.verify(token as string, config.jwtSecret) as JWTPayload;
      socket.user = decoded;
      next();
    } catch (error) {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', async (socket: AuthenticatedSocket) => {
    console.log(`Socket connected: ${socket.id} (User: ${socket.user?.userId})`);

    // Join user-specific room
    if (socket.user) {
      socket.join(`user:${socket.user.userId}`);

      // If driver, get driver ID and join driver room
      if (socket.user.role === 'driver') {
        const driver = await db.query.drivers.findFirst({
          where: eq(drivers.userId, socket.user.userId)
        });

        if (driver) {
          socket.driverId = driver.id;
          socket.join(`driver:${driver.id}`);
        }
      }
    }

    // Subscribe to service updates
    socket.on('service:subscribe', async (data: { requestId: string }) => {
      const { requestId } = data;

      // Verify user has access to this service
      const service = await db.query.serviceRequests.findFirst({
        where: and(
          eq(serviceRequests.id, requestId),
          socket.user?.role === 'driver'
            ? eq(serviceRequests.driverId, socket.driverId!)
            : eq(serviceRequests.userId, socket.user?.userId!)
        )
      });

      if (service) {
        socket.join(`service:${requestId}`);
        console.log(`User ${socket.user?.userId} subscribed to service:${requestId}`);

        // Send current service status
        socket.emit('service:status', {
          requestId: service.id,
          status: service.status,
        });

        // If there's an assigned driver, send their location
        if (service.driverId) {
          const driverLocation = await db.query.driverLocations.findFirst({
            where: eq(driverLocations.driverId, service.driverId)
          });

          if (driverLocation) {
            socket.emit('driver:location', {
              driverId: service.driverId,
              latitude: driverLocation.latitude,
              longitude: driverLocation.longitude,
              heading: driverLocation.heading,
              speed: driverLocation.speed,
              lastUpdated: driverLocation.lastUpdated,
            });
          }
        }
      }
    });

    // Unsubscribe from service updates
    socket.on('service:unsubscribe', (data: { requestId: string }) => {
      socket.leave(`service:${data.requestId}`);
      console.log(`User ${socket.user?.userId} unsubscribed from service:${data.requestId}`);
    });

    // Driver location update
    socket.on('driver:updateLocation', async (coords: Coordinates) => {
      if (socket.user?.role !== 'driver' || !socket.driverId) {
        socket.emit('error', { message: 'Not authorized as driver' });
        return;
      }

      try {
        // Update location in database
        await db.insert(driverLocations)
          .values({
            driverId: socket.driverId,
            latitude: coords.latitude,
            longitude: coords.longitude,
            lastUpdated: new Date(),
          })
          .onConflictDoUpdate({
            target: driverLocations.driverId,
            set: {
              latitude: coords.latitude,
              longitude: coords.longitude,
              lastUpdated: new Date(),
            }
          });

        // Find active service and broadcast to customer
        const activeService = await db.query.serviceRequests.findFirst({
          where: and(
            eq(serviceRequests.driverId, socket.driverId),
            sql`${serviceRequests.status} IN ('driver_assigned', 'en_route', 'arrived', 'in_progress')`
          )
        });

        if (activeService) {
          // Broadcast to all subscribers of this service
          io.to(`service:${activeService.id}`).emit('driver:location', {
            driverId: socket.driverId,
            latitude: coords.latitude,
            longitude: coords.longitude,
            heading: (coords as Coordinates & { heading?: number }).heading,
            speed: (coords as Coordinates & { speed?: number }).speed,
            lastUpdated: new Date(),
          });
        }

        socket.emit('location:updated', { success: true });

      } catch (error) {
        console.error('Error updating location:', error);
        socket.emit('error', { message: 'Failed to update location' });
      }
    });

    // Driver status update
    socket.on('driver:updateStatus', async (data: { status: string }) => {
      if (socket.user?.role !== 'driver' || !socket.driverId) {
        socket.emit('error', { message: 'Not authorized as driver' });
        return;
      }

      try {
        await db.update(drivers)
          .set({
            status: data.status as 'offline' | 'available' | 'busy' | 'on_job',
            updatedAt: new Date(),
          })
          .where(eq(drivers.id, socket.driverId));

        socket.emit('status:updated', { status: data.status });

      } catch (error) {
        console.error('Error updating status:', error);
        socket.emit('error', { message: 'Failed to update status' });
      }
    });

    // Handle disconnect
    socket.on('disconnect', () => {
      console.log(`Socket disconnected: ${socket.id}`);
    });

    // Ping/pong for connection keep-alive
    socket.on('ping', () => {
      socket.emit('pong');
    });
  });

  // Helper function to emit to a specific user
  io.emitToUser = (userId: string, event: string, data: unknown) => {
    io.to(`user:${userId}`).emit(event, data);
  };

  // Helper function to emit to a service room
  io.emitToService = (serviceId: string, event: string, data: unknown) => {
    io.to(`service:${serviceId}`).emit(event, data);
  };

  // Helper function to emit to a driver
  io.emitToDriver = (driverId: string, event: string, data: unknown) => {
    io.to(`driver:${driverId}`).emit(event, data);
  };
}

// Extend Socket.io Server type
declare module 'socket.io' {
  interface Server {
    emitToUser: (userId: string, event: string, data: unknown) => void;
    emitToService: (serviceId: string, event: string, data: unknown) => void;
    emitToDriver: (driverId: string, event: string, data: unknown) => void;
  }
}
