import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { db, users } from '../db/index.js';
import { eq, or } from 'drizzle-orm';
import { JWTPayload } from '../types/index.js';

// Validation schemas
const registerSchema = z.object({
  email: z.string().email().optional(),
  phone: z.string().min(10).optional(),
  password: z.string().min(8),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
}).refine(data => data.email || data.phone, {
  message: 'Either email or phone is required'
});

const loginSchema = z.object({
  email: z.string().email().optional(),
  phone: z.string().optional(),
  password: z.string(),
}).refine(data => data.email || data.phone, {
  message: 'Either email or phone is required'
});

const socialLoginSchema = z.object({
  provider: z.enum(['google', 'apple', 'facebook']),
  token: z.string(),
  email: z.string().email().optional(),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
});

const refreshTokenSchema = z.object({
  refreshToken: z.string(),
});

export async function authRoutes(fastify: FastifyInstance) {
  // Register new user
  fastify.post('/register', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const body = registerSchema.parse(request.body);

      // Check if user exists
      const existingUser = await db.query.users.findFirst({
        where: body.email
          ? eq(users.email, body.email)
          : eq(users.phone, body.phone!)
      });

      if (existingUser) {
        return reply.status(400).send({
          success: false,
          error: 'User already exists with this email or phone'
        });
      }

      // Hash password
      const passwordHash = await bcrypt.hash(body.password, 10);

      // Create user
      const [newUser] = await db.insert(users).values({
        email: body.email,
        phone: body.phone,
        passwordHash,
        firstName: body.firstName,
        lastName: body.lastName,
        authProvider: body.email ? 'email' : 'phone',
      }).returning();

      // Generate tokens
      const payload: JWTPayload = {
        userId: newUser.id,
        role: newUser.role,
        email: newUser.email || undefined,
        phone: newUser.phone || undefined,
      };

      const accessToken = fastify.jwt.sign(payload);
      const refreshToken = fastify.jwt.sign(payload, { expiresIn: '30d' });

      return {
        success: true,
        data: {
          user: {
            id: newUser.id,
            email: newUser.email,
            phone: newUser.phone,
            firstName: newUser.firstName,
            lastName: newUser.lastName,
            role: newUser.role,
          },
          tokens: {
            accessToken,
            refreshToken,
          }
        }
      };

    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          error: 'Validation error',
          details: error.errors
        });
      }
      throw error;
    }
  });

  // Login
  fastify.post('/login', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const body = loginSchema.parse(request.body);

      // Find user
      const user = await db.query.users.findFirst({
        where: body.email
          ? eq(users.email, body.email)
          : eq(users.phone, body.phone!)
      });

      if (!user || !user.passwordHash) {
        return reply.status(401).send({
          success: false,
          error: 'Invalid credentials'
        });
      }

      // Verify password
      const validPassword = await bcrypt.compare(body.password, user.passwordHash);
      if (!validPassword) {
        return reply.status(401).send({
          success: false,
          error: 'Invalid credentials'
        });
      }

      // Check if user is active
      if (!user.isActive) {
        return reply.status(403).send({
          success: false,
          error: 'Account is disabled'
        });
      }

      // Generate tokens
      const payload: JWTPayload = {
        userId: user.id,
        role: user.role,
        email: user.email || undefined,
        phone: user.phone || undefined,
      };

      const accessToken = fastify.jwt.sign(payload);
      const refreshToken = fastify.jwt.sign(payload, { expiresIn: '30d' });

      return {
        success: true,
        data: {
          user: {
            id: user.id,
            email: user.email,
            phone: user.phone,
            firstName: user.firstName,
            lastName: user.lastName,
            role: user.role,
            avatarUrl: user.avatarUrl,
          },
          tokens: {
            accessToken,
            refreshToken,
          }
        }
      };

    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          error: 'Validation error',
          details: error.errors
        });
      }
      throw error;
    }
  });

  // Social login (Google, Apple, Facebook)
  fastify.post('/social', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const body = socialLoginSchema.parse(request.body);

      // In production, verify the token with the provider
      // For now, we'll trust the token and use provided info

      // Check if user exists with this provider
      let user = await db.query.users.findFirst({
        where: eq(users.authProviderId, body.token)
      });

      if (!user && body.email) {
        // Check if email exists
        user = await db.query.users.findFirst({
          where: eq(users.email, body.email)
        });

        if (user) {
          // Link social account to existing user
          await db.update(users)
            .set({
              authProvider: body.provider as 'google' | 'apple' | 'facebook',
              authProviderId: body.token,
              updatedAt: new Date(),
            })
            .where(eq(users.id, user.id));
        }
      }

      if (!user) {
        // Create new user
        [user] = await db.insert(users).values({
          email: body.email,
          firstName: body.firstName,
          lastName: body.lastName,
          authProvider: body.provider as 'google' | 'apple' | 'facebook',
          authProviderId: body.token,
          emailVerified: !!body.email,
        }).returning();
      }

      // Generate tokens
      const payload: JWTPayload = {
        userId: user.id,
        role: user.role,
        email: user.email || undefined,
      };

      const accessToken = fastify.jwt.sign(payload);
      const refreshToken = fastify.jwt.sign(payload, { expiresIn: '30d' });

      return {
        success: true,
        data: {
          user: {
            id: user.id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            role: user.role,
            avatarUrl: user.avatarUrl,
          },
          tokens: {
            accessToken,
            refreshToken,
          }
        }
      };

    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          error: 'Validation error',
          details: error.errors
        });
      }
      throw error;
    }
  });

  // Refresh token
  fastify.post('/refresh', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const body = refreshTokenSchema.parse(request.body);

      // Verify refresh token
      const decoded = fastify.jwt.verify<JWTPayload>(body.refreshToken);

      // Get fresh user data
      const user = await db.query.users.findFirst({
        where: eq(users.id, decoded.userId)
      });

      if (!user || !user.isActive) {
        return reply.status(401).send({
          success: false,
          error: 'Invalid refresh token'
        });
      }

      // Generate new tokens
      const payload: JWTPayload = {
        userId: user.id,
        role: user.role,
        email: user.email || undefined,
        phone: user.phone || undefined,
      };

      const accessToken = fastify.jwt.sign(payload);
      const newRefreshToken = fastify.jwt.sign(payload, { expiresIn: '30d' });

      return {
        success: true,
        data: {
          tokens: {
            accessToken,
            refreshToken: newRefreshToken,
          }
        }
      };

    } catch (error) {
      return reply.status(401).send({
        success: false,
        error: 'Invalid refresh token'
      });
    }
  });

  // Logout (client-side token removal, but we can add token blacklisting)
  fastify.post('/logout', async (request: FastifyRequest, reply: FastifyReply) => {
    // In production, you might want to blacklist the token
    return {
      success: true,
      message: 'Logged out successfully'
    };
  });

  // Forgot password
  fastify.post('/forgot-password', async (request: FastifyRequest, reply: FastifyReply) => {
    const { email } = request.body as { email: string };

    const user = await db.query.users.findFirst({
      where: eq(users.email, email)
    });

    // Always return success to prevent email enumeration
    if (user) {
      // In production: Generate reset token and send email via SendGrid/Mailgun
      // const resetToken = generateResetToken();
      // await sendResetEmail(user.email, resetToken);
    }

    return {
      success: true,
      message: 'If an account exists with this email, a reset link has been sent'
    };
  });

  // Verify email/phone (placeholder)
  fastify.post('/verify', async (request: FastifyRequest, reply: FastifyReply) => {
    const { code, type } = request.body as { code: string; type: 'email' | 'phone' };

    // In production: Verify the code against stored verification codes
    return {
      success: true,
      message: `${type} verified successfully`
    };
  });
}
