// Opens a Stripe Checkout page for the signed-in person's couple.
// Secrets (Supabase dashboard > Edge Functions > Secrets): STRIPE_SECRET_KEY.
import Stripe from 'npm:stripe@22';
import { db } from '../_shared/admin.ts';
import { handleCheckout, type StartedPayment } from '../_shared/payments.ts';

const key = Deno.env.get('STRIPE_SECRET_KEY') ?? '';
const stripe = key ? new Stripe(key) : null;

Deno.serve((req) => handleCheckout(req, {
  userFromToken: async (token) => (await db.auth.getUser(token)).data.user?.id ?? null,
  startPayment: async (userId) => {
    if (!stripe) throw new Error('STRIPE_SECRET_KEY is not set');
    // The database refuses unless the key's mode matches billing_config.livemode.
    const { data, error } = await db.rpc('start_payment', { p_user: userId, p_livemode: /^[sr]k_live_/.test(key) });
    if (error) throw new Error(error.message);
    return data as StartedPayment;
  },
  createSession: async (params, idempotencyKey) =>
    (await stripe!.checkout.sessions.create(params, { idempotencyKey })).url,
}));
