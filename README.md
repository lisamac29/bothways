# Bothways

An app that guides two partners through a hard conversation, each on their own phone.

## Phone app

`app/` is the Expo (React Native) phone app: two linked phones, private safety check, guided speaker/listener talk, timeouts and debrief, with a Supabase backend (Sydney region) and a one-phone demo mode. See [app/README.md](app/README.md).

## Clickable prototype

`prototype/` is a no-build HTML/JS prototype that shows both phones side by side.
Both phones share one state object in the page, standing in for a real backend.
On a narrow screen, tabs switch between the two phones.

Run it:

```sh
cd prototype
python3 -m http.server 8000
# open http://localhost:8000
```

Opening `prototype/index.html` directly also works in most browsers.
**Fill sample answers** pre-fills text so you can click through quickly. **Reset demo** starts over.

### The flow

| Step | What happens | Based on |
|---|---|---|
| 1. Link phones | Partner A starts a couple and gets a 6-letter code. Partner B joins with it. | — |
| 2. Private check-in | Each partner answers a short safety screen privately. Any concern (or "prefer not to say") routes that partner to support lines and a quick-exit button. The other partner only sees "joint conversations aren't available", with no reason. | Standard practice of screening each partner separately before couple work |
| 3. Topic | One partner suggests an everyday topic and the other accepts. Big topics are steered to a counsellor. | Start small and practise the skill first |
| 4. Private prep | Each partner writes the facts, their feeling and a positive need. The app builds a gentle opener ("I feel … about … I need …"). They also note what they tend to do in this conflict and one thing they appreciate. | Gottman's softened start-up |
| 5a. Appreciation | Each sees what the other appreciates about them and reads it out. | Goodwill and acceptance (IBCT, Gottman) |
| 5b. Speaker and listener | One partner holds the floor. The listener types back what they heard (and optionally validates it). The speaker confirms or clarifies. Then they swap. | PREP Speaker-Listener Technique |
| 5c. Name the pattern | Both "I tend to" answers are shown as one loop they face together. | IBCT unified detachment |
| 5d. One small step | Each commits to one concrete thing for the week. | — |
| Pause (any time) | Either partner can pause both phones for 20, 30 or 60 minutes, with a countdown and return time. Both must tap back in. | Gottman on flooding: breaks of at least 20 minutes |
| 6. Private debrief | Each rates how okay and how heard they feel. Then a summary with the agreements, a check-in reminder, a daily goodwill nudge and a coach offer (stronger if ratings are low). | Coached online programs (e.g. OurRelationship) have far higher completion than self-guided ones |

Every screen has a **Why this step?** note. All research notes, screening items and phone numbers are in `prototype/content.js` for review.

### Not production-ready

- **The safety screen is not validated.** Items are modelled on common intimate partner violence screens (such as HITS) plus fear and coercive control. It must be replaced with a clinically reviewed screen, with safety planning and a route to a real person.
- **The locked screen still signals something.** Even with no reason given, a partner may infer a disclosure. A clinical adviser should decide what the other partner sees (options: a neutral delay, a "solo track" framed as normal, or the same screen for every couple until both finish).
- **No backend.** Privacy is enforced in the render code only. A real build needs each phone to receive only its own private data, plus encryption at rest.
- **Claims.** The app may say it is *based on* these methods. It must not claim the outcomes of the original trials until it has been tested itself.
- Resources are Australian (1800RESPECT, 000, Lifeline, Men's Referral Service).
