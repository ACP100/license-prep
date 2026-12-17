#!/usr/bin/env node
// nec — the git-style NEC licence prep app, in your terminal.
// Runs straight from TypeScript on Node 23.6+ (no build step): `node cli/nec.ts status`.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import CURATED from "../src/data/questions.ts";
import BANK from "../src/data/bankQuestions.json" with { type: "json" };
import TOPICS from "../src/data/topics.ts";

type Q = (typeof CURATED)[number];
const QUESTIONS = [...CURATED, ...(BANK as Q[])]; // curated set + ACP100/nec-question-bank (deduplicated)
interface Answer { id: string; t: number; ok: boolean; at: number }
interface Session { at: number; kind: "practice" | "mock"; right: number; total: number; secs: number; byTopic?: number[] }
interface Progress { answers: Answer[]; sessions: Session[] }

const EXAM = new Date("2027-01-04T09:00:00+05:45");
const PASS = 50;
const SLUG = ["electrical", "digital-logic", "programming", "computer-org", "networks", "toc-graphics", "dsa-db-os", "software-eng", "ai-neural", "project-planning"];
const L = "ABCD";

// ---------- output ----------
const color = process.stdout.isTTY && !process.env.NO_COLOR;
const sty = (code: string) => (s: string | number) => (color ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const bold = sty("1"), dim = sty("38;5;245"), green = sty("38;5;77"), red = sty("38;5;203");
const yellow = sty("38;5;178"), purple = sty("38;5;141"), blue = sty("38;5;75"), orange = sty("38;5;209");
const addBg = sty("48;5;22;38;5;157"), delBg = sty("48;5;52;38;5;217");
const W = Math.min(process.stdout.columns || 90, 96);
const out = (s = "") => process.stdout.write(s + "\n");
const visible = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").length;
const pad = (s: string, n: number) => s + " ".repeat(Math.max(0, n - visible(s)));
const bar = (frac: number, n: number, on = green) => on("█".repeat(Math.round(frac * n))) + dim("░".repeat(n - Math.round(frac * n)));
const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);
function wrap(text: string, indent = "  "): string {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      if (line && (indent + line + " " + word).length > W) { lines.push(indent + line); line = word; }
      else line = line ? line + " " + word : word;
    }
    lines.push(indent + line);
  }
  return lines.join("\n");
}

// ---------- storage ----------
const HOME = process.env.NEC_HOME || join(homedir(), ".nec-licence");
const FILE = join(HOME, "progress.json");
function load(): Progress {
  try { return JSON.parse(readFileSync(FILE, "utf8")); } catch { return { answers: [], sessions: [] }; }
}
function save(p: Progress) {
  mkdirSync(HOME, { recursive: true });
  writeFileSync(FILE + ".tmp", JSON.stringify(p));
  renameSync(FILE + ".tmp", FILE); // atomic swap, so a crash mid-write never corrupts progress
}

// ---------- stats ----------
const day = (ms: number) => new Date(ms).toDateString();
function stats(p: Progress) {
  const latest = new Map<string, Answer>();
  for (const a of p.answers) latest.set(a.id, a);
  const lastMock = [...p.sessions].reverse().find((s) => s.kind === "mock");
  const chapters = TOPICS.map((topic, i) => {
    const pool = QUESTIONS.filter((q) => q.t === topic.id);
    const seen = pool.filter((q) => latest.has(q.id));
    const right = seen.filter((q) => latest.get(q.id)!.ok).length;
    const cov = seen.length / pool.length, acc = seen.length ? right / seen.length : 0;
    const status = !seen.length ? "new" : seen.length >= 10 && acc < 0.5 ? "failing" : acc >= 0.7 && cov >= 0.6 ? "merged" : acc >= 0.7 ? "almost" : "open";
    return { i, topic, branch: `ch${String(topic.id).padStart(2, "0")}/${SLUG[i]}`, total: pool.length, seen: seen.length, right, cov, acc, status, mock: lastMock?.byTopic?.[i] };
  });
  const days = new Set(p.answers.map((a) => day(a.at)));
  let streak = 0;
  const d = new Date();
  if (!days.has(day(d.getTime()))) d.setDate(d.getDate() - 1); // today not studied yet: streak still alive from yesterday
  while (days.has(day(d.getTime()))) { streak++; d.setDate(d.getDate() - 1); }
  const failing = new Set([...latest.values()].filter((a) => !a.ok).map((a) => a.id));
  return { latest, chapters, streak, failing, lastMock, predicted: Math.round(chapters.reduce((s, c) => s + 10 * c.acc, 0)) };
}
const BADGE: Record<string, (s: string) => string> = {
  merged: () => purple("● merged"), almost: () => yellow("◐ almost"), open: () => green("○ open"), failing: () => red("✕ failing"), new: () => dim("· new"),
};

