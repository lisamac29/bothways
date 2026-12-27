// Stripe calls this whenever a subscription starts, renews, fails or ends.
// Secrets (Supabase dashboard > Edge Functions > Secrets): STRIPE_WEBHOOK_SECRET.
import Stripe from 'npm:stripe@22';
import { stripe, subscriptionDeps } from '../_shared/live.ts';
import { handleWebhook, type StripeEvent } from '../_shared/payments.ts';

const cryptoProvider = Stripe.createSubtleCryptoProvider();

Deno.serve((req) => handleWebhook(req, {
  ...subscriptionDeps,
  verify: async (body, signature) => {
    const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
    if (!secret) throw new Error('STRIPE_WEBHOOK_SECRET is not set');
    return await stripe().webhooks.constructEventAsync(body, signature, secret, undefined, cryptoProvider) as unknown as StripeEvent;
  },
}));
