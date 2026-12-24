#!/usr/bin/env python3
"""Deterministic build-time parser for the public-domain previews. No models, stdlib only.

    python3 scripts/parse_docs.py                 # all five previews
    python3 scripts/parse_docs.py federalist kjv  # some of them

Sources are downloaded once into .source-cache/ (git-ignored). For the two Bibles,
--scripture-dir may point at ready-made kjv.json / asv.json files instead.

The page, scroll-map and subsection rules mirror src/engine/assemble.ts and src/engine/text.ts.
"""
import argparse, io, json, math, re, shutil, sys, time, urllib.request, zipfile
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".source-cache"
OUT = ROOT / "public" / "previews"

GOVINFO = "https://www.govinfo.gov/content/pkg/USCODE-2024-title26/html/"
SOURCES = {
    "kjv": "https://ebible.org/Scriptures/eng-kjv_vpl.zip",
    "asv": "https://ebible.org/Scriptures/eng-asv_vpl.zip",
    "federalist": "https://www.gutenberg.org/cache/epub/1404/pg1404.txt",
    "usc-title-26": GOVINFO + "USCODE-2024-title26.htm",
    "usc-title-26-subtitle-a": GOVINFO + "USCODE-2024-title26-subtitleA.htm",
}

SPLIT_PAGES = 3
PER_PAGE = 4
#: mirrors EXCERPT_GAP in src/parsers/structure.ts: in a document with headings, quote a sentence only
#: after this many pages without a heading or an earlier quote.
EXCERPT_GAP = 6
CHUNK_BYTES = 220_000

# ---------------------------------------------------------------- text rules (mirror text.ts)
ABBREVIATION = re.compile(r"(?:^|[\s(])(?:[A-Za-z]|Mr|Mrs|Ms|Dr|St|No|Nos|Sec|Art|Ch|vs|etc|U\.S|e\.g|i\.e|Inc|Co|Pub|Stat|Rev|Gen|Hon|Jr|Sr)\.$")
SENTENCE_END = re.compile(r"""[.!?]["'”’)\]]*(?=\s|$)""")


def squash(s):
    return " ".join(s.split())


def count_words(s):
    return len(s.split())


def opening_sentence(p):
    s = squash(p)
    for m in SENTENCE_END.finditer(s):
        head = s[: m.start() + 1]
        if len(head) >= 12 and not ABBREVIATION.search(head):
            return s[: m.end()]
    return s


def truncate(s, limit=80):
    t = squash(s)
    if len(t) > limit:
        at = t[: limit + 1].rfind(" ")
        t = t[: at if at > limit * 0.5 else limit]
    return re.sub(r"[\s.,;:!?—–-]+$", "", t) + "…"


def excerpt_label(paragraphs, limit=80):
    longest = re.sub(r"[¶\[\]]", "", max(paragraphs, key=len, default="")).strip()
    return truncate(opening_sentence(longest), limit) if longest else ""


def clip(s, limit=110):
    return truncate(s, limit) if len(s) > limit else s


# ---------------------------------------------------------------- assembly (mirrors assemble.ts)
def split_long(raw, max_words):
    """Continue any very long section in further sections, so no single paint is long."""
    out = []
    for s in raw:
        total = sum(count_words(b["x"]) for b in s["blocks"]) or 1
        part, words, seen, first = [], 0, 0, True

        def flush():
            nonlocal part, words, first
            item = dict(s) if first else {k: s[k] for k in ("level", "group") if k in s}
            item["blocks"] = part
            if "pos" in s:
                item["pos"] = s["pos"] + (seen - words) / total * s["span"]
                item.pop("span", None)
            out.append(item)
            part, words, first = [], 0, False

        for b in s["blocks"]:
            part.append(b)
            n = count_words(b["x"])
            words += n
            seen += n
            if words >= max_words:
                flush()
        if part or first:
            flush()
    return out


