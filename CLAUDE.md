# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A static, build-free web app (GitHub Pages, served from the repo root) for studying Traditional Chinese vocabulary for TOCFL Band A and the 當代中文課程 textbooks (Books 2–4). Each word carries a per-character etymology breakdown written in **Vietnamese**. UI text, comments in older code, and all learner-facing content are Vietnamese. Pronunciation uses the browser Web Speech API (`zh-TW`).

## Commands

```bash
npm install          # only needed for the local server (express, cors)
npm start            # node server.js → http://localhost:3000 (same as `npm run dev`)
npm run validate     # `node -c` syntax check of every js/*.js file and server.js
```

There is no bundler, linter, or test suite. `npm run validate` is the only automated gate for app code. Opening `index.html` directly in a browser also works; the server is only required for the "AI import / add word" features that write back to `js/data.js`.

Etymology content tooling (Node scripts in `scripts/etymology/`, lesson keys look like `4_1`):

```bash
node scripts/etymology/apply-lesson.js <lesson> <drafts-dir>     # build a lesson from drafts/batch-N.json into js/data.js
node scripts/etymology/restyle-chars.js <book> <drafts-dir>      # replace char analyses book-wide with story-style rewrites
node scripts/etymology/verify-lesson.js <lesson> [--base <ref>] [--changed 4_2,4_3]  # check one lesson against the writing standard; exit 1 on failure
node scripts/etymology/export-md.js <lesson>                     # regenerate data/lessons/book<B>/第X課-explain.md from data.js
python3 scripts/etymology/shuowen-check.py <lesson> [--table out.md]  # verify 說文解字 quotations exist verbatim
```

`shuowen-check.py` needs `data/shuowen/vol01.txt … vol14.txt`, which are gitignored (local only). Drafts directories conventionally live under `plans/<plan-dir>/drafts/`, also gitignored.

## Architecture

**No modules, load order matters.** `index.html` is the whole SPA and loads plain scripts in this order: `js/data.js` → `js/mindmaps.js` → `js/srs.js` → `js/app.js` → `js/mindmap.js` → `js/ai-import.js`. They communicate through globals (`LESSON_DATA`, `window.LESSON_MINDMAPS`, `window.SRS`). Styles are `css/style.css` (design system, light/dark themes) overridden by `css/refresh.css`.

**`js/data.js` is the database.** It is exactly `const LESSON_DATA = ` + `JSON.stringify(data, null, 2)` + `;\n` (~52k lines, ~1.9k entries). Do not hand-edit it with ad-hoc formatting: scripts parse it as JSON between the first `[` and last `]` and re-serialize it, and `verify-lesson.js` diffs it against git to ensure only the target lesson changed. Prefer the `scripts/etymology/lesson-data.js` helpers (`loadData`/`saveData`). Entry shape:

```
{ id, hanzi, pinyin, hanViet, meaning, lesson,
  characters: [{ char, pinyin, structure, story, mnemonic }],
  summary, example: { hanzi, pinyin, meaning } }
```

Optional `part` (1 生詞一, 2 生詞二, 3 word from the lesson text missing from the book's lists, 4 extra word from another edition) and `bookNo` (number in the book's list) tag a lesson's entries by textbook section; `app.js` then lists that lesson in book order with a part filter (currently Book 4 lessons 1–8, checked against the printed 2019 edition — lessons 9–12 come from a crawl of a different edition and 4_10, 4_11 differ noticeably from it; 4_8 also differed, so its old entries are now part 4). Existing ids never change when entries are re-tagged or added, because study progress is keyed by id.

**Lesson keys and id schemes are mixed by source** (and `app.js` branches on them, e.g. `lessonTag()`):

| Source | `lesson` value | id pattern |
|---|---|---|
| Book 2 | number `3`–`15` | `l3-01` |
| Book 3 / Book 4 | string `"3_1"`…`"3_12"`, `"4_1"`… | `b3_7-04`, `b4_1-12` (assigned in lesson order) |
| Mock tests | `"Mock1"`, `"Mock2"` | `Mock1-…` |
| TOCFL A1 topics | `"A1_<topic>"` | `A1_<topic>-…` |

Adding a new lesson also requires an `<option value="4_5">` in the `#lesson-select` optgroup in `index.html`.

**Two etymology writing standards coexist** (enforced in `scripts/etymology/lesson-data.js`):
- *Scholarly style* (Book 3 and earlier): `structure` starts with a Lục thư label (tượng hình / hội ý / hình thanh …); hình thanh must name the phonetic part with `*pinyin*`. May quote 說文 ("Thuyết văn: “…”").
- *Story style* (Book 4 onward): `structure` is a short component formula like `冫 (băng) + 令 (Lệnh)` (≤80 chars), `story` is plain Vietnamese ≤480 chars with no jargon (no Thuyết văn, Lục thư terms, ★), and `mnemonic` ends with `= Hán-Việt (char) — meaning`.

`apply-lesson.js` lets a draft give a character as just `{"char": "X"}` and copies the analysis from canonical lessons (`CANON_ORDER` in `lesson-data.js`; Book 4 only copies from Book 4). When a new lesson becomes canonical, add it to the front of `CANON_ORDER`. `app.js` `formatEtymology()` renders `*pinyin*`, `chỉ âm/biểu âm`, `chỉ nghĩa/biểu ý` specially.

**Mindmaps** are pure data: add a lesson to `window.LESSON_MINDMAPS` in `js/mindmaps.js` (branches of entry ids); `js/mindmap.js` renders the radial SVG. No code change needed.

**`data/lessons/**/*-explain.md`** are generated exports of `data.js` (via `export-md.js`) — regenerate rather than edit. `*-生詞.md` files are source vocabulary lists.

**Local server (`server.js`)** serves the repo statically and exposes `POST /api/append-lesson`, `POST /api/append-word`, `GET /api/check-ids`; it appends JSON before the final `];` in `data.js`. On GitHub Pages these writes are unavailable, so `ai-import.js` falls back to copy/download, and user-added words persist in `localStorage` (`tocfl_custom_words`, alongside `tocfl_mastered`, `tocfl_theme` and `tocfl_play_prefs` — quiz/matching auto-next and pinyin toggles).

**Spaced repetition (`js/srs.js`)** is an FSRS-5 scheduler with the 19 published default weights, no DOM; due dates fall on local midnight. Per-word state lives in `localStorage.tocfl_srs` (`{s, d, due, last, reps, lapses}`), with `tocfl_srs_settings` (new words per day) and `tocfl_srs_daily` (today's counts). The "Ôn tập" tab calls `SRS.review(id, grade, now, {countNew: true})` (counts toward the daily new-word limit); Flashcard know/don't-know and Quiz answers call `SRS.practice(id, grade)`, which only records new, due or failed cards so extra practice cannot stretch intervals. `importAll` validates the file and keeps the previous progress in `tocfl_srs_backup`. The character hub (click a glyph in the word modal) and quiz distractors share one index built in `app.js` from `characters[].structure` (CJK glyph followed by `(` = a component).

## Workflow conventions

- Content work for a lesson typically: draft batches → `apply-lesson.js` → `verify-lesson.js` (must exit 0) → `shuowen-check.py` for scholarly-style lessons → `export-md.js`. Commits/PRs are one lesson-set per PR with conventional commit messages (see `git log`).
- `README.md` is partly stale (lists only Books 2–3 and older counts); trust `js/data.js` and `index.html`.
