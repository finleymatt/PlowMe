import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  boolean,
  decimal,
  integer,
  jsonb,
  pgEnum,
  doublePrecision,
  index,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// ============== ENUMS ==============

export const userRoleEnum = pgEnum('user_role', ['customer', 'driver', 'admin']);
export const authProviderEnum = pgEnum('auth_provider', ['email', 'phone', 'google', 'apple', 'facebook']);
export const subscriptionStatusEnum = pgEnum('subscription_status', ['active', 'paused', 'cancelled', 'expired']);
export const subscriptionTierEnum = pgEnum('subscription_tier', ['basic', 'standard', 'premium']);
export const serviceStatusEnum = pgEnum('service_status', [
  'requested',
  'driver_assigned',
  'en_route',
  'arrived',
  'in_progress',
  'completed',
  'cancelled'
]);
export const serviceTypeEnum = pgEnum('service_type', ['subscription', 'on_demand']);
export const paymentStatusEnum = pgEnum('payment_status', ['pending', 'processing', 'completed', 'failed', 'refunded']);
export const driverStatusEnum = pgEnum('driver_status', ['offline', 'available', 'busy', 'on_job']);
export const vehicleTypeEnum = pgEnum('vehicle_type', ['pickup_truck', 'atv', 'skid_steer', 'tractor']);
export const drivewaySizeEnum = pgEnum('driveway_size', ['small', 'medium', 'large', 'extra_large', 'commercial']);
export const notificationTypeEnum = pgEnum('notification_type', [
  'driver_assigned',
  'driver_en_route',
  'driver_arrived',
  'service_started',
  'service_completed',
  'payment_received',
  'storm_alert',
  'subscription_renewal'
]);

// ============== USERS TABLE ==============

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: varchar('email', { length: 255 }).unique(),
  phone: varchar('phone', { length: 20 }).unique(),
  passwordHash: text('password_hash'),
  firstName: varchar('first_name', { length: 100 }),
  lastName: varchar('last_name', { length: 100 }),
  avatarUrl: text('avatar_url'),
  role: userRoleEnum('role').default('customer').notNull(),
  authProvider: authProviderEnum('auth_provider').default('email').notNull(),
  authProviderId: varchar('auth_provider_id', { length: 255 }),
  stripeCustomerId: varchar('stripe_customer_id', { length: 255 }),
  defaultPaymentMethodId: varchar('default_payment_method_id', { length: 255 }),
  pushToken: text('push_token'),
  emailVerified: boolean('email_verified').default(false),
  phoneVerified: boolean('phone_verified').default(false),
  isActive: boolean('is_active').default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  emailIdx: index('users_email_idx').on(table.email),
  phoneIdx: index('users_phone_idx').on(table.phone),
  stripeCustomerIdx: index('users_stripe_customer_idx').on(table.stripeCustomerId),
}));

// ============== DRIVERS TABLE ==============

export const drivers = pgTable('drivers', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id).notNull().unique(),
  licenseNumber: varchar('license_number', { length: 50 }),
  vehicleType: vehicleTypeEnum('vehicle_type').notNull(),
  vehicleMake: varchar('vehicle_make', { length: 100 }),
  vehicleModel: varchar('vehicle_model', { length: 100 }),
  vehicleYear: integer('vehicle_year'),
  vehiclePlate: varchar('vehicle_plate', { length: 20 }),
  insuranceNumber: varchar('insurance_number', { length: 100 }),
  insuranceExpiry: timestamp('insurance_expiry'),
  status: driverStatusEnum('status').default('offline').notNull(),
  rating: decimal('rating', { precision: 3, scale: 2 }).default('5.00'),
  totalJobs: integer('total_jobs').default(0),
  totalEarnings: decimal('total_earnings', { precision: 12, scale: 2 }).default('0.00'),
  stripeConnectId: varchar('stripe_connect_id', { length: 255 }),
  stripeConnectOnboarded: boolean('stripe_connect_onboarded').default(false),
  serviceRadius: integer('service_radius').default(15), // miles
  isVerified: boolean('is_verified').default(false),
  isActive: boolean('is_active').default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index('drivers_user_id_idx').on(table.userId),
  statusIdx: index('drivers_status_idx').on(table.status),
  stripeConnectIdx: index('drivers_stripe_connect_idx').on(table.stripeConnectId),
}));

// ============== DRIVER LOCATIONS TABLE (PostGIS) ==============