def assemble(meta, raw, page_count=None, words_per_page=350):
    word_total = sum(count_words(b["x"]) for s in raw for b in s["blocks"]) + sum(count_words(s.get("heading", "")) for s in raw)
    if page_count is None:
        page_count = max(1, math.ceil(word_total / words_per_page))
    per_page = max(1.0, word_total / page_count)
    fixed = all("pos" in s for s in raw)
    if fixed:  # how far each section runs, for continuing long ones
        for i, s in enumerate(raw):
            end = raw[i + 1]["pos"] if i + 1 < len(raw) else page_count
            s["span"] = max(0.0, end - s["pos"])
    raw = split_long(raw, int(per_page * SPLIT_PAGES))
    gap = EXCERPT_GAP if sum((1 if s.get("heading") else 0) + sum(b["k"] == "h" for b in s["blocks"]) for s in raw) >= 3 else 1
    words = [sum(count_words(b["x"]) for b in s["blocks"]) + count_words(s.get("heading", "")) for s in raw]

    starts, before = [], 0
    for s, n in zip(raw, words):
        starts.append(s["pos"] if fixed else min(page_count - 0.001, before / per_page))
        before += n

    sections, scroll_map, entries, covered, under = [], [], [], set(), ""

    def entry(sid, label, pos, level, heading=None):
        page = int(pos)
        covered.add(page)
        e = {"id": sid, "label": label, "pageLabel": str(page + 1), "pageIndex": page, "ratio": round(pos / page_count, 7), "level": level}
        if heading:
            e["heading"] = heading
        entries.append(e)

    for i, (s, start) in enumerate(zip(raw, starts)):
        sid = f"s{i + 1}"
        end = starts[i + 1] if i + 1 < len(raw) else page_count
        level = s.get("level", 2)
        heading = s.get("heading", "")
        if heading:
            under = clip(heading, 80)
        sections.append({"id": sid, "heading": heading, "level": level, "blocks": s["blocks"]})
        for label, mark_level in s.get("before", []):
            entry(sid, label, start, mark_level)
        if heading:
            entry(sid, clip(s.get("entry", heading)), start, level)

        total, seen, by_page = max(1, words[i]), count_words(heading), {}
        for b in s["blocks"]:
            pos = start + seen / total * max(0.0, end - start)
            pos = min(pos, page_count - 0.001)
            seen += count_words(b["x"])
            if b["k"] == "h":
                entry(sid, clip(b["x"]), pos, 3)
            at = by_page.setdefault(int(pos), (pos, []))
            if b["k"] != "h":
                at[1].append(b["x"])
        for page, (pos, text) in by_page.items():
            if page in covered or any(page - back in covered for back in range(1, gap)):
                continue
            label = excerpt_label(text)
            if label:
                entry(sid, label, pos, 3, under or None)

        item = {
            "id": sid, "heading": heading,
            "label": heading or excerpt_label([b["x"] for b in s["blocks"]]) or f"Page {int(start) + 1}",
            "pageIndex": int(start), "pageLabel": str(int(start) + 1),
            "scrollRatio": round(start / page_count, 7), "renderCost": len(s["blocks"]) + 1,
            "chunkId": "", "level": level,
        }
        if s.get("group"):
            item["group"] = s["group"]
        scroll_map.append(item)

    # chunks: by size, and never straddling two top divisions unless both are small
    chunks, cur, size, first = [], [], 0, 0
    for i, sec in enumerate(sections):
        n = len(dumps(sec).encode())
        new_group = i and scroll_map[i].get("group") != scroll_map[i - 1].get("group")
        if cur and (size + n > CHUNK_BYTES or (new_group and size > CHUNK_BYTES / 3)):
            chunks.append((first, cur))
            cur, size, first = [], 0, i
        cur.append(sec)
        size += n
    chunks.append((first, cur))
    infos = []
    for k, (first, secs) in enumerate(chunks):
        cid = f"c{k:03d}"
        for j in range(first, first + len(secs)):
            scroll_map[j]["chunkId"] = cid
        infos.append({"id": cid, "path": f"chunks/{cid}.json", "firstSection": first, "sectionCount": len(secs)})

    index = tidy(entries)
    manifest = {
        "schemaVersion": 1, **meta,
        "pageCount": page_count, "wordCount": word_total, "sectionCount": len(sections),
        "entryCount": len(index), "chunks": infos,
    }
    return manifest, scroll_map, index, [(info["id"], secs) for info, (_, secs) in zip(infos, chunks)]


