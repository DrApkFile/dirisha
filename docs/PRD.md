# Dirisha: Product Requirements Document

Version 1.0, written Dec 30, 2026 (Lagos). Frozen at the end of the Day 0 gate. Changes after freeze go in `docs/PRD-DELTA.md` with a grade (CONFIRMED, GAP, CORRECTION, RISK) and the evidence that produced them.

Event: IRIS 5 Sign Language AI Hackathon (Sign-Speak). Entry deadline Dec 31, 11:59 PM ET (Jan 1, 05:59 Lagos). Judging Jan 1 to 5. Winners at CES 2027.

Honest history: Dirisha's first version was built on Dec 28 without this document, from the angle file, the field notes and the API notes. This PRD is written now, against what exists, and every gap it finds is a phase below. Nothing in this document claims a result that has not been run; numbers that do not exist yet show as `—`.

---

## 0. Operating rules for the coding agent (read every session)

1. **Docs win over this PRD.** Before using any Sign-Speak endpoint, check the live contract (`GET /v1/openapi.json`, `GET /v1/asyncapi.json`) or docs.sign-speak.com. If they disagree with this PRD, the docs win, and the difference goes in `docs/DRIFT_LOG.md` (expected, actual, reason, impact).
2. **No mocked data anywhere a judge can see.** The sample mode plays real recorded API outputs and real clips. If a number is not measured, it shows `—`.
3. **Never tune on the test set.** The 24 orders in `eval/orders.json` are frozen. Rules, hints and thresholds are chosen on `eval/dev-orders.json` only. A change made after seeing test results starts a new, labelled run; old runs stay in `eval/runs/`.
4. **Secrets stay on the server.** The Sign-Speak secret key lives only in Vercel and GitHub Actions secrets. The browser gets a short-lived client secret for one real-time call. No key, client secret or token is ever printed in a log.
5. **Commits** are authored as DrApkFile only, with no co-author lines. Each commit names the phase it finishes.
6. **Logs:** `docs/BUG_LOG.md` for bugs found and fixed, `docs/DRIFT_LOG.md` for API surprises, `docs/DECISIONS.md` for engineering calls made without asking.
7. **Design bans:** no purple gradients, no glass cards, no bento grids, no generic AI fonts. Large type, high contrast, works on a phone held at arm's length and on a screen at a drive-thru window.
8. **Deaf-first wording:** the product never claims to replace interpreters. It is for counters where no signing staff member is present, which is nearly all of them.

---

## 1. Mission and pitch

**One sentence.** A Deaf driver signs her order to the drive-thru camera; the kitchen gets a ticket, and the cashier's answer signs back to her on screen.

**Why.** Drive-thrus are built around a speaker. A Deaf customer has three options today: drive away, park and go inside, or hand a written note through a window that may refuse it. In 2016 Gina Cirrincione, a Deaf customer, sued Taco Bell after a drive-thru refused to take her written order (FindLaw case summary). Starbucks' answer in 2015 was one store in St. Augustine, Florida, with a video screen and a barista who signs (Foodbeast). That works only where a signing employee is on shift. Most counters will never have one.

**Technical wedge.** Sign-Speak's v1 real-time API carries recognition (IRIS 5) and the signing avatar in one WebRTC session, with Sign Activity Detection so recognition starts when the driver starts signing toward the camera. No button, no typing. Dirisha adds the part a restaurant needs and a general translator does not have: a strict order layer that turns free English into a ticket only when every item matches exactly one menu entry, asks again when it doesn't, and signs the whole order back before the kitchen sees it.

**30-second pitch.** "Drive-thrus talk through a speaker, so Deaf drivers get turned away. Dirisha puts a camera at the window. You sign your order, IRIS 5 reads it, and the order screen only accepts what matches the menu. Anything unclear gets a question back in sign, and the full order is signed back for a yes before the kitchen sees it. The cashier types or taps a reply and it signs back to you. Starbucks solved this in one store with a signing barista. Dirisha solves it at every window with a camera."

---

## 2. Positioning

### 2.1 Rubric fit (weights from sign-speak.com/hackathon)

