import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const run = (home: string, args: string[], input = "") =>
  execFileSync("node", [join(import.meta.dirname, "nec.ts"), ...args], { input, env: { ...process.env, NEC_HOME: home, NO_COLOR: "1" } }).toString();

test("practice saves answers and status shows them", () => {
  const home = mkdtempSync(join(tmpdir(), "nec-"));
  run(home, ["practice", "4", "-n", "3"], "a\nb\nzz\nc\n");
  const p = JSON.parse(readFileSync(join(home, "progress.json"), "utf8"));
  assert.equal(p.answers.length, 3);
  assert.ok(p.answers.every((a: { t: number }) => a.t === 4));
  assert.equal(p.sessions[0].total, 3);
  assert.match(run(home, ["status"]), /ch04\/computer-org\s+\S+ 3\/\d+/);
});

test("quitting a mock early still records a scored run", () => {
  const home = mkdtempSync(join(tmpdir(), "nec-"));
  run(home, ["mock"], "q\n");
  const p = JSON.parse(readFileSync(join(home, "progress.json"), "utf8"));
  assert.equal(p.sessions[0].kind, "mock");
  assert.equal(p.sessions[0].byTopic.length, 10);
});
