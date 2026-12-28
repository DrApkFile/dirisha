export type Size = "small" | "medium" | "large";

export interface MenuItem {
  readonly id: string;
  readonly name: string;
  /** Words a signer's English translation may use for this item, singular form. */
  readonly aliases: readonly string[];
  /** Price in cents. Sized items price per size. */
  readonly price: number | Readonly<Record<Size, number>>;
  /** Extras the crew can honour, e.g. "onions" for "no onions". */
  readonly modifiable?: readonly string[];
}

export const MENU: readonly MenuItem[] = [
  { id: "burger", name: "Burger", aliases: ["burger", "hamburger"], price: 599, modifiable: ["onion", "pickle", "cheese", "tomato", "lettuce", "sauce"] },
  { id: "cheeseburger", name: "Cheeseburger", aliases: ["cheeseburger", "cheese burger"], price: 699, modifiable: ["onion", "pickle", "tomato", "lettuce", "sauce"] },
  { id: "chicken-sandwich", name: "Chicken sandwich", aliases: ["chicken sandwich", "chicken burger"], price: 649, modifiable: ["mayo", "pickle", "lettuce", "sauce"] },
  { id: "nuggets", name: "Chicken nuggets (6)", aliases: ["nugget", "chicken nugget"], price: 499 },
  { id: "veggie-wrap", name: "Veggie wrap", aliases: ["veggie wrap", "vegetable wrap", "wrap"], price: 599, modifiable: ["onion", "tomato", "sauce"] },
  { id: "fries", name: "Fries", aliases: ["fry", "fries", "french fry", "french fries", "chips"], price: { small: 249, medium: 299, large: 349 }, modifiable: ["salt"] },
  { id: "salad", name: "Side salad", aliases: ["salad", "side salad"], price: 349, modifiable: ["dressing", "onion"] },
  { id: "cola", name: "Cola", aliases: ["cola", "coke", "soda", "pop"], price: { small: 179, medium: 199, large: 229 }, modifiable: ["ice"] },
  { id: "water", name: "Bottled water", aliases: ["water"], price: 149 },
  { id: "coffee", name: "Coffee", aliases: ["coffee"], price: { small: 199, medium: 229, large: 259 }, modifiable: ["sugar", "milk", "cream"] },
  { id: "milkshake", name: "Milkshake", aliases: ["milkshake", "milk shake", "shake"], price: { small: 299, medium: 349, large: 399 } },
  { id: "ice-cream", name: "Ice cream cone", aliases: ["ice cream", "cone", "ice cream cone"], price: 199 },
];

export function priceOf(item: MenuItem, size: Size | null): number | null {
  if (typeof item.price === "number") return item.price;
  if (size === null) return null;
  return item.price[size];
}

export function isSized(item: MenuItem): boolean {
  return typeof item.price !== "number";
}