// ---------- input ----------
// Line-based reader that also works with piped stdin (lines are buffered, never dropped).
const rl = createInterface({ input: process.stdin, terminal: false });
const lines = rl[Symbol.asyncIterator]();
async function ask(prompt: string): Promise<string | null> {
  process.stdout.write(prompt);
  const r = await lines.next();
  return r.done ? null : r.value.trim().toLowerCase();
}
async function pick(prompt: string, extra: string[]): Promise<string | null> {
  for (;;) {
    const a = await ask(prompt);
    if (a === null) return null;
    const n = "1234".indexOf(a);
    if (n >= 0) return L[n].toLowerCase();
    if (a.length === 1 && "abcd".includes(a)) return a;
    if (extra.includes(a)) return a;
    out(dim(`  type a, b, c or d${extra.length ? " (" + extra.join(", ") + ")" : ""}`));
  }
}
function header(q: Q, n: number, total: number) {
  const ch = TOPICS.findIndex((t) => t.id === q.t);
  const tag = q.occurrences[0]?.label;
  out();
  out(dim(`── ${n}/${total} · ch${String(q.t).padStart(2, "0")}/${SLUG[ch]} · ${q.sub}${tag ? " · " + tag : ""} `.padEnd(W, "─")));
  out(wrap(bold(q.text)));
  q.options.forEach((o, i) => out(wrap(`${blue(L[i])}  ${o}`, "   ").replace(/^ {3}/, "   ")));
}
const shuffle = <T,>(a: T[]) => { const c = [...a]; for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; } return c; };
const hash = (ms: number) => (ms >>> 0).toString(16).padStart(8, "0").slice(-7);

