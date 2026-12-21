# Bothways phone app (Expo)

The guided two-phone conversation, built with Expo (React Native) so one codebase runs on iPhone and Android.

## Run it

```sh
cd app
npm install
npx expo start
```

Scan the QR code with **Expo Go** on a phone. With no `.env` file the app runs in **demo mode**: one phone plays both partners, with a switch at the top to change who is holding it, plus *Sample text* and *Reset*.

## Two real phones (Supabase)

1. Create a Supabase project in the **Sydney (ap-southeast-2)** region, so data stays in Australia.
2. Turn on **Authentication > Sign In / Providers > Anonymous sign-ins** (prototype only; swap for email or phone sign-in before launch).
3. Run `supabase/migrations/0001_init.sql` in the SQL editor (or `supabase db push` with the Supabase CLI).
4. Copy `.env.example` to `.env` and fill in the project URL and anon key.
5. Restart `npx expo start`. Each partner opens the app on their own phone. One starts a couple and taps **Share invite** to text a link (`bothways://join?code=ABC234`), or reads out the 6-letter code. The other opens the link or enters the code. Screens update live on both phones.

## How privacy works

| Data | Where | Who can read it |
|---|---|---|
| Topic, turns, paraphrases, agreements, "what I tend to do", appreciation | `couples.state` | Both partners |
| Safety check-in answers and result | `checkins` | Only the person who answered |
| Prep notes (facts, feelings, needs) and debrief ratings | `private_notes` | Only the owner |

- The safety flag is decided **on the server** (`submit_checkin`). The other partner's phone only learns that joint conversations are locked, never who or why.
- Clients can't write the server-owned parts of the shared state (`code`, `joined`, `names`, `checkinDone`, `jointLocked`). `update_state()` copies them back from the database, and refuses all joint updates until both check-ins are done and nothing is flagged.
- Shared updates use a version number, so two phones tapping at once can't overwrite each other.
- `leave_couple()` deletes the person's check-in and notes, and locks the couple for the partner who remains.

## Tests

```sh
npm test            # conversation logic (turn order, timeouts, locks, no private fields in shared state)
npm run typecheck
PGHOST=... PGUSER=postgres ./supabase/tests/run.sh   # database privacy rules on a local Postgres
```

`supabase/tests/run.sh` runs the migration against plain Postgres with a small stand-in for Supabase's auth schema, then checks more than 20 privacy rules (for example: partner B can't read A's notes, nobody can write a check-in directly, a stale update is rejected).

## Code map

- `src/flow/content.ts`: every screening item, phone number and research note, for clinical and legal review.
- `src/flow/logic.ts`: the conversation rules as pure functions, shared by both backends.
- `src/backend/`: `demo.ts` (one phone, in memory) and `supabase.ts` (two phones, live sync).
- `src/screens/Flow.tsx`: all screens.
- `supabase/migrations/0001_init.sql`: tables, row-level security and server functions.

## Before real users

- Replace the safety questions with a clinically reviewed screen, and add safety planning and a route to a real person.
- Decide with a clinician what the locked partner sees; even a neutral message can signal a disclosure.
- Replace anonymous sign-in, add a quick-exit that needs a passcode to reopen, and get a Privacy Act review of data retention.
- Clocks: the timeout countdown uses each phone's own clock, so phones can disagree by a few seconds.
