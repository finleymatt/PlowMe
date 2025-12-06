# SnowGo - On-Demand Snowplow Service Platform

A full-stack snowplow service application with customer and driver mobile apps, real-time tracking, and automated weather-triggered dispatch.

## Architecture

```
PlowMe/
├── backend/                 # Node.js + Fastify API
│   ├── src/
│   │   ├── config/         # Configuration management
│   │   ├── db/             # Database schema & migrations
│   │   ├── middleware/     # Auth & other middleware
│   │   ├── routes/         # API route handlers
│   │   ├── services/       # Business logic services
│   │   └── socket/         # WebSocket handlers
│   └── package.json
├── apps/
│   ├── customer/           # Customer React Native app
│   │   ├── app/           # Expo Router pages
│   │   └── src/           # Store, API, components
│   └── driver/            # Driver React Native app
│       ├── app/           # Expo Router pages
│       └── src/           # Store, API, components
└── packages/               # Shared packages (types, utils)
```

## Features

### Customer App
- **Authentication**: Email/phone + social login (Google, Apple)
- **Two Service Modes**:
  - **Subscription**: Monthly plans with automatic weather-triggered dispatch
  - **On-Demand**: One-time service with upfront pricing
- **Real-time Tracking**: Live map showing driver location with ETA
- **Payments**: Stripe integration with Apple Pay support and post-service tipping
- **Notifications**: Push notifications for all service status changes
- **Address Management**: Save multiple properties with driveway specifications

### Driver App
- **Status Toggle**: Go online/offline to receive job requests
- **Job Management**: View available jobs, accept/decline, navigate
- **Real-time Location**: Continuous location updates while on job
- **Photo Documentation**: Before/after photos for job proof
- **Earnings Dashboard**: Track earnings, view payout history
- **Stripe Connect**: Automated driver payouts

### Backend Features
- **PostgreSQL + PostGIS**: Geospatial queries for driver matching
- **Socket.io**: Real-time location and status updates
- **Driver Matching Algorithm**: Proximity + rating + availability scoring
- **Weather Integration**: OpenWeatherMap for auto-dispatch triggers
- **Stripe Connect**: Platform payments with driver payouts

## Tech Stack

### Backend
- **Runtime**: Node.js 18+
- **Framework**: Fastify
- **Database**: PostgreSQL with PostGIS
- **ORM**: Drizzle ORM
- **Real-time**: Socket.io
- **Payments**: Stripe (Connect, Subscriptions, Apple Pay)
- **Notifications**: Firebase Cloud Messaging

### Mobile Apps
- **Framework**: React Native with Expo
- **Navigation**: Expo Router
- **State Management**: Zustand
- **Maps**: React Native Maps (Google Maps)
- **Payments**: Stripe React Native

## Getting Started

### Prerequisites
- Node.js 18+
- PostgreSQL 14+ with PostGIS extension
- Expo CLI
- Stripe account
- Firebase project (for push notifications)
- Google Maps / Mapbox API key

### Backend Setup

1. **Install dependencies**:
```bash
cd backend
npm install
```

2. **Configure environment**:
```bash
cp .env.example .env
# Edit .env with your credentials
```

3. **Run migrations**:
```bash
npm run migrate
```

4. **Seed database**:
```bash
npm run seed
```

5. **Start development server**:
```bash
npm run dev
```

### Customer App Setup

```bash
cd apps/customer
npm install
npx expo start
```

### Driver App Setup

```bash
cd apps/driver
npm install
npx expo start
```

## API Endpoints

### Authentication
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login with email/phone
- `POST /api/auth/social` - Social login (Google, Apple)
- `POST /api/auth/refresh` - Refresh access token

### Users
- `GET /api/users/me` - Get current user profile
- `PATCH /api/users/me` - Update profile
- `GET /api/users/me/services` - Service history

### Services
- `POST /api/services/estimate` - Get price estimate
- `POST /api/services` - Request new service
- `GET /api/services/active` - Get active service
- `POST /api/services/:id/cancel` - Cancel service
- `POST /api/services/:id/rate` - Rate completed service
- `POST /api/services/:id/tip` - Add tip for driver

### Drivers
- `POST /api/drivers/register` - Register as driver
- `GET /api/drivers/me` - Get driver profile
- `POST /api/drivers/location` - Update location
- `PATCH /api/drivers/status` - Update availability
- `GET /api/drivers/jobs/available` - Get available jobs
- `POST /api/drivers/jobs/accept` - Accept job
- `PATCH /api/drivers/jobs/:id/status` - Update job status

### Subscriptions
- `GET /api/subscriptions/plans` - Get available plans
- `POST /api/subscriptions` - Create subscription
- `POST /api/subscriptions/:id/cancel` - Cancel subscription

### Payments
- `GET /api/payments/methods` - Get payment methods
- `POST /api/payments/methods` - Add payment method
- `POST /api/payments/intent` - Create payment intent

## Database Schema

### Core Tables
- `users` - Customer and driver accounts
- `drivers` - Driver profiles and stats
- `driver_locations` - Real-time driver positions (PostGIS)
- `addresses` - Service addresses with coordinates
- `subscription_plans` - Available subscription tiers
- `subscriptions` - Active user subscriptions
- `service_requests` - Service request lifecycle
- `payments` - Payment records
- `tips` - Driver tips
- `ratings` - Service ratings

## Environment Variables

See `backend/.env.example` for all required environment variables:
- Database connection
- JWT secrets
- Stripe keys
- Firebase credentials
- Weather API key
- Maps API keys

## Pricing Structure

### Subscription Plans
| Plan | Price | Snowfall Trigger | Includes |
|------|-------|-----------------|----------|
| Basic | $49.99/mo | 2" | Snow removal |
| Standard | $79.99/mo | 1.5" | + Salting |
| Premium | $129.99/mo | 1" | + Path clearing |

### On-Demand Pricing
| Driveway Size | Base Price |
|---------------|------------|
| Small | $35 |
| Medium | $50 |
| Large | $75 |
| Extra Large | $100 |
| Commercial | $150 |

Additional charges:
- Rush service: +50%
- Night service (10pm-6am): +25%
- Per inch over 2": $5-20 (varies by size)

## License

MIT