| Criterion | Weight | How Dirisha scores |
|---|---|---|
| Impact on the Deaf community | 30 | A real, documented exclusion (drive-thru speakers), a lawsuit as evidence, and a design that puts the Deaf driver in control: she sees her order, confirms it in sign, and can correct it. Built for places with no signing staff, never as an interpreter replacement. Human-signed test clips, not only avatar loopback. |
| Technical | 25 | Real-time WebRTC with slr + slg in one session; Sign Activity Detection autotrigger; a deterministic order layer with exactly-one-match rules; confidence-gated questions; feedback API wired to crew corrections; frozen evaluation with before/after on the same clips; latency p50/p95 per call; CI with live checks; run manifests. |
| Innovation | 20 | No existing drive-thru product reads the customer's own signing. Prior art (Starbucks screen, Oublié kiosk, RIT kiosks) needs signing staff or touchscreen typing. |
| Accessibility / UX | 15 | Hands-free start, big ticket text, sign-back confirmation, quick-reply buttons for staff, works on a phone, no account for judges. |
| Demo | 10 | A 30-second path with no camera: press "Play a sample order", watch IRIS 5 text, ticket, read-back and the avatar reply. |

### 2.2 Field

No public gallery for this event, and no earlier "IRIS" hackathon to take winners from. Across Devpost, lablab and Devfolio, sign-language entries repeat three ideas: a general translator app, captions on video calls, and learn-ASL-with-your-webcam. Dirisha is none of these. It is a vertical product for one place, which is what Sign-Speak's CEO says the company wants: its AI built into businesses that serve Deaf customers (AWS startup profile).

### 2.3 What the sponsor wants to show at CES

A product a restaurant chain could buy, using the newest API features (v1 real-time, Sign Activity Detection, feedback loop), with honest accuracy figures. Dirisha's README and video are written for that audience: a press-friendly scene first, then the engineering.

---

## 3. Users and jobs

| User | Moment | Job |
|---|---|---|
| Deaf or hard-of-hearing driver (primary) | At the order point, window down, phone or screen in front | Order without speaking or writing, know the order is right before paying, understand the cashier's questions |
| Drive-thru cashier (crew) | Headset on, screen in front | See a clean ticket, answer quickly with taps, fix a wrong item, never need to sign |
| Restaurant manager | Weekly | Know how often orders needed a question, which items get misread, and send corrections to improve recognition |
| Judge (event) | 30 seconds, no camera, maybe no ASL | See the whole loop working on real API output |

Out of scope as users: police, medical, legal, banking. A misread there is harm; Dirisha does not go there.

---

## 4. Product principles and invariants

1. **The kitchen never sees an order the driver has not confirmed.** Send to kitchen is disabled until the read-back has been signed and the driver has confirmed.
2. **Exactly one match or a question.** A clause becomes a ticket line only if it names exactly one menu item. Zero matches gives an "unknown item" question with up to three suggestions; two or more gives an "which one" question.
3. **Sized items need a size.** No default size. A sized item without one gives a size question.
4. **Quantities are explicit or one.** "A" and "an" mean one. Numbers one to ten are accepted as words or digits. A quantity above ten triggers a confirmation question.
5. **Low confidence asks.** If IRIS 5's request confidence is below the threshold chosen on the dev set, the order is read back with a "please check" note even if it parses cleanly.
6. **The model proposes, code decides.** IRIS 5 text is input. The ticket is the output of deterministic code with tests. No language model writes the ticket.
7. **Failure is visible.** Every failure state has a named screen: camera blocked, call waiting, recognition failed, no match, network down. Nothing fails silently.
8. **The driver can always fall back.** A "Type instead" button is always on screen.
9. **Corrections improve the model.** When crew corrects an item, the correction goes to `POST /v1/feedback` with the segment id and rating `bad`.

---

## 5. Full lifecycle

### 5.1 States of one car (lane screen)

`idle` → `connecting` (client secret minted, WebRTC offer sent) → `waiting` (Sign-Speak waiting room, `session.waiting`) → `ready` (`session.admitted`) → `signing` (Sign Activity Detection says signing; interim text shows) → `heard` (`slr.transcript.done`) → `parsed` (ticket lines + questions) → either `asking` (a question is signed back by the avatar and shown in text; return to `ready`) or `reading_back` (the full order is signed back) → `confirmed` (driver signs yes or taps Confirm) → `sent` (ticket to kitchen) → `idle`.

Error states: `camera_denied`, `call_failed` (HTTP error minting or opening), `session_ended` (fatal error event with code), `recognition_failed` (job failed), `offline`.

### 5.2 States of one ticket (crew screen)

`draft` (lines appear as heard) → `needs_answer` (open questions) → `ready_to_confirm` → `confirmed` → `sent`. Crew can edit any line in `draft` and `needs_answer`; each edit that changes an item recognized from a segment queues one feedback call.

### 5.3 A to Z flow

