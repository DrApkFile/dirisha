/** Orders signed by Sign-Speak's own avatar, so a judge can try Dirisha with no camera and no signer. */
export interface Sample {
  readonly id: string;
  readonly label: string;
  readonly file: string;
  readonly script: string;
  /** What a judge should see happen. */
  readonly expect: string;
  /** A fingerspelled word: read as filmed and matched letter by letter to the menu. */
  readonly spell?: boolean;
}

export const SAMPLES: readonly Sample[] = [
  { id: "s1", label: "Two cheeseburgers and large fries", file: "/samples/s1.mp4", script: "I want two cheeseburgers and a large fries.", expect: "IRIS 5 reads it two ways: the driver taps the right one" },
  { id: "s2", label: "Burger, no onions, and a coke (no size)", file: "/samples/s2.mp4", script: "One burger with no onions and a coke, please.", expect: "No size for the coke: Dirisha asks, you tap" },
  { id: "s3", label: "Something not on the menu", file: "/samples/s3.mp4", script: "Can I get a chicken sandwich and a pizza?", expect: "Off the menu: Dirisha asks, never guesses" },
  { id: "s4", label: "A drink spelled letter by letter", file: "/samples/s4.mp4", script: "M-I-L-K-S-H-A-K-E", expect: "IRIS 5 gets the letters loosely; Dirisha matches them to the menu", spell: true },
];

/** Fixed replies the crew can sign with one tap. They are signed ahead of time, so pressing them costs nothing. */
export const QUICK_REPLIES = [
  "Please drive to the first window.",
  "Sorry, we are out of that today.",
  "Your food will be ready in two minutes.",
  "Thank you! Have a good day.",
];
