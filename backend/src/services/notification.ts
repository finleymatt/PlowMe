import admin from 'firebase-admin';
import { config } from '../config/index.js';
import { db, users, notifications } from '../db/index.js';
import { eq } from 'drizzle-orm';
import { PushNotification, NotificationType } from '../types/index.js';

// Initialize Firebase Admin SDK
let firebaseApp: admin.app.App | null = null;

if (config.firebaseProjectId && config.firebaseClientEmail && config.firebasePrivateKey) {
  try {
    firebaseApp = admin.initializeApp({
      credential: admin.credential.cert({
        projectId: config.firebaseProjectId,
        clientEmail: config.firebaseClientEmail,
        privateKey: config.firebasePrivateKey.replace(/\\n/g, '\n'),
      }),
    });
  } catch (error) {
    console.warn('Firebase initialization failed:', error);
  }
}

interface SendNotificationParams {
  type: NotificationType;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

export const notificationService = {
  async sendToUser(userId: string, params: SendNotificationParams): Promise<void> {
    // Save to database
    await db.insert(notifications).values({
      userId,
      type: params.type,
      title: params.title,
      body: params.body,
      data: params.data,
      sentAt: new Date(),
    });

    // Get user's push token
    const user = await db.query.users.findFirst({
      where: eq(users.id, userId)
    });

    if (user?.pushToken && firebaseApp) {
      try {
        await admin.messaging().send({
          token: user.pushToken,
          notification: {
            title: params.title,
            body: params.body,
          },
          data: params.data ? Object.fromEntries(
            Object.entries(params.data).map(([k, v]) => [k, String(v)])
          ) : undefined,
          apns: {
            payload: {
              aps: {
                sound: 'default',
                badge: 1,
              },
            },
          },
          android: {
            priority: 'high',
            notification: {
              sound: 'default',
              channelId: 'snowgo_notifications',
            },
          },
        });
      } catch (error) {
        console.error('Failed to send push notification:', error);
      }
    }
  },

  async sendToDriver(driverUserId: string, params: SendNotificationParams): Promise<void> {
    return this.sendToUser(driverUserId, params);
  },

  async sendDriverAssigned(userId: string, driverName: string, eta: number): Promise<void> {
    await this.sendToUser(userId, {
      type: 'driver_assigned',
      title: 'Driver Assigned! 🚗',
      body: `${driverName} is on the way. ETA: ${eta} minutes`,
      data: { screen: 'tracking' },
    });
  },

  async sendDriverEnRoute(userId: string, eta: number): Promise<void> {
    await this.sendToUser(userId, {
      type: 'driver_en_route',
      title: 'Driver En Route',
      body: `Your driver is on the way! ETA: ${eta} minutes`,
      data: { screen: 'tracking' },
    });
  },

  async sendDriverArrived(userId: string): Promise<void> {
    await this.sendToUser(userId, {
      type: 'driver_arrived',
      title: 'Driver Arrived! 🎉',
      body: 'Your driver has arrived and will begin clearing snow shortly.',
      data: { screen: 'tracking' },
    });
  },

  async sendServiceStarted(userId: string): Promise<void> {
    await this.sendToUser(userId, {
      type: 'service_started',
      title: 'Snow Removal Started',
      body: 'Your driver has started clearing your driveway.',
      data: { screen: 'tracking' },
    });
  },

  async sendServiceCompleted(userId: string, amount?: number): Promise<void> {
    const body = amount
      ? `Your driveway has been cleared! Total: $${amount.toFixed(2)}`
      : 'Your driveway has been cleared!';

    await this.sendToUser(userId, {
      type: 'service_completed',
      title: 'Service Complete! ❄️✅',
      body,
      data: { screen: 'history' },
    });
  },

  async sendPaymentReceived(userId: string, amount: number): Promise<void> {
    await this.sendToUser(userId, {
      type: 'payment_received',
      title: 'Payment Received',
      body: `We've received your payment of $${amount.toFixed(2)}. Thank you!`,
      data: { screen: 'payments' },
    });
  },

  async sendStormAlert(userId: string, snowfall: number, timestamp: Date): Promise<void> {
    const timeStr = timestamp.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    await this.sendToUser(userId, {
      type: 'storm_alert',
      title: 'Storm Alert! ❄️🌨️',
      body: `${snowfall}" of snow expected starting around ${timeStr}. We'll dispatch service automatically.`,
      data: { screen: 'home' },
    });
  },

  async sendSubscriptionRenewal(userId: string, planName: string, amount: number): Promise<void> {
    await this.sendToUser(userId, {
      type: 'subscription_renewal',
      title: 'Subscription Renewed',
      body: `Your ${planName} subscription has been renewed. Amount: $${amount.toFixed(2)}`,
      data: { screen: 'subscription' },
    });
  },

  // Bulk notifications
  async sendToMultipleUsers(userIds: string[], params: SendNotificationParams): Promise<void> {
    await Promise.all(userIds.map(userId => this.sendToUser(userId, params)));
  },

  // Mark notification as read
  async markAsRead(notificationId: string, userId: string): Promise<void> {
    await db.update(notifications)
      .set({
        isRead: true,
        readAt: new Date(),
      })
      .where(eq(notifications.id, notificationId));
  },

  // Get unread count
  async getUnreadCount(userId: string): Promise<number> {
    const result = await db.query.notifications.findMany({
      where: (n, { eq, and }) => and(
        eq(n.userId, userId),
        eq(n.isRead, false)
      )
    });
    return result.length;
  },

  // Get notifications for user
  async getNotifications(userId: string, limit = 50): Promise<typeof notifications.$inferSelect[]> {
    return db.query.notifications.findMany({
      where: eq(notifications.userId, userId),
      orderBy: (n, { desc }) => [desc(n.createdAt)],
      limit,
    });
  },
};
