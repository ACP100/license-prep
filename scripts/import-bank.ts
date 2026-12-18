// Converts ACP100/nec-question-bank into the app's Question shape, skipping questions already in questions.ts.
// Usage: node scripts/import-bank.ts <path/to/nec-computer-engineering-questions.json>
import { readFileSync, writeFileSync } from "node:fs";
import { curated as CURATED } from "../src/data/questions.ts";

const SOURCE: Record<string, string> = {
  NEC_BOOK_ASOJH_2080: "Asoj 2080",
  NEC_BOOK_AASADH_2081: "Ashad 2081",
  NEC_BOOK_CHAITRA_2080: "Chaitra 2080",
  NEC_BOOK_MODEL_SET_COMPUTER: "Model set (computer)",
  NEC_BOOK_MODEL_SET_SOFTWARE: "Model set (software)",
};

interface BankQ { id?: string; chapter: number; question: string; options: string[]; answer_index: number; explanation?: string; is_pyq?: boolean; year?: number | null; source_tag?: string }

const file = process.argv[2];
if (!file) throw new Error("usage: node scripts/import-bank.ts <bank.json>");
const bank: { chapters: { questions: BankQ[] }[] } = JSON.parse(readFileSync(file, "utf8"));
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const seen = new Set(CURATED.map((q) => norm(q.text)));

const out = [];
for (const [i, q] of bank.chapters.flatMap((c) => c.questions).entries()) {
  const key = norm(q.question);
  if (seen.has(key) || q.options.length < 2 || !(q.answer_index in q.options)) continue;
  seen.add(key);
  out.push({
    id: q.id ?? `bank-${q.chapter}-${i}`,
    t: q.chapter,
    sub: "other",
    text: q.question.trim(),
    options: q.options.map((o) => o.trim()),
    answer: q.answer_index,
    explanation: (q.explanation ?? "").replace(/^\s*\*\s+/, "").replace(/\*\*/g, "").trim(),
    occurrences: q.is_pyq
      ? [{ source: SOURCE[q.source_tag ?? ""] ?? "Past paper", label: `${SOURCE[q.source_tag ?? ""] ?? "Past paper"} · from the question bank` }]
      : [{ source: "Question bank", label: "Question bank" }],
  });
}
writeFileSync(new URL("../src/data/bankQuestions.json", import.meta.url), JSON.stringify(out));
console.log(`added ${out.length} of ${bank.chapters.flatMap((c) => c.questions).length} (rest were duplicates)`);
