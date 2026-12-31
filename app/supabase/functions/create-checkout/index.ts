// Opens a Stripe Checkout page for the signed-in person's couple.
import { livemode, rpc, stripe, userDeps } from '../_shared/live.ts';
import { handleCheckout, type StartedPass } from '../_shared/payments.ts';

Deno.serve((req) => handleCheckout(req, {
  ...userDeps,
  startPass: async (userId) => {
    stripe(); // refuse before touching the database if there is no key
    // The database refuses unless the key's mode matches billing_config.livemode.
    return await rpc<StartedPass>('start_pass', { p_user: userId, p_livemode: livemode });
  },
  closeSession: async (id) => {
    const { status } = await stripe().checkout.sessions.retrieve(id);
    if (status === 'open') await stripe().checkout.sessions.expire(id);
    return status !== 'complete';
  },
  createSession: (params, idempotencyKey) => stripe().checkout.sessions.create(params, { idempotencyKey }),
  noteSession: (passId, sessionId) => rpc('note_pass_session', { p_id: passId, p_session: sessionId }),
}));
