#!/usr/bin/env node
// Replace character analyses with story-style rewrites in every entry of a book.
// Usage: node scripts/etymology/restyle-chars.js <book> <drafts-dir>
//
// Drafts: <drafts-dir>/batch-*.json, each a JSON array of
// {char, structure, story, mnemonic}. Every occurrence of a char in the book's
// lessons gets the new text (its per-entry pinyin is kept), so one char keeps
// one explanation across the book. Entries of other books stay byte-identical.
const fs = require("fs");
const path = require("path");
const { loadData, saveData, storyProblems } = require("./lesson-data");

function main() {
  const [book, dir] = process.argv.slice(2);
  if (!/^\d+$/.test(book || "") || !dir) {
    console.error("usage: restyle-chars.js <book> <drafts-dir>");
    process.exit(2);
  }
  const files = fs.readdirSync(dir).filter((f) => /^batch-\d+\.json$/.test(f)).sort();
  if (!files.length) throw new Error(`no batch-*.json in ${dir}`);

  const rewrites = new Map();
  const errors = [];
  for (const f of files) {
    for (const r of JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))) {
      if (rewrites.has(r.char)) errors.push(`${f} ${r.char}: duplicate rewrite`);
      for (const p of storyProblems(r)) errors.push(`${f} ${r.char}: ${p}`);
      rewrites.set(r.char, r);
    }
  }
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exit(1);
  }

  const data = loadData();
  let slots = 0;
  const used = new Set();
  for (const e of data) {
    if (!String(e.lesson).startsWith(`${book}_`)) continue;
    e.characters = (e.characters || []).map((c) => {
      const r = rewrites.get(c.char);
      if (!r) return c;
      slots++;
      used.add(c.char);
      return { char: c.char, pinyin: c.pinyin, structure: r.structure, story: r.story, mnemonic: r.mnemonic };
    });
  }
  const unused = [...rewrites.keys()].filter((ch) => !used.has(ch));
  if (unused.length) {
    console.error(`rewrites for chars not in book ${book}: ${unused.join(" ")}`);
    process.exit(1);
  }
  saveData(data);
  console.log(`book ${book}: ${rewrites.size} chars restyled across ${slots} entries`);
}

main();
