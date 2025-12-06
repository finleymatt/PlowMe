import axios from 'axios';
import { db, subscriptions, addresses, weatherAlerts, serviceRequests } from '../db/index.js';
import { eq, and, sql } from 'drizzle-orm';
import { config } from '../config/index.js';
import { notificationService } from './notification.js';
import { driverMatchingService } from './driverMatching.js';
import { WeatherData, SnowAlert } from '../types/index.js';

interface OpenWeatherResponse {
  weather: Array<{ main: string; description: string }>;
  main: { temp: number };
  wind: { speed: number };
  visibility: number;
  snow?: { '1h'?: number; '3h'?: number };
  rain?: { '1h'?: number; '3h'?: number };
}

interface OpenWeatherForecastResponse {
  list: Array<{
    dt: number;
    main: { temp: number };
    weather: Array<{ main: string; description: string }>;
    snow?: { '3h'?: number };
    pop: number; // Probability of precipitation
  }>;
}

let monitoringInterval: NodeJS.Timeout | null = null;

export const weatherService = {
  /**
   * Get current weather for a location
   */
  async getCurrentWeather(latitude: number, longitude: number): Promise<WeatherData> {
    if (!config.openWeatherApiKey) {
      return this.getMockWeatherData();
    }

    try {
      const response = await axios.get<OpenWeatherResponse>(
        `https://api.openweathermap.org/data/2.5/weather`,
        {
          params: {
            lat: latitude,
            lon: longitude,
            appid: config.openWeatherApiKey,
            units: 'imperial',
          },
        }
      );

      const data = response.data;
      const snowfall = data.snow?.['1h'] ? data.snow['1h'] / 25.4 : 0; // Convert mm to inches

      return {
        temperature: data.main.temp,
        conditions: data.weather[0]?.description || 'Unknown',
        snowfall,
        windSpeed: data.wind.speed,
        visibility: data.visibility / 1609.34, // Convert meters to miles
        timestamp: new Date(),
      };
    } catch (error) {
      console.error('Failed to fetch weather data:', error);
      return this.getMockWeatherData();
    }
  },

  /**
   * Get weather forecast for next 24-48 hours
   */
  async getSnowForecast(latitude: number, longitude: number): Promise<SnowAlert | null> {
    if (!config.openWeatherApiKey) {
      return null;
    }

    try {
      const response = await axios.get<OpenWeatherForecastResponse>(
        `https://api.openweathermap.org/data/2.5/forecast`,
        {
          params: {
            lat: latitude,
            lon: longitude,
            appid: config.openWeatherApiKey,
            units: 'imperial',
          },
        }
      );

      // Find snow events in the forecast
      let totalSnow = 0;
      let snowStart: Date | null = null;
      let snowEnd: Date | null = null;

      for (const period of response.data.list) {
        const snow = period.snow?.['3h'] ? period.snow['3h'] / 25.4 : 0; // Convert mm to inches
        const isSnowy = period.weather.some(w =>
          w.main.toLowerCase().includes('snow') ||
          w.description.toLowerCase().includes('snow')
        );

        if (snow > 0 || (isSnowy && period.pop > 0.5)) {
          totalSnow += snow || 0.5; // Estimate if no exact amount
          const periodTime = new Date(period.dt * 1000);

          if (!snowStart) snowStart = periodTime;
          snowEnd = periodTime;
        }
      }

      // Only alert if significant snow expected
      if (totalSnow >= 1 && snowStart) {
        return {
          zipCode: '', // Will be filled by caller
          expectedSnowfall: Math.round(totalSnow * 10) / 10,
          startTime: snowStart,
          endTime: snowEnd || new Date(snowStart.getTime() + 6 * 60 * 60 * 1000),
          severity: totalSnow >= 6 ? 'high' : totalSnow >= 3 ? 'medium' : 'low',
        };
      }

      return null;
    } catch (error) {
      console.error('Failed to fetch forecast:', error);
      return null;
    }
  },

  /**
   * Check weather for all subscribed addresses and trigger auto-dispatch
   */
  async checkAndDispatch(): Promise<void> {
    console.log('🌨️ Checking weather conditions for auto-dispatch...');

    // Get all active subscriptions with auto-dispatch enabled
    const activeSubscriptions = await db.query.subscriptions.findMany({
      where: and(
        eq(subscriptions.status, 'active'),
        eq(subscriptions.autoDispatch, true)
      ),
      with: {
        address: true,
        user: true,
        plan: true,
      }
    });

    const checkedLocations = new Map<string, SnowAlert | null>();

    for (const subscription of activeSubscriptions) {
      const address = subscription.address;
      const locationKey = `${address.latitude.toFixed(2)},${address.longitude.toFixed(2)}`;

      // Check if we already checked this location
      let forecast = checkedLocations.get(locationKey);
      if (forecast === undefined) {
        forecast = await this.getSnowForecast(address.latitude, address.longitude);
        checkedLocations.set(locationKey, forecast);
      }

      if (!forecast) continue;

      const threshold = parseFloat(subscription.snowfallThreshold?.toString() || '2');

      // Check if snowfall exceeds threshold
      if (forecast.expectedSnowfall >= threshold) {
        // Check if we haven't already dispatched for this storm
        const existingAlert = await db.query.weatherAlerts.findFirst({
          where: and(
            eq(weatherAlerts.zipCode, address.zipCode),
            sql`${weatherAlerts.startTime} >= ${forecast.startTime}`,
            eq(weatherAlerts.processed, false)
          )
        });

        if (!existingAlert) {
          // Record the alert
          await db.insert(weatherAlerts).values({
            zipCode: address.zipCode,
            latitude: address.latitude,
            longitude: address.longitude,
            alertType: 'snow',
            expectedSnowfall: forecast.expectedSnowfall.toString(),
            startTime: forecast.startTime,
            endTime: forecast.endTime,
            severity: forecast.severity,
            source: 'openweathermap',
          });

          // Notify user
          await notificationService.sendStormAlert(
            subscription.userId,
            forecast.expectedSnowfall,
            forecast.startTime
          );
        }

        // Check if we need to dispatch (storm starting soon - within 2 hours)
        const hoursUntilStart = (forecast.startTime.getTime() - Date.now()) / (1000 * 60 * 60);

        if (hoursUntilStart <= 2) {
          // Check for existing pending/active service
          const existingService = await db.query.serviceRequests.findFirst({
            where: and(
              eq(serviceRequests.userId, subscription.userId),
              eq(serviceRequests.addressId, address.id),
              sql`${serviceRequests.status} IN ('requested', 'driver_assigned', 'en_route', 'arrived', 'in_progress')`,
              sql`${serviceRequests.createdAt} >= NOW() - INTERVAL '24 hours'`
            )
          });

          if (!existingService) {
            // Create auto-dispatch service request
            const [newRequest] = await db.insert(serviceRequests).values({
              userId: subscription.userId,
              addressId: address.id,
              subscriptionId: subscription.id,
              serviceType: 'subscription',
              status: 'requested',
              snowfallAmount: forecast.expectedSnowfall.toString(),
              includeSalting: subscription.plan.includesSalting || false,
              includePathClearing: subscription.plan.includesPathClearing || false,
              weatherTriggered: true,
              notes: `Auto-dispatched due to expected ${forecast.expectedSnowfall}" snowfall`,
            }).returning();

            console.log(`📢 Auto-dispatched service for ${address.streetAddress}`);

            // Try to assign a driver
            await driverMatchingService.autoAssignDriver(newRequest.id);
          }
        }
      }
    }

    console.log('✅ Weather check complete');
  },

  /**
   * Start weather monitoring
   */
  startMonitoring(): void {
    if (monitoringInterval) {
      console.log('Weather monitoring already running');
      return;
    }

    console.log('🌤️ Starting weather monitoring...');

    // Run immediately
    this.checkAndDispatch().catch(console.error);

    // Then run periodically
    monitoringInterval = setInterval(
      () => this.checkAndDispatch().catch(console.error),
      config.snowfallCheckInterval
    );
  },

  /**
   * Stop weather monitoring
   */
  stopMonitoring(): void {
    if (monitoringInterval) {
      clearInterval(monitoringInterval);
      monitoringInterval = null;
      console.log('Weather monitoring stopped');
    }
  },

  /**
   * Mock weather data for development
   */
  getMockWeatherData(): WeatherData {
    return {
      temperature: 28,
      conditions: 'light snow',
      snowfall: 0,
      windSpeed: 10,
      visibility: 5,
      timestamp: new Date(),
    };
  },

  /**
   * Get weather summary for display
   */
  async getWeatherSummary(latitude: number, longitude: number): Promise<{
    current: WeatherData;
    forecast: SnowAlert | null;
    isSnowing: boolean;
    snowExpected: boolean;
  }> {
    const current = await this.getCurrentWeather(latitude, longitude);
    const forecast = await this.getSnowForecast(latitude, longitude);

    return {
      current,
      forecast,
      isSnowing: current.snowfall > 0 || current.conditions.toLowerCase().includes('snow'),
      snowExpected: forecast !== null && forecast.expectedSnowfall >= 1,
    };
  },
};
