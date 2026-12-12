#!/usr/bin/env node
// Who may sign in to the ZoikoSuite console with Firebase (lib/firebase).
//
// Signing in to Firebase is not enough: the console lets in only accounts
// carrying the custom claim `zoiko.role`, and only this script (run by an
// administrator with Firebase Admin credentials) sets it.
//
//   node scripts/firebase-users.mjs grant <email> --role "Platform Administrator"
//        [--name "Full Name"] [--principal <uuid>] [--tenant <uuid>] [--entity <uuid>] [--create]
//   node scripts/firebase-users.mjs revoke <email>
//   node scripts/firebase-users.mjs list
//
// grant   Gives an existing Firebase account console access. --create first makes an
//         email/password account (email marked verified) and prints a link where the
//         person sets their own password. People who sign in with Google, Microsoft or
//         Apple sign in once first (they are refused), then you grant them.
// revoke  Removes console access and signs the account out everywhere; open console
//         sessions end within ZOIKO_FIREBASE_RECHECK_SECONDS (default 5 minutes).
// list    Every Firebase account, its sign-in methods and its console role.
//
// Credentials, from the environment or .env.local / .env.production.local here:
//   FIREBASE_PROJECT_ID (or NEXT_PUBLIC_FIREBASE_PROJECT_ID), and
//   FIREBASE_SERVICE_ACCOUNT_JSON (key JSON, raw or base64) or GOOGLE_APPLICATION_CREDENTIALS
//   (a key file path) or Application Default Credentials. FIREBASE_AUTH_EMULATOR_HOST
//   points it at the Auth emulator instead.

import crypto from "node:crypto";
import nextEnv from "@next/env";
import { applicationDefault, cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

nextEnv.loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production", { info: () => {}, error: console.error });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function die(message) {
  console.error(`\n  ${message}\n`);
  process.exit(1);
}

function parse(argv) {
  const [command, ...rest] = argv;
  const positional = [];
  const flags = {};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (!a.startsWith("--")) {
      positional.push(a);
      continue;
    }
    const key = a.slice(2);
    if (key === "create") flags.create = true;
    else {
      const value = rest[++i];
      if (value === undefined || value.startsWith("--")) die(`--${key} needs a value.`);
      flags[key] = value;
    }
  }
  return { command, positional, flags };
}

function auth() {
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) die("Set FIREBASE_PROJECT_ID (or NEXT_PUBLIC_FIREBASE_PROJECT_ID).");
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  const credential = raw
    ? cert(JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8")))
    : process.env.FIREBASE_AUTH_EMULATOR_HOST
      ? undefined
      : applicationDefault();
  return getAuth(initializeApp({ projectId, ...(credential ? { credential } : {}) }));
}

async function findUser(a, email) {
  try {
    return await a.getUserByEmail(email);
  } catch (e) {
    if (e?.code === "auth/user-not-found") return null;
    throw e;
  }
}

async function grant(a, email, flags) {
  const role = flags.role?.trim();
  if (!role) die('Say which role: --role "Platform Administrator".');
  for (const k of ["principal", "tenant", "entity"]) {
    if (flags[k] && !UUID.test(flags[k])) die(`--${k} must be a UUID.`);
  }
  let user = await findUser(a, email);
  let setLink = null;
  if (!user) {
    if (!flags.create) {
      die(
        `No Firebase account for ${email}.\n  For an email/password account, run again with --create.\n  For Google, Microsoft or Apple, ask them to sign in once (they are refused), then grant.`,
      );
    }
    user = await a.createUser({
      email,
      emailVerified: true,
      password: crypto.randomBytes(24).toString("base64url"),
      ...(flags.name ? { displayName: flags.name } : {}),
    });
    setLink = await a.generatePasswordResetLink(email);
  } else {
    // An unverified email/password account may have been registered by someone
    // other than the address's owner: never grant it.
    const password = user.providerData.some((p) => p.providerId === "password");
    if (password && !user.emailVerified) {
      die(
        `${email} has an email/password account whose address was never verified, so it may not belong to them.\n  Delete it in the Firebase console (Authentication > Users), then run again with --create.`,
      );
    }
  }
  const zoiko = {
    role,
    ...(flags.name ? { name: flags.name } : {}),
    ...(flags.principal ? { principalId: flags.principal } : {}),
    ...(flags.tenant ? { tenantId: flags.tenant } : {}),
    ...(flags.entity ? { legalEntityId: flags.entity } : {}),
  };
  await a.setCustomUserClaims(user.uid, { ...(user.customClaims ?? {}), zoiko });
  console.log(`\n  ${email} may now sign in to the console as "${role}" (uid ${user.uid}).`);
  if (setLink) console.log(`\n  Send them this link to set their password (it expires):\n  ${setLink}`);
  else console.log("  If they are signed in already, the new role applies at their next sign-in.");
  console.log("");
}

async function revoke(a, email) {
  const user = await findUser(a, email);
  if (!user) die(`No Firebase account for ${email}.`);
  const { zoiko, ...rest } = user.customClaims ?? {};
  await a.setCustomUserClaims(user.uid, Object.keys(rest).length ? rest : null);
  await a.revokeRefreshTokens(user.uid);
  console.log(
    `\n  ${email} no longer has console access${zoiko ? ` (was "${zoiko.role}")` : ""}.\n  Open console sessions end within ${process.env.ZOIKO_FIREBASE_RECHECK_SECONDS || 300} seconds.\n`,
  );
}

async function list(a) {
  let token;
  const rows = [];
  do {
    const page = await a.listUsers(1000, token);
    for (const u of page.users) {
      rows.push({
        email: u.email ?? "(no email)",
        "sign-in": u.providerData.map((p) => p.providerId.replace(".com", "")).join(", ") || "-",
        "console role": u.customClaims?.zoiko?.role ?? "-",
        disabled: u.disabled ? "yes" : "",
      });
    }
    token = page.pageToken;
  } while (token);
  if (rows.length === 0) console.log("\n  No Firebase accounts yet.\n");
  else console.table(rows);
}

const { command, positional, flags } = parse(process.argv.slice(2));
const email = positional[0]?.trim().toLowerCase();
const a = command && ["grant", "revoke", "list"].includes(command) ? auth() : null;

try {
  if (command === "grant" && email) await grant(a, email, flags);
  else if (command === "revoke" && email) await revoke(a, email);
  else if (command === "list") await list(a);
  else die('Usage: node scripts/firebase-users.mjs grant <email> --role "<role>" [--create] | revoke <email> | list');
} catch (e) {
  die(`${e?.code ?? "error"}: ${e?.message ?? e}`);
}
