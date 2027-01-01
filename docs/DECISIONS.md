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

## 17. Read every clip three ways and keep the clearest reading (Dec 30, 14:45 UTC). Frozen before the final held-out run
IRIS 5's segments start at 0.3 s, and the avatar's clips start mid-sign, so the first sign (usually the number) is often lost: TWO comes back as "see", TEN as "another". A drive-thru camera is already running when the driver starts, so a still lead-in is the realistic capture. Each clip is now read as filmed, with half a second of still frames before and after, and slowed to 0.75x with the lead-in; the reading whose ticket has the fewest unclear parts wins, and if the readings disagree the page says so. Tuning set: 19 to 23 right; first test set 9 to 13; fresh set 12 to 13; wrong-and-not-asked stays at 1 or less. Costs about three times the API seconds per order; the reads run in parallel, so the wait is about the same.
Tried and not kept: three IRIS 5 models voting (they make the same mistakes: no headroom), per-line voting across readings (worse), slowed-only reading (worse), and a learned table of IRIS 5 word mix-ups from a 92-phrase, two-avatar bank (no extra right tickets on the tuning or test sets; switched off, script kept).

## 18. One-slot repair at the read-back (Dec 30)
"Driver wants a change" now opens a panel where the driver fixes one thing by tapping: a number, a size, a missing item from the menu, or an extra line. Unknown words get the menu as buttons. Measured with a simulated honest driver who only taps the buttons Dirisha shows (scripts/simulate.ts).

## 19. Final held-out result against the plain way (Dec 30, 15:10 UTC)
40 new orders (eval/fresh2-orders.json) were written before any learning, signed by two avatars (v2-subject-2, and v2-subject-3, which was never used for tuning), and scored once with the frozen build from decision 17. The plain way is IRIS 5's text read once, as filmed, straight into the Dec 28 order code.
Right first time: 25 of 80 to 37 of 80 (+15 points). Wrong and not asked: 16 to 4. Plain orders right with at most 2 taps and no signing again (scripts/simulate.ts): 16 of 64 to 49 of 64; with at most 4 taps: 64 of 64. Waiting time is unchanged (median 18.9 s), because the three readings run side by side and the as-filmed one is the slowest.
On the unseen avatar alone, the slowed reading on its own would have scored 19 instead of 18; we did not switch to it, because that choice would be made after looking.

## 20. Old read-back crossed out after a change (Dec 30)
Found while testing the live site: after "Driver wants a change", the window panel still showed the earlier read-back ("Your total is $6.49") next to a ticket that now said $9.98. It now shows "Before the change:" and strikes it through until the new read-back is signed.

## 21. Scoring corrected to what the site does, and other readings offered as one tap (Dec 30, 15:50 UTC)
While re-checking the numbers we found that `compare.ts` counted a disagreement between the three readings as a question. The live site only shows the crew a note, so those orders reach the read-back with no question. Scored the way the site runs (`as the site runs it` rows), the 80 held-out orders give: right first time 25 to 37 (unchanged), wrong with no question 16 to 8 (not 4, as first written), and the earlier sets 13/8/3 (fresh), 13/9/2 (first test), 23/14/3 (tuning). The README now uses these.
We tested turning every disagreement into a question: wrong-with-no-question falls to 4, but right first time falls to 18 of 80, below the plain way, so we did not do it. Instead the fix panel offers each other reading's ticket as one tap. With a driver who only taps what Dirisha shows (`simulate.ts --swap`), right within 2 taps goes from 49 to 50 of 64 on the held-out orders (and +1 on the tuning set). The simulator now uses the same tie-break as the site (IRIS 5 confidence last); a tie-break on agreement between readings was tried and was one order worse on every set.
Sample 1 on the site now shows this case: two readings say cheeseburgers, the chosen one says burgers, and the driver taps the right one.

## 22. Real signers, three readings (Dec 30, 16:00 UTC)
The same 40 How2Sign clips (word list and clip choice unchanged) were read as filmed, with a still lead-in, and slowed, and scored with the site's own pick rule (`scripts/human-pick.ts`). Food and drink words recovered: as filmed 28 of 45 (62%), lead-in only 34 (76%), slowed only 25 (56%), the site's pick 33 (73%). The lead-in alone did best here, but we keep the frozen three-reading rule rather than switch after looking. An earlier single read of the same clips got 30 of 45, so IRIS 5 varies by a couple of words between runs.

