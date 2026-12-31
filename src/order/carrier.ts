// When Dirisha puts a short signed greeting in front of the driver's clip (a "carrier"), IRIS 5 reads the
// greeting too. This removes it again: segments that end inside the greeting are dropped, and a greeting
// that IRIS 5 ran into the order's sentence is cut from the front. Like trimming a recorded intro.
export const CARRIER_SECONDS = 2.0;
const LEAD = /^\s*(?:(?:hi|hello|hey|dad)\b[\s,!.]*)?(?:i'?m|i am|i'?d like to|i want to)\s+(?:going to eat|ordering(?: food)?|order|eat)(?:\s+(?:at|one))?\b[\s,!.]*/i;
export function stripCarrier(text: string, segments: readonly { start: number; end: number; text: string }[] | null | undefined): string {
  const segs = segments && segments.length ? segments : null;
  let body = segs ? segs.filter((s) => s.end > CARRIER_SECONDS).map((s) => s.text).join(" ") : text;
  if (!body.trim()) return "";
  body = body.replace(/^\s*(?:hi|hello|hey)\b[\s,!.]*(?=(?:i'?m|i am|i'?d like to|i want to)\s+(?:going to eat|ordering|order|eat)\b)/i, "");
  return body.replace(LEAD, "").trim();
}