1. Driver pulls up. The lane screen shows "Sign your order to the camera" in large text and an avatar greeting.
2. Server mints a client secret (`POST /v1/realtime/client_secrets`) with modalities slr and slg, `iris.5.glance` final, `iris.5.glimpse` interim at 3 Hz, Sign Activity Detection enabled with autotrigger, avatar `v2-subject-2` on a solid background.
3. Browser opens the call (`POST /v1/realtime/calls`) with audio transceiver first and the camera second, waits for `session.admitted`.
4. Driver signs. Interim text shows under the camera. On `slr.transcript.done`, the order layer parses the final text.
5. If there are questions, the avatar signs the first question (`slg.render`), and the lane screen shows it in text with the suggested items as buttons.
6. When all lines are clean, the avatar signs the read-back ("Two cheeseburgers and one large fries. Total $17.47. Is that right?").
7. The driver signs yes or taps Confirm. The ticket goes to the crew screen as confirmed.
8. Crew can reply with quick replies ("Pull to the window", "We are out of milkshakes") or free text; each reply is signed by the avatar on the lane screen.
9. Call ends when the car leaves (hang up) or after 3 minutes idle.

### 5.4 Failure modes and guards

| Failure | Guard |
|---|---|
| Minting fails (402, 403, 429) | Lane shows "Signing is unavailable right now. Type instead." Crew sees the error code. |
| Waiting room | Lane shows "One moment" with queue position. |
| Fatal error event | Lane shows the named state; the order so far is kept. |
| Job failed (REST path) | "I couldn't read that. Please sign again." |
| Unknown item | Question with up to three nearest menu items. |
| Ambiguous item | Question listing the matches. |
| Missing size | Size question with three buttons. |
| Number misread | Read-back catches it; driver taps the line to change quantity. |
| Network drop | Offline banner; ticket kept locally until reconnect. |

---

## 6. Architecture and folder tree

Static React app on Vercel with serverless functions. No database: tickets live in the page and in the crew screen through a shared channel on the same device for the demo (two panes on one screen), because the hackathon demo has no restaurant backend. A real deployment would put tickets on the restaurant's POS; out of scope.

```
dirisha/
  api/                      serverless functions (secret key only here)
    _lib/signspeak.ts       fetch wrapper, error mapping, lane session config
    _lib/http.ts            handler helper, closed error codes
    client-secret.ts        POST: mint one real-time client secret
    translate.ts            POST: start a REST translation (sample + upload path)
    translation.ts          GET: poll a translation
    generate.ts             POST: start an avatar generation (crew replies in sample mode)
    generation.ts           GET: poll a generation
    feedback.ts             POST: send a crew correction to /v1/feedback
  src/
    order/menu.ts           the menu
    order/parse.ts          deterministic order layer
    order/normalize.ts      domain lexicon and near-miss matching (phase F2)
    order/select.ts         choose between candidate transcripts (phase F2)
    realtime/laneCall.ts    WebRTC client
    realtime/events.ts      event validator
    App.tsx, screens        lane and crew screens
  eval/
    orders.json             frozen test set (24)
    dev-orders.json         tuning set (40)
    human/                  human-signed clips set (phase F3)
    clips/<set>/*.mp4       frozen avatar clips
    runs/*.jsonl            raw API answers, never edited
  scripts/                  probes, eval runner, scorer, latency, manifest
  docs/                     PRD, PRD-DELTA, DECISIONS, BUG_LOG, DRIFT_LOG, REVIEW
  .github/workflows/        ci.yml (unit + contract), probe.yml (live checks)
```

---

## 7. Service spec (our own functions)

All functions return JSON `{ ok: true, ... }` or `{ ok: false, error: { code, message } }`. Closed error codes: `bad_request`, `server_not_configured`, `upstream_error`, `upstream_unavailable`, `rate_limited`, `not_found`.

| Function | Input | Output | Notes |
|---|---|---|---|
| `POST /api/client-secret` | none | `{ value, expires_at, ice_servers }` | Mints with the lane session config and the `sign-activity-detection` beta header. 60 s expiry. |
| `POST /api/translate` | `{ sample_id }` or `{ data, mime_type }` (≤ 20 MB) | `{ id }` | Model `iris.5.glance` unless the selection mode is on (F2). Idempotency key per request. |
| `GET /api/translation?id=` | id | `{ status, text, confidence, segments }` | Polls Sign-Speak. |
| `POST /api/generate` | `{ text }` (1 to 500 chars) | `{ id }` | Avatar reply as MP4 for sample mode. |
| `GET /api/generation?id=` | id | `{ status, url }` | Short-lived URL. |
| `POST /api/feedback` | `{ segment_id, correction }` | `{ ok }` | Rating `bad`, comment "Corrected by drive-thru crew in Dirisha". |