## 23. The push toward 80%, and what was frozen before the second held-out set (Dec 31, 03:15 UTC)
Goal from Kene: at least 80% of orders right first time. Everything below was tried on tuning data only (the 40 tuning orders and the 92-phrase bank, signed by two avatars, 224 orders in all). A new held-out set (eval/fresh3-orders.json, 40 orders, two avatars) was written at 21:45 UTC on Dec 30, before any of this, and its IRIS 5 readings were collected at 02:40 UTC but not scored until this entry was committed.
- **The ceiling, measured:** with three readings, the best possible pick (any one reading gives the right ticket) is 24 of 40 tuning orders (60%), 48 of 92 and 43 of 92 on the bank (52%, 47%). The site's pick gets 23, 45 and 40: within 1 to 3 orders of that ceiling. With seven readings (four more ways of filming), the ceiling rises to 28 of 40 (70%) and the pick reaches 27.
- **A language model reading all three readings (Groq, gpt-oss-120b):** 24 of 40, but 5 wrong tickets with no question against 3 for the pick. Not kept.
- **The same with evidence checks (every item must point at IRIS 5's own words; numbers and sizes without support become questions; gpt-oss-20b, because the larger model hit Groq's free limit):** 22 of 40. Not kept. Groq's free limits also made answers take up to 14 minutes at busy times, too slow and too fragile for a drive-thru.
- **Combining the readings slot by slot (item by majority, number and size where a reading says them):** 21 of 40, 40 and 35 on the bank, below the pick everywhere. Not kept.
So the frozen rule for this held-out run is unchanged from decision 17: three readings, the site's pick. What limits right first time is the words IRIS 5 returns: in about 4 of 10 orders none of the three readings contains the right order. Seven readings lift that ceiling by about 10 points on tuning orders, at about 2.3 times the Sign-Speak cost per order; that is Kene's call, and it is not in this run.

## 24. Seven readings, frozen before scoring (Dec 31, 10:30 UTC)
Kene chose to test seven readings on the second held-out set (about $2.60 of Sign-Speak credit). The rule for this run is fixed now, before any of the four extra readings exist: read each clip seven ways (as filmed; 0.5 s still lead-in; slowed to 0.75x with lead-in; 1 s lead-in; slowed to 0.6x with lead-in; sped up to 1.25x with lead-in; cropped to the signer with lead-in), and keep the reading the site's pick prefers (decision 17's rule, unchanged). These are the seven readings measured on the tuning orders in decision 23. Scored once on eval/fresh3-orders.json, both avatars.

