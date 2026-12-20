import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/lib/browserLifecycleDiagnostics.ts", import.meta.url), "utf8");
const entry = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");

for (const event of ["visibilitychange", "pagehide", "pageshow", "beforeunload"]) {
  assert.ok(source.includes(event), `lifecycle diagnostic must record ${event}`);
}
assert.ok(source.includes("event.persisted"), "diagnostic must record BFCache restoration state");
assert.ok(source.includes("navigationType"), "diagnostic must record browser navigation type");
assert.ok(source.includes("MAX_RECORDS"), "diagnostic log must be bounded");
assert.ok(source.includes("sessionStorage"), "diagnostic log must survive same-tab document reloads");
assert.ok(!source.includes("location.href"), "diagnostic must not record full URLs");
assert.ok(!source.includes("localStorage"), "diagnostic must not read account or application storage");
assert.ok(entry.includes("installBrowserLifecycleDiagnostics"), "diagnostics must be installed at application startup");
console.log("Browser lifecycle diagnostics regression passed.");
