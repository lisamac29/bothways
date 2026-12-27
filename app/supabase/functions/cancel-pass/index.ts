// The payer cancels their couple's pass from inside the app.
import { rpc, stripe, subscriptionDeps, userDeps } from '../_shared/live.ts';
import { handleCancel, type Subscription } from '../_shared/payments.ts';

Deno.serve((req) => handleCancel(req, {
  ...userDeps,
  ...subscriptionDeps,
  passPaidBy: (userId) => rpc('pass_paid_by', { p_user: userId }),
  cancelAtPeriodEnd: async (id) => await stripe().subscriptions.update(id, { cancel_at_period_end: true }) as Subscription,
}));