Order layer API (pure, no network):

- `parseOrder(text): ParsedOrder` returns `{ lines, questions, total, complete }`.
- `readBack(order): string` and `askFor(question): string` return the English that the avatar signs.
- `normalize(text): string` lowercases, strips punctuation, maps number words.
- F2 adds `canonicalize(text): string` (domain lexicon) and `selectTranscript(candidates): Candidate` (choose between models).

---

## 8. Sponsor integration

Verified against the live contract on Dec 28 and Dec 30, 2026:

- Base `https://api.sign-speak.com/v1`, `Authorization: Bearer s8k_sk_…`. Legacy endpoints reject v1 keys (we hit `invalid API key` on Dec 28).
- `POST /sign/translations` takes `model`, `input` (file_id | url | data + mime_type), optional `hint` ("context such as names or topic"), `response_format`. Response has `text`, `segments` (id, start, end, text) and one request-level `confidence` (geometric mean of segment scores, not calibrated; no per-segment scores by policy).
- `POST /sign/generations` takes `model` (slg.3.md), `input.text`, `avatar`, `background`, `background_color`. Output is a file reference with a short-lived URL. A generation's `file_id` cannot be used as translation input (we got `file_not_found`); use the URL or the bytes.
- Real time: client secret from `POST /realtime/client_secrets`; WebRTC offer to `POST /realtime/calls` with audio section before video; data channel `sign-speak-events`. Real-time `slr` has no hint field (only `asr.hint`). Sign Activity Detection needs `Sign-Speak-Beta: sign-activity-detection` and a final model of `iris.5.glance` or higher.
- `POST /feedback` takes `segment_id`, `rating` (`good` | `bad`), optional `correction`, `comment`.
- Models (Sign-Speak's own benchmark, short utterances BLEURT): glimpse 75.1, glance 79.9, view 80.7, gaze 80.3; real-time stop-to-final 0.86 s, 1.91 s, 2.09 s, 3.37 s.
- Limits: 2 live real-time sessions per account by default, 600 requests a minute, 30 URL jobs a minute.

Version pins: no SDK (the 0.7.3 React SDK speaks the legacy API). We call v1 directly with `fetch`.

---

## 9. Frontend

- **Layout:** two panes. Left, the lane screen (what the driver sees): camera, interim text, avatar, ticket, question buttons, Confirm. Right, the crew screen: ticket with edit controls, quick replies, free-text reply, feedback status. On a phone the panes stack with a switch at the top.
- **Type:** system UI font, ticket lines at 28 px, questions at 32 px, minimum contrast 7:1.
- **Colour:** off-white background, near-black text, one accent (deep green) for confirm, one warning (amber) for questions. No gradients.
- **Components:** CameraView, AvatarView, InterimCaption, TicketList, QuestionCard, ReadBackCard, QuickReplies, ReplyBox, SampleBar (Play sample 1 to 3), StatusBanner.
- **Pages:** one page with `?mode=live` and `?mode=sample` (default sample, so judges see it work without a camera).

---

## 10. Security and privacy model

- Secret key only in Vercel env and Actions secrets. Functions never return it; logs never print it.
- Browser gets a client secret valid for one call and 60 seconds.
- No video is stored by Dirisha. Uploaded clips in the REST path go straight to Sign-Speak as inline data. Sign-Speak keeps results 30 days by its own policy; the README says so.
- Function inputs are validated with explicit length limits (reply text ≤ 500 chars, upload ≤ 20 MB, ids match `^[a-z]+_[A-Za-z0-9]+$`).
- Threat model: a visitor can spend our API credit by playing samples; mitigated by caching sample results (sample mode plays recorded outputs and only calls the API on "Run it live"). Not defended: a determined abuser with many clients minting client secrets; Vercel rate limiting is the backstop.

---

## 11. Testing strategy and verification

- **Unit:** order layer (parser, normalizer, selector), event validator, function handlers with a fake fetch. Property tests: any order built from the menu and rendered with the phrase templates parses back to the same ticket.
- **Contract:** the CI contract job fetches the live OpenAPI and checks every field we send and read still exists.
- **Live evaluation (probe workflow):** frozen clips for the test and dev sets; `eval.mjs` runs IRIS 5 on them and stores raw answers; `score.ts` reports exact ticket, caught by a question, and silent wrong.
- **Latency:** `latency.mjs` measures p50/p95 for client-secret mint, translation create-to-complete, and generation create-to-complete, and writes `eval/runs/latency-*.json`.
- **Run manifest:** every eval run writes git commit, model snapshot ids, clip set SHA-256s and result file SHA-256.
- **Commands:** `npm test`, `npm run typecheck`, `npm run build`; live: `probe.yml` with `task=eval`.

---

## 12. Demo script (2:20)

1. 0:00 to 0:15. A drive-thru speaker and a Deaf driver who can't hear it. Line: Starbucks fixed it in one store with a signing barista.
2. 0:15 to 0:45. Dirisha's lane screen: a signed order, IRIS 5 text appears, the ticket fills in.
3. 0:45 to 1:05. A question: the driver signed a size-less coffee, the avatar asks "What size coffee?", she taps Medium.
4. 1:05 to 1:25. Read-back signed by the avatar, she confirms, the crew screen turns green.
5. 1:25 to 1:45. Crew taps "Pull to the window"; the avatar signs it.
6. 1:45 to 2:05. The numbers: avatar test, human-signed clips, latency, and the honest limit.
7. 2:05 to 2:20. End card with logos, repo and live link.

---

## 13. Build phases

**Day 0 gate (Dec 30, first hour).** Prove from a clean environment: key works on v1 (done Dec 28), live site serves and its functions answer (Vercel deploy, Dec 30), clip generation and translation run in CI, latency of one call measured. Any failure here stops the build until fixed.

**F1 Frozen evaluation.** Generate and commit avatar clips for test (24) and dev (40). Re-run the baseline on the frozen clips with `iris.5.glance` (the shipped model). Check: `eval/runs/test-baseline.jsonl` exists and scores.

**F2 Accuracy.** On the dev set only:
- model comparison (glance, view, gaze), hint variants (none, short, menu);
- a domain lexicon for drive-thru English (hamburger → burger, soda → cola, chips → fries, cone → ice cream, plural and possessive forms, "all large", "one small and one large", filler phrases);
- near-miss matching to menu terms by edit distance with a strict threshold;
- candidate selection: run two models and keep the transcript that explains the most of the menu with the fewest unknowns, tie broken by confidence;
- a confidence threshold for "please check".
Then one run on the frozen test clips, reported next to the baseline. Check: before/after table with exact, caught and silent counts.

**F3 Human signing.** Build a human-signed set from a public ASL dataset whose licence allows use in a non-commercial demo and video, with attribution. Report the human number separately from the avatar number. Check: `eval/human/README.md` with licence, source, clip list and score.

**F4 Engineering proof.** Latency p50/p95 per call, run manifests, a 30-second no-camera judge path on the live site, CI green, fresh break-it review written to `docs/REVIEW.md` with fixes. Check: README results table filled from files, every number traceable.

**F5 Demo and submission.** Video at about 2:20 in Kene's house style, teleprompter voiceover script, submission text. Check: video under 3 minutes, live link works without login, submission text names the API features used.

Hero check at the end: open the live site on a phone, press Play sample, see text, ticket, read-back and the avatar reply within 30 seconds.

---

## 14. Deployment, acceptance and release gates

- Live at https://dirisha-orcin.vercel.app (Kene's Vercel, key in env). Free to judges until at least Jan 5.
- Acceptance: all unit tests green; contract job green; eval run on frozen test clips stored; latency file stored; README numbers match files.
- Submission deliverables (Kene submits): repo link or public mirror at his choice, live link, demo video ≤ 3 min, description of IRIS 5 and API usage, optional ease-of-use rating.
- Integrity: no backdating, no edits to raw runs, failed runs kept.

---

## 15. Known limits and out of scope

- Avatar loopback is a cleaner signer than a person; the human-signed number is the one to trust.
- IRIS 5 is tuned for conversational signing in good light with the upper body centred; a car window at night is harder.
- No POS integration, payments, multiple languages or BSL.
- Not for medical, legal or police settings.
- The demo crew screen runs in the same page; a real restaurant needs a server channel.

---

## 16. Stack reference

React 19, Vite 8, TypeScript 5, Vitest 5, Vercel functions (Node). Sign-Speak v1: docs.sign-speak.com, `/v1/openapi.json`, `/v1/asyncapi.json`. Sources for the pain: FindLaw on Cirrincione v. Taco Bell; Foodbeast on the Starbucks St. Augustine signing store; GlobeNewswire on the Oublié kiosk.
