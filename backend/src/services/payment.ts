import Stripe from 'stripe';
import { config } from '../config/index.js';
import { CreatePaymentIntentParams } from '../types/index.js';

const stripe = new Stripe(config.stripeSecretKey);

interface CreateCustomerParams {
  email?: string;
  phone?: string;
  name?: string;
  userId: string;
}

interface CreateSubscriptionParams {
  customerId: string;
  priceId: string;
  paymentMethodId?: string;
}

export const paymentService = {
  // Customer management
  async createCustomer(params: CreateCustomerParams): Promise<Stripe.Customer> {
    return stripe.customers.create({
      email: params.email,
      phone: params.phone,
      name: params.name,
      metadata: {
        userId: params.userId,
      },
    });
  },

  async getCustomer(customerId: string): Promise<Stripe.Customer> {
    return stripe.customers.retrieve(customerId) as Promise<Stripe.Customer>;
  },

  // Payment methods
  async getPaymentMethods(customerId: string): Promise<Stripe.PaymentMethod[]> {
    const methods = await stripe.paymentMethods.list({
      customer: customerId,
      type: 'card',
    });
    return methods.data;
  },

  async attachPaymentMethod(paymentMethodId: string, customerId: string): Promise<Stripe.PaymentMethod> {
    return stripe.paymentMethods.attach(paymentMethodId, {
      customer: customerId,
    });
  },

  async detachPaymentMethod(paymentMethodId: string): Promise<Stripe.PaymentMethod> {
    return stripe.paymentMethods.detach(paymentMethodId);
  },

  async setDefaultPaymentMethod(customerId: string, paymentMethodId: string): Promise<Stripe.Customer> {
    return stripe.customers.update(customerId, {
      invoice_settings: {
        default_payment_method: paymentMethodId,
      },
    });
  },

  // Payment Intents
  async createPaymentIntent(params: CreatePaymentIntentParams): Promise<Stripe.PaymentIntent> {
    const intentParams: Stripe.PaymentIntentCreateParams = {
      amount: Math.round(params.amount * 100), // Convert to cents
      currency: 'usd',
      customer: params.customerId,
      metadata: params.metadata || {},
      automatic_payment_methods: {
        enabled: true,
      },
    };

    if (params.paymentMethodId) {
      intentParams.payment_method = params.paymentMethodId;
      intentParams.confirm = false;
    }

    return stripe.paymentIntents.create(intentParams);
  },

  async confirmPaymentIntent(paymentIntentId: string, paymentMethodId: string): Promise<Stripe.PaymentIntent> {
    return stripe.paymentIntents.confirm(paymentIntentId, {
      payment_method: paymentMethodId,
    });
  },

  async capturePaymentIntent(paymentIntentId: string): Promise<Stripe.PaymentIntent> {
    return stripe.paymentIntents.capture(paymentIntentId);
  },

  async cancelPaymentIntent(paymentIntentId: string): Promise<Stripe.PaymentIntent> {
    return stripe.paymentIntents.cancel(paymentIntentId);
  },

  // Setup Intent (for Apple Pay, Google Pay)
  async createSetupIntent(customerId: string): Promise<Stripe.SetupIntent> {
    return stripe.setupIntents.create({
      customer: customerId,
      payment_method_types: ['card'],
    });
  },

  // Subscriptions
  async createSubscription(params: CreateSubscriptionParams): Promise<Stripe.Subscription> {
    const subscriptionParams: Stripe.SubscriptionCreateParams = {
      customer: params.customerId,
      items: [{ price: params.priceId }],
      payment_behavior: 'default_incomplete',
      payment_settings: {
        save_default_payment_method: 'on_subscription',
      },
      expand: ['latest_invoice.payment_intent'],
    };

    if (params.paymentMethodId) {
      subscriptionParams.default_payment_method = params.paymentMethodId;
    }

    return stripe.subscriptions.create(subscriptionParams);
  },

  async pauseSubscription(subscriptionId: string): Promise<Stripe.Subscription> {
    return stripe.subscriptions.update(subscriptionId, {
      pause_collection: {
        behavior: 'void',
      },
    });
  },

  async resumeSubscription(subscriptionId: string): Promise<Stripe.Subscription> {
    return stripe.subscriptions.update(subscriptionId, {
      pause_collection: '',
    });
  },

  async cancelSubscription(subscriptionId: string): Promise<Stripe.Subscription> {
    return stripe.subscriptions.cancel(subscriptionId);
  },

  async updateSubscriptionPlan(subscriptionId: string, newPriceId: string): Promise<Stripe.Subscription> {
    const subscription = await stripe.subscriptions.retrieve(subscriptionId);

    return stripe.subscriptions.update(subscriptionId, {
      items: [
        {
          id: subscription.items.data[0].id,
          price: newPriceId,
        },
      ],
      proration_behavior: 'create_prorations',
    });
  },

  // Connect (for driver payouts)
  async createConnectAccount(driverId: string, email: string): Promise<Stripe.Account> {
    return stripe.accounts.create({
      type: 'express',
      email,
      metadata: {
        driverId,
      },
      capabilities: {
        card_payments: { requested: true },
        transfers: { requested: true },
      },
    });
  },

  async createConnectAccountLink(accountId: string, refreshUrl: string, returnUrl: string): Promise<Stripe.AccountLink> {
    return stripe.accountLinks.create({
      account: accountId,
      refresh_url: refreshUrl,
      return_url: returnUrl,
      type: 'account_onboarding',
    });
  },

  async createTransfer(amount: number, destinationAccountId: string, metadata?: Record<string, string>): Promise<Stripe.Transfer> {
    return stripe.transfers.create({
      amount: Math.round(amount * 100),
      currency: 'usd',
      destination: destinationAccountId,
      metadata: metadata || {},
    });
  },

  // Receipts
  async getReceipt(chargeId: string): Promise<string | null> {
    const charge = await stripe.charges.retrieve(chargeId);
    return charge.receipt_url;
  },

  // Refunds
  async createRefund(paymentIntentId: string, amount?: number): Promise<Stripe.Refund> {
    const params: Stripe.RefundCreateParams = {
      payment_intent: paymentIntentId,
    };

    if (amount) {
      params.amount = Math.round(amount * 100);
    }

    return stripe.refunds.create(params);
  },

  // Price management (admin)
  async createPrice(productId: string, amount: number, interval: 'month' | 'year'): Promise<Stripe.Price> {
    return stripe.prices.create({
      product: productId,
      unit_amount: Math.round(amount * 100),
      currency: 'usd',
      recurring: {
        interval,
      },
    });
  },

  async createProduct(name: string, description?: string): Promise<Stripe.Product> {
    return stripe.products.create({
      name,
      description,
    });
  },
};
