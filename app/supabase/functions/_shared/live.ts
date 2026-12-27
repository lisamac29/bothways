/* The real Stripe and database connections behind payments.ts.
 * Secrets (Supabase dashboard > Edge Functions > Secrets): STRIPE_SECRET_KEY. */
import Stripe from 'npm:stripe@22';
import { createClient } from 'npm:@supabase/supabase-js@2';
import type { PassState, Subscription, SubscriptionDeps, UserDeps } from './payments.ts';

// Supabase injects both. The older service_role key is being retired in 2027.
const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}') as Record<string, string>;
const dbKey = secretKeys.default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const db = createClient(Deno.env.get('SUPABASE_URL')!, dbKey, { auth: { persistSession: false } });

const key = Deno.env.get('STRIPE_SECRET_KEY') ?? '';
export const livemode = /^[sr]k_live_/.test(key);

export function stripe(): Stripe {
  if (!key) throw new Error('STRIPE_SECRET_KEY is not set');
  return new Stripe(key);
}

export async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const userDeps: UserDeps = {
  userFromToken: async (token) => (await db.auth.getUser(token)).data.user?.id ?? null,
};

export const subscriptionDeps: SubscriptionDeps = {
  getSubscription: async (id) => await stripe().subscriptions.retrieve(id) as Subscription,
  cancelNow: async (id) => await stripe().subscriptions.cancel(id) as Subscription,
  syncPass: (s: PassState) => rpc('sync_pass', {
    p_id: s.id, p_subscription: s.subscription, p_livemode: s.livemode, p_ended: s.ended, p_paid_until: s.paidUntil, p_renews: s.renews,
  }),
  passesToStop: () => rpc('passes_to_stop', { p_livemode: livemode }),
};
