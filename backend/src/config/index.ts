export const config = {
  // Server
  port: parseInt(process.env.PORT || '3000', 10),
  host: process.env.HOST || '0.0.0.0',
  nodeEnv: process.env.NODE_ENV || 'development',

  // Database
  databaseUrl: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/snowgo',

  // JWT
  jwtSecret: process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',

  // Stripe
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  stripePlatformFeePercent: parseFloat(process.env.STRIPE_PLATFORM_FEE_PERCENT || '15'),

  // Weather API
  openWeatherApiKey: process.env.OPENWEATHER_API_KEY || '',
  snowfallCheckInterval: parseInt(process.env.SNOWFALL_CHECK_INTERVAL || '1800000', 10), // 30 min

  // Firebase (Push Notifications)
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID || '',
  firebasePrivateKey: process.env.FIREBASE_PRIVATE_KEY || '',
  firebaseClientEmail: process.env.FIREBASE_CLIENT_EMAIL || '',

  // Twilio (SMS)
  twilioAccountSid: process.env.TWILIO_ACCOUNT_SID || '',
  twilioAuthToken: process.env.TWILIO_AUTH_TOKEN || '',
  twilioPhoneNumber: process.env.TWILIO_PHONE_NUMBER || '',

  // Maps
  googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY || '',
  mapboxAccessToken: process.env.MAPBOX_ACCESS_TOKEN || '',

  // Business Logic
  driverPayoutPercent: parseFloat(process.env.DRIVER_PAYOUT_PERCENT || '75'),
  maxDriverSearchRadius: parseInt(process.env.MAX_DRIVER_SEARCH_RADIUS || '25', 10), // miles
  driverAssignmentTimeout: parseInt(process.env.DRIVER_ASSIGNMENT_TIMEOUT || '300000', 10), // 5 min
};

export type Config = typeof config;
