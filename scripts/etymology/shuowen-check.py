#!/usr/bin/env python3
"""Check that every Shuowen quotation in a lesson exists verbatim in the Shuowen text.

Usage: python3 scripts/etymology/shuowen-check.py <lesson> [--table out.md]

Checked per character analysis (structure + story):
  * "Thuyết văn: “…”" quotations, and any “…” quote that starts with the char
    and a Chinese colon/comma (e.g. “便，安也”);
  * formula fragments inside "(Thuyết văn: …)" such as 从人、更 or 从言丁聲.
Text source: data/shuowen/vol01.txt … vol14.txt (zh.wikisource 說文解字, local only).
Punctuation and wiki markup are ignored when matching. Exit 1 if any fragment is missing.
"""
import html
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
SW_DIR = ROOT / "data" / "shuowen"
PUNCT = re.compile(r"[\s，,。．.、：:；;！!？?「」『』“”‘’\"'（）()《》〈〉·—\-]")
MARKUP = re.compile(r"\[\[File:[^\]]*\]\]|\[\[[^\]|]*\|([^\]]*)\]\]|\[\[([^\]]*)\]\]|<[^>]+>|\{\{[^}]*\}\}")
# Variant forms used interchangeably by authors and editions.
VARIANTS = str.maketrans({"從": "从", "眞": "真", "𤤴": "珏", "𡎐": "埶", "𩠐": "首", "𨘢": "邊", "𦤝": "臱", "旣": "既", "爲": "為", "囘": "回", "於": "于"})


def norm(s):
    return PUNCT.sub("", s).translate(VARIANTS)


def load_shuowen():
    vols = sorted(SW_DIR.glob("vol*.txt"))
    if len(vols) < 14:
        sys.exit(f"expected 14 volumes in {SW_DIR}, found {len(vols)}")
    text = "\n".join(v.read_text(encoding="utf-8") for v in vols)
    text = html.unescape(text)
    text = re.sub(r"-\{([^{}]*)\}-", r"\1", text)  # MediaWiki no-conversion markup -{儿}-
    # Table-layout volumes wrap entries in templates: {{+|三}} || {{yw|釋文}}.
    text = re.sub(r"\{\{\*\|[^}]*\}\}", "", text)          # fanqie notes
    text = re.sub(r"\{\{[^|{}]*\|([^{}]*)\}\}", r"\1", text)  # keep template body
    text = re.sub(r'style="[^"]*"', "", text).replace("|", "")
    text = MARKUP.sub(lambda m: m.group(1) or m.group(2) or "", text)
    return norm(text)


def load_lesson(lesson):
    s = (ROOT / "js" / "data.js").read_text(encoding="utf-8")
    data = json.loads(s[s.index("["): s.rindex("]") + 1])
    return [e for e in data if str(e.get("lesson")) == lesson]


QUOTE = re.compile(r"“([^”]+)”")
SW_PAREN = re.compile(r"Thuyết văn[^:：]*[:：]\s*([^)）]+)[)）]")


def fragments(char, text):
    out = []
    for m in re.finditer(r"Thuyết văn[^“]{0,40}“([^”]+)”", text):
        out.append(m.group(1))
    for q in QUOTE.findall(text):
        if q.startswith(char) and len(q) > 2 and q[1] in "，,：:":
            out.append(q)
    for m in SW_PAREN.finditer(text):
        body = m.group(1)
        for part in re.split(r"[;；]|—", body):
            part = part.strip()
            if re.search(r"[从從].*|聲", part) and re.fullmatch(r"[㐀-鿿\U00020000-\U0003ffff、，,从從聲省亦象形之也者]+", part):
                out.append(part)
    # "…" marks an omission: check each side on its own. Skip non-Chinese quotes.
    out = [p for f in out for p in re.split(r"…+|\.\.\.", f) if p.strip()]
    out = [f for f in out if not re.search(r"[A-Za-zÀ-ỹ]", f) and len(norm(f)) >= 2]
    seen, uniq = set(), []
    for f in out:
        if f not in seen:
            seen.add(f)
            uniq.append(f)
    return uniq


def main():
    args = sys.argv[1:]
    if not args or not re.fullmatch(r"\d+_\d+", args[0]):
        sys.exit("usage: shuowen-check.py <lesson> [--table out.md]")
    lesson = args[0]
    table = args[args.index("--table") + 1] if "--table" in args else None
    sw = load_shuowen()
    rows, missing, checked = [], 0, 0
    done = set()
    for e in load_lesson(lesson):
        for c in e.get("characters", []):
            if c["char"] in done:
                continue
            done.add(c["char"])
            text = (c.get("structure") or "") + " " + (c.get("story") or "")
            for f in fragments(c["char"], text):
                checked += 1
                ok = norm(f) in sw
                if not ok:
                    missing += 1
                    print(f"MISSING {e['id']} {c['char']}: {f}")
                rows.append(f"| {c['char']} | {e['id']} | {f} | {'✓' if ok else '✗'} |")
    if table:
        pathlib.Path(table).write_text(
            f"# Shuowen check — {lesson}\n\n| Char | First entry | Fragment | Found |\n|---|---|---|---|\n" + "\n".join(rows) + "\n",
            encoding="utf-8",
        )
    print(f"{lesson}: {checked - missing}/{checked} Shuowen fragments found verbatim")
    sys.exit(1 if missing else 0)


if __name__ == "__main__":
    main()
