import postgres from 'postgres';
import bcrypt from 'bcryptjs';

const connectionString = process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/snowgo';

async function seed() {
  const sql = postgres(connectionString, { max: 1 });

  console.log('🌱 Seeding database...');

  try {
    // Insert subscription plans
    await sql`
      INSERT INTO subscription_plans (name, tier, description, price_monthly, price_season, snowfall_threshold, max_properties, priority_level, includes_salting, includes_path_clearing)
      VALUES
        ('Basic', 'basic', 'Essential snow removal for small driveways. Service triggered when snowfall exceeds 2 inches.', 49.99, 199.99, 2.00, 1, 1, false, false),
        ('Standard', 'standard', 'Complete snow removal with salting included. Priority dispatch and lower trigger threshold.', 79.99, 299.99, 1.50, 2, 2, true, false),
        ('Premium', 'premium', 'Full-service package with salting, path clearing, and top priority dispatch. Lowest trigger threshold.', 129.99, 449.99, 1.00, 3, 3, true, true)
      ON CONFLICT DO NOTHING
    `;
    console.log('✅ Subscription plans seeded');

    // Insert pricing config for on-demand services
    await sql`
      INSERT INTO pricing_config (driveway_size, base_price, price_per_inch, salting_addon, path_clearing_addon, rush_fee_multiplier, night_fee_multiplier)
      VALUES
        ('small', 35.00, 5.00, 10.00, 8.00, 1.50, 1.25),
        ('medium', 50.00, 7.50, 15.00, 12.00, 1.50, 1.25),
        ('large', 75.00, 10.00, 20.00, 15.00, 1.50, 1.25),
        ('extra_large', 100.00, 12.50, 25.00, 20.00, 1.50, 1.25),
        ('commercial', 150.00, 20.00, 40.00, 30.00, 1.50, 1.25)
      ON CONFLICT (driveway_size) DO UPDATE SET
        base_price = EXCLUDED.base_price,
        price_per_inch = EXCLUDED.price_per_inch,
        salting_addon = EXCLUDED.salting_addon,
        path_clearing_addon = EXCLUDED.path_clearing_addon
    `;
    console.log('✅ Pricing config seeded');

    // Create demo admin user
    const adminPasswordHash = await bcrypt.hash('admin123', 10);
    await sql`
      INSERT INTO users (email, password_hash, first_name, last_name, role, email_verified)
      VALUES ('admin@snowgo.com', ${adminPasswordHash}, 'Admin', 'User', 'admin', true)
      ON CONFLICT (email) DO NOTHING
    `;
    console.log('✅ Admin user seeded');

    // Create demo customer
    const customerPasswordHash = await bcrypt.hash('customer123', 10);
    const [demoCustomer] = await sql`
      INSERT INTO users (email, password_hash, first_name, last_name, role, email_verified)
      VALUES ('demo@customer.com', ${customerPasswordHash}, 'John', 'Smith', 'customer', true)
      ON CONFLICT (email) DO UPDATE SET first_name = 'John'
      RETURNING id
    `;

    if (demoCustomer) {
      // Add demo address
      await sql`
        INSERT INTO addresses (user_id, label, street_address, city, state, zip_code, latitude, longitude, driveway_size, is_default)
        VALUES (${demoCustomer.id}, 'Home', '123 Winter Lane', 'Boston', 'MA', '02101', 42.3601, -71.0589, 'medium', true)
        ON CONFLICT DO NOTHING
      `;
    }
    console.log('✅ Demo customer seeded');

    // Create demo driver
    const driverPasswordHash = await bcrypt.hash('driver123', 10);
    const [demoDriverUser] = await sql`
      INSERT INTO users (email, password_hash, first_name, last_name, role, email_verified)
      VALUES ('demo@driver.com', ${driverPasswordHash}, 'Mike', 'Plow', 'driver', true)
      ON CONFLICT (email) DO UPDATE SET first_name = 'Mike'
      RETURNING id
    `;

    if (demoDriverUser) {
      const [demoDriver] = await sql`
        INSERT INTO drivers (user_id, vehicle_type, vehicle_make, vehicle_model, vehicle_year, vehicle_plate, status, is_verified, is_active)
        VALUES (${demoDriverUser.id}, 'pickup_truck', 'Ford', 'F-250', 2022, 'SNOW123', 'available', true, true)
        ON CONFLICT (user_id) DO UPDATE SET status = 'available'
        RETURNING id
      `;

      if (demoDriver) {
        // Add driver location (downtown Boston)
        await sql`
          INSERT INTO driver_locations (driver_id, latitude, longitude, heading, speed, accuracy)
          VALUES (${demoDriver.id}, 42.3551, -71.0656, 45.0, 0, 10.0)
          ON CONFLICT (driver_id) DO UPDATE SET
            latitude = 42.3551,
            longitude = -71.0656
        `;

        // Add service areas
        await sql`
          INSERT INTO driver_service_areas (driver_id, zip_code)
          VALUES
            (${demoDriver.id}, '02101'),
            (${demoDriver.id}, '02102'),
            (${demoDriver.id}, '02103'),
            (${demoDriver.id}, '02104'),
            (${demoDriver.id}, '02105')
          ON CONFLICT DO NOTHING
        `;
      }
    }
    console.log('✅ Demo driver seeded');

    console.log('🎉 Seeding completed successfully!');

  } catch (error) {
    console.error('❌ Seeding failed:', error);
    throw error;
  } finally {
    await sql.end();
  }
}

seed();
