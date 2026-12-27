// Cancels subscriptions for couples that have ended. The app calls it after someone deletes their account.
import { subscriptionDeps } from '../_shared/live.ts';
import { handleStop } from '../_shared/payments.ts';

Deno.serve((req) => handleStop(req, subscriptionDeps));