def tidy(entries):
    """Drop repeated running titles and crowding (mirrors bookOutline.ts)."""
    def norm(s):
        return squash(re.sub(r"^the\s+", "", s.lower()).replace("’", "'"))

    out, page, on_page = [], -1, 0
    for e in sorted(entries, key=lambda e: e["ratio"]):
        if not e["label"]:
            continue
        gap = e["pageIndex"] - out[-1]["pageIndex"] if out else None
        if out and norm(out[-1]["label"]) == norm(e["label"]) and (gap == 0 or (e["level"] <= 2 and gap == 1)):
            continue
        if e["pageIndex"] != page:
            page, on_page = e["pageIndex"], 0
        if on_page >= PER_PAGE and e["level"] >= 2:
            continue
        on_page += 1
        out.append(e)
    return out


def dumps(v):
    return json.dumps(v, ensure_ascii=False, separators=(",", ":"))


def write(doc_id, built):
    manifest, scroll_map, index, chunks = built
    dest = OUT / doc_id
    if dest.exists():
        shutil.rmtree(dest)
    (dest / "chunks").mkdir(parents=True)
    (dest / "manifest.json").write_text(dumps(manifest), encoding="utf-8")
    (dest / "scroll-map.json").write_text(dumps(scroll_map), encoding="utf-8")
    (dest / "subsection-index.json").write_text(dumps(index), encoding="utf-8")
    for cid, secs in chunks:
        (dest / "chunks" / f"{cid}.json").write_text(dumps({"id": cid, "sections": secs}), encoding="utf-8")


# ---------------------------------------------------------------- sources
def fetch(url, name):
    path = CACHE / name
    if not path.exists():
        CACHE.mkdir(exist_ok=True)
        print(f"  downloading {url}")
        req = urllib.request.Request(url, headers={"User-Agent": "advanced-scroll-parser/1.0"})
        with urllib.request.urlopen(req, timeout=300) as r:
            data = r.read()
        path.write_bytes(data)
    return path


BOOKS = dict(x.split(":") for x in """GEN:Genesis|EXO:Exodus|LEV:Leviticus|NUM:Numbers|DEU:Deuteronomy|JOS:Joshua|JDG:Judges|RUT:Ruth|1SA:1 Samuel|2SA:2 Samuel|1KI:1 Kings|2KI:2 Kings|1CH:1 Chronicles|2CH:2 Chronicles|EZR:Ezra|NEH:Nehemiah|EST:Esther|JOB:Job|PSA:Psalms|PRO:Proverbs|ECC:Ecclesiastes|SOL:Song of Solomon|ISA:Isaiah|JER:Jeremiah|LAM:Lamentations|EZE:Ezekiel|DAN:Daniel|HOS:Hosea|JOE:Joel|AMO:Amos|OBA:Obadiah|JON:Jonah|MIC:Micah|NAH:Nahum|HAB:Habakkuk|ZEP:Zephaniah|HAG:Haggai|ZEC:Zechariah|MAL:Malachi|TOB:Tobit|JDT:Judith|ESG:Additions to Esther|WIS:Wisdom of Solomon|SIR:Ecclesiasticus|BAR:Baruch|PRA:Prayer of Azariah|SUS:Susanna|BEL:Bel and the Dragon|1MA:1 Maccabees|2MA:2 Maccabees|1ES:1 Esdras|PRM:Prayer of Manasses|4ES:2 Esdras|MAT:Matthew|MAR:Mark|LUK:Luke|JOH:John|ACT:Acts|ROM:Romans|1CO:1 Corinthians|2CO:2 Corinthians|GAL:Galatians|EPH:Ephesians|PHI:Philippians|COL:Colossians|1TH:1 Thessalonians|2TH:2 Thessalonians|1TI:1 Timothy|2TI:2 Timothy|TIT:Titus|PHM:Philemon|HEB:Hebrews|JAM:James|1PE:1 Peter|2PE:2 Peter|1JO:1 John|2JO:2 John|3JO:3 John|JUD:Jude|REV:Revelation""".split("|"))
OLD = list(BOOKS)[:39]
NEW = list(BOOKS)[-27:]


