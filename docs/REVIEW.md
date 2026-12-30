# Break-it review (Dec 30)

A fresh pass over Dirisha looking for ways a judge, a driver or a stranger could break it. Each finding has what was done.

| # | Finding | Risk | Fixed? |
|---|---|---|---|
| 1 | Anyone could call `/api/generate`, `/api/translate` and `/api/client-secret` from any website and spend the demo's Sign-Speak credit. | Credit runs out mid-judging | Yes: other websites are refused, and each address is limited per 10 minutes (best effort per warm instance). Test added. |
| 2 | `/api/translate` accepted 8 MB of base64, but Vercel refuses bodies over 4.5 MB, so large clips failed with a confusing error and the message said "6 MB". | Confusing failure | Yes: limit is 4 MB base64 (about 3 MB of video), message matches. |
| 3 | `/api/generate` accepted 600 characters while the page allowed 500. | Mismatch | Yes: both 500. |
| 4 | "Send to kitchen" unlocked as soon as the read-back was signed, before the driver answered. | Wrong order sent | Yes: a separate "Driver signed yes" step is required. |
| 5 | A sample press always called the API (about 13 s and credit each time). | Slow judge path, credit | Yes: recorded real answers show instantly, labelled with their time; "Run it live now" makes a fresh call. |
| 6 | The step bar showed "IRIS 5 reads" as current after the ticket had already been checked, and never showed the last step as done. | Misleading | Yes. |
| 7 | IRIS 5's request confidence was 0.99 even on clearly wrong transcripts ("chicken sandwiches and vegetables" for "a chicken sandwich and a pizza"). | A "low confidence" warning would never fire | Not used as a gate; recorded in PRD-DELTA. The read-back and confirm step carry the safety. |
| 8 | A clause with only a size ("large") and nothing waiting for a size became an unknown item instead of being dropped. | None: this is the safe choice | Kept on purpose, with a test. |
| 9 | The read-back capitalised item names ("one Burger"), which the avatar may fingerspell. | Odd signing | Yes: plain lower case. |
| 10 | `/api/feedback` returns Sign-Speak's feedback object to the page. | Low; contains no key | Kept; the key never appears in any response (test). |
| 11 | The secret key could leak through an upstream error message. | Low | Messages are cut to 300 characters and Sign-Speak's messages contain no key; test checks the key never appears. |
| 12 | Live mode: the real-time session limit is 2 per account. A third judge waits in Sign-Speak's waiting room. | Judge sees a wait | Page shows the call state; sample mode needs no session. |

## 13. The feedback route had no guard (found Dec 30, while testing the Fix button)
`/api/feedback` sends a rating to Sign-Speak with our key, but it skipped the same-site check and the per-address limit that the other spending routes have. Anyone could have flooded Sign-Speak with "bad" ratings in our name. Fixed: same guard, 20 per 10 minutes. The two polling routes only read a job by id and stay open.

## 14. Fix on a recorded sample answer failed with "not_found" (found Dec 30, testing the live site)
Sign-Speak only lets the key that created a translation send feedback on its segments; any other key gets 404. The three sample answers were recorded by the test key, so the site's key could not correct them. Fixed: on a recorded answer, Fix corrects the ticket on screen and tells the crew to run it live first to send the correction. Tested on the live site: after "Run it live now", Send fix reached Sign-Speak and the ticket was re-read from the corrected sentence.
