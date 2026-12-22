#!/usr/bin/env node
// Check one lesson's explanations against the etymology writing standard.
// Usage: node scripts/etymology/verify-lesson.js <lesson> [--base <git-ref>] [--changed 4_2,4_3]
// --changed lists other lessons allowed to differ from the base (book-wide rewrites).
// Exit 0 when every check passes, 1 otherwise.
const { execFileSync } = require("child_process");
const { ROOT, loadData, parseData, canonicalLessonsFor, standardProblems, isStoryStyle, storyProblems } = require("./lesson-data");

const CJK_IN_PARENS = /\([^)]*[⺀-鿿\u{20000}-\u{3ffff}][^)]*\)/u;
const PLACEHOLDER = /(TODO|TBD|FIXME|\?\?\?|lorem|\[\s*[.…]*\s*\])/i;
const CJK = /[㐀-鿿\u{20000}-\u{3ffff}]/u;

// Patterns such as 一下子...一下子... or the prefix 前- are matched part by part, in order.
function containsInOrder(sentence, hanzi) {
  const parts = hanzi.replace(/[（）()]/g, "").split(/\.{2,}|…+|-/).filter(Boolean);
  let from = 0;
  for (const p of parts) {
    const at = sentence.indexOf(p, from);
    if (at === -1) return false;
    from = at + p.length;
  }
  return true;
}

function main() {
  const args = process.argv.slice(2);
  const lesson = args[0];
  const base = args.includes("--base") ? args[args.indexOf("--base") + 1] : "HEAD";
  const changed = new Set(args.includes("--changed") ? args[args.indexOf("--changed") + 1].split(",") : []);
  changed.add(lesson);
  if (!/^\d+_\d+$/.test(lesson || "")) {
    console.error("usage: verify-lesson.js <lesson> [--base <git-ref>]");
    process.exit(2);
  }
  const data = loadData();
  const entries = data.filter((e) => String(e.lesson) === lesson);
  const errors = [];
  const err = (m) => errors.push(m);
  if (!entries.length) err(`no entries for ${lesson}`);

  // Only this lesson changed relative to the base commit.
  const baseData = parseData(execFileSync("git", ["show", `${base}:js/data.js`], { cwd: ROOT, encoding: "utf8", maxBuffer: 64 << 20 }));
  const others = (d) => d.filter((e) => !changed.has(String(e.lesson))).map((e) => JSON.stringify(e));
  const a = others(baseData), b = others(data);
  if (a.length !== b.length) err(`other-lesson entry count changed: ${a.length} -> ${b.length}`);
  else a.forEach((s, i) => { if (s !== b[i]) err(`other-lesson entry changed at index ${i}: ${JSON.parse(b[i]).id}`); });

  const [book, num] = lesson.split("_");
  entries.forEach((e, i) => {
    const want = `b${book}_${num}-${String(i + 1).padStart(2, "0")}`;
    const id = e.id;
    if (id !== want) err(`${id}: expected id ${want}`);
    for (const k of ["hanzi", "pinyin", "hanViet", "meaning", "summary"]) {
      if (!e[k] || !String(e[k]).trim()) err(`${id}: empty ${k}`);
    }
    if (!e.example || !e.example.hanzi || !e.example.pinyin || !e.example.meaning) err(`${id}: incomplete example`);
    else if (e.hanzi.length > 1 && !containsInOrder(e.example.hanzi, e.hanzi)) err(`${id}: example does not contain ${e.hanzi}`);
    // Repeated characters (叔叔) are analysed once.
    const hanziChars = [...new Set([...e.hanzi].filter((ch) => CJK.test(ch)))];
    const given = (e.characters || []).map((c) => c.char);
    if (JSON.stringify(hanziChars) !== JSON.stringify(given)) err(`${id}: characters [${given.join("")}] != hanzi [${hanziChars.join("")}]`);
    if (!CJK_IN_PARENS.test(e.summary || "")) err(`${id}: summary cites no component in parentheses`);
    for (const c of e.characters || []) {
      const tag = `${id} ${c.char}`;
      for (const k of ["pinyin", "structure", "story", "mnemonic"]) {
        if (!c[k] || !String(c[k]).trim()) err(`${tag}: empty ${k}`);
        else if (PLACEHOLDER.test(c[k])) err(`${tag}: placeholder-like text in ${k}`);
      }
      for (const p of (isStoryStyle(c) ? storyProblems(c) : standardProblems(c))) err(`${tag}: ${p}`);
    }
    for (const k of ["meaning", "summary", "hanViet"]) if (PLACEHOLDER.test(e[k] || "")) err(`${id}: placeholder-like text in ${k}`);
  });

  // One analysis per character across the canonical lessons and this lesson.
  const scope = new Set([lesson, ...canonicalLessonsFor(lesson)]);
  const seen = new Map();
  for (const e of data) {
    if (!scope.has(String(e.lesson))) continue;
    for (const c of e.characters || []) {
      const below = isStoryStyle(c) ? storyProblems(c).length : standardProblems(c).length;
      if (String(e.lesson) !== lesson && below) continue; // superseded older text
      const key = [c.structure, c.story, c.mnemonic].join("\u0000");
      if (!seen.has(c.char)) seen.set(c.char, new Map());
      const m = seen.get(c.char);
      if (!m.has(key)) m.set(key, []);
      m.get(key).push(e.id);
    }
  }
  for (const [ch, m] of seen) {
    if (m.size < 2) continue;
    const ids = [...m.values()];
    if (ids.some((list) => list.some((id) => String(id).startsWith(`b${book}_${num}-`)))) {
      err(`${ch}: ${m.size} different analyses: ${ids.map((l) => l.join(",")).join(" | ")}`);
    }
  }

  const nChars = entries.reduce((n, e) => n + (e.characters || []).length, 0);
  if (errors.length) {
    console.error(`${lesson}: ${errors.length} problem(s)\n` + errors.join("\n"));
    process.exit(1);
  }
  console.log(`${lesson}: OK — ${entries.length} entries, ${nChars} char analyses; other lessons unchanged vs ${base}`);
}

main();
