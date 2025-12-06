import postgres from 'postgres';

const connectionString = process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/snowgo';

async function migrate() {
  const sql = postgres(connectionString, { max: 1 });

  console.log('🚀 Running migrations...');

  try {
    // Enable PostGIS extension
    await sql`CREATE EXTENSION IF NOT EXISTS postgis`;
    console.log('✅ PostGIS extension enabled');

    // Create ENUMs
    await sql`
      DO $$ BEGIN
        CREATE TYPE user_role AS ENUM ('customer', 'driver', 'admin');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE auth_provider AS ENUM ('email', 'phone', 'google', 'apple', 'facebook');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE subscription_status AS ENUM ('active', 'paused', 'cancelled', 'expired');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE subscription_tier AS ENUM ('basic', 'standard', 'premium');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE service_status AS ENUM ('requested', 'driver_assigned', 'en_route', 'arrived', 'in_progress', 'completed', 'cancelled');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE service_type AS ENUM ('subscription', 'on_demand');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE payment_status AS ENUM ('pending', 'processing', 'completed', 'failed', 'refunded');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE driver_status AS ENUM ('offline', 'available', 'busy', 'on_job');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE vehicle_type AS ENUM ('pickup_truck', 'atv', 'skid_steer', 'tractor');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE driveway_size AS ENUM ('small', 'medium', 'large', 'extra_large', 'commercial');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE notification_type AS ENUM ('driver_assigned', 'driver_en_route', 'driver_arrived', 'service_started', 'service_completed', 'payment_received', 'storm_alert', 'subscription_renewal');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    console.log('✅ ENUMs created');

    // Create users table
    await sql`
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email VARCHAR(255) UNIQUE,
        phone VARCHAR(20) UNIQUE,
        password_hash TEXT,
        first_name VARCHAR(100),
        last_name VARCHAR(100),
        avatar_url TEXT,
        role user_role NOT NULL DEFAULT 'customer',
        auth_provider auth_provider NOT NULL DEFAULT 'email',
        auth_provider_id VARCHAR(255),
        stripe_customer_id VARCHAR(255),
        default_payment_method_id VARCHAR(255),
        push_token TEXT,
        email_verified BOOLEAN DEFAULT false,
        phone_verified BOOLEAN DEFAULT false,
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`CREATE INDEX IF NOT EXISTS users_email_idx ON users(email)`;
    await sql`CREATE INDEX IF NOT EXISTS users_phone_idx ON users(phone)`;
    await sql`CREATE INDEX IF NOT EXISTS users_stripe_customer_idx ON users(stripe_customer_id)`;
    console.log('✅ Users table created');

    // Create drivers table
    await sql`
      CREATE TABLE IF NOT EXISTS drivers (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL UNIQUE REFERENCES users(id),
        license_number VARCHAR(50),
        vehicle_type vehicle_type NOT NULL,
        vehicle_make VARCHAR(100),
        vehicle_model VARCHAR(100),
        vehicle_year INTEGER,
        vehicle_plate VARCHAR(20),
        insurance_number VARCHAR(100),
        insurance_expiry TIMESTAMP,
        status driver_status NOT NULL DEFAULT 'offline',
        rating DECIMAL(3, 2) DEFAULT 5.00,
        total_jobs INTEGER DEFAULT 0,
        total_earnings DECIMAL(12, 2) DEFAULT 0.00,
        stripe_connect_id VARCHAR(255),
        stripe_connect_onboarded BOOLEAN DEFAULT false,
        service_radius INTEGER DEFAULT 15,
        is_verified BOOLEAN DEFAULT false,
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`CREATE INDEX IF NOT EXISTS drivers_user_id_idx ON drivers(user_id)`;
    await sql`CREATE INDEX IF NOT EXISTS drivers_status_idx ON drivers(status)`;
    await sql`CREATE INDEX IF NOT EXISTS drivers_stripe_connect_idx ON drivers(stripe_connect_id)`;
    console.log('✅ Drivers table created');

    // Create driver_locations table with PostGIS
    await sql`
      CREATE TABLE IF NOT EXISTS driver_locations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        driver_id UUID NOT NULL UNIQUE REFERENCES drivers(id),
        latitude DOUBLE PRECISION NOT NULL,
        longitude DOUBLE PRECISION NOT NULL,
        location GEOGRAPHY(Point, 4326),
        heading DOUBLE PRECISION,
        speed DOUBLE PRECISION,
        accuracy DOUBLE PRECISION,
        last_updated TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`CREATE INDEX IF NOT EXISTS driver_locations_driver_id_idx ON driver_locations(driver_id)`;
    await sql`CREATE INDEX IF NOT EXISTS driver_locations_geo_idx ON driver_locations USING GIST(location)`;
    console.log('✅ Driver locations table created');

    // Create addresses table
    await sql`
      CREATE TABLE IF NOT EXISTS addresses (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id),
        label VARCHAR(100),
        street_address TEXT NOT NULL,
        unit VARCHAR(50),
        city VARCHAR(100) NOT NULL,
        state VARCHAR(50) NOT NULL,
        zip_code VARCHAR(20) NOT NULL,
        country VARCHAR(100) DEFAULT 'USA',
        latitude DOUBLE PRECISION NOT NULL,
        longitude DOUBLE PRECISION NOT NULL,
        location GEOGRAPHY(Point, 4326),
        driveway_size driveway_size DEFAULT 'medium',
        driveway_sq_ft INTEGER,
        special_instructions TEXT,
        gate_code VARCHAR(50),
        is_default BOOLEAN DEFAULT false,
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`CREATE INDEX IF NOT EXISTS addresses_user_id_idx ON addresses(user_id)`;
    await sql`CREATE INDEX IF NOT EXISTS addresses_geo_idx ON addresses USING GIST(location)`;
    console.log('✅ Addresses table created');

    // Create subscription_plans table
    await sql`
      CREATE TABLE IF NOT EXISTS subscription_plans (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name VARCHAR(100) NOT NULL,
        tier subscription_tier NOT NULL,
        description TEXT,
        price_monthly DECIMAL(10, 2) NOT NULL,
        price_season DECIMAL(10, 2),
        snowfall_threshold DECIMAL(4, 2) DEFAULT 2.00,
        max_properties INTEGER DEFAULT 1,
        priority_level INTEGER DEFAULT 1,
        includes_salting BOOLEAN DEFAULT false,
        includes_path_clearing BOOLEAN DEFAULT false,
        stripe_price_id VARCHAR(255),
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    console.log('✅ Subscription plans table created');

    // Create subscriptions table
    await sql`
      CREATE TABLE IF NOT EXISTS subscriptions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id),
        plan_id UUID NOT NULL REFERENCES subscription_plans(id),
        address_id UUID NOT NULL REFERENCES addresses(id),
        stripe_subscription_id VARCHAR(255),
        status subscription_status NOT NULL DEFAULT 'active',
        current_period_start TIMESTAMP,
        current_period_end TIMESTAMP,
        cancelled_at TIMESTAMP,
        snowfall_threshold DECIMAL(4, 2) DEFAULT 2.00,
        auto_dispatch BOOLEAN DEFAULT true,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`CREATE INDEX IF NOT EXISTS subscriptions_user_id_idx ON subscriptions(user_id)`;
    await sql`CREATE INDEX IF NOT EXISTS subscriptions_status_idx ON subscriptions(status)`;
    await sql`CREATE INDEX IF NOT EXISTS subscriptions_stripe_sub_idx ON subscriptions(stripe_subscription_id)`;
    console.log('✅ Subscriptions table created');

    // Create pricing_config table
    await sql`
      CREATE TABLE IF NOT EXISTS pricing_config (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        driveway_size driveway_size NOT NULL UNIQUE,
        base_price DECIMAL(10, 2) NOT NULL,
        price_per_inch DECIMAL(10, 2) NOT NULL,
        salting_addon DECIMAL(10, 2) DEFAULT 15.00,
        path_clearing_addon DECIMAL(10, 2) DEFAULT 10.00,
        rush_fee_multiplier DECIMAL(3, 2) DEFAULT 1.50,
        night_fee_multiplier DECIMAL(3, 2) DEFAULT 1.25,
        is_active BOOLEAN DEFAULT true,
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    console.log('✅ Pricing config table created');

    // Create service_requests table
    await sql`
      CREATE TABLE IF NOT EXISTS service_requests (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id),
        driver_id UUID REFERENCES drivers(id),
        address_id UUID NOT NULL REFERENCES addresses(id),
        subscription_id UUID REFERENCES subscriptions(id),
        service_type service_type NOT NULL,
        status service_status NOT NULL DEFAULT 'requested',
        scheduled_for TIMESTAMP,
        estimated_arrival TIMESTAMP,
        driver_assigned_at TIMESTAMP,
        arrived_at TIMESTAMP,
        started_at TIMESTAMP,
        completed_at TIMESTAMP,
        cancelled_at TIMESTAMP,
        cancellation_reason TEXT,
        snowfall_amount DECIMAL(4, 2),
        include_salting BOOLEAN DEFAULT false,
        include_path_clearing BOOLEAN DEFAULT false,
        is_rush BOOLEAN DEFAULT false,
        estimated_price DECIMAL(10, 2),
        final_price DECIMAL(10, 2),
        driver_earnings DECIMAL(10, 2),
        platform_fee DECIMAL(10, 2),
        notes TEXT,
        weather_triggered BOOLEAN DEFAULT false,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`CREATE INDEX IF NOT EXISTS service_requests_user_id_idx ON service_requests(user_id)`;
    await sql`CREATE INDEX IF NOT EXISTS service_requests_driver_id_idx ON service_requests(driver_id)`;
    await sql`CREATE INDEX IF NOT EXISTS service_requests_status_idx ON service_requests(status)`;
    await sql`CREATE INDEX IF NOT EXISTS service_requests_created_at_idx ON service_requests(created_at)`;
    console.log('✅ Service requests table created');

    // Create service_photos table
    await sql`
      CREATE TABLE IF NOT EXISTS service_photos (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        service_request_id UUID NOT NULL REFERENCES service_requests(id),
        photo_type VARCHAR(20) NOT NULL,
        url TEXT NOT NULL,
        uploaded_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    console.log('✅ Service photos table created');

    // Create payments table
    await sql`
      CREATE TABLE IF NOT EXISTS payments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id),
        service_request_id UUID REFERENCES service_requests(id),
        subscription_id UUID REFERENCES subscriptions(id),
        stripe_payment_intent_id VARCHAR(255),
        stripe_charge_id VARCHAR(255),
        amount DECIMAL(10, 2) NOT NULL,
        currency VARCHAR(3) DEFAULT 'usd',
        status payment_status NOT NULL DEFAULT 'pending',
        payment_method VARCHAR(50),
        last4 VARCHAR(4),
        brand VARCHAR(20),
        receipt_url TEXT,
        failure_reason TEXT,
        processed_at TIMESTAMP,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`CREATE INDEX IF NOT EXISTS payments_user_id_idx ON payments(user_id)`;
    await sql`CREATE INDEX IF NOT EXISTS payments_stripe_payment_intent_idx ON payments(stripe_payment_intent_id)`;
    await sql`CREATE INDEX IF NOT EXISTS payments_status_idx ON payments(status)`;
    console.log('✅ Payments table created');

    // Create tips table
    await sql`
      CREATE TABLE IF NOT EXISTS tips (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id),
        driver_id UUID NOT NULL REFERENCES drivers(id),
        service_request_id UUID NOT NULL REFERENCES service_requests(id),
        amount DECIMAL(10, 2) NOT NULL,
        stripe_payment_intent_id VARCHAR(255),
        status payment_status NOT NULL DEFAULT 'pending',
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    console.log('✅ Tips table created');

    // Create driver_payouts table
    await sql`
      CREATE TABLE IF NOT EXISTS driver_payouts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        driver_id UUID NOT NULL REFERENCES drivers(id),
        stripe_transfer_id VARCHAR(255),
        amount DECIMAL(10, 2) NOT NULL,
        status payment_status NOT NULL DEFAULT 'pending',
        period_start TIMESTAMP NOT NULL,
        period_end TIMESTAMP NOT NULL,
        job_count INTEGER DEFAULT 0,
        tips_total DECIMAL(10, 2) DEFAULT 0.00,
        processed_at TIMESTAMP,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    console.log('✅ Driver payouts table created');

    // Create notifications table
    await sql`
      CREATE TABLE IF NOT EXISTS notifications (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id),
        type notification_type NOT NULL,
        title VARCHAR(255) NOT NULL,
        body TEXT NOT NULL,
        data JSONB,
        is_read BOOLEAN DEFAULT false,
        sent_at TIMESTAMP,
        read_at TIMESTAMP,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    console.log('✅ Notifications table created');

    // Create ratings table
    await sql`
      CREATE TABLE IF NOT EXISTS ratings (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id),
        driver_id UUID NOT NULL REFERENCES drivers(id),
        service_request_id UUID NOT NULL UNIQUE REFERENCES service_requests(id),
        rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
        comment TEXT,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;
    console.log('✅ Ratings table created');

    // Create weather_alerts table
    await sql`
      CREATE TABLE IF NOT EXISTS weather_alerts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        zip_code VARCHAR(20) NOT NULL,
        latitude DOUBLE PRECISION NOT NULL,
        longitude DOUBLE PRECISION NOT NULL,
        location GEOGRAPHY(Point, 4326),
        alert_type VARCHAR(50) NOT NULL,
        expected_snowfall DECIMAL(4, 2),
        start_time TIMESTAMP,
        end_time TIMESTAMP,
        severity VARCHAR(20),
        processed BOOLEAN DEFAULT false,
        source VARCHAR(100),
        raw_data JSONB,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`CREATE INDEX IF NOT EXISTS weather_alerts_geo_idx ON weather_alerts USING GIST(location)`;
    console.log('✅ Weather alerts table created');

    // Create driver_service_areas table
    await sql`
      CREATE TABLE IF NOT EXISTS driver_service_areas (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        driver_id UUID NOT NULL REFERENCES drivers(id),
        zip_code VARCHAR(20) NOT NULL,
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `;

    await sql`CREATE INDEX IF NOT EXISTS driver_service_areas_driver_zip_idx ON driver_service_areas(driver_id, zip_code)`;
    console.log('✅ Driver service areas table created');

    // Create function to update location geography column
    await sql`
      CREATE OR REPLACE FUNCTION update_location_geography()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW.location = ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::geography;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `;

    // Create triggers for auto-updating geography columns
    await sql`
      DROP TRIGGER IF EXISTS update_driver_locations_geo ON driver_locations;
      CREATE TRIGGER update_driver_locations_geo
        BEFORE INSERT OR UPDATE OF latitude, longitude ON driver_locations
        FOR EACH ROW EXECUTE FUNCTION update_location_geography();
    `;

    await sql`
      DROP TRIGGER IF EXISTS update_addresses_geo ON addresses;
      CREATE TRIGGER update_addresses_geo
        BEFORE INSERT OR UPDATE OF latitude, longitude ON addresses
        FOR EACH ROW EXECUTE FUNCTION update_location_geography();
    `;

    await sql`
      DROP TRIGGER IF EXISTS update_weather_alerts_geo ON weather_alerts;
      CREATE TRIGGER update_weather_alerts_geo
        BEFORE INSERT OR UPDATE OF latitude, longitude ON weather_alerts
        FOR EACH ROW EXECUTE FUNCTION update_location_geography();
    `;

    console.log('✅ Triggers created');

    console.log('🎉 All migrations completed successfully!');

  } catch (error) {
    console.error('❌ Migration failed:', error);
    throw error;
  } finally {
    await sql.end();
  }
}

migrate();
