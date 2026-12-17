// ============================================================================
// JS size budget (D-098 part 2) — route-split guard
// ============================================================================
// Route-level code splitting landed 2026-12-14 (run 65, lane lane/run65-route-
// split): the entry chunk dropped 568 kB -> 304 kB because route pages became
// their own lazy chunks. This gate keeps it that way: a PR that statically
// imports a route page back into the entry graph (or bloats the entry with a
// new heavy dependency) fails here instead of silently undoing D-098.
//
// Baselines are RAW bytes of the chunk files, checked into the script so the
// PR diff shows a deliberate bump. Re-baseline ONLY with evidence in the run
// report (before/after numbers) and never by more than 10% per gate pass.
//
// Usage: node scripts/check-bundle-size.mjs [distDir]
// Exit 0 = within budget, 1 = violation (fails the PR check).
// ============================================================================
import { statSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Baseline from the route-split build (run 65). Keys are filename prefixes —
// content hashes in chunk names change every build, so match by prefix.
const BUDGETS = [
  { prefix: "index-", label: "entry chunk", maxBytes: 320 * 1024 },
  { prefix: "MainTabsShell-", label: "signed-in shell chunk", maxBytes: 120 * 1024 },
  { prefix: "ProjectDetail-", label: "project detail chunk", maxBytes: 90 * 1024 },
];

// Global ceiling: the whole JS payload in ONE chunk must never reappear.
const TOTAL_MAX_BYTES = 1600 * 1024;

function fail(msg) {
  console.error(`::error::bundle size gate FAILED: ${msg}`);
  process.exit(1);
}

const distDir = process.argv[2] || "dist";
let assetsDir;
try {
  assetsDir = join(distDir, "assets");
  readdirSync(assetsDir);
} catch {
  fail(`${assetsDir} not found — run the build before this gate`);
}

const jsFiles = readdirSync(assetsDir).filter((f) => f.endsWith(".js") && !f.endsWith(".js.map"));
if (jsFiles.length === 0) fail(`no .js chunks in ${assetsDir}`);

let total = 0;
const sizes = new Map();
for (const f of jsFiles) {
  const bytes = statSync(join(assetsDir, f)).size;
  sizes.set(f, bytes);
  total += bytes;
}

const failures = [];

for (const b of BUDGETS) {
  const match = jsFiles.filter((f) => f.startsWith(b.prefix));
  if (match.length !== 1) {
    failures.push(
      `expected exactly one chunk matching '${b.prefix}' (${b.label}), found ${match.length}: ${match.join(", ") || "none"}`
    );
    continue;
  }
  const bytes = sizes.get(match[0]);
  if (bytes > b.maxBytes) {
    failures.push(
      `${b.label} (${match[0]}) is ${(bytes / 1024).toFixed(1)} kB, budget ${(b.maxBytes / 1024).toFixed(0)} kB (+${((bytes - b.maxBytes) / 1024).toFixed(1)})`
    );
  } else {
    console.log(
      `size budget ok: ${b.label} ${match[0]} = ${(bytes / 1024).toFixed(1)} kB / ${(b.maxBytes / 1024).toFixed(0)} kB`
    );
  }
}

if (total > TOTAL_MAX_BYTES) {
  failures.push(
    `total JS payload ${(total / 1024).toFixed(1)} kB over the single-chunk ceiling ${(TOTAL_MAX_BYTES / 1024).toFixed(0)} kB — a route chunk has collapsed back into the entry`
  );
} else {
  console.log(`size budget ok: total JS ${(total / 1024).toFixed(1)} kB / ${(TOTAL_MAX_BYTES / 1024).toFixed(0)} kB across ${jsFiles.length} chunks`);
}

if (failures.length > 0) {
  for (const f of failures) console.error(`::error::- ${f}`);
  process.exit(1);
}
console.log("bundle size gate: clean");
