# Dirisha

**A Deaf driver signs her order to the drive-thru camera. The kitchen gets a ticket. The cashier's answer comes back signed.**

![CI](https://github.com/DrApkFile/dirisha/actions/workflows/ci.yml/badge.svg)

*Dirisha* is Swahili for "window". Built for the IRIS 5 Sign Language AI Hackathon on Sign-Speak's IRIS 5 API.

## Try it in 30 seconds

1. Open the live site and stay on **No camera: sample orders**.
2. Press **Two cheeseburgers and large fries**. A clip of Sign-Speak's avatar signing the order plays, and IRIS 5 reads it live.
3. The crew screen shows the ticket and the total. Press **Sign the order back** and the window answers in ASL.
4. Press **Burger, no onions, and a coke (no size)**. Dirisha does not guess the size: it signs the question back.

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

Loopback test: Sign-Speak's avatar signs 24 orders (19 plain, 5 that should make Dirisha ask a question), IRIS 5 reads each one back, and the parser makes the ticket. Scored by `scripts/score.ts` against `eval/orders.json`. Raw runs are kept in `eval/runs/`.

| Run (Dec 28, iris.5.glance) | Ticket exactly right | Wrong, but Dirisha asked the driver | Wrong and not caught by the parser |
|---|---|---|---|
| Run A | 9 | 11 | 4 |
| Run B, no hint | 6 | 14 | 4 |
| Run B, with a menu hint | 7 | 14 | 3 |

What we learned:

- **Numbers and drink sizes are the hard part.** "Four burgers" came back as "five", "two cones" as "cones", "medium" as "a cup of". Item names mostly survive; "milkshake" often comes back as "milk" and "coke" once as "fry".
- **A menu hint barely helps.** Giving IRIS 5 the menu as its `hint` turned one more order right.
- **So the window always signs the order back.** Every "not caught by the parser" case above is a wrong number or one swapped item. The read-back shows the driver "You ordered five burgers", and the kitchen only gets the ticket after that read-back. Dirisha's crew screen won't send a ticket before it.

Read these numbers as a rough guide: the avatar's signing is not a person's, and run-to-run changes in the avatar's clips moved the score by 3 orders. The parser itself gets all 24 tickets right when given the exact sentence (`src/order/eval-orders.test.ts`).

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
- The sample clips are signed by Sign-Speak's avatar, not by a Deaf signer.
