# PRD-DELTA

What the build found against the frozen PRD (docs/PRD.md). Each line is backed by something that ran; the file or run is named.

| Grade | Finding | Backed by |
|---|---|---|
| CORRECTION | IRIS 5's `confidence` is one number for the whole clip and sits near 0.99 even on badly wrong text ("I want Tuesday" for "I want a milkshake"). The PRD planned to use it to decide when to ask. It can't be used; the parser's own checks and the read-back decide instead. | eval/runs/test-grid.jsonl, dev-grid-*.jsonl |
| CORRECTION | A `hint` (menu list or "fast-food drive-thru order") did not help on the tuning set; it was dropped from the live site. | dev-grid-a/b, decision 15 |
| CONFIRMED | glance, view and gaze land within one order of each other on our clips. glance stays (Sign-Speak's default, same model as the live camera). | dev-grid-a/b |
| GAP | The PRD's pass bar (wrong-and-not-caught at most 2 of 24, and 4 more tickets right) was met only in part with the Dec 30 morning build. | test-grid*, fresh-grid |
| CONFIRMED | After decisions 17 and 18, the bar is met on the first test set (9 to 13 right, silent wrong 4 to 1) and beaten on 80 held-out orders over two avatars: right first time 25 to 37, silent wrong 16 to 4, right within 2 taps 25% to 77%. | fresh2-final, fresh2s3-final, decision 19 |
| CORRECTION | The biggest single cause of wrong tickets was capture, not recognition: the first sign of a clip is lost. A still lead-in on the clip recovers it. | test-capture, dev-capture, decision 17 |
| CORRECTION | Real-time recognition has no `hint` field (only speech has one). | live schema, scripts/schema.mjs |
| CORRECTION | Sign-Speak only accepts feedback from the key that made the translation; recorded sample answers can't be corrected from the site. The Fix button now says so and asks the crew to run the clip live first. | REVIEW 14, tested on the live site |
| RISK | Every test clip is Sign-Speak's own avatar, which signs more cleanly than people. Human results are reported separately. | eval/runs/human-*.jsonl |
| CONFIRMED | The parser makes all 24 test tickets, all 40 tuning tickets and all 24 fresh tickets right when given the exact sentence, so the gap is recognition, not the order code. | src/order/eval-orders.test.ts, ceiling check |
| GAP | A modifier said as its own clause after a question item ("cheeseburgers, no onions") is lost when the driver answers the question. Rare; left for after the hackathon. | parse.test.ts note |
| CORRECTION | `compare.ts` never matched items without a size, so it under-counted right tickets until fixed; all numbers in the README come from the fixed version and agree with `score.ts`. | commit "Fix compare.ts" |
