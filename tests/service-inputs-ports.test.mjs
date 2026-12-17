// Guard: the "Service inputs" section of each Blocks 6-10 domain page pings and
// dispatches to each service by port, and the dispatch routes accept only ports
// registered in lib/api/config.ts (registeredServicePorts). The section is a
// client component and must not import the server config, so its ports are a
// copy (components/admin/service-inputs/services.ts); this keeps it in step.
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
const SERVICES_FILE = "components/admin/service-inputs/services.ts";

/** service name → port, from DEFAULTS lines like `  key: "http://127.0.0.1:8135",  // vendor-due-diligence-svc ...` */
function configPorts() {
  const ports = new Map();
  for (const m of read("lib/api/config.ts").matchAll(/^\s+\w+:\s+"http:\/\/127\.0\.0\.1:(\d+)",\s*\/\/\s*([\w-]+)/gm)) {
    ports.set(m[2], Number(m[1]));
  }
  return ports;
}

test("every service input uses its service's registered port", () => {
  const ports = configPorts();
  const entries = [...read(SERVICES_FILE).matchAll(/name:\s*"([\w-]+)",\s*port:\s*(\d+)/g)];
  assert.ok(entries.length >= 37, `expected the Blocks 6-10 entries, found ${entries.length}`);
  const drift = entries
    .filter(([, name, port]) => ports.get(name) !== Number(port))
    .map(([, name, port]) => `${name}: page ${port}, config ${ports.get(name) ?? "not registered"}`);
  assert.deepEqual(drift, []);
});

test("no service description quotes a port number", () => {
  assert.doesNotMatch(read(SERVICES_FILE), /description:\s*"[^"]*\bport (remapped to )?\d{4}/);
});

const PAGES = { "Block 6": "legal", "Block 7": "tax", "Block 8": "intelligence", "Block 9": "security", "Block 10": "integration" };

test("each block's services sit on its own domain page", () => {
  const blocks = {};
  for (const [, block, name] of read(SERVICES_FILE).matchAll(/block:\s*"(Block \d+)",\s*domain:\s*"[^"]*",\s*name:\s*"([\w-]+)"/g)) {
    (blocks[block] ??= []).push(name);
  }
  assert.deepEqual(
    Object.fromEntries(Object.entries(blocks).map(([b, n]) => [b, n.length])),
    { "Block 6": 11, "Block 7": 9, "Block 8": 7, "Block 9": 4, "Block 10": 6 },
  );
  assert.ok(blocks["Block 8"].includes("migration-integrity-svc"), "migration-integrity is a Block 8 service");
  for (const page of Object.values(PAGES)) {
    assert.match(read(`app/admin/${page}/page.tsx`), new RegExp(`<DomainServiceInputs domain="${page}" />`), `${page} page has no service inputs`);
  }
});

test("the stand-alone Service Inputs page and its menu entries are gone", () => {
  assert.equal(fs.existsSync(path.join(ROOT, "app/admin/service-inputs/page.tsx")), false);
  assert.doesNotMatch(read("lib/constants.ts"), /\/admin\/service-inputs/);
});
