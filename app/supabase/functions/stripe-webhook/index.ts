// Stripe calls this when a payment completes or is refunded.
// Secrets (Supabase dashboard > Edge Functions > Secrets): STRIPE_WEBHOOK_SECRET.
import Stripe from 'npm:stripe@22';
import { db } from '../_shared/admin.ts';
import { handleWebhook, type StripeEvent } from '../_shared/payments.ts';

const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? '';
const cryptoProvider = Stripe.createSubtleCryptoProvider();
// Checking a signature makes no API call, so this client needs no real key.
const stripe = new Stripe('unused');

Deno.serve((req) => handleWebhook(req, {
  verify: async (body, signature) => {
    if (!secret) throw new Error('STRIPE_WEBHOOK_SECRET is not set');
    return await stripe.webhooks.constructEventAsync(body, signature, secret, undefined, cryptoProvider) as unknown as StripeEvent;
  },
  completePayment: async (p) => {
    const { error } = await db.rpc('complete_payment', {
      p_id: p.id, p_session: p.session, p_payment: p.payment, p_livemode: p.livemode, p_amount: p.amount, p_currency: p.currency,
    });
    if (error) throw new Error(error.message);
  },
  refundPayment: async (payment) => {
    const { error } = await db.rpc('refund_payment', { p_payment: payment });
    if (error) throw new Error(error.message);
  },
}));
