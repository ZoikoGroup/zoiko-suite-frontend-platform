// A principal ID as identity issues it: a UUID (the seeded demo accounts) or a
// ULID (every account created since). The authorization service stores both
// as text, so a form that asks for a person must accept either.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/i;

export function isPrincipalId(value: string): boolean {
  return UUID.test(value) || ULID.test(value);
}
