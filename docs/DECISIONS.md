# Decisions made without asking (Dec 30, hard pass)

Each line is a call Kene can reverse.

1. Wrote the PRD against the existing Dec 28 build, and said so at the top, instead of pretending it came first.
2. Froze the evaluation: the 24 Dec 28 orders stay the test set; a new 40-order dev set (different phrasings) is the only place rules and settings are tuned.
3. Avatar clips are generated once and kept on a separate `eval-clips` branch, so every before/after compares the same video and the live site's repo stays small.
4. The Sign-Speak `hint` field is tested (none / short / menu) instead of assumed; the live contract describes it only as "context such as names or topic".
5. Ticket accuracy (exact / caught by a question / silent wrong) is the headline metric, not BLEU, because the product's promise is about tickets.
6. Human signing is measured on How2Sign (CC BY-NC 4.0, research use) through its Hugging Face mirror, for measurement only. The clips are not committed and not shown in the video.
7. Order layer: "all large" sizes every unsized item; "one small and one large" splits a line; closing phrases ("that's all") are ignored. All three came from the dev set.
8. Two-model selection is built (keep the transcript that explains most of the menu; disagreement = "please check"), and only switched on if the dev set says it helps.
9. Redesign follows the look of Sign-Speak's own web app (light, cards, one blue) without its logo, and adds a six-step flow bar.
10. Questions can be answered by tapping (size buttons, suggested items) so a driver doesn't have to sign again for a size.
11. "Send to kitchen" now needs an explicit "Driver signed yes" after the read-back, not just the read-back.
12. Sample orders show a recorded real IRIS 5 answer instantly (labelled with its time), with "Run it live now" for a fresh call. This keeps the judge path under 30 seconds and saves API credit.
13. The read-back uses lower-case item names ("one burger") so the avatar signs plain English.
14. The eval runner sends three uploads at a time and retries dropped calls, after nine at once made the API drop some and hit the rate limit.

## 15. Settings chosen on the tuning set, frozen before scoring the test set (Dec 30, 03:45 UTC)
On the 40 tuning orders (eval/dev-orders.json), every model and hint landed within one order of each other: glance, view and gaze got 18 to 19 tickets right; a menu hint or a short "drive-thru order" hint never helped. So the live site uses iris.5.glance with no hint (Sign-Speak's default, and the model the live camera uses). Running two models and keeping the cleaner answer (glance + view) was the only thing that cut wrong-and-not-caught orders (3 to 2), but it doubles the API spend for one order in 40, so it stays a measured option, not the default.
One parser rule came out of the tuning misses: a sized "milk" is a milkshake (IRIS 5 drops "shake"). Tuning set: 19 to 20 right. Nothing else generalised: the other misses are wrong numbers and words IRIS 5 never heard, which the read-back is for.

## 16. Ask "how many?" when a plural item has no count (Dec 30, 03:50 UTC). Labelled run v1.1
Scoring the frozen test set with decision 15 gave 9 to 10 right but 4 to 5 wrong and not caught, and every one of those was a number IRIS 5 dropped or changed ("Your nuggets", "Ice cream cone" for "two cones"). A plural item with no count ("chicken nuggets", "for burgers") is genuinely unclear in English, so Dirisha now asks "How many chicken nuggets?" with number buttons instead of assuming one. Menu names that are plural already ("fries") are left alone.
This rule came after looking at the test set, so the test set no longer counts as unseen for it. A fresh set of 24 orders (eval/fresh-orders.json) was written before any clip was made, and the final pipeline is scored on that set. The earlier test-set numbers stay published as they were.
