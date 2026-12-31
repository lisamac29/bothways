# Bothways phone app (Expo)

The guided two-phone conversation, built with Expo (React Native) so one codebase runs on iPhone and Android.

## The conversation, and the research behind each step

| Step | What happens | Inspired by |
|---|---|---|
| Link phones | One partner starts, then shares an invite link or a 6-letter code. | n/a |
| Who it's for | No screening questions. The first screen says Bothways is for everyday disagreements and points anyone afraid of their partner to 1800RESPECT and 000. Support lines and a quick exit are on every screen. | Owner's decision (Dec 2026): a safe place to work through a conversation, not a screening tool |
| What's the problem? | Each partner writes the problem as they see it. Insults, "you always/never", blame and long lists get a short explanation and a three-part builder (one recent time, how it felt, what you hoped for), so the person rewords it themselves. Then both views are shown side by side, and they pick one and give it a neutral name. | John and Julie Gottman: complaint versus criticism |
| Private prep | What happened, how I felt, what matters to me, one specific request. These become a gentle opener. There's an optional private "worry underneath". | The Gottmans (gentle start-up), Marshall Rosenberg (observation, feeling, need, request), Sue Johnson (the softer worry) |
| Appreciation | Each reads out one thing they value in the other. | Christensen and Jacobson (acceptance), the Gottmans (fondness and admiration) |
| Speaker and listener | One holds the floor, and the other says back what they heard. Either can tap a repair phrase ("Can we slow down a little?"), which shows on both phones. | Markman, Stanley and colleagues (speaker-listener); the Gottmans (repair attempts) |
| Consider | After each turn, the listener pauses to consider the speaker's side before replying. | Christensen and Jacobson (empathic joining) |
| One topic | The chosen topic stays on screen. Side issues can be parked, and they're listed in the summary for another day. | The Gottmans and Markman and Stanley (avoid "kitchen-sinking") |
| Name the pattern | Both "what I tend to do" answers shown as one loop. | Christensen and Jacobson (stepping back together) |
| Pause | A 20 to 60 minute break with a countdown. | The Gottmans (flooding) |
| Debrief | Private ratings, then a check-in to put in the calendar, and a pointer to a counsellor after a hard talk. There are no reminders or coaches yet, so the app doesn't offer them. | Research on coached online couples programs |

Wording is Bothways' own. The app names researchers only in a neutral credit line ("Inspired by published research from…") with a no-affiliation statement. It uses no program names or trademarks, and makes no claim of endorsement or of the original studies' results.

## Consent, privacy and quick exit

- **Consent:** nobody gets an account until they tick two boxes on the first screen: 18 or older, and agreement
  to the privacy policy. The agreement is saved in `consents`
  with the wording version (`CONSENT_VERSION` in `src/flow/content.ts`), and it is deleted with the account.
  Bump the version whenever the wording changes, and everyone is asked again.
- **Privacy policy:** `PRIVACY` in `src/flow/content.ts`. **The wording is a draft for legal review**, and the
  square-bracketed items (operator name, ABN, contact) must be filled in before real users.
- **Quick exit:** a red Exit button sits on every screen. On the web, it replaces the tab with a weather search,
  so Back doesn't return to Bothways. In the app, it shows a plain weather screen that stays up when the app is
  reopened. Press and hold the temperature for 3 seconds to come back.

## Web version (for testers)

The same app runs in a browser, on the live database. GitHub Actions builds it on every push
(`.github/workflows/web.yml`) and publishes it to GitHub Pages at
https://lisamac29.github.io/bothways/. Invite links point there, so a partner can open one on
any phone or computer.

