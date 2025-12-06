import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { db, payments, subscriptions, tips, driverPayouts, drivers } from '../db/index.js';
import { eq, sql } from 'drizzle-orm';
import { config } from '../config/index.js';
import Stripe from 'stripe';

const stripe = new Stripe(config.stripeSecretKey);

export async function webhookRoutes(fastify: FastifyInstance) {
  // Stripe webhook
  fastify.post('/stripe', {
    config: {
      rawBody: true,
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const sig = request.headers['stripe-signature'] as string;
    let event: Stripe.Event;

    try {
      event = stripe.webhooks.constructEvent(
        (request as FastifyRequest & { rawBody: Buffer }).rawBody,
        sig,
        config.stripeWebhookSecret
      );
    } catch (err) {
      console.error('Webhook signature verification failed:', err);
      return reply.status(400).send({ error: 'Invalid signature' });
    }

    try {
      switch (event.type) {
        // Payment Intent events
        case 'payment_intent.succeeded': {
          const paymentIntent = event.data.object as Stripe.PaymentIntent;
          await handlePaymentSuccess(paymentIntent);
          break;
        }

        case 'payment_intent.payment_failed': {
          const paymentIntent = event.data.object as Stripe.PaymentIntent;
          await handlePaymentFailure(paymentIntent);
          break;
        }

        // Subscription events
        case 'customer.subscription.created':
        case 'customer.subscription.updated': {
          const subscription = event.data.object as Stripe.Subscription;
          await handleSubscriptionUpdate(subscription);
          break;
        }

        case 'customer.subscription.deleted': {
          const subscription = event.data.object as Stripe.Subscription;
          await handleSubscriptionCancelled(subscription);
          break;
        }

        // Invoice events
        case 'invoice.paid': {
          const invoice = event.data.object as Stripe.Invoice;
          await handleInvoicePaid(invoice);
          break;
        }

        case 'invoice.payment_failed': {
          const invoice = event.data.object as Stripe.Invoice;
          await handleInvoicePaymentFailed(invoice);
          break;
        }

        // Transfer events (driver payouts)
        case 'transfer.created': {
          const transfer = event.data.object as Stripe.Transfer;
          await handleTransferCreated(transfer);
          break;
        }

        case 'transfer.failed': {
          const transfer = event.data.object as Stripe.Transfer;
          await handleTransferFailed(transfer);
          break;
        }

        // Connect account events
        case 'account.updated': {
          const account = event.data.object as Stripe.Account;
          await handleConnectAccountUpdated(account);
          break;
        }

        default:
          console.log(`Unhandled event type: ${event.type}`);
      }

      return { received: true };

    } catch (error) {
      console.error('Webhook processing error:', error);
      return reply.status(500).send({ error: 'Webhook processing failed' });
    }
  });
}

async function handlePaymentSuccess(paymentIntent: Stripe.PaymentIntent) {
  const metadata = paymentIntent.metadata;

  if (metadata.type === 'service') {
    // Update payment record
    await db.update(payments)
      .set({
        status: 'completed',
        stripeChargeId: paymentIntent.latest_charge as string,
        processedAt: new Date(),
      })
      .where(eq(payments.stripePaymentIntentId, paymentIntent.id));

  } else if (metadata.type === 'tip') {
    // Update tip record
    await db.update(tips)
      .set({ status: 'completed' })
      .where(eq(tips.stripePaymentIntentId, paymentIntent.id));

    // Update driver earnings
    if (metadata.driverId) {
      await db.update(drivers)
        .set({
          totalEarnings: sql`${drivers.totalEarnings} + ${paymentIntent.amount / 100}`,
        })
        .where(eq(drivers.id, metadata.driverId));
    }
  }
}

async function handlePaymentFailure(paymentIntent: Stripe.PaymentIntent) {
  const metadata = paymentIntent.metadata;

  if (metadata.type === 'service') {
    await db.update(payments)
      .set({
        status: 'failed',
        failureReason: paymentIntent.last_payment_error?.message || 'Payment failed',
      })
      .where(eq(payments.stripePaymentIntentId, paymentIntent.id));

  } else if (metadata.type === 'tip') {
    await db.update(tips)
      .set({ status: 'failed' })
      .where(eq(tips.stripePaymentIntentId, paymentIntent.id));
  }
}

async function handleSubscriptionUpdate(stripeSubscription: Stripe.Subscription) {
  const statusMap: Record<string, 'active' | 'paused' | 'cancelled' | 'expired'> = {
    active: 'active',
    past_due: 'active',
    unpaid: 'paused',
    canceled: 'cancelled',
    incomplete: 'paused',
    incomplete_expired: 'expired',
    trialing: 'active',
    paused: 'paused',
  };

  await db.update(subscriptions)
    .set({
      status: statusMap[stripeSubscription.status] || 'active',
      currentPeriodStart: new Date(stripeSubscription.current_period_start * 1000),
      currentPeriodEnd: new Date(stripeSubscription.current_period_end * 1000),
      updatedAt: new Date(),
    })
    .where(eq(subscriptions.stripeSubscriptionId, stripeSubscription.id));
}

async function handleSubscriptionCancelled(stripeSubscription: Stripe.Subscription) {
  await db.update(subscriptions)
    .set({
      status: 'cancelled',
      cancelledAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(subscriptions.stripeSubscriptionId, stripeSubscription.id));
}

async function handleInvoicePaid(invoice: Stripe.Invoice) {
  if (!invoice.subscription) return;

  // Record the payment
  const subscription = await db.query.subscriptions.findFirst({
    where: eq(subscriptions.stripeSubscriptionId, invoice.subscription as string)
  });

  if (subscription) {
    await db.insert(payments).values({
      userId: subscription.userId,
      subscriptionId: subscription.id,
      stripePaymentIntentId: invoice.payment_intent as string,
      amount: (invoice.amount_paid / 100).toString(),
      status: 'completed',
      paymentMethod: 'card',
      receiptUrl: invoice.hosted_invoice_url || undefined,
      processedAt: new Date(),
    });
  }
}

async function handleInvoicePaymentFailed(invoice: Stripe.Invoice) {
  // Could send notification to user about failed payment
  console.log(`Invoice payment failed: ${invoice.id}`);
}

async function handleTransferCreated(transfer: Stripe.Transfer) {
  if (transfer.metadata.payoutId) {
    await db.update(driverPayouts)
      .set({
        status: 'completed',
        processedAt: new Date(),
      })
      .where(eq(driverPayouts.stripeTransferId, transfer.id));
  }
}

async function handleTransferFailed(transfer: Stripe.Transfer) {
  if (transfer.metadata.payoutId) {
    await db.update(driverPayouts)
      .set({ status: 'failed' })
      .where(eq(driverPayouts.stripeTransferId, transfer.id));
  }
}

async function handleConnectAccountUpdated(account: Stripe.Account) {
  // Update driver's connect onboarding status
  const driver = await db.query.drivers.findFirst({
    where: eq(drivers.stripeConnectId, account.id)
  });

  if (driver) {
    const isOnboarded = account.charges_enabled && account.payouts_enabled;
    await db.update(drivers)
      .set({
        stripeConnectOnboarded: isOnboarded,
        updatedAt: new Date(),
      })
      .where(eq(drivers.id, driver.id));
  }
}