export const driverLocations = pgTable('driver_locations', {
  id: uuid('id').defaultRandom().primaryKey(),
  driverId: uuid('driver_id').references(() => drivers.id).notNull().unique(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  heading: doublePrecision('heading'), // compass direction
  speed: doublePrecision('speed'), // mph
  accuracy: doublePrecision('accuracy'), // meters
  lastUpdated: timestamp('last_updated').defaultNow().notNull(),
}, (table) => ({
  driverIdIdx: index('driver_locations_driver_id_idx').on(table.driverId),
  coordsIdx: index('driver_locations_coords_idx').on(table.latitude, table.longitude),
}));

// ============== ADDRESSES TABLE ==============

export const addresses = pgTable('addresses', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  label: varchar('label', { length: 100 }), // "Home", "Office", etc.
  streetAddress: text('street_address').notNull(),
  unit: varchar('unit', { length: 50 }),
  city: varchar('city', { length: 100 }).notNull(),
  state: varchar('state', { length: 50 }).notNull(),
  zipCode: varchar('zip_code', { length: 20 }).notNull(),
  country: varchar('country', { length: 100 }).default('USA'),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  drivewaySizeEnum: drivewaySizeEnum('driveway_size').default('medium'),
  drivewaySqFt: integer('driveway_sq_ft'),
  specialInstructions: text('special_instructions'),
  gateCode: varchar('gate_code', { length: 50 }),
  isDefault: boolean('is_default').default(false),
  isActive: boolean('is_active').default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index('addresses_user_id_idx').on(table.userId),
  coordsIdx: index('addresses_coords_idx').on(table.latitude, table.longitude),
}));

// ============== SUBSCRIPTION PLANS TABLE ==============

export const subscriptionPlans = pgTable('subscription_plans', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 100 }).notNull(),
  tier: subscriptionTierEnum('tier').notNull(),
  description: text('description'),
  priceMonthly: decimal('price_monthly', { precision: 10, scale: 2 }).notNull(),
  priceSeason: decimal('price_season', { precision: 10, scale: 2 }), // full season discount
  snowfallThreshold: decimal('snowfall_threshold', { precision: 4, scale: 2 }).default('2.00'), // inches
  maxProperties: integer('max_properties').default(1),
  priorityLevel: integer('priority_level').default(1), // higher = faster dispatch
  includesSalting: boolean('includes_salting').default(false),
  includesPathClearing: boolean('includes_path_clearing').default(false),
  stripePriceId: varchar('stripe_price_id', { length: 255 }),
  isActive: boolean('is_active').default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============== SUBSCRIPTIONS TABLE ==============

export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  planId: uuid('plan_id').references(() => subscriptionPlans.id).notNull(),
  addressId: uuid('address_id').references(() => addresses.id).notNull(),
  stripeSubscriptionId: varchar('stripe_subscription_id', { length: 255 }),
  status: subscriptionStatusEnum('status').default('active').notNull(),
  currentPeriodStart: timestamp('current_period_start'),
  currentPeriodEnd: timestamp('current_period_end'),
  cancelledAt: timestamp('cancelled_at'),
  snowfallThreshold: decimal('snowfall_threshold', { precision: 4, scale: 2 }).default('2.00'),
  autoDispatch: boolean('auto_dispatch').default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index('subscriptions_user_id_idx').on(table.userId),
  statusIdx: index('subscriptions_status_idx').on(table.status),
  stripeSubIdx: index('subscriptions_stripe_sub_idx').on(table.stripeSubscriptionId),
}));

// ============== PRICING CONFIG TABLE ==============