- One-time setup: repository Settings > Pages > Source: **GitHub Actions**.
- The address is unlisted and asks search engines not to index it, but it has no password:
  anyone who has the link can open it. (Previously: share only with testers until the safety check had
  had clinical review.
- To change the address, set the custom domain in the repository's Settings > Pages, then run the
  "Web version" workflow again. It builds the app for whatever address Pages reports. Phone builds
  still use the default in `src/backend/config.ts`.

## Run it

```sh
cd app
npm install
npx expo start
```

Scan the QR code with **Expo Go** on a phone. With no `.env` file the app runs in **demo mode**: one phone plays both partners, with a switch at the top to change who is holding it, plus *Sample text* and *Reset*.

## Put it on real phones

**Quickest (today, free):** install **Expo Go** from the App Store or Google Play, run `npx expo start --tunnel` on your computer, and scan the QR code. Each tester needs Expo Go and the QR link.

**Installable builds (EAS):** needs a free Expo account (`npx eas-cli@latest login`).

| Build | Command | Needs |
|---|---|---|
| Android install file (.apk) | `npx eas-cli@latest build --profile preview --platform android` | Expo account only. Testers open the link and install. |
| iPhone testers (TestFlight) | `npx eas-cli@latest build --profile production --platform ios` then `npx eas-cli@latest submit --platform ios` | An Apple Developer account (US$99 a year). EAS creates the certificates. |

The bundle ID is `io.bothways.app` in `app.json`. Change it before the first iOS build if you want it to match a domain you own.

## Live database (Supabase)

The app connects to the live **bothways** Supabase project in Sydney (`src/backend/config.ts`) by default. Run `npm run start:demo` for the one-phone demo with no database.

The database is loaded from `supabase/migrations/0001_init.sql`. **Anonymous sign-ins must be on** (Authentication > Sign In / Providers > Allow anonymous sign-ins) or the app can't create couples. Swap anonymous sign-in for email or phone sign-in before launch.

### Texted-code sign-in (optional)

People start anonymously, so nobody has to hand over a phone number to try it. They can then **save their account** with a mobile number (`updateUser({ phone })`, then `verifyOtp` with type `phone_change`), which keeps their couple. On a new phone, **Sign in with your phone** uses `signInWithOtp` and `verifyOtp` with type `sms`, without creating new accounts. Local numbers like `0412 345 678` are read as Australian.

Setup: in Supabase, go to Authentication > Sign In / Providers > Phone. Turn it on and choose **Twilio Verify**, with the Account SID, Auth Token and Verify Service SID from Twilio. Twilio credentials live only in the Supabase dashboard, never in this repo.

Shared state syncs through Supabase Realtime, with a fallback that re-reads every 3 seconds if the live connection drops.

Each partner opens the app on their own phone. One starts a couple and taps **Share invite** to text a link (`bothways://join?code=ABC234`), or reads out the 6-letter code. The other opens the link or enters the code. Screens update live on both phones.

## How privacy works

| Data | Where | Who can read it |
|---|---|---|
| Topic, turns, paraphrases, agreements, "what I tend to do", appreciation | `couples.state` | Both partners |
| Safety check-in answers and result | `checkins` | Only the person who answered |
| Prep notes (facts, feelings, needs) and debrief ratings | `private_notes` | Only the owner |

- The safety check-in was removed from the app in Dec 2026. Its table and functions (`checkins`, `submit_checkin`, `retake_checkin`) remain in the database unused, and a flagged check-in still can't be retaken.
- Clients can't write the server-owned parts of the shared state (`code`, `joined`, `names`, `checkinDone`, `jointLocked`). `update_state()` copies them back from the database, and refuses all joint updates until both partners have joined, and after one has left.
- Shared updates use a version number, so two phones tapping at once can't overwrite each other.
- `leave_couple()` deletes the person's check-in and notes, and locks the couple for the partner who remains.
- `delete_my_account()` runs `leave_couple()` and then deletes the sign-in record itself, so nothing about the person is kept. It backs "Delete my account" under Support and settings, which the App Store requires for any app that creates accounts, guest accounts included.

## Payments (off until switched on)

The first conversation is free. After that a couple needs a **pass**: A$12.99 a month, paid by either partner and covering both, until the payer cancels. Support lines, quick exit and account deletion are never behind it.

- **Web:** Stripe Checkout and Stripe Billing, through edge functions in `supabase/functions/`. No Stripe key is ever in this repo or the app.
  - `create-checkout` opens the payment page. It closes any page the couple already has open, so they can't both pay.
  - `stripe-webhook` copies the subscription's current state from Stripe after every event.
  - `cancel-pass` lets the payer cancel in the app. The pass runs to the end of the month already paid for.
  - `stop-passes` cancels the subscription of a couple that has ended. The app calls it when someone deletes their account, and the webhook repeats the check before every renewal in case that call failed.
- **iPhone and Android:** subscribing is not built. The stores need their own in-app purchase, so the phone apps don't offer the web payment page or mention it.
- **Price:** `billing_config` in the database. The app shows it and Checkout charges it, so they can't differ. A change applies to new passes only.
- **Rule:** `update_state()` counts conversations as they start and refuses the next one without a pass. A conversation under way is never interrupted. A late renewal gets 3 extra days.
- **Privacy:** the app's roles can't read `passes` at all. `my_pass()` tells a person whether they pay, never that their partner does. Stripe gets a random pass id, never names or anything a couple wrote.
- **Deletion:** the row stays for tax records with its links to the person and couple removed.

Turn it on in **test mode**:

1. Apply `supabase/migrations/0002_payments.sql`, then `npx supabase functions deploy`.
2. In a Stripe sandbox, add a webhook endpoint at `https://<project>.supabase.co/functions/v1/stripe-webhook` for `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.upcoming`, `invoice.created` and `invoice.paid`.
3. In Supabase, under Edge Functions > Secrets, add `STRIPE_SECRET_KEY` (starts `sk_test_`) and `STRIPE_WEBHOOK_SECRET` (starts `whsec_`).
4. In Stripe's [subscription and email settings](https://dashboard.stripe.com/settings/billing/automatic), turn on renewal reminders, failed payment emails and the **Manage subscription link** to Stripe's customer portal, with cancelling allowed there. Someone who loses their phone and never saved their number can only cancel through that link. Set subscriptions to cancel when all payment retries fail.
5. Run `update billing_config set enabled = true, web_url = 'https://<where the web app lives>';`
6. Pay with card `4242 4242 4242 4242`, any future expiry and any CVC.

To refund someone and end their pass at once, cancel the subscription immediately in Stripe with a refund. A refund alone doesn't end the pass.

The refund policy is in `docs/refund-policy.draft.md`, in **draft for legal review**. The app doesn't show it yet. Nothing refunds automatically, so someone has to answer each request in Stripe.

The privacy policy (`PRIVACY` in `src/flow/content.ts`) covers payments in **draft wording for legal review**. It says payment records are kept for 7 years. Nothing deletes them automatically yet, so that needs building before the first ones reach that age.

Live keys are refused until `billing_config.livemode` is also set to true. Test passes stop counting at that point.

## Tests

```sh
node e2e/live-two-partner.js   # after `npx expo export --platform web`: two partners on the LIVE database, 45 checks
npm run scenarios   # the ten made-up couples in e2e/scenarios.json, played on the LIVE database
npm test            # conversation logic (turn order, timeouts, locks, no private fields in shared state), and the payment functions with Stripe and the database faked
npm run typecheck
npm run typecheck:functions   # the edge functions, needs Deno
PGHOST=... PGUSER=postgres ./supabase/tests/run.sh   # database privacy rules on a local Postgres
```

`supabase/tests/run.sh` runs the migration against plain Postgres with a small stand-in for Supabase's auth schema, then checks more than 20 privacy rules (for example: partner B can't read A's notes, nobody can write a check-in directly, a stale update is rejected).

## Code map

- `src/flow/content.ts`: every screening item, phone number and research note, for clinical and legal review.
- `src/flow/logic.ts`: the conversation rules as pure functions, shared by both backends.
- `src/flow/wording.ts`: spots language that lands as an attack, and builds the reworded problem and the opener.
- `src/flow/support.ts`: a private support note for someone whose own words suggest fear. Only their phone shows it, and nothing about it is saved. Needs clinical review.
- `src/backend/`: `demo.ts` (one phone, in memory) and `supabase.ts` (two phones, live sync).
- `src/screens/Flow.tsx`: all screens.
- `src/screens/Pass.tsx`: the price, subscribing and cancelling.
- `supabase/migrations/`: `0001_init.sql` has the tables, row-level security and server functions. `0002_payments.sql` adds passes.
- `supabase/functions/`: Stripe Checkout, cancelling and the webhook.

## Before real users

- Decide whether to bring back any screening. It was removed by the owner's decision; a clinician's view is still worth having.
- Decide with a clinician what the locked partner sees; even a neutral message can signal a disclosure.
- Replace anonymous sign-in, add a quick-exit that needs a passcode to reopen, and get a Privacy Act review of data retention.
- Clocks: the timeout countdown uses each phone's own clock, so phones can disagree by a few seconds.
