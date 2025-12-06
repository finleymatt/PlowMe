import { db, drivers, driverLocations, driverServiceAreas, serviceRequests } from '../db/index.js';
import { eq, and, sql, desc, inArray } from 'drizzle-orm';
import { config } from '../config/index.js';
import { DriverMatch } from '../types/index.js';

interface FindDriversOptions {
  isRush?: boolean;
  preferHigherRating?: boolean;
  maxDistance?: number;
}

export const driverMatchingService = {
  /**
   * Find nearby available drivers sorted by distance and rating
   */
  async findNearbyDrivers(
    latitude: number,
    longitude: number,
    limit = 5,
    options: FindDriversOptions = {}
  ): Promise<DriverMatch[]> {
    const maxDistance = options.maxDistance || config.maxDriverSearchRadius;

    // Use PostGIS to find drivers within radius
    // Distance calculation using Haversine formula in SQL
    const nearbyDrivers = await db
      .select({
        driverId: drivers.id,
        userId: drivers.userId,
        status: drivers.status,
        rating: drivers.rating,
        vehicleType: drivers.vehicleType,
        totalJobs: drivers.totalJobs,
        latitude: driverLocations.latitude,
        longitude: driverLocations.longitude,
        distance: sql<number>`
          3959 * acos(
            cos(radians(${latitude})) * cos(radians(${driverLocations.latitude})) *
            cos(radians(${driverLocations.longitude}) - radians(${longitude})) +
            sin(radians(${latitude})) * sin(radians(${driverLocations.latitude}))
          )
        `.as('distance'),
      })
      .from(drivers)
      .innerJoin(driverLocations, eq(drivers.id, driverLocations.driverId))
      .where(
        and(
          eq(drivers.status, 'available'),
          eq(drivers.isActive, true),
          eq(drivers.isVerified, true),
          sql`
            3959 * acos(
              cos(radians(${latitude})) * cos(radians(${driverLocations.latitude})) *
              cos(radians(${driverLocations.longitude}) - radians(${longitude})) +
              sin(radians(${latitude})) * sin(radians(${driverLocations.latitude}))
            ) <= ${maxDistance}
          `
        )
      )
      .orderBy(
        options.preferHigherRating
          ? desc(drivers.rating)
          : sql`distance`
      )
      .limit(limit * 2); // Get extra to filter

    // Calculate estimated arrival time
    const matches: DriverMatch[] = nearbyDrivers.map(driver => ({
      driverId: driver.driverId,
      userId: driver.userId,
      distance: Math.round(driver.distance * 10) / 10,
      rating: parseFloat(driver.rating?.toString() || '5'),
      status: driver.status,
      vehicleType: driver.vehicleType,
      estimatedArrival: Math.ceil((driver.distance / 30) * 60), // Rough ETA: distance / avg speed * 60 min
    }));

    // Sort by composite score if rush
    if (options.isRush) {
      // For rush orders, prioritize closest drivers with good ratings
      matches.sort((a, b) => {
        const scoreA = (1 / (a.distance + 0.1)) * a.rating;
        const scoreB = (1 / (b.distance + 0.1)) * b.rating;
        return scoreB - scoreA;
      });
    }

    return matches.slice(0, limit);
  },

  /**
   * Find the best driver for a service request
   */
  async findBestDriver(
    latitude: number,
    longitude: number,
    zipCode: string,
    options: FindDriversOptions = {}
  ): Promise<DriverMatch | null> {
    // First, try to find drivers who have this zip code in their service areas
    const driversInArea = await db
      .select({ driverId: driverServiceAreas.driverId })
      .from(driverServiceAreas)
      .where(
        and(
          eq(driverServiceAreas.zipCode, zipCode),
          eq(driverServiceAreas.isActive, true)
        )
      );

    const driverIdsInArea = driversInArea.map(d => d.driverId);

    if (driverIdsInArea.length > 0) {
      // Find available drivers from this list
      const areaDrivers = await db
        .select({
          driverId: drivers.id,
          userId: drivers.userId,
          status: drivers.status,
          rating: drivers.rating,
          vehicleType: drivers.vehicleType,
          latitude: driverLocations.latitude,
          longitude: driverLocations.longitude,
        })
        .from(drivers)
        .innerJoin(driverLocations, eq(drivers.id, driverLocations.driverId))
        .where(
          and(
            inArray(drivers.id, driverIdsInArea),
            eq(drivers.status, 'available'),
            eq(drivers.isActive, true),
            eq(drivers.isVerified, true)
          )
        );

      if (areaDrivers.length > 0) {
        // Calculate distances and find best match
        const withDistances = areaDrivers.map(driver => ({
          ...driver,
          distance: this.calculateDistance(
            latitude,
            longitude,
            driver.latitude,
            driver.longitude
          ),
        }));

        // Sort by rating and distance
        withDistances.sort((a, b) => {
          const scoreA = parseFloat(a.rating?.toString() || '5') / (a.distance + 0.1);
          const scoreB = parseFloat(b.rating?.toString() || '5') / (b.distance + 0.1);
          return scoreB - scoreA;
        });

        const best = withDistances[0];
        return {
          driverId: best.driverId,
          userId: best.userId,
          distance: Math.round(best.distance * 10) / 10,
          rating: parseFloat(best.rating?.toString() || '5'),
          status: best.status,
          vehicleType: best.vehicleType,
          estimatedArrival: Math.ceil((best.distance / 30) * 60),
        };
      }
    }

    // Fall back to general search
    const nearbyDrivers = await this.findNearbyDrivers(latitude, longitude, 1, options);
    return nearbyDrivers[0] || null;
  },

  /**
   * Auto-assign driver to a service request
   */
  async autoAssignDriver(serviceRequestId: string): Promise<DriverMatch | null> {
    const request = await db.query.serviceRequests.findFirst({
      where: eq(serviceRequests.id, serviceRequestId),
      with: {
        address: true,
      }
    });

    if (!request || request.status !== 'requested') {
      return null;
    }

    const bestDriver = await this.findBestDriver(
      request.address.latitude,
      request.address.longitude,
      request.address.zipCode,
      { isRush: request.isRush || false }
    );

    if (!bestDriver) {
      return null;
    }

    // Assign the driver
    const now = new Date();
    const eta = new Date(now.getTime() + bestDriver.estimatedArrival * 60 * 1000);

    await db.update(serviceRequests)
      .set({
        driverId: bestDriver.driverId,
        status: 'driver_assigned',
        driverAssignedAt: now,
        estimatedArrival: eta,
        updatedAt: now,
      })
      .where(eq(serviceRequests.id, serviceRequestId));

    // Update driver status
    await db.update(drivers)
      .set({ status: 'on_job', updatedAt: now })
      .where(eq(drivers.id, bestDriver.driverId));

    return bestDriver;
  },

  /**
   * Calculate distance between two points using Haversine formula
   */
  calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 3959; // Earth's radius in miles
    const dLat = this.toRad(lat2 - lat1);
    const dLon = this.toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.toRad(lat1)) * Math.cos(this.toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  },

  toRad(deg: number): number {
    return deg * (Math.PI / 180);
  },

  /**
   * Get driver availability stats for a location
   */
  async getAvailabilityStats(latitude: number, longitude: number, radius = 15): Promise<{
    availableDrivers: number;
    avgWaitTime: number;
    nearestDriver: number | null;
  }> {
    const nearbyDrivers = await this.findNearbyDrivers(latitude, longitude, 10, { maxDistance: radius });

    if (nearbyDrivers.length === 0) {
      return {
        availableDrivers: 0,
        avgWaitTime: 0,
        nearestDriver: null,
      };
    }

    const avgWaitTime = Math.round(
      nearbyDrivers.reduce((sum, d) => sum + d.estimatedArrival, 0) / nearbyDrivers.length
    );

    return {
      availableDrivers: nearbyDrivers.length,
      avgWaitTime,
      nearestDriver: nearbyDrivers[0].distance,
    };
  },
};
