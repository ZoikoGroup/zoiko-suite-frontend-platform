// Guard: /admin/service-inputs pings and dispatches to each service by port, and
// the dispatch routes accept only ports registered in lib/api/config.ts
// (registeredServicePorts). The page is a client component and must not import
// the server config, so its ports are a copy; this keeps the copy in step.
// Ports drifted once (14 of 37 after the December port moves) and every ping to
// a stale port was a 400 in the browser.
//
// Run: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

/** service name → port, from DEFAULTS lines like `  key: "http://127.0.0.1:8135",  // vendor-due-diligence-svc ...` */
function configPorts() {
  const ports = new Map();
  for (const m of read("lib/api/config.ts").matchAll(/^\s+\w+:\s+"http:\/\/127\.0\.0\.1:(\d+)",\s*\/\/\s*([\w-]+)/gm)) {
    ports.set(m[2], Number(m[1]));
  }
  return ports;
}

test("every /admin/service-inputs entry uses its service's registered port", () => {
  const ports = configPorts();
  const entries = [...read("app/admin/service-inputs/page.tsx").matchAll(/name:\s*"([\w-]+)",\s*port:\s*(\d+)/g)];
  assert.ok(entries.length >= 37, `expected the Blocks 6-10 entries, found ${entries.length}`);
  const drift = entries
    .filter(([, name, port]) => ports.get(name) !== Number(port))
    .map(([, name, port]) => `${name}: page ${port}, config ${ports.get(name) ?? "not registered"}`);
  assert.deepEqual(drift, []);
});

test("no description on the page quotes a port number", () => {
  assert.doesNotMatch(read("app/admin/service-inputs/page.tsx"), /description:\s*"[^"]*\bport (remapped to )?\d{4}/);
});
