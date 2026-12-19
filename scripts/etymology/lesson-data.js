// Shared helpers for reading and writing LESSON_DATA in js/data.js.
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const DATA_JS = path.join(ROOT, "js", "data.js");
const HEADER = "const LESSON_DATA = ";

function parseData(text) {
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  return JSON.parse(text.slice(start, end + 1));
}

function loadData() {
  return parseData(fs.readFileSync(DATA_JS, "utf8"));
}

// data.js is "const LESSON_DATA = " + JSON.stringify(data, null, 2) + ";\n"
function serialize(data) {
  return HEADER + JSON.stringify(data, null, 2) + ";\n";
}

function saveData(data) {
  fs.writeFileSync(DATA_JS, serialize(data));
}

// Lesson keys whose character analyses are canonical, highest priority first.
// A lesson is canonical for itself and everything after it in this order.
const CANON_ORDER = ["4_4", "4_3", "4_2", "4_1", "3_9", "3_8", "3_7", "3_6"];

function canonicalLessonsFor(lesson) {
  const i = CANON_ORDER.indexOf(lesson);
  return i === -1 ? CANON_ORDER.slice() : CANON_ORDER.slice(i + 1);
}

const LABEL = /^(Chữ )?(tượng hình|chỉ sự|hội ý|hình thanh|giả tá|chuyển chú)/i;
const PHONETIC = /(chỉ âm|biểu âm)/;
const ITALIC_PINYIN = /\*[a-zA-Zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü ]+\*/;

// Structural standard for one character analysis: a Lục thư label, and for
// hình thanh a named phonetic part with its *pinyin*.
function standardProblems(c) {
  const s = c.structure || "";
  const out = [];
  if (!LABEL.test(s)) out.push("structure lacks a Lục thư label");
  if (/^(Chữ )?hình thanh/i.test(s) && !(PHONETIC.test(s) && ITALIC_PINYIN.test(s))) out.push("hình thanh without named phonetic + *pinyin*");
  return out;
}

// Map char -> {char,pinyin,structure,story,mnemonic,from} from the canonical
// lessons, first hit by priority (lesson order, then entry order). Analyses
// below the standard are skipped, so such chars must be written anew.
function canonicalChars(data, lessons) {
  const map = new Map();
  for (const lesson of lessons) {
    for (const e of data) {
      if (String(e.lesson) !== lesson) continue;
      for (const c of e.characters || []) {
        if (!map.has(c.char) && !standardProblems(c).length) map.set(c.char, { ...c, from: e.id });
      }
    }
  }
  return map;
}

const BOOK_LESSON_NAMES = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二", "十三", "十四", "十五"];

module.exports = { standardProblems, ROOT, DATA_JS, loadData, parseData, saveData, serialize, CANON_ORDER, canonicalLessonsFor, canonicalChars, BOOK_LESSON_NAMES };
