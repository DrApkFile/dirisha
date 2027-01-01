# Dirisha

**A Deaf driver signs her order to the drive-thru camera. The kitchen gets a ticket. The cashier's answer comes back signed.**

![CI](https://github.com/DrApkFile/dirisha/actions/workflows/ci.yml/badge.svg)

*Dirisha* is Swahili for "window". Built for the IRIS 5 Sign Language AI Hackathon on Sign-Speak's IRIS 5 API.

## Try it in 30 seconds

Every number below can be checked at **https://dirisha-orcin.vercel.app/proof** (rebuilt from the saved runs by `scripts/proof.ts`).

Open **https://dirisha-orcin.vercel.app** (no sign-in, no camera needed) and stay on **Sample orders**.

1. Press **Two cheeseburgers and large fries**. Sign-Speak's avatar signs the order and IRIS 5's answer appears at once (recorded earlier; press **Run it live now** to send the clip to IRIS 5 yourself, about 15 seconds).
2. The crew screen shows the ticket and the total. Press **Sign the order back**, then **Driver signed yes**, then **Send to kitchen**. The kitchen button stays off until the driver has seen the order signed back.
3. Press **Burger, no onions, and a coke (no size)**. The burger goes on the ticket with "no onion", and the driver never said a size for the coke, so Dirisha asks instead of guessing. Tap **Medium**.
4. Press **Something not on the menu**. Dirisha asks, and offers the closest thing it sells.
5. Press **A drink spelled letter by letter**. The avatar fingerspells M-I-L-K-S-H-A-K-E, IRIS 5 hears "Mykshake", and Dirisha matches the letters only against the menu: milkshake. Tap a size.

Have a webcam and know ASL? Switch to **Live camera** and just sign. Dirisha starts reading when you start signing and stops when you stop. There is no button to press. If an item stays unclear, the crew can press **Ask the driver to spell it**, and if the cabin is too dark the window says so.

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

Sign-Speak's avatar signs each order, IRIS 5 reads it back, and Dirisha's order code makes the ticket. Every order is scored three ways: **right** (ticket exactly right, nothing asked), **asked** (something was wrong or unclear and Dirisha asked the driver), **wrong, not asked** (a wrong ticket reached the read-back with no question). The read-back then shows the driver every item and number before the kitchen gets anything.

**The plain way** is what most builders would ship: IRIS 5's text straight into a ticket, read once, as filmed. Dirisha is measured against it on 160 orders it had never seen: two sets of 40 new orders, each written before any result it was used to judge, each signed by two avatars (one of them never used for tuning).

| 160 unseen orders, IRIS 5 glance | Plain way | Dirisha | Change |
|---|---|---|---|
| Ticket right first time (every item, number, size and "no X") | 60 (38%) | **81 (51%)** | +13 points |
| Wrong ticket, no question asked | 24 (15%) | **11 (7%)** | less than half |
| Plain orders right with at most 2 taps, no signing again | 44 of 128 (34%) | **107 of 128 (84%)** | +50 points |
| Plain orders right with at most 4 taps | 44 of 128 | **126 of 128 (98%)** | |

The table counts the whole ticket, "no pickles"-style changes included. IRIS 5 often misreads the word after "no" ("no vegetables" for "no pickles"), so when that word is not something the item has, Dirisha asks "No what on the burger?" instead of dropping it.

By set: the first 80 went 25 to 35 right first time, the second 80 went 35 to 46. In the plain way a wrong ticket means signing the whole order again; in Dirisha the driver taps the one wrong number, size or item. Taps are counted by `scripts/simulate.ts`, a driver who only taps the buttons Dirisha shows.

**Why not 80% right first time.** On the second set, Dirisha got every one of the 46 orders where at least one of IRIS 5's three readings held the right words. In the other 34, no reading did, so nothing after IRIS 5 can recover them. Reading each clip seven ways instead of three raised that ceiling only from 46 to 49, and Dirisha's score from 46 to 47, for 2.3 times the cost. What we tried to go further, all measured in `docs/DECISIONS.md` (decisions 23 to 25): a language model reading all three readings (no gain, more wrong tickets with no question), merging readings word by word (worse), and the input changes sign-recognition research suggests: other frame rates, mirror image, more contrast, cropping, speed changes (none beat the still lead-in Dirisha already uses). Past this point the gain has to come from the recognizer, which is why every order is still signed back before the kitchen gets it.

Where the gain comes from (all engineering around IRIS 5, not a different model):

1. **Three readings of each clip.** IRIS 5 skips the first 0.3 s of a clip, which is where the first number usually is ("two" came back as "see"). Dirisha sends the clip as filmed, with half a second of still lead-in, and slowed with a lead-in, side by side, and keeps the reading whose ticket needs the fewest questions. Because the three run at the same time, the driver waits no longer: median 18.9 s, slowest 5% 28.0 s on the first 80 unseen orders, the same as one reading.
2. **Ask, never guess.** A plural item with no number gets "How many?" with number buttons; an off-menu word gets the menu as buttons plus "Not an item".
3. **Fix one slot.** At the read-back the driver can tap minus, plus, a size, Remove, or add a missing item, instead of signing everything again. When the three readings made different tickets, each other reading is offered as one tap ("2 Cheeseburger, 1 large Fries").

**Engineering borrowed from other sign products, each measured.** We looked at how other sign-language products work around their recognizers and tried each idea that fits Dirisha:

| Idea, and where it comes from | What we built | What it did |
|---|---|---|
| A vocabulary limited to the job (SignAll builds a sign database for each deployment) | Every reading is matched only to the 12-item menu | The base of every number above |
| Re-reading from more than one view (SignAll uses several cameras) | Three readings of each clip, side by side | 35 to 46 right first time on the newest 80 |
| More views still | Seven readings | 47 of 80: not worth 2.3 times the cost |
| Whole sentences, not word by word (SignAll) | Kept whole-order clips | One item per clip would be worse: one-item phrases were read right only 46 to 56% of the time |
| A spoken-style running start for the recognizer | A signed greeting before each order, cut out of the reading afterwards | 17 of 40 practice orders alone, against 19: not kept |
| Fingerspelling for names a recognizer misses (Google's fingerspelling work targets names and addresses) | "Ask the driver to spell it" on the live camera; letters matched only to the menu | 15 of 18 spelled words right, 3 no match, 0 wrong (5 of 6 on words held back while building) |
| Tap to choose when signing fails (sign kiosks take touch input) | Menu buttons on every question | Part of the 84% right within 2 taps |
| Asking "how many?" when a word IRIS 5 uses for a signed number ("see" for "two") stands where the count should be | Tuned on practice orders only, then scored once | Wrong with no question 13 to 11 on the 160 unseen orders; right first time unchanged; 2 of 160 orders get one extra question |
| Ask "no what?" when the word after "no" is not something the item has | Tuned on practice orders only, then scored once | Counting "no X": wrong with no question 13 to 11, right first time 81 to 81; 2 of 160 orders get one more question |
| Checking the picture before reading (capture guidance) | A free light check on the live camera | Can't move these numbers: every test clip is well lit |
| A small sign classifier of our own beside IRIS 5 | Not built: the rules ban training a competing model on Sign-Speak outputs (our test clips are Sign-Speak avatar videos), and no consented, licensed set of real signers covering this menu and its numbers was within reach | - |
| Reading a head shake as "no" (face landmarks, MediaPipe) | Head turn tracked on all 88 practice clips | No signal: the avatars swing their heads as much on orders without "no" (at 4+ swings, 3 of 11 "no" orders caught and 10 of 77 false alarms). Not switched on |
| Ordering by menu number ("number 3"), as on numbered boards | Menu shows #1 to #12; the parser reads "number 3" and "#3" | Cannot move these numbers: no test order uses menu numbers |
| Per-signer calibration (SignAll) | Not built: our learned table of IRIS 5's mix-ups gave no gain, and learning from a driver's signing on the spot is close to the hackathon's rule against training on Sign-Speak outputs |

Earlier sets, same scoring (right / asked / wrong, not asked). On the fresh 24 Dirisha let one more wrong ticket through than the plain way; every one of those still goes to the signed read-back:

| Set | Plain way | Dirisha |
|---|---|---|
| Fresh 24 | 12 / 10 / 2 | 13 / 8 / 3 |
| First test 24 | 9 / 11 / 4 | 13 / 9 / 2 |
| Tuning 40 | 19 / 18 / 3 | 23 / 14 / 3 |

Tried and not kept, with numbers in `docs/DECISIONS.md`: picking between IRIS 5 models and hints (glance, view and gaze all within one order of each other), a learned table of IRIS 5's repeat mix-ups (no gain on any set), and voting per line across readings (worse than picking a whole reading).

What else we learned:

- **Confidence can't be trusted.** IRIS 5 gives one confidence per clip, around 0.99 even for "I want Tuesday" when the driver signed a milkshake, so Dirisha never uses it to skip a question.
- **The order code is not the bottleneck.** Given the exact sentence, it makes all 128 tickets in the test sets right.

**Real human signers.** 40 short clips of real people signing from the How2Sign research set (Duarte et al., CVPR 2021, CC BY-NC 4.0), picked because their English names a food or drink, with the word list fixed before any result was seen. They are everyday sentences, not drive-thru orders, so they test IRIS 5 on real signers, not Dirisha's tickets. Read once, as filmed, IRIS 5 glance got back **28 of 45 food and drink words (62%)**. With Dirisha's three readings and the same pick rule the site uses, it got back **33 of 45 (73%)**, +11 points, with all words unchanged at 46%. IRIS 5 is not fully repeatable: an earlier single read of the same 40 clips got 30 of 45. How2Sign is public, so IRIS 5 may have seen these clips while it was trained; treat this as an upper estimate. The clips were only measured: none is committed, shown or used in the demo. Raw answers: `eval/runs/human-base2.jsonl` and `eval/runs/human-three.jsonl`, scored by `scripts/human-pick.ts` and `scripts/human-score.py`.

Speed (measured Dec 30, `eval/runs/latency-2026-12-30.json` and the fresh run):

| Step | Median | Slowest 5% |
|---|---|---|
| Read a signed order clip, three readings side by side (upload, queue, IRIS 5) | 18.9 s | 28.0 s |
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

## Credits

- Demo video voice: [Piper](https://github.com/rhasspy/piper) with the LJSpeech voice (public-domain recordings), run locally.
- Demo video music: original, generated by [`video/music.py`](video/music.py) in this repo, so no outside licence applies. It dips under the voice so every line stays clear.
