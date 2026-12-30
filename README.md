# Dirisha

**A Deaf driver signs her order to the drive-thru camera. The kitchen gets a ticket. The cashier's answer comes back signed.**

![CI](https://github.com/DrApkFile/dirisha/actions/workflows/ci.yml/badge.svg)

*Dirisha* is Swahili for "window". Built for the IRIS 5 Sign Language AI Hackathon on Sign-Speak's IRIS 5 API.

## Try it in 30 seconds

Open **https://dirisha-orcin.vercel.app** (no sign-in, no camera needed) and stay on **Sample orders**.

1. Press **Two cheeseburgers and large fries**. Sign-Speak's avatar signs the order and IRIS 5's answer appears at once (recorded earlier; press **Run it live now** to send the clip to IRIS 5 yourself, about 15 seconds).
2. The crew screen shows the ticket and the total. Press **Sign the order back**, then **Driver signed yes**, then **Send to kitchen**. The kitchen button stays off until the driver has seen the order signed back.
3. Press **Burger, no onions, and a coke (no size)**. IRIS 5 heard "for burgers", so Dirisha asks how many and what size instead of guessing. Tap **1**, then **Medium**.
4. Press **Something not on the menu**. Dirisha asks, and offers the closest thing it sells.

Have a webcam and know ASL? Switch to **Live camera** and just sign. Dirisha starts reading when you start signing and stops when you stop. There is no button to press.

## The problem

A drive-thru is built around a speaker box. A Deaf driver can't hear it.

In 2016 Gina Cirrincione, who is Deaf, sued Taco Bell after a manager told her she would not be served at the drive-thru again because her written order slowed things down, and another branch refused her outright ([TIME](https://time.com/4406205/deaf-customer-sues-taco-bell-after-being-berated-for-written-order)). The best fix so far needs a person: in 2015 a Starbucks in Florida put a barista who signs on the drive-thru video screen ([Foodbeast](https://www.foodbeast.com/news/asl-starbucks-drive-thru/)). Most counters will never have a signer on shift.

## How it works

```
camera ──WebRTC──▶ Sign-Speak IRIS 5 (iris.5.glance, Sign Activity Detection)
                         │ English text + segment ids
                         ▼
                 order parser (plain code) ──▶ ticket for the kitchen
                         │                      or a question if unsure
                         ▼
crew reply ──slg.render──▶ Sign-Speak avatar ──WebRTC──▶ screen at the window
```

- **The model translates, the code decides.** IRIS 5 turns signing into English. A small, tested parser turns that English into a ticket against the menu. It never guesses: no size, an item that isn't on the menu, or two items in one phrase becomes a question that the avatar signs back.
- **One live call per car.** The camera goes up and the avatar comes back on the same WebRTC call, so the reply plays at the window the moment the crew presses a button.
- **Hands-free.** Sign Activity Detection with autotrigger starts and stops recognition when the driver starts and stops signing toward the camera.
- **Corrections go back to Sign-Speak.** When the crew fixes a phrase IRIS 5 got wrong, Dirisha sends the correction to Sign-Speak's feedback endpoint with that segment's id.
- **The secret key never reaches the browser.** The server mints a short-lived client secret for each call.

## What it uses from Sign-Speak

| Sign-Speak feature | Where Dirisha uses it |
|---|---|
| IRIS 5 recognition (`iris.5.glance`, `iris.5.glimpse` for live captions) | Reading the driver's order, live and from clips |
| Real-time WebRTC sessions with `slr` and `slg` together | One call per car: camera in, avatar out |
| Sign Activity Detection with autotrigger (preview) | No button for the driver |
| Sign generation (`slg.3.md`, v2 avatars) | The window's replies and the sample clips |
| Feedback (`POST /feedback`) | Crew corrections improve the model |

## Results

Sign-Speak's avatar signs each order, IRIS 5 reads it back, and Dirisha's order code makes the ticket. Every order is scored three ways: **right** (ticket exactly right, nothing asked), **asked** (something was wrong or unclear and Dirisha asked the driver), **wrong, not asked** (a wrong ticket went to the read-back without a question). The read-back then shows the driver every item and number before the kitchen gets anything. All raw runs are in `eval/runs/`; `scripts/compare.ts` and `scripts/score.ts` produce every number below and agree with each other.

How we kept ourselves honest: settings were chosen on 40 tuning orders only. One rule ("how many?") came after looking at the first test set, so we wrote 24 fresh orders before making their clips and scored the final build on those.

| Set (IRIS 5 glance, no hint) | Build | Right | Asked | Wrong, not asked |
|---|---|---|---|---|
| Fresh 24 (never seen before the final build) | Dec 28 | 12 | 10 | 2 |
| Fresh 24 (never seen before the final build) | Final | 10 | 13 | **1** |
| First test 24 (rule added after looking) | Dec 28 | 9 | 11 | 4 |
| First test 24 (rule added after looking) | Final | 9 | 12 | 3 |
| Tuning 40 | Final | 19 | 18 | 3 |

What we learned:

- **IRIS 5 gets food words mostly right and numbers often wrong.** "Two" comes back as "see" or disappears; a single burger comes back as "burgers". No model or hint fixed that: glance, view and gaze, with or without a menu hint, all landed within one order of each other on the tuning set.
- **So Dirisha asks instead of guessing.** A plural item with no number ("chicken nuggets") now gets "How many?" with number buttons. On the fresh orders that halved the wrong tickets that reached the read-back with no question (2 to 1), at the cost of two orders that were right by luck now getting a question.
- **Confidence can't be trusted.** IRIS 5 gives one confidence per clip, around 0.99 even for "I want Tuesday" when the driver signed a milkshake, so Dirisha never uses it to skip a question.
- **The order code is not the bottleneck.** Given the exact sentence, it makes all 24 fresh, 24 test and 40 tuning tickets right.

**Real human signers.** 40 short clips of real people signing from the How2Sign research set (Duarte et al., CVPR 2021, CC BY-NC 4.0), picked because their English names a food or drink, with the word list fixed before any result was seen. They are everyday sentences, not drive-thru orders, so they test IRIS 5 on real signers, not Dirisha's tickets. IRIS 5 glance got back **30 of 45 food and drink words (67%)** and about 46% of all words (view 69%, gaze 73% on food words). How2Sign is public, so IRIS 5 may have seen these clips while it was trained; treat this as an upper estimate. The clips were only measured: none is committed, shown or used in the demo. Raw answers: `eval/runs/human-base2.jsonl`, scored by `scripts/human-score.py`.

Speed (measured Dec 30, `eval/runs/latency-2026-12-30.json` and the fresh run):

| Step | Median | Slowest 5% |
|---|---|---|
| Read a signed order clip (upload, queue, IRIS 5) | 16.8 s | 22.6 s |
| Sign a reply with the avatar (6 to 8 words) | 3.4 s | 5.3 s |
| Mint a live-camera session secret | 34 ms | 229 ms |

The clip path is the slow one, which is why the sample orders on the site show a recorded answer at once and offer "Run it live now". The live camera uses Sign-Speak's real-time stream instead.

## Run it yourself

```
npm ci
npm test
SIGN_SPEAK_API_KEY=s8k_sk_... npx vercel dev
```

## Limits

- ASL only, and English text on the crew side, because IRIS 5 recognizes ASL today.
- The menu is a made-up 12-item menu; a real restaurant would load its own.
- A drive-thru is not an interpreter. Dirisha is for short, routine orders at a counter where no interpreter is ever on shift. It is not meant for medical, legal or emergency conversations.
- Every test clip is signed by Sign-Speak's avatar, not by a Deaf signer. Human-signer results are reported separately above, from research clips we only measured on.
- IRIS 5 still mishears numbers and some food words. Dirisha's answer is to ask and to sign every order back, not to trust the transcript.
