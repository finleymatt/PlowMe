import { FastifyRequest, FastifyReply } from 'fastify';

// JWT Payload
export interface JWTPayload {
  userId: string;
  role: 'customer' | 'driver' | 'admin';
  email?: string;
  phone?: string;
}

// Authenticated Request
export interface AuthenticatedRequest extends FastifyRequest {
  user: JWTPayload;
}

// API Response Types
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

// Pagination
export interface PaginationParams {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// Location Types
export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface DriverLocation extends Coordinates {
  driverId: string;
  heading?: number;
  speed?: number;
  accuracy?: number;
  lastUpdated: Date;
}

// Service Request Types
export type ServiceStatus =
  | 'requested'
  | 'driver_assigned'
  | 'en_route'
  | 'arrived'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type ServiceType = 'subscription' | 'on_demand';

export type DrivewaySizeType = 'small' | 'medium' | 'large' | 'extra_large' | 'commercial';

// Pricing Calculation
export interface PriceEstimate {
  basePrice: number;
  sizeMultiplier: number;
  snowfallCharge: number;
  saltingAddon: number;
  pathClearingAddon: number;
  rushFee: number;
  nightFee: number;
  subtotal: number;
  platformFee: number;
  total: number;
  driverEarnings: number;
}

// Driver Matching
export interface DriverMatch {
  driverId: string;
  userId: string;
  distance: number; // miles
  rating: number;
  status: string;
  vehicleType: string;
  estimatedArrival: number; // minutes
}

// Weather Types
export interface WeatherData {
  temperature: number;
  conditions: string;
  snowfall: number; // inches expected
  windSpeed: number;
  visibility: number;
  timestamp: Date;
}

export interface SnowAlert {
  zipCode: string;
  expectedSnowfall: number;
  startTime: Date;
  endTime: Date;
  severity: 'low' | 'medium' | 'high';
}

// Socket Events
export interface SocketEvents {
  // Server -> Client
  'driver:location': DriverLocation;
  'service:status': { requestId: string; status: ServiceStatus; eta?: number };
  'service:assigned': { requestId: string; driverId: string; driverInfo: unknown };
  'notification': { type: string; title: string; body: string; data?: unknown };

  // Client -> Server
  'driver:updateLocation': Coordinates;
  'driver:updateStatus': { status: string };
  'service:subscribe': { requestId: string };
  'service:unsubscribe': { requestId: string };
}

// Stripe Types
export interface CreatePaymentIntentParams {
  amount: number;
  customerId: string;
  paymentMethodId?: string;
  metadata?: Record<string, string>;
}

export interface StripeWebhookPayload {
  type: string;
  data: {
    object: unknown;
  };
}

// Notification Types
export type NotificationType =
  | 'driver_assigned'
  | 'driver_en_route'
  | 'driver_arrived'
  | 'service_started'
  | 'service_completed'
  | 'payment_received'
  | 'storm_alert'
  | 'subscription_renewal';

export interface PushNotification {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}
