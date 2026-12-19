#!/usr/bin/env node
// Regenerate data/lessons/book<B>/第X課-explain.md from js/data.js.
// Usage: node scripts/etymology/export-md.js <lesson>   e.g. 4_1
const fs = require("fs");
const path = require("path");
const { ROOT, loadData, BOOK_LESSON_NAMES, isStoryStyle } = require("./lesson-data");

function render(lesson, entries) {
  const [book, num] = lesson.split("_");
  const out = [`# 當代中文課程 Book ${book} - 第${BOOK_LESSON_NAMES[Number(num)]}課 生詞詳解\n\n`];
  entries.forEach((e, i) => {
    const lines = [
      `## ${i + 1}. ${e.hanzi} (${e.pinyin}) [${e.hanViet}]`,
      "",
      `- **Ý nghĩa:** ${e.meaning}`,
      `- **Tổng quan:** ${e.summary}`,
      "- **Phân tích chữ Hán:**",
    ];
    for (const c of e.characters || []) {
      if (isStoryStyle(c)) {
        lines.push(`  - **${c.char}** (${c.pinyin}) — ${c.structure}:`);
        lines.push(`    - ${c.story}`);
        lines.push(`    - *Mẹo nhớ:* ${c.mnemonic}`);
        continue;
      }
      lines.push(`  - **${c.char}** (${c.pinyin}):`);
      lines.push(`    - *Cấu tạo:* ${c.structure}`);
      lines.push(`    - *Câu chuyện:* ${c.story}`);
      lines.push(`    - *Mẹo nhớ:* ${c.mnemonic}`);
    }
    if (e.example) {
      lines.push("- **Ví dụ:**");
      lines.push(`  - **Hán tự:** ${e.example.hanzi}`);
      lines.push(`  - **Phiên âm:** ${e.example.pinyin}`);
      lines.push(`  - **Dịch nghĩa:** ${e.example.meaning}`);
    }
    lines.push("", "---", "", "");
    out.push(lines.join("\n"));
  });
  return out.join("");
}

function main() {
  const lesson = process.argv[2];
  if (!/^\d+_\d+$/.test(lesson || "")) {
    console.error("usage: export-md.js <book_lesson>, e.g. 4_1");
    process.exit(2);
  }
  const entries = loadData().filter((e) => String(e.lesson) === lesson);
  if (!entries.length) {
    console.error(`no entries for lesson ${lesson}`);
    process.exit(1);
  }
  const [book, num] = lesson.split("_");
  const dir = path.join(ROOT, "data", "lessons", `book${book}`);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `第${BOOK_LESSON_NAMES[Number(num)]}課-explain.md`);
  fs.writeFileSync(file, render(lesson, entries));
  console.log(`wrote ${path.relative(ROOT, file)} (${entries.length} entries)`);
}

main();
