// What a new password must have before the Register form sends it. Firebase's
// own floor is 6 characters; the console asks for more, shown as a live
// checklist under the field.

export type PasswordRule = { key: "length" | "case" | "number"; label: string };

export const PASSWORD_RULES: readonly PasswordRule[] = [
  { key: "length", label: "8+ characters" },
  { key: "case", label: "Upper & lower case" },
  { key: "number", label: "A number" },
];

export const PASSWORD_MIN_LENGTH = 8;

export function passwordChecks(password: string): Record<PasswordRule["key"], boolean> {
  return {
    length: password.length >= PASSWORD_MIN_LENGTH,
    case: /[a-z]/.test(password) && /[A-Z]/.test(password),
    number: /[0-9]/.test(password),
  };
}

export function passwordOk(password: string): boolean {
  const c = passwordChecks(password);
  return c.length && c.case && c.number;
}