## 25. Seven readings on the held-out set, and the research ideas (Dec 31, 11:20 UTC)
Scored once with decision 24's frozen rule on eval/fresh3-orders.json (80 orders, two avatars): right first time 47 of 80 (59%), against 46 with three readings and 35 the plain way. Wrong with no question: 7, against 5 with three readings. The best any of the seven readings allows rose from 46 to 49. Seven readings cost about 2.3 times as much per order for one more right ticket in 80, so the live site keeps three readings.
Research (Sign-Speak's docs, release notes and sign-recognition papers) pointed at things a builder can change without touching the model: the frame rate the model expects (its live models take 15 or 30 frames a second; our clips are 40), speed variants, still frames at the clip edges, cropping to the signer, mirror images and contrast. Tried on the 40 tuning orders, each as a single reading (raw reading: 19 right) and as a fourth reading on top of the three: 30 fps 15, 15 fps 15, mirror 13, more contrast 16; as a fourth reading, none changed the pick (23 of 40). The lead-in (19 alone, and the reason three readings beat one) remains the only capture change that helped.

## 26. Fingerspelling fallback, matcher frozen before its held-out words (Dec 31, 15:40 UTC)
Probe (eval/runs/fingerspell-probe.jsonl): Sign-Speak's avatar fingerspelled six menu words (MILKSHAKE, COKE, WATER, FRIES, WRAP, COFFEE) and IRIS 5 read each clip. It returns the letters loosely ("Mykshake", "WAT EU", "Coffe"). `src/order/spell.ts` matches those letters only against the 12 menu items (edit distance, with credit for a spelling cut short, a minimum likeness of 0.6 and a clear margin over the next item), in the way games built on sign recognition accept only the few signs they asked for. On the six tuning words, read as filmed: 10 of 12 clips matched the right item, 2 no match, 0 wrong. Read with the still lead-in: 6 right, 6 no match, so the fallback reads as filmed only. The matcher and its thresholds are fixed by this commit; six other menu words (BURGER, CHEESEBURGER, NUGGETS, SALAD, CONE, SODA) are then spelled and scored once.
Held-out result (eval/runs/fingerspell-heldout.jsonl), scored once with the frozen matcher: BURGER, CHEESEBURGER, NUGGETS ("Nuge T"), SALAD and SODA matched the right item; CONE ("Connect") matched nothing. 5 of 6 right, 0 wrong. Across all 18 spelled clips: 15 right, 3 no match, 0 wrong. On the live camera, any unclear item now has "Ask the driver to spell it"; the next thing the driver signs is matched against the menu for that item only. Sample 4 on the site shows a recorded spelled drink.
Also tried this round and not kept: one item per clip (on saved readings, one-item phrases were read right 46 to 56% of the time, no better than two-item orders, so splitting a two-item order would multiply the misses) and a signed greeting before each order to give IRIS 5 sentence context and a running start (17 of 40 tuning orders alone against 19, and one more right ticket as a fourth reading, for a third more cost).

## 27. A light check on the live camera, and a spelled sample (Dec 31, 16:00 UTC)
Sign products guide the signer before they read (light, framing). Dirisha now checks the brightness of the live camera every 2 seconds in the browser (free, no Sign-Speak call) and says so when it is too dark or washed out. It never blocks an order. It cannot move any measured number, because every test clip is well lit; it is there for real lanes. The site's fourth sample is an avatar fingerspelling MILKSHAKE, with IRIS 5's recorded reading "Mykshake" (as filmed), so pressing it costs nothing.

## 28. Asking on a number look-alike, rule frozen before the 160 unseen orders (Jan 1, 00:05 UTC)
Kene asked to cut the wrong tickets that go through with no question. Tuned on the practice orders only (dev, test, fresh: 88 orders, saved readings, no Sign-Speak spend). Rules tried, in src/order/caution.ts:
- count (ask when any other reading gives a different count): wrong-with-no-question 8 to 5, but right first time 49 to 38. Too costly.
- countAlone (ask when no other reading backs the count): 8 to 5, right 49 to 42.
- item (ask when another reading names a different item): 8 to 7, right 49 to 46.
- lookalike (ask "how many?" when a line has no number word but has a word IRIS 5 returns for a signed number: see, sea, c, your, you're, for, to, too): 8 to 5, right first time unchanged at 49, extra questions on 3 of 88 orders, taps within 2 unchanged.
- item + lookalike: 8 to 4, right 49 to 46.
Frozen: lookalike alone, with exactly the word list above. Scored once on the 160 unseen orders after this entry is committed. Not switched on in the live site until Kene sees both numbers.

Result on the 160 unseen orders (scored once): wrong with no question 13 to 11; right first time 83 to 83; right within 2 taps 107 of 128 to 107 of 128; extra questions on 2 of 160 orders. Kene chose to switch it on (Jan 1, 00:19 Lagos); LIVE_RULES is now ["lookalike"].

## 29. A pasted list of IRIS 5 ideas, checked (Jan 1, 00:45 UTC)
Kene pasted a list of ideas for 80% right first time. Each was checked against the live contract (openapi.json, asyncapi.json) and our saved readings:
- Model choice: iris.5.glimpse, glance, view and gaze all exist. Glimpse is the fast preview model (the live camera already uses it for the running caption). On the 88 practice orders read once, glance got 38 right, view 37; gaze 25 of 64 against glance 28. View as a fourth reading added nothing. No change.
- "single_recognition_mode": not in the live contract. A translation takes model, input, hint, response_format and language only. Not testable.
- Per-region log confidence to exponentiate: not in the contract. There is one confidence for the whole clip, described as not calibrated, with no per-segment scores; it sits near 0.99 on wrong text (PRD-DELTA). Not usable.
- slr-continuous with sign activity detection: both are real previews for the live camera only, which already uses sign activity detection. They can't be scored on recorded clips.
- A synonym map from English glosses: the menu already maps coke, soda and pop to cola, chips to fries and so on. On the practice orders, none of the 17 phrases Dirisha couldn't match was a synonym ("please stop by on saturday" for "one medium milkshake"), so a bigger map has nothing to catch.
- Fingerspelled names matched by edit distance: built Dec 31 (decision 26).
- A language model filling a menu schema: tested Dec 31 with Groq, no gain (decision 23).
- Cropping to the driver: tested as the zoom reading, no gain (decision 25).
- Order-state priors: Dirisha's questions already offer only the right kind of item as buttons. The orders left wrong are missing or misheard numbers, which priors on item type cannot fix.
- Live echo of each phrase: already there (running caption under the driver's camera).
- A box showing where to sign: added to the live camera. It cannot move any measured number.
GitHub Actions stopped starting jobs at 23:30 UTC on Dec 31 (the account's Actions spending), so no new IRIS 5 test could be run from here after that.

## 30. A second pasted list of ideas, checked (Jan 1, 01:10 UTC)
- A menu-only sign classifier (MediaPipe landmarks with DTW or a small network) fused with IRIS 5: not built. Rule 11 bans using the API or its outputs to train a competing model, and every clip we have is a Sign-Speak avatar video. Rule 4 asks that ASL video of people is used with their consent, which rules out scraped sets. The consented, licensed sets in reach either miss most of this menu and every number (PopSign isolated signs: fries, ice cream, water, milk, no; behind a Kaggle sign-in) or are tens of gigabytes under a research data agreement (ASL Citizen). Numbers are where most wrong tickets come from, so a classifier without numbers could not reach them. Scoring a classifier trained on people against avatar clips would also measure the avatar, not drivers.
- A table of IRIS 5's misreads: built Dec 30 (scripts/learn-confusions.ts); it gave no gain on unseen orders.
- Head shake for "no": on the practice orders, 8 of 11 orders with "no X" lost it, mostly because the word after "no" was misread ("no vegetables" for "no pickles"), not the "no". Head turn measured with MediaPipe's face landmarker on all 88 practice clips (scripts/headshake.py): the avatars swing their heads about as often on orders without "no" (median 2 swings both ways; at 4+ swings, 3 of 11 caught and 10 of 77 false alarms). No rule was frozen or scored; not switched on.
- The README's right-first-time count checks items, numbers and sizes. Counting "no X" and "extra X" too, measured once on the 160 unseen orders: Dirisha 81 (not 83), plain way 60.
- Gaze toward a menu board and repeat-customer profiles (licence plate or app): no test data, and both track people; not built.
- Numbered menu: the menu list shows #1 to #12 and the parser reads "number 3" or "#3" as the third item. Unseen-order results unchanged (83, 11 wrong with no question).

## 31. Asking "no what?", rule frozen before the 160 unseen orders (Jan 1, 01:45 UTC)
When the word after "no", "without", "hold", "extra" or "more" is not something that item has ("three burgers with no vegetables"), Dirisha used to drop it and send the ticket without the change. The rule (src/order/caution.ts "modifier", src/order/parse.ts unclearModifiers) asks "No what on the burger?" with that item's toppings as buttons. It skips "no thank you"-style words, sizes, numbers and a new menu item ("no, a cheeseburger").
Practice orders only (88): it fired on 1 order. Counting "no X" changes, wrong with no question 7 to 6 and right first time 47 to 47. Counting items, numbers and sizes only, right first time 49 to 48 (that order had the right items but the wrong topping, and now gets a question).
Frozen: lookalike + modifier, exactly as committed here. Scored once on the 160 unseen orders after this commit. Not switched on in the live site until Kene sees both numbers.
Result on the 160 unseen orders (scored once): counting "no X" changes, wrong with no question 13 to 11 and right first time 81 to 81. Counting items, numbers and sizes only, right first time 83 to 81 and wrong with no question 11 to 11. Extra questions on 2 of 160 orders. The question is wired into the site (buttons for the item's toppings and "Nothing") but LIVE_RULES still holds only "lookalike" until Kene chooses.
Kene chose to switch it on (Jan 1, 01:23 Lagos). LIVE_RULES is now ["lookalike", "modifier"], and the README, proof page, submission text and video count the whole ticket: 81 vs 60 right first time, 11 vs 24 wrong with no question, 107 vs 44 of 128 plain orders right within 2 taps, 126 of 128 within 4. Both rules together add one question on 4 of 160 orders.
