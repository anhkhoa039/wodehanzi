#!/usr/bin/env node
// Build a lesson's entries from draft batches and write them into js/data.js.
// Usage: node scripts/etymology/apply-lesson.js <lesson> <drafts-dir>
//
// Drafts: <drafts-dir>/batch-*.json, each a JSON array of entries in lesson
// order: {hanzi, pinyin, hanViet, meaning, characters[], summary, example}.
// A character given as {"char": "X"} (optionally with "pinyin") is copied from
// the canonical analysis: earlier canonical lessons first, then the first full
// analysis of X inside this lesson's drafts. Ids are assigned in order as
// b<book>_<lesson>-NN. All entries of other lessons stay byte-identical.
const fs = require("fs");
const path = require("path");
const { loadData, saveData, canonicalLessonsFor, canonicalChars } = require("./lesson-data");

const FIELDS = ["structure", "story", "mnemonic"];

function readDrafts(dir) {
  const files = fs.readdirSync(dir).filter((f) => /^batch-\d+\.json$/.test(f))
    .sort((a, b) => parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10));
  if (!files.length) throw new Error(`no batch-*.json in ${dir}`);
  return files.flatMap((f) => {
    const arr = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    if (!Array.isArray(arr)) throw new Error(`${f} is not an array`);
    return arr;
  });
}

function main() {
  const [lesson, dir] = process.argv.slice(2);
  if (!/^\d+_\d+$/.test(lesson || "") || !dir) {
    console.error("usage: apply-lesson.js <lesson> <drafts-dir>");
    process.exit(2);
  }
  const data = loadData();
  const canon = canonicalChars(data, canonicalLessonsFor(lesson));
  const drafts = readDrafts(dir);

  // First full analysis of each char inside this lesson's drafts.
  const local = new Map();
  for (const e of drafts) {
    for (const c of e.characters || []) {
      if (FIELDS.every((k) => c[k]) && !local.has(c.char) && !canon.has(c.char)) local.set(c.char, c);
    }
  }

  const [book, num] = lesson.split("_");
  const errors = [];
  let copied = 0, written = 0;
  const entries = drafts.map((e, i) => {
    const id = `b${book}_${num}-${String(i + 1).padStart(2, "0")}`;
    const characters = (e.characters || []).map((c) => {
      const isRef = FIELDS.every((k) => !c[k]);
      if (!isRef) {
        if (canon.has(c.char)) errors.push(`${id} ${c.char}: has a canonical analysis (${canon.get(c.char).from}); give {"char"} only`);
        written++;
        return { char: c.char, pinyin: c.pinyin, structure: c.structure, story: c.story, mnemonic: c.mnemonic };
      }
      const src = canon.get(c.char) || local.get(c.char);
      if (!src) {
        errors.push(`${id} ${c.char}: reference with no canonical or in-lesson analysis`);
        return c;
      }
      copied++;
      return { char: c.char, pinyin: c.pinyin || src.pinyin, structure: src.structure, story: src.story, mnemonic: src.mnemonic };
    });
    return {
      id,
      hanzi: e.hanzi,
      pinyin: e.pinyin,
      hanViet: e.hanViet,
      meaning: e.meaning,
      lesson,
      characters,
      summary: e.summary,
      example: e.example,
    };
  });

  if (errors.length) {
    console.error(errors.join("\n"));
    process.exit(1);
  }

  const first = data.findIndex((e) => String(e.lesson) === lesson);
  const rest = data.filter((e) => String(e.lesson) !== lesson);
  const at = first === -1 ? rest.length : first;
  rest.splice(at, 0, ...entries);
  saveData(rest);
  console.log(`${lesson}: ${entries.length} entries, ${written} chars written, ${copied} copied`);
}

main();