export const pricingConfig = pgTable('pricing_config', {
  id: uuid('id').defaultRandom().primaryKey(),
  drivewaySizeEnum: drivewaySizeEnum('driveway_size').notNull().unique(),
  basePrice: decimal('base_price', { precision: 10, scale: 2 }).notNull(),
  pricePerInch: decimal('price_per_inch', { precision: 10, scale: 2 }).notNull(), // additional per inch over threshold
  saltingAddon: decimal('salting_addon', { precision: 10, scale: 2 }).default('15.00'),
  pathClearingAddon: decimal('path_clearing_addon', { precision: 10, scale: 2 }).default('10.00'),
  rushFeeMultiplier: decimal('rush_fee_multiplier', { precision: 3, scale: 2 }).default('1.50'),
  nightFeeMultiplier: decimal('night_fee_multiplier', { precision: 3, scale: 2 }).default('1.25'),
  isActive: boolean('is_active').default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ============== SERVICE REQUESTS TABLE ==============

export const serviceRequests = pgTable('service_requests', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  driverId: uuid('driver_id').references(() => drivers.id),
  addressId: uuid('address_id').references(() => addresses.id).notNull(),
  subscriptionId: uuid('subscription_id').references(() => subscriptions.id),
  serviceType: serviceTypeEnum('service_type').notNull(),
  status: serviceStatusEnum('status').default('requested').notNull(),
  scheduledFor: timestamp('scheduled_for'),
  estimatedArrival: timestamp('estimated_arrival'),
  driverAssignedAt: timestamp('driver_assigned_at'),
  arrivedAt: timestamp('arrived_at'),
  startedAt: timestamp('started_at'),
  completedAt: timestamp('completed_at'),
  cancelledAt: timestamp('cancelled_at'),
  cancellationReason: text('cancellation_reason'),
  snowfallAmount: decimal('snowfall_amount', { precision: 4, scale: 2 }), // inches
  includeSalting: boolean('include_salting').default(false),
  includePathClearing: boolean('include_path_clearing').default(false),
  isRush: boolean('is_rush').default(false),
  estimatedPrice: decimal('estimated_price', { precision: 10, scale: 2 }),
  finalPrice: decimal('final_price', { precision: 10, scale: 2 }),
  driverEarnings: decimal('driver_earnings', { precision: 10, scale: 2 }),
  platformFee: decimal('platform_fee', { precision: 10, scale: 2 }),
  notes: text('notes'),
  weatherTriggered: boolean('weather_triggered').default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index('service_requests_user_id_idx').on(table.userId),
  driverIdIdx: index('service_requests_driver_id_idx').on(table.driverId),
  statusIdx: index('service_requests_status_idx').on(table.status),
  createdAtIdx: index('service_requests_created_at_idx').on(table.createdAt),
}));

// ============== SERVICE PHOTOS TABLE ==============

export const servicePhotos = pgTable('service_photos', {
  id: uuid('id').defaultRandom().primaryKey(),
  serviceRequestId: uuid('service_request_id').references(() => serviceRequests.id).notNull(),
  photoType: varchar('photo_type', { length: 20 }).notNull(), // 'before' | 'after'
  url: text('url').notNull(),
  uploadedAt: timestamp('uploaded_at').defaultNow().notNull(),
});

// ============== PAYMENTS TABLE ==============

export const payments = pgTable('payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  serviceRequestId: uuid('service_request_id').references(() => serviceRequests.id),
  subscriptionId: uuid('subscription_id').references(() => subscriptions.id),
  stripePaymentIntentId: varchar('stripe_payment_intent_id', { length: 255 }),
  stripeChargeId: varchar('stripe_charge_id', { length: 255 }),
  amount: decimal('amount', { precision: 10, scale: 2 }).notNull(),
  currency: varchar('currency', { length: 3 }).default('usd'),
  status: paymentStatusEnum('status').default('pending').notNull(),
  paymentMethod: varchar('payment_method', { length: 50 }), // 'card', 'apple_pay', etc.
  last4: varchar('last4', { length: 4 }),
  brand: varchar('brand', { length: 20 }),
  receiptUrl: text('receipt_url'),
  failureReason: text('failure_reason'),
  processedAt: timestamp('processed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index('payments_user_id_idx').on(table.userId),
  stripePaymentIntentIdx: index('payments_stripe_payment_intent_idx').on(table.stripePaymentIntentId),
  statusIdx: index('payments_status_idx').on(table.status),
}));

// ============== TIPS TABLE ==============

