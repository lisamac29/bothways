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

## Tests

```sh
node e2e/live-two-partner.js   # after `npx expo export --platform web`: two partners on the LIVE database, 45 checks
npm run scenarios   # the ten made-up couples in e2e/scenarios.json, played on the LIVE database
npm test            # conversation logic (turn order, timeouts, locks, no private fields in shared state)
npm run typecheck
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
- `supabase/migrations/0001_init.sql`: tables, row-level security and server functions.

## Before real users

- Decide whether to bring back any screening. It was removed by the owner's decision; a clinician's view is still worth having.
- Decide with a clinician what the locked partner sees; even a neutral message can signal a disclosure.
- Replace anonymous sign-in, add a quick-exit that needs a passcode to reopen, and get a Privacy Act review of data retention.
- Clocks: the timeout countdown uses each phone's own clock, so phones can disagree by a few seconds.
