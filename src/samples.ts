/** Orders signed by Sign-Speak's own avatar, so a judge can try Dirisha with no camera and no signer. */
export interface Sample {
  readonly id: string;
  readonly label: string;
  readonly file: string;
  readonly script: string;
  /** What a judge should see happen. */
  readonly expect: string;
}

export const SAMPLES: readonly Sample[] = [
  { id: "s1", label: "Two cheeseburgers and large fries", file: "/samples/s1.mp4", script: "I want two cheeseburgers and a large fries.", expect: "Clean order: ticket, read-back, confirm" },
  { id: "s2", label: "Burger, no onions, and a coke (no size)", file: "/samples/s2.mp4", script: "One burger with no onions and a coke, please.", expect: "IRIS 5 mishears one word: Dirisha asks, you tap" },
  { id: "s3", label: "Something not on the menu", file: "/samples/s3.mp4", script: "Can I get a chicken sandwich and a pizza?", expect: "Off the menu: Dirisha asks, never guesses" },
];