export const tips = pgTable('tips', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  driverId: uuid('driver_id').references(() => drivers.id).notNull(),
  serviceRequestId: uuid('service_request_id').references(() => serviceRequests.id).notNull(),
  amount: decimal('amount', { precision: 10, scale: 2 }).notNull(),
  stripePaymentIntentId: varchar('stripe_payment_intent_id', { length: 255 }),
  status: paymentStatusEnum('status').default('pending').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============== DRIVER PAYOUTS TABLE ==============

export const driverPayouts = pgTable('driver_payouts', {
  id: uuid('id').defaultRandom().primaryKey(),
  driverId: uuid('driver_id').references(() => drivers.id).notNull(),
  stripeTransferId: varchar('stripe_transfer_id', { length: 255 }),
  amount: decimal('amount', { precision: 10, scale: 2 }).notNull(),
  status: paymentStatusEnum('status').default('pending').notNull(),
  periodStart: timestamp('period_start').notNull(),
  periodEnd: timestamp('period_end').notNull(),
  jobCount: integer('job_count').default(0),
  tipsTotal: decimal('tips_total', { precision: 10, scale: 2 }).default('0.00'),
  processedAt: timestamp('processed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============== NOTIFICATIONS TABLE ==============

export const notifications = pgTable('notifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  type: notificationTypeEnum('type').notNull(),
  title: varchar('title', { length: 255 }).notNull(),
  body: text('body').notNull(),
  data: jsonb('data'), // additional payload
  isRead: boolean('is_read').default(false),
  sentAt: timestamp('sent_at'),
  readAt: timestamp('read_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============== RATINGS TABLE ==============

export const ratings = pgTable('ratings', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  driverId: uuid('driver_id').references(() => drivers.id).notNull(),
  serviceRequestId: uuid('service_request_id').references(() => serviceRequests.id).notNull().unique(),
  rating: integer('rating').notNull(), // 1-5
  comment: text('comment'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============== WEATHER ALERTS TABLE ==============

export const weatherAlerts = pgTable('weather_alerts', {
  id: uuid('id').defaultRandom().primaryKey(),
  zipCode: varchar('zip_code', { length: 20 }).notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  alertType: varchar('alert_type', { length: 50 }).notNull(), // 'snow', 'ice', 'blizzard'
  expectedSnowfall: decimal('expected_snowfall', { precision: 4, scale: 2 }),
  startTime: timestamp('start_time'),
  endTime: timestamp('end_time'),
  severity: varchar('severity', { length: 20 }), // 'low', 'medium', 'high'
  processed: boolean('processed').default(false),
  source: varchar('source', { length: 100 }), // 'openweathermap', 'noaa', etc.
  rawData: jsonb('raw_data'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============== DRIVER SERVICE AREAS TABLE ==============

export const driverServiceAreas = pgTable('driver_service_areas', {
  id: uuid('id').defaultRandom().primaryKey(),
  driverId: uuid('driver_id').references(() => drivers.id).notNull(),
  zipCode: varchar('zip_code', { length: 20 }).notNull(),
  isActive: boolean('is_active').default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  driverZipIdx: index('driver_service_areas_driver_zip_idx').on(table.driverId, table.zipCode),
}));

// ============== RELATIONS ==============

export const usersRelations = relations(users, ({ one, many }) => ({
  driver: one(drivers, {
    fields: [users.id],
    references: [drivers.userId],
  }),
  addresses: many(addresses),
  subscriptions: many(subscriptions),
  serviceRequests: many(serviceRequests),
  payments: many(payments),
  notifications: many(notifications),
}));

export const driversRelations = relations(drivers, ({ one, many }) => ({
  user: one(users, {
    fields: [drivers.userId],
    references: [users.id],
  }),
  location: one(driverLocations, {
    fields: [drivers.id],
    references: [driverLocations.driverId],
  }),
  serviceRequests: many(serviceRequests),
  serviceAreas: many(driverServiceAreas),
  payouts: many(driverPayouts),
  ratings: many(ratings),
}));

export const addressesRelations = relations(addresses, ({ one, many }) => ({
  user: one(users, {
    fields: [addresses.userId],
    references: [users.id],
  }),
  subscriptions: many(subscriptions),
  serviceRequests: many(serviceRequests),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  user: one(users, {
    fields: [subscriptions.userId],
    references: [users.id],
  }),
  plan: one(subscriptionPlans, {
    fields: [subscriptions.planId],
    references: [subscriptionPlans.id],
  }),
  address: one(addresses, {
    fields: [subscriptions.addressId],
    references: [addresses.id],
  }),
}));

export const serviceRequestsRelations = relations(serviceRequests, ({ one, many }) => ({
  user: one(users, {
    fields: [serviceRequests.userId],
    references: [users.id],
  }),
  driver: one(drivers, {
    fields: [serviceRequests.driverId],
    references: [drivers.id],
  }),
  address: one(addresses, {
    fields: [serviceRequests.addressId],
    references: [addresses.id],
  }),
  subscription: one(subscriptions, {
    fields: [serviceRequests.subscriptionId],
    references: [subscriptions.id],
  }),
  photos: many(servicePhotos),
  payment: one(payments),
  tip: one(tips),
  rating: one(ratings),
}));