// ---------- commands ----------
function status() {
  const p = load(), s = stats(p);
  const daysLeft = Math.max(0, Math.ceil((EXAM.getTime() - Date.now()) / 86400000));
  const seen = s.chapters.reduce((a, c) => a + c.seen, 0), right = s.chapters.reduce((a, c) => a + c.right, 0);
  out();
  out(`${dim("you /")} ${bold("nec-licence")}   ${dim("release")} v1.0-licensed ${dim("·")} ${orange(daysLeft + " days")} ${dim("to 4 Jan 2027")}`);
  out();
  out(`  ${bold("Predicted score")}  ${bar(s.predicted / 100, 30, s.predicted >= PASS ? green : red)} ${bold(s.predicted)}${dim("/100 · pass " + PASS)}`);
  out(`  ${dim("answered")} ${seen}/${QUESTIONS.length} ${dim("·")} ${pct(right, seen)}% ${dim("right ·")} ${s.streak} ${dim("day streak ·")} ${s.failing.size} ${dim("failing tests")}`);
  out();
  out(dim("  " + pad("BRANCH", 24) + pad("ANSWERED", 22) + pad("CORRECT", 9) + pad("MOCK", 7) + "STATUS"));
  for (const c of s.chapters) {
    const corr = c.seen ? (c.acc < 0.5 ? red : (x: string) => x)(`${Math.round(c.acc * 100)}%`) : dim("—");
    out("  " + pad(blue(c.branch), 24) + pad(`${bar(c.cov, 10)} ${dim(`${c.seen}/${c.total}`)}`, 22) + pad(corr, 9) + pad(c.mock === undefined ? dim("—") : `${c.mock}/10`, 7) + BADGE[c.status](""));
  }
  out();
  heatmap(p);
  const weakest = [...s.chapters].sort((a, b) => (a.status === "failing" ? -1 : 0) - (b.status === "failing" ? -1 : 0) || a.acc * a.cov - b.acc * b.cov)[0];
  out();
  out(`  ${dim("next:")} ${green("nec practice " + weakest.topic.id)}  ${dim(`# ${weakest.branch} is ${weakest.status}`)}`);
  out();
}

function heatmap(p: Progress) {
  const counts = new Map<string, number>();
  for (const a of p.answers) counts.set(day(a.at), (counts.get(day(a.at)) || 0) + 1);
  const shades = [dim("·"), sty("38;5;22")("■"), sty("38;5;28")("■"), sty("38;5;34")("■"), sty("38;5;77")("■")];
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const start = new Date(today); start.setDate(start.getDate() - today.getDay() - 7 * 15); // 16 weeks, Sunday-aligned
  out(`  ${bold("Contributions")} ${dim("· last 16 weeks")}`);
  ["Sun", "", "Tue", "", "Thu", "", "Sat"].forEach((label, row) => {
    let line = "  " + dim(label.padEnd(4));
    for (let w = 0; w < 16; w++) {
      const d = new Date(start); d.setDate(start.getDate() + w * 7 + row);
      if (d > today) { line += "  "; continue; }
      const n = counts.get(day(d.getTime())) || 0;
      line += shades[n === 0 ? 0 : n < 10 ? 1 : n < 25 ? 2 : n < 50 ? 3 : 4] + " ";
    }
    out(line);
  });
}

async function practice(args: string[]) {
  const ch = Number(args.find((a) => /^\d+$/.test(a)));
  const nIdx = args.indexOf("-n");
  const n = nIdx >= 0 ? Math.max(1, Number(args[nIdx + 1]) || 20) : 20;
  if (ch && !TOPICS.some((t) => t.id === ch)) return out(red(`no chapter ${ch} (use 1–10)`));
  const p = load(), s = stats(p);
  const pool = QUESTIONS.filter((q) => !ch || q.t === ch);
  const acc = (q: Q) => s.chapters[q.t - 1].acc * s.chapters[q.t - 1].cov;
  // failing tests first, then unseen questions from the weakest chapters, then the rest
  const failing = shuffle(pool.filter((q) => s.failing.has(q.id)));
  const unseen = shuffle(pool.filter((q) => !s.latest.has(q.id))).sort((a, b) => acc(a) - acc(b));
  const rest = shuffle(pool.filter((q) => s.latest.has(q.id) && !s.failing.has(q.id)));
  const queue = [...failing, ...unseen, ...rest].slice(0, n);
  const branch = ch ? s.chapters[ch - 1].branch : "today";
  out();
  out(`${dim("on branch")} ${bold(branch)} ${dim(`· ${queue.length} questions · ${failing.length ? Math.min(failing.length, n) + " failing tests first · " : ""}q to stop`)}`);
  const t0 = Date.now();
  let right = 0, done = 0;
  for (const [i, q] of queue.entries()) {
    header(q, i + 1, queue.length);
    const a = await pick(dim("  stage > "), ["q"]);
    if (a === null || a === "q") break;
    const picked = L.indexOf(a.toUpperCase()), ok = picked === q.answer;
    p.answers.push({ id: q.id, t: q.t, ok, at: Date.now() });
    done++; if (ok) right++;
    if (ok) out("  " + addBg(` ✓ merged cleanly  + (${L[q.answer]}) ${q.options[q.answer]} `.slice(0, W - 2)));
    else {
      out(red("  CONFLICT: your answer vs answer key"));
      out("  " + delBg(` - (${L[picked]}) ${q.options[picked]} `.slice(0, W - 2)));
      out("  " + addBg(` + (${L[q.answer]}) ${q.options[q.answer]} `.slice(0, W - 2)));
    }
    if (q.explanation) out(wrap(dim(q.explanation.replace(/\*\*/g, ""))));
    save(p); // save after every answer so quitting loses nothing
  }
  if (!done) return out(dim("\nnothing committed"));
  p.sessions.push({ at: Date.now(), kind: "practice", right, total: done, secs: Math.round((Date.now() - t0) / 1000) });
  save(p);
  out();
  out(`${dim("$ git push origin " + branch)}`);
  out(`${bold(`pushed ${right}/${done} clean`)} ${dim(`· ${done - right} conflicts added to failing tests`)}`);
  out(dim("run `nec status` to see your progress"));
}

async function mock() {
  const p = load();
  const picked = shuffle(TOPICS.flatMap((t) => shuffle(QUESTIONS.filter((q) => q.t === t.id)).slice(0, 10)));
  const LIMIT = 2 * 60 * 60 * 1000, t0 = Date.now();
  const answers = new Map<string, number>();
  out();
  out(`${bold("mock exam")} ${dim(`· ${picked.length} questions · 2 h · pass ${PASS} · s to skip, q to submit early`)}`);
  for (const [i, q] of picked.entries()) {
    const left = LIMIT - (Date.now() - t0);
    if (left <= 0) { out(red("\ntime is up, submitting")); break; }
    header(q, i + 1, picked.length);
    const hms = new Date(left).toISOString().slice(11, 19);
    const a = await pick(dim(`  [${hms}] > `), ["s", "q"]);
    if (a === null || a === "q") break;
    if (a !== "s") answers.set(q.id, L.indexOf(a.toUpperCase()));
  }
  const secs = Math.round((Date.now() - t0) / 1000);
  const byTopic = TOPICS.map(() => 0);
  for (const q of picked) {
    const a = answers.get(q.id);
    if (a === undefined) continue;
    const ok = a === q.answer;
    if (ok) byTopic[q.t - 1]++;
    p.answers.push({ id: q.id, t: q.t, ok, at: Date.now() });
  }
  const score = byTopic.reduce((a, b) => a + b, 0);
  const prev = [...p.sessions].reverse().find((s) => s.kind === "mock");
  p.sessions.push({ at: Date.now(), kind: "mock", right: score, total: picked.length, secs, byTopic });
  save(p);
  out();
  out(bold(`mock #${p.sessions.filter((s) => s.kind === "mock").length} · ${answers.size} answered in ${Math.floor(secs / 60)} min`));
  TOPICS.forEach((t, i) => {
    const s = byTopic[i], d = prev?.byTopic ? s - prev.byTopic[i] : 0;
    const mark = s >= 6 ? green("✓") : s === 5 ? yellow("!") : red("✕");
    out(`  ${mark} ${pad(stats(p).chapters[i].branch, 24)} ${bold(s)}${dim("/10")} ${d > 0 ? green("▲" + d) : d < 0 ? red("▼" + -d) : ""}`);
  });
  const pass = score >= PASS;
  out();
  out(`  gate: total ≥ ${PASS}  ${(pass ? green : red)(bold(`${score}  ${pass ? "✓ passed, " + (score - PASS) + " above the line" : "✕ failed, " + (PASS - score) + " short"}`))}`);
}

function log() {
  const p = load();
  if (!p.sessions.length) return out(dim("no commits yet · try `nec practice`"));
  for (const s of [...p.sessions].reverse().slice(0, 20)) {
    const when = new Date(s.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const msg = s.kind === "mock"
      ? (s.right >= PASS ? green : red)(`mock ${s.right}/100 ${s.right >= PASS ? "passed" : "failed"}`)
      : `practice ${s.right}/${s.total} clean`;
    out(`${yellow(hash(s.at))} ${msg} ${dim(`· ${when} · ${Math.round(s.secs / 60)} min`)}`);
  }
}

function branch(args: string[]) {
  const ch = Number(args[0]);
  if (!TOPICS.some((t) => t.id === ch)) return out(red("usage: nec branch <1-10>"));
  const s = stats(load()), c = s.chapters[ch - 1];
  out();
  out(`${bold(c.branch)}  ${BADGE[c.status]("")}  ${dim(c.topic.code + " · " + c.topic.name)}`);
  out();
  out(dim("  " + pad("FILE", 10) + pad("ANSWERED", 22) + pad("CORRECT", 9) + "FAILING"));
  const subs = [...new Set(QUESTIONS.filter((q) => q.t === ch).map((q) => q.sub))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  for (const sub of subs) {
    const pool = QUESTIONS.filter((q) => q.t === ch && q.sub === sub);
    const seen = pool.filter((q) => s.latest.has(q.id)), right = seen.filter((q) => s.latest.get(q.id)!.ok).length;
    const fails = pool.filter((q) => s.failing.has(q.id)).length;
    out("  " + pad(blue(sub), 10) + pad(`${bar(seen.length / pool.length, 10)} ${dim(`${seen.length}/${pool.length}`)}`, 22) + pad(seen.length ? `${pct(right, seen.length)}%` : dim("—"), 9) + (fails ? red(`✕ ${fails}`) : dim("—")));
  }
  out();
  out(`  ${dim("next:")} ${green("nec practice " + ch)}`);
}

function help() {
  out(`
${bold("nec")} ${dim("— NEC Computer Engineering licence prep, git-style")}

  ${green("nec status")}             overview: predicted score, branches, streak
  ${green("nec practice")} ${dim("[ch] [-n 20]")}  answer questions; wrong ones become failing tests
  ${green("nec branch")} ${dim("<ch>")}        one chapter by subtopic
  ${green("nec mock")}               full 100-question, 2-hour mock exam
  ${green("nec log")}                your sessions and mock runs

  ${dim(`${QUESTIONS.length} questions · progress saved in ${FILE}`)}
`);
}

const [cmd = "status", ...args] = process.argv.slice(2);
const run: Record<string, (a: string[]) => unknown> = { status, s: status, practice, p: practice, mock, log, branch, b: branch, help, "-h": help, "--help": help };
await (run[cmd] ?? (() => { out(red(`unknown command: ${cmd}`)); help(); process.exitCode = 1; }))(args);
rl.close();