def bible_books(doc_id, scripture_dir):
    """[(code, {chapter: [[verse, text]]})] in the edition's own order."""
    local = scripture_dir and Path(scripture_dir) / f"{doc_id}.json"
    if local and local.exists():
        data = json.loads(local.read_text(encoding="utf-8"))
        return [(code, data["books"][code]["chapters"]) for code in data["order"]]
    books = {}
    with zipfile.ZipFile(fetch(SOURCES[doc_id], f"eng-{doc_id}_vpl.zip")) as z:
        name = next(n for n in z.namelist() if n.endswith("_vpl.txt"))
        for line in io.TextIOWrapper(z.open(name), encoding="utf-8-sig"):
            m = re.match(r"(\S{3}) (\d+):(\d+)\s+(.*)", line.strip())
            if m:
                books.setdefault(m[1], {}).setdefault(m[2], []).append([int(m[3]), m[4]])
    return list(books.items())


def bible_sections(books):
    raw = []
    for code, chapters in books:
        if code not in BOOKS:
            print(f"  note: unnamed book code {code}", file=sys.stderr)
        name = BOOKS.get(code, code)
        group = "Old Testament" if code in OLD else "New Testament" if code in NEW else "Apocrypha"
        for k, (ch, verses) in enumerate(sorted(chapters.items(), key=lambda kv: int(kv[0]))):
            heading = f"{'Psalm' if code == 'PSA' else name} {ch}"
            opening = re.sub(r"[¶\[\]]", "", verses[0][1]).strip() if verses else ""
            s = {
                "heading": heading, "level": 1, "group": name,
                "entry": f"{heading} · {truncate(opening, 48)}" if opening else heading,
                "blocks": [{"k": "v", "n": str(v), "x": t} for v, t in verses],
            }
            if k == 0:
                s["before"] = [(name, 0)]
                if not raw or raw_testament != group:
                    s["before"].insert(0, (group, 0))
                raw_testament = group
            raw.append(s)
    return raw


def federalist_sections(text):
    body = re.split(r"\*\*\* ?START OF TH[^\n]*\*\*\*", text.replace("\r\n", "\n"), maxsplit=1)[-1]
    body = re.split(r"\*\*\* ?END OF TH", body, maxsplit=1)[0]
    parts = re.split(r"(?m)^\s*FEDERALIST\.? +No\.? +(\d+)\.?\s*$", body)
    raw = []
    for number, essay in zip(parts[1::2], parts[2::2]):
        paras = [squash(p) for p in re.split(r"\n\s*\n", essay) if p.strip()]
        title, i = [], 0
        while i < len(paras) and i < 3 and not re.match(r"(From|For) |(HAMILTON|MADISON|JAY)\b|To the People", paras[i]):
            title.append(paras[i])
            i += 1
        subject = squash(" ".join(title))
        n = int(number)
        lo = (n - 1) // 10 * 10 + 1
        head = f"No. {n}" + (f" — {clip(subject, 120)}" if subject else "")
        raw.append({
            "heading": head, "level": 1, "group": f"Nos. {lo}–{min(lo + 9, 85)}",
            "blocks": [{"k": "p", "x": p} for p in paras[i:]],
        })
    return raw


