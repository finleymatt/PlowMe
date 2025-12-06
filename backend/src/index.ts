import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import websocket from '@fastify/websocket';
import multipart from '@fastify/multipart';
import { Server } from 'socket.io';
import { createServer } from 'http';

import { config } from './config/index.js';
import { authRoutes } from './routes/auth.js';
import { userRoutes } from './routes/users.js';
import { driverRoutes } from './routes/drivers.js';
import { serviceRoutes } from './routes/services.js';
import { subscriptionRoutes } from './routes/subscriptions.js';
import { paymentRoutes } from './routes/payments.js';
import { addressRoutes } from './routes/addresses.js';
import { adminRoutes } from './routes/admin.js';
import { webhookRoutes } from './routes/webhooks.js';
import { setupSocketHandlers } from './socket/index.js';
import { weatherService } from './services/weather.js';

const fastify = Fastify({
  logger: {
    level: config.nodeEnv === 'production' ? 'info' : 'debug',
    transport: config.nodeEnv !== 'production' ? {
      target: 'pino-pretty',
      options: { colorize: true }
    } : undefined
  }
});

// Create HTTP server for Socket.io
const httpServer = createServer(fastify.server);

// Setup Socket.io
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// Make io available globally
declare module 'fastify' {
  interface FastifyInstance {
    io: Server;
  }
}

fastify.decorate('io', io);

async function start() {
  try {
    // Register plugins
    await fastify.register(cors, {
      origin: true,
      credentials: true
    });

    await fastify.register(jwt, {
      secret: config.jwtSecret,
      sign: {
        expiresIn: config.jwtExpiresIn
      }
    });

    await fastify.register(websocket);
    await fastify.register(multipart, {
      limits: {
        fileSize: 10 * 1024 * 1024 // 10MB
      }
    });

    // Health check
    fastify.get('/health', async () => ({
      status: 'ok',
      timestamp: new Date().toISOString(),
      version: '1.0.0'
    }));

    // API Routes
    await fastify.register(authRoutes, { prefix: '/api/auth' });
    await fastify.register(userRoutes, { prefix: '/api/users' });
    await fastify.register(driverRoutes, { prefix: '/api/drivers' });
    await fastify.register(serviceRoutes, { prefix: '/api/services' });
    await fastify.register(subscriptionRoutes, { prefix: '/api/subscriptions' });
    await fastify.register(paymentRoutes, { prefix: '/api/payments' });
    await fastify.register(addressRoutes, { prefix: '/api/addresses' });
    await fastify.register(adminRoutes, { prefix: '/api/admin' });
    await fastify.register(webhookRoutes, { prefix: '/webhooks' });

    // Setup Socket handlers
    setupSocketHandlers(io);

    // Start weather monitoring (for auto-dispatch)
    if (config.openWeatherApiKey) {
      weatherService.startMonitoring();
    }

    // Start server
    await fastify.listen({ port: config.port, host: config.host });

    console.log(`
    ❄️  SnowGo API Server Started!
    📍 REST API: http://${config.host}:${config.port}
    🔌 WebSocket: ws://${config.host}:${config.port}
    🌍 Environment: ${config.nodeEnv}
    `);

  } catch (error) {
    fastify.log.error(error);
    process.exit(1);
  }
}

// Graceful shutdown
const signals: NodeJS.Signals[] = ['SIGINT', 'SIGTERM'];
signals.forEach(signal => {
  process.on(signal, async () => {
    console.log(`\n${signal} received. Shutting down gracefully...`);
    weatherService.stopMonitoring();
    await fastify.close();
    process.exit(0);
  });
});

start();

export { fastify, io };
