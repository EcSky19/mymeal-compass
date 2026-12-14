export const APP_NAME = "MyMeal Compass";

/**
 * First name to personalise the app title with, or null when we don't have a real one.
 * Email signups get the email's local part as a placeholder display name, so that is ignored.
 */
export function firstName(displayName: string | null | undefined, email?: string | null): string | null {
  const name = displayName?.trim();
  if (!name) return null;
  const local = email?.split("@")[0]?.trim().toLowerCase();
  if (local && name.toLowerCase() === local) return null;
  const first = name.split(/\s+/)[0].replace(/[^\p{L}\p{M}'’-]/gu, "");
  if (!first) return null;
  return first.charAt(0).toLocaleUpperCase() + first.slice(1);
}

/** "Bob" -> "Bob's", "James" -> "James'" (one consistent style: bare apostrophe after a final s). */
export function possessive(name: string): string {
  return /s$/i.test(name) ? `${name}’` : `${name}’s`;
}

/** "Bob’s Meal Compass" once we know the user's first name, otherwise "MyMeal Compass". */
export function brandName(displayName: string | null | undefined, email?: string | null): string {
  const first = firstName(displayName, email);
  return first ? `${possessive(first)} Meal Compass` : APP_NAME;
}

/** "Bob’s" when we know the user's first name, otherwise null (use APP_NAME). */
export function brandOwner(displayName: string | null | undefined, email?: string | null): string | null {
  const first = firstName(displayName, email);
  return first ? possessive(first) : null;
}