class USCode(HTMLParser):
    """One pass over GovInfo's HTML. Each `documentid` comment opens a unit (a section or a
    heading of the hierarchy) and carries the page it starts on in the GPO print PDF."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.docs, self.doc, self.buf, self.cur, self.field = [], None, [], None, ""

    def handle_comment(self, data):
        d = data.strip()
        if d.startswith("documentid:"):
            self.flush()
            found = re.search(r"documentPDFPage:(\d+)", d)
            page = int(found[1]) if found else (self.doc["page"] if self.doc else 1)  # title front matter has none
            self.doc = {"page": page, "cite": [], "heading": "", "blocks": []}
            self.docs.append(self.doc)
        elif d.startswith("expcite:") and self.doc is not None:
            self.doc["cite"] = d[len("expcite:"):].split("!@!")
        elif d.startswith("field-start:"):
            self.field = d[len("field-start:"):]

    def handle_starttag(self, tag, attrs):
        if self.doc is None:
            return
        cls = dict(attrs).get("class") or ""
        if tag in ("h1", "h2", "h3", "h4", "h5", "p", "tr", "caption"):
            self.flush()
            self.cur = (tag, cls)
        elif tag == "div" and cls.endswith("-content-left"):
            self.flush()
            self.cur = ("li", cls)
        elif tag == "div" and cls.startswith("analysis-head"):
            self.flush()
        elif tag in ("td", "th") and self.cur and self.cur[0] == "tr" and squash("".join(self.buf)):
            self.buf.append(" · ")
        elif tag in ("br", "div"):
            self.buf.append(" ")

    def handle_endtag(self, tag):
        if self.cur and (tag == self.cur[0] or (self.cur[0] == "li" and tag == "div" and self.cur[1].endswith("-right"))):
            self.flush()
        elif tag == "div" and self.cur and self.cur[0] == "li":
            self.buf.append(" ")
            self.cur = ("li", self.cur[1].replace("-left", "-right").replace("-center", "-right"))

    def handle_data(self, data):
        if self.doc is not None:
            self.buf.append(data)

    def flush(self):
        text = squash("".join(self.buf))
        self.buf, cur, self.cur = [], self.cur, None
        if not text or self.doc is None:
            return
        text = re.sub(r"\s*·\s*$", "", text)
        tag, cls = cur or ("p", "")
        if tag in ("h1", "h2", "h3") and not self.doc["heading"]:
            self.doc["heading"] = text
            return
        indent = re.search(r"-(\d)em", cls)
        block = {"x": text}
        if tag == "tr":
            block["k"] = "row"
        elif tag == "li":
            block["k"] = "li"
        elif "note" in cls and "head" in cls:
            block["k"] = "noteh"
        elif cls == "subsection-head" and self.field.startswith("statute"):
            block["k"] = "h"
        elif cls.startswith("note") or cls.startswith("futureamend") or cls in ("source-credit", "footnote"):
            block["k"] = "note"
        else:
            block["k"] = "p"
        depth = int(indent[1]) if indent else {"paragraph-head": 1, "subparagraph-head": 2, "clause-head": 3, "subclause-head": 4}.get(cls, 0)
        if depth:
            block["i"] = min(depth, 4)
        self.doc["blocks"].append(block)


def title_case(s):
    small = {"and", "of", "the", "on", "for", "to", "in", "or", "with", "by", "a", "an"}
    words = s.lower().split()
    return " ".join(w.upper() if any(c.isdigit() for c in w) else w if w in small and i else w[:1].upper() + w[1:] for i, w in enumerate(words))


def cite_name(part):
    head, _, rest = part.partition("-")
    head = head if head.startswith("Subtitle") else title_case(head) if head.startswith("CHAPTER") else head
    rest = title_case(rest) if rest.isupper() else rest
    return f"{head} — {rest}" if rest else head


def usc_sections(path, subtitle_only):
    parser = USCode()
    parser.feed(path.read_text(encoding="utf-8"))
    parser.close()
    parser.flush()
    docs = parser.docs
    first = docs[0]["page"] if subtitle_only else 1
    raw = []
    for d in docs:
        cite = d["cite"]
        leaf = cite[-1] if cite else ""
        level = 0 if leaf.startswith("Subtitle") or len(cite) <= 1 else 1 if leaf.startswith(("CHAPTER", "Subchapter", "PART", "Subpart")) else 2
        if subtitle_only:  # Chapter 1 is most of Subtitle A, so its subchapters are the divisions
            group = next((c for c in cite[1:] if c.startswith("Subchapter")), None) if any(c.startswith("CHAPTER 1-") for c in cite) else None
            group = group or next((c for c in cite[1:] if c.startswith("CHAPTER")), None) or (cite[1] if len(cite) > 1 else "")
        else:
            group = cite[1] if len(cite) > 1 else ""
        raw.append({"heading": d["heading"], "level": level, "group": cite_name(group) if group else "",
                    "page": d["page"] - first, "blocks": d["blocks"]})
    # several units start on one printed page: share that page among them by length
    i = 0
    while i < len(raw):
        j = i
        while j < len(raw) and raw[j]["page"] == raw[i]["page"]:
            j += 1
        span = min(1, raw[j]["page"] - raw[i]["page"]) if j < len(raw) else 0.999
        sizes = [sum(count_words(b["x"]) for b in s["blocks"]) + 12 for s in raw[i:j]]
        total, seen = sum(sizes), 0
        for s, n in zip(raw[i:j], sizes):
            s["pos"] = s["page"] + seen / total * span
            seen += n
        i = j
    return raw, (max(d["page"] for d in docs) - first + 1)


# ---------------------------------------------------------------- the five previews
def build(doc_id, scripture_dir, state):
    if doc_id in ("kjv", "asv"):
        raw = bible_sections(bible_books(doc_id, scripture_dir))
        kjv = doc_id == "kjv"
        if "bible_wpp" not in state:  # one page size for both Bibles, set by the KJV's 1,704 pages
            k = raw if kjv else bible_sections(bible_books("kjv", scripture_dir))
            state["bible_wpp"] = sum(count_words(b["x"]) for s in k for b in s["blocks"]) / 1704
        meta = {
            "id": doc_id,
            "title": "King James Bible (1769, with Apocrypha)" if kjv else "American Standard Version (1901)",
            "source": "eBible.org, courtesy of the CrossWire Bible Society" if kjv else "eBible.org",
            "sourceUrl": "https://ebible.org/details.php?id=" + ("eng-kjv" if kjv else "eng-asv"),
            "license": "Public domain (in the United Kingdom the KJV is under Crown rights)" if kjv else "Public domain",
            "pageLabeling": "Virtual pages, sized so the King James text with Apocrypha runs to 1,704",
        }
        return assemble(meta, raw, page_count=1704 if kjv else None, words_per_page=state["bible_wpp"])
    if doc_id == "federalist":
        raw = federalist_sections(fetch(SOURCES[doc_id], "federalist.txt").read_text(encoding="utf-8-sig"))
        if len(raw) < 85:
            sys.exit(f"expected 85 essays, found {len(raw)}")
        meta = {
            "id": doc_id, "title": "The Federalist Papers", "author": "Alexander Hamilton, James Madison, John Jay",
            "source": "Project Gutenberg eBook #1404", "sourceUrl": "https://www.gutenberg.org/ebooks/1404",
            "license": "Public domain in the United States", "pageLabeling": "Virtual pages of about 350 words",
        }
        return assemble(meta, raw, words_per_page=350)
    sub = doc_id.endswith("subtitle-a")
    raw, pages = usc_sections(fetch(SOURCES[doc_id], f"{doc_id}.htm"), sub)
    meta = {
        "id": doc_id,
        "title": "26 U.S.C. Subtitle A — Income Taxes (2024)" if sub else "Title 26, U.S. Code — Internal Revenue Code (2024)",
        "source": "U.S. Government Publishing Office, GovInfo (United States Code, 2024 Edition)",
        "sourceUrl": SOURCES[doc_id],
        "license": "Public domain (work of the U.S. Government, 17 U.S.C. § 105)",
        "pageLabeling": ("Pages of the GPO print PDF, counted from the start of Subtitle A" if sub else "Pages of the GPO print PDF") + "; places within a page are estimated",
    }
    return assemble(meta, raw, page_count=pages)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("docs", nargs="*", help="which previews (default: all)")
    ap.add_argument("--scripture-dir", help="folder holding kjv.json and asv.json")
    args = ap.parse_args()
    unknown = set(args.docs) - set(SOURCES)
    if unknown:
        ap.error(f"unknown preview: {', '.join(sorted(unknown))}")
    state = {}
    for doc_id in args.docs or list(SOURCES):
        t = time.time()
        built = build(doc_id, args.scripture_dir, state)
        write(doc_id, built)
        m = built[0]
        size = sum(p.stat().st_size for p in (OUT / doc_id).rglob("*.json"))
        print(f"{doc_id:26} {m['pageCount']:>6} pages {m['sectionCount']:>6} sections {m['entryCount']:>6} entries "
              f"{len(m['chunks']):>4} chunks {size / 1e6:7.2f} MB {time.time() - t:6.2f}s")


if __name__ == "__main__":
    main()
