// Authenticator codes for the demo accounts that hold a TOTP factor, and the
// sign-in code step they trigger.
//
// seed-demo-principals -totp enrols admin@ and legal.counsel@ with the fixed dev
// secret below (RFC 6238: SHA-1, 6 digits, 30-second steps). Two rules of
// identity-context-svc shape this helper:
//   - an account with an ACTIVE factor gets a code step at console sign-in
//     (LOGIN_MFA=enrolled), and the same code verifies a step-up;
//   - a code is accepted once: a second use within the same 30-second step is
//     refused as a replay (totp_last_used_step).
// So every code is taken from a step newer than the last one used for that
// account, and the last step is kept in a file, because several Playwright
// processes (and the probes) sign the same people in.
import { createHmac } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";

const SECRETS: Record<string, string> = {
  "admin@zoikosuite.com": "JBSWY3DPEHPK3PXP", // gitleaks:allow (dev-only demo secret)
  "legal.counsel@zoikosuite.com": "JBSWY3DPEHPK3PXP", // gitleaks:allow
};

const STEP_SECONDS = 30;
const STATE_DIR = join(tmpdir(), "zoiko-e2e-totp");

function base32(secret: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of secret.replace(/=+$/, "").toUpperCase()) {
    const v = alphabet.indexOf(c);
    if (v < 0) throw new Error(`not base32: ${c}`);
    bits += v.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

/** RFC 6238 code for a counter step. */
export function totpAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", base32(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const value = (mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(value).padStart(6, "0");
}

function stateFile(email: string, kind: "step" | "secret" = "step"): string {
  return join(STATE_DIR, `${email.toLowerCase().replace(/[^a-z0-9.@-]/g, "_")}.${kind}`);
}

/**
 * The account's authenticator secret: the seeded demo one, or the one this
 * helper set up at sign-in. Under LOGIN_MFA=required (10 Dec 2026) an account
 * with no authenticator sets one up inside the sign-in; passCodeStep keeps
 * that secret here so later sign-ins and step-ups can make codes. If the file
 * is lost, the account needs an administrator's "Reset second factor".
 */
function secretFor(email: string): string | undefined {
  const seeded = SECRETS[email.toLowerCase()];
  if (seeded) return seeded;
  try {
    return readFileSync(stateFile(email, "secret"), "utf8").trim() || undefined;
  } catch {
    return undefined;
  }
}

export function hasTotp(email: string): boolean {
  return secretFor(email) !== undefined;
}

function lastStep(email: string): number {
  try {
    return Number(readFileSync(stateFile(email), "utf8")) || 0;
  } catch {
    return 0;
  }
}

/**
 * A code nobody has used yet for this account: waits for the next 30-second
 * step when the current one was already spent, then records it.
 */
export async function freshTotp(email: string): Promise<string> {
  const secret = secretFor(email);
  if (!secret) throw new Error(`${email} has no known authenticator secret (set one up at sign-in, or reset it)`);
  mkdirSync(STATE_DIR, { recursive: true });
  for (;;) {
    const step = Math.floor(Date.now() / 1000 / STEP_SECONDS);
    // Leave a second of margin at the end of a step so the code is still current
    // when the service checks it.
    const secondsLeft = STEP_SECONDS - ((Date.now() / 1000) % STEP_SECONDS);
    if (step > lastStep(email) && secondsLeft > 2) {
      writeFileSync(stateFile(email), String(step));
      return totpAt(secret, step);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

/**
 * After the password was submitted: when the console asks for the
 * authenticator code (accounts with a factor), enter a fresh one; when it asks
 * to set an authenticator up (no factor yet, LOGIN_MFA=required), read the
 * secret it shows, keep it, and enter the first code. Returns once the page
 * has left that step (or never entered it).
 */
export async function passCodeStep(page: Page, email: string): Promise<void> {
  const code = page.locator("#code");
  const setupSecret = page.getByTestId("authenticator-secret");
  // Either the console asks for a code (with or without setup), or it has already moved on to /admin.
  const asked = await Promise.race([
    code.waitFor({ state: "visible", timeout: 60_000 }).then(() => true),
    page.waitForURL(/\/admin(\/|\?|$)/, { timeout: 60_000, waitUntil: "commit" }).then(() => false),
  ]).catch(() => false);
  if (!asked) return;
  if (await setupSecret.isVisible()) {
    mkdirSync(STATE_DIR, { recursive: true });
    writeFileSync(stateFile(email, "secret"), (await setupSecret.innerText()).trim());
  }
  await code.fill(await freshTotp(email));
  await page.click('button[type="submit"]');
}

/**
 * Submit a dialog whose service may ask for a fresh second factor. An MFA
 * sign-in counts as fresh for 15 minutes (authorization-svc
 * AUTHZ_SESSION_STEP_UP_MAX_AGE_SECONDS, 900), so the console asks for a code
 * only when the sign-in is older: enter one if asked, then wait for `done`.
 * Returns whether a code was asked for.
 */
export async function submitWithStepUp(dialog: Locator, email: string, done: Locator): Promise<boolean> {
  await dialog.locator('button[type="submit"]').last().click();
  const verify = dialog.getByRole("heading", { name: "Verify it's you" });
  // A refusal stays on the form as an alert; report it instead of timing out.
  const refused = dialog.getByRole("alert");
  const refusal = async (): Promise<never> => {
    throw new Error(`the dialog refused: ${(await refused.first().innerText()).replace(/\s+/g, " ")}`);
  };
  const outcome = await Promise.race([
    verify.waitFor({ state: "visible", timeout: 60_000 }).then(() => "verify" as const),
    done.waitFor({ state: "visible", timeout: 60_000 }).then(() => "done" as const),
    refused.first().waitFor({ state: "visible", timeout: 60_000 }).then(() => "refused" as const),
  ]);
  if (outcome === "refused") await refusal();
  if (outcome === "verify") {
    await dialog.locator("#stepup-code").fill(await freshTotp(email));
    await dialog.locator('button[type="submit"]').last().click();
    const after = await Promise.race([
      done.waitFor({ state: "visible", timeout: 60_000 }).then(() => "done" as const),
      refused.first().waitFor({ state: "visible", timeout: 60_000 }).then(() => "refused" as const),
    ]);
    if (after === "refused") await refusal();
  }
  return outcome === "verify";
}
