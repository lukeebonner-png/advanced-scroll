#!/usr/bin/env python3
"""Deterministic build of the Advanced Scroll preview for 26 CFR (Title 26, Code of Federal
Regulations), from GPO's bulk XML on GovInfo. No models, stdlib only.

    python3 scripts/build_cfr26.py                 # downloads the zip if missing, writes public/previews/cfr-title-26/
    python3 scripts/build_cfr26.py --variant regs  # regulations only (no repeated front/back matter), beside it

The page, scroll-map, subsection and chunk rules are those of scripts/parse_docs.py
(assemble, split_long, tidy), imported from parse_docs.py beside this script.
"""
import argparse, hashlib, json, math, re, shutil, sys, time, urllib.request, zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import parse_docs as pd  # noqa: E402  (scripts/parse_docs.py: the shared assembly rules)

ZIP_URL = "https://www.govinfo.gov/bulkdata/CFR/2025/title-26/CFR-2025-title-26.zip"
ROOT = HERE.parent
CACHE = ROOT / ".source-cache"  # git-ignored, shared with parse_docs.py
ZIP = CACHE / "CFR-2025-title-26.zip"
XML = CACHE / "cfr-2025-title-26"
DOC_ID = "cfr-title-26"
FRONT_PAGES = 10          # roman-numbered front matter i-x before printed page 1 in every volume
ROMAN = {"1": 1, "i": 1, "?ii": 2, "ii": 2, "iii": 3, "iv": 4, "v": 5, "vi": 6, "vii": 7, "viii": 8, "ix": 9, "x": 10}


def squash(s):
    return " ".join(s.split())


# ------------------------------------------------------------------ inline text with style spans
ITALIC = {"01", "03"}
BOLD = {"02"}


def inline(el, italic_e=True):
    """Text of el with PRTPAGE left out; returns (text, style spans [[start, end, bits]])."""
    out, spans = [], []
    pos = 0

    def add(s, bits=0):
        nonlocal pos
        if not s:
            return
        # collapse whitespace across the run, keeping single spaces
        s2 = re.sub(r"\s+", " ", s)
        if s2 == " " and (not out or out[-1].endswith(" ")):
            return
        if bits:
            spans.append([pos, pos + len(s2), bits])
        out.append(s2)
        pos += len(s2)

    def walk(e, bits):
        nonlocal pos
        b = bits
        if e.tag == "E" and italic_e:
            b |= 1 if e.get("T") in ITALIC else 2 if e.get("T") in BOLD else 0
        if e.tag == "SU":
            pass
        if e.tag != "PRTPAGE":
            add(e.text or "", b)
        for c in e:
            if c.tag == "PRTPAGE":
                add(c.tail or "", b)
                continue
            walk(c, b)
            add(c.tail or "", b)

    walk(el, 0)
    text = "".join(out)
    if "  " in text:  # runs that meet at a node boundary can leave two spaces
        out2, spans2, k, i = [], [], 0, 0
        for mm in re.finditer(r" {2,}", text):
            out2.append(text[i:mm.start() + 1])
            i = mm.end()
        out2.append(text[i:])
        cuts = [(mm.start(), mm.end() - mm.start() - 1) for mm in re.finditer(r" {2,}", text)]

        def shift(x):
            d = 0
            for st, n in cuts:
                if x > st:
                    d += min(n, x - st - 1)
            return x - d
        spans = [[shift(a), shift(b), bits] for a, b, bits in spans]
        text = "".join(out2)
    lead = len(text) - len(text.lstrip())
    text = text.strip()
    fixed = []
    for a, b, bits in spans:
        a, b = max(0, a - lead), min(len(text), b - lead)
        if b > a:
            if fixed and fixed[-1][2] == bits and fixed[-1][1] >= a:
                fixed[-1][1] = max(fixed[-1][1], b)
            else:
                fixed.append([a, b, bits])
    return text, fixed


def plain(el):
    return inline(el)[0]


def page_marks(el):
    """Page breaks (PRTPAGE) inside a consumed element, in document order, split into those before
    any of its text (the element starts on the new page) and those after text has begun (the new
    page starts after the element). Breaks inside paragraphs and other inline containers used to be
    dropped, which left later sections on the previous page."""
    lead, later = [], []
    started = False

    def walk(e):
        nonlocal started
        if (e.text or "").strip():
            started = True
        for c in e:
            if c.tag == "PRTPAGE":
                (later if started else lead).append(c.get("P", ""))
            else:
                walk(c)
            if (c.tail or "").strip():
                started = True
    walk(el)
    return lead, later


# ------------------------------------------------------------------ page tracking
class Pages:
    """Printed position of each block: volume offset + place within the volume."""

    def __init__(self):
        self.vol = 0
        self.offset = 0.0
        self.front = True
        self.page = 1          # printed arabic page (body) — front matter counted separately
        self.front_page = 1
        self.labels = {}

    def marker(self, p):
        if self.front:
            self.front_page = ROMAN.get(p, self.front_page)
        elif p.isdigit():
            self.page = max(self.page, int(p))

    def local(self):
        return (self.front_page - 1) if self.front else FRONT_PAGES + self.page - 1

    def pos(self):
        return self.offset + self.local()

    def label(self):
        return f"{self.vol}·{('i','ii','iii','iv','v','vi','vii','viii','ix','x')[self.front_page - 1]}" if self.front else f"{self.vol}·{self.page}"


# ------------------------------------------------------------------ conversion
class Builder:
    def __init__(self, variant):
        self.variant = variant
        self.raw = []
        self.cur = None
        self.pg = Pages()
        self.group = ""
        self.vol_group = ""
        self.stats = dict(volumes=0, chapters=0, subchapters=0, parts=0, parts_reserved=0, subparts=0,
                          subparts_reserved=0, sections=0, sections_reserved=0, subject_groups=0, examples=0,
                          tables=0, table_rows=0, figures=0, math=0, blocks=0)
        self.unknown = {}
        self.pending_before = []

    # -- sections
    def open(self, heading, level, before=None, quiet=False):
        self.cur = {"heading": heading, "level": level, "group": self.group, "blocks": [], "marks": [],
                    "start": self.pg.pos()}
        if before:
            self.cur["before"] = before
        self.raw.append(self.cur)

    def block(self, k, el=None, text=None, indent=0, heading_level=None):
        later = []
        if el is not None:
            lead, later = page_marks(el)
            for p in lead:
                self.pg.marker(p)
            text, spans = inline(el)
        else:
            spans = []
        if not text:
            for p in later:
                self.pg.marker(p)
            return
        b = {"k": k, "x": text}
        if indent:
            b["i"] = min(indent, 4)
        if spans and k not in ("row",):
            b["s"] = spans
        if self.cur is None:
            self.open("", 0)
        self.cur["blocks"].append(b)
        self.cur["marks"].append(self.pg.pos())
        self.stats["blocks"] += 1
        for p in later:
            self.pg.marker(p)

    def page_marks_around(self, el, before):
        """Apply the page breaks inside an element whose text is assembled by the caller."""
        lead, later = page_marks(el)
        for p in (lead if before else later):
            self.pg.marker(p)

    # -- generic walker
    SKIP = {"LRH", "RRH", "EAR", "PRTPAGE", "GID", "MID", "PG", "PGHD", "PTHD", "SECHD"}

    def children(self, el, ctx="body", indent=0):
        for c in el:
            self.node(c, ctx, indent)

    def node(self, e, ctx="body", indent=0):
        t = e.tag
        if t == "PRTPAGE":
            self.pg.marker(e.get("P", ""))
            return
        if t in self.SKIP:
            return
        if t in ("P", "FP", "FP-2", "CITEP"):
            src = e.get("SOURCE") or ""
            k = "note" if ctx == "note" else "p"
            ind = indent + (1 if ctx == "extract" else 0)
            if src.endswith("-2") or src.endswith("1-2"):
                ind += 1
            self.block(k, e, indent=ind)
        elif t == "HD":
            if ctx == "example":
                self.block("h", e, indent=indent + 1)
            elif ctx in ("note", "contents"):
                self.block("noteh", e)
            elif ctx == "extract":
                self.block("h", e, indent=indent + 1)
            else:
                self.block("h", e, indent=indent)
        elif t in ("CITA", "SECAUTH", "PARAUTH", "APPRO"):
            self.block("note", e)
        elif t == "NAME":
            self.block("p", e, indent=indent + (1 if ctx == "extract" else 0))
        elif t == "STARS":
            self.block("p", text="* * * * *")
        elif t == "RESERVED":
            self.block("p", e)
        elif t == "GPH":
            self.stats["figures"] += 1
            gid = squash(e.findtext("GID") or "")
            self.page_marks_around(e, True)
            self.block("note", text=f"[Figure: {gid}]" if gid else "[Figure]")
            self.page_marks_around(e, False)
        elif t == "MATH":
            self.stats["math"] += 1
            self.page_marks_around(e, True)
            self.block("note", text="[Formula]")
            self.page_marks_around(e, False)
        elif t == "LDRWK":
            for fl, fig in zip(e.findall("FL-2"), e.findall("LDRFIG")):
                a, b = plain(fl), plain(fig)
                self.page_marks_around(fl, True)
                self.page_marks_around(fig, True)
                self.block("row", text=f"{a} · {b}" if b else a)
                self.page_marks_around(fl, False)
                self.page_marks_around(fig, False)
        elif t == "SCOL2":
            for li in e.findall("LI"):
                self.block("li", li, indent=indent + 1)
        elif t == "LI":
            self.block("li", e, indent=indent + 1)
        elif t == "GPOTABLE":
            self.table(e)
        elif t == "EXAMPLE":
            self.stats["examples"] += 1
            self.children(e, "example", indent + 1)
        elif t == "EXTRACT":
            self.children(e, "extract", indent)
        elif t in ("NOTE", "FTNT", "EDNOTE"):
            self.children(e, "note", indent)
        elif t in ("AUTH", "SOURCE"):
            self.children(e, "note", indent)
        elif t == "CONTENTS":
            self.contents(e)
        elif t == "SUBJGRP":
            self.subject_group(e, ctx, indent)
        elif t == "SUBPART":
            self.subpart(e)
        elif t == "PART":
            self.part(e)
        elif t == "SECTION":
            self.section(e)
        elif t == "TEXT":
            self.children(e, ctx, indent)
        else:
            self.unknown[t] = self.unknown.get(t, 0) + 1
            self.children(e, ctx, indent)

    def table(self, e):
        self.stats["tables"] += 1
        for c in e:
            if c.tag == "PRTPAGE":
                self.pg.marker(c.get("P", ""))
            elif c.tag == "TTITLE":
                self.block("h", c)
            elif c.tag == "TDESC":
                self.block("note", c)
            elif c.tag == "BOXHD":
                cells = [plain(h) for h in c.iter("CHED")]
                cells = [x for x in cells if x]
                self.nested_marks(c, True)
                if cells:
                    self.block("row", text=" · ".join(cells))
                self.nested_marks(c, False)
            elif c.tag == "ROW":
                self.pg_scan_direct(c)
                cells = [plain(x) for x in c.findall("ENT")]
                while cells and not cells[-1]:
                    cells.pop()
                self.nested_marks(c, True)
                if any(cells):
                    self.stats["table_rows"] += 1
                    self.block("row", text=" · ".join(cells))
                self.nested_marks(c, False)
            elif c.tag == "TNOTE":
                self.block("note", c)
            else:
                self.node(c)

    def pg_scan_direct(self, e):
        for c in e:
            if c.tag == "PRTPAGE":
                self.pg.marker(c.get("P", ""))

    def nested_marks(self, e, before):
        """Page breaks inside the children of e (not e's own direct PRTPAGE children, which the
        caller handles), for rows whose cells are read with plain()."""
        for c in e:
            if c.tag != "PRTPAGE":
                self.page_marks_around(c, before)

    def contents(self, e):
        num = None
        for c in e:
            if c.tag == "PRTPAGE":
                self.pg.marker(c.get("P", ""))
            elif c.tag in ("SECHD",):
                continue
            elif c.tag == "SECTNO":
                num = plain(c)
                self.page_marks_around(c, True)
                self.page_marks_around(c, False)
            elif c.tag == "SUBJECT":
                s = plain(c)
                self.page_marks_around(c, True)
                self.block("note", text=f"{num} {s}".strip() if num else s)
                self.page_marks_around(c, False)
                num = None
            elif c.tag in ("SUBPART", "SUBJGRP"):
                self.contents(c)
            elif c.tag == "HD":
                self.block("noteh", c)
            elif c.tag == "RESERVED":
                self.block("note", c)
            else:
                self.node(c, "contents")

    def subject_group(self, e, ctx, indent):
        if ctx == "contents":
            return self.contents(e)
        self.stats["subject_groups"] += 1
        for c in e:
            if c.tag == "HD":
                self.block("h", c)
            else:
                self.node(c, ctx, indent)

    def heading_of(self, e, tag="HD"):
        h = e.find(tag)
        if h is None:
            return ""
        for g in h.iter("PRTPAGE"):
            self.pg.marker(g.get("P", ""))
        return plain(h)

    def leading_markers(self, e):
        for c in e:
            if c.tag == "PRTPAGE":
                self.pg.marker(c.get("P", ""))
            else:
                break

    def part(self, e):
        self.leading_markers(e)
        res = e.find("RESERVED")
        if res is not None:
            self.stats["parts_reserved"] += 1
            self.open("", 1)
            self.block("p", res)
            return
        self.stats["parts"] += 1
        self.open(self.heading_of(e), 1)
        for c in e:
            if c.tag in ("HD", "EAR"):
                if c.tag == "PRTPAGE":
                    pass
                continue
            self.node(c)

    def subpart(self, e):
        self.leading_markers(e)
        res = e.find("RESERVED")
        if res is not None and e.find("HD") is None:
            self.stats["subparts_reserved"] += 1
            self.open("", 1)
            self.block("p", res)
            return
        self.stats["subparts"] += 1
        self.open(self.heading_of(e), 1)
        for c in e:
            if c.tag == "HD":
                continue
            self.node(c)

    def section(self, e):
        self.leading_markers(e)
        self.stats["sections"] += 1
        no = e.find("SECTNO")
        sub = e.find("SUBJECT")
        num = plain(no) if no is not None else ""
        if sub is not None:
            subject = plain(sub)
            heading = f"{num} {subject}".strip()
        else:
            rest = plain(no) if no is not None else ""
            if rest.endswith("[Reserved]"):
                self.stats["sections_reserved"] += 1
            heading = rest
        self.open(heading, 2)
        for c in e:
            if c.tag in ("SECTNO", "SUBJECT"):
                # subjects can carry a page marker
                for g in c.iter("PRTPAGE"):
                    self.pg.marker(g.get("P", ""))
                continue
            self.node(c)

    # -- front and back matter
    def front_matter(self, fm, vol, parts, revised):
        self.pg.front = True
        self.pg.front_page = 1   # each volume's front matter starts again at page i
        self.open(f"Volume {vol} — Title 26, Internal Revenue ({parts})", 0,
                  before=[(f"Volume {vol}", 0)])
        for c in fm:
            self.fm_node(c)

    def fm_node(self, e):
        t = e.tag
        if t == "PRTPAGE":
            self.pg.marker(e.get("P", ""))
        elif t in ("GPH", "CODE", "GID"):
            return
        elif t in ("TITLENUM", "SUBJECT", "PARTS", "REVISED", "CONTAINS", "DATE", "HD"):
            self.block("h" if t in ("HD", "TITLENUM", "SUBJECT") else "p", e)
        elif t in ("P", "FP"):
            self.block("p", e)
        elif t == "SIG":
            self.block("p", e)
        elif t == "STUB":
            self.block("row", text=(plain(e)))
        elif t == "IPAR":
            cells = []
            for c in e:
                cells.append(plain(c))
                if c.tag == "STUB":
                    self.block("row", text=" · ".join(x for x in cells if x))
                    cells = []
        elif t in ("PG",):
            return
        elif t in ("CHAPTI", "EXPL", "FAIDS"):
            for c in e:
                if c.tag == "PG":
                    continue
                self.fm_node(c)
        else:
            self.children_fm(e)

    def children_fm(self, e):
        for c in e:
            self.fm_node(c)

    def back_matter(self, bm):
        self.pg.front = False
        for part in bm:
            self.leading_markers(part)
            head = self.heading_of(part)
            self.open(head or part.tag.title(), 1)
            if part.tag == "ALPHLIST":
                name = None
                for c in part:
                    if c.tag == "PRTPAGE":
                        self.pg.marker(c.get("P", ""))
                    elif c.tag == "AGENCY":
                        if name is not None:
                            self.block("row", text=name)
                        name = plain(c)
                    elif c.tag == "SUBAGCY":
                        if name is not None:
                            self.block("row", text=name)
                        name = plain(c)
                        self.cur_sub = True
                    elif c.tag == "CFRID":
                        self.page_marks_around(c, True)
                        if name is not None:
                            self.block("row", text=f"{name} · {plain(c)}")
                            name = None
                        else:
                            self.block("row", text=plain(c))
                        self.page_marks_around(c, False)
                if name is not None:
                    self.block("row", text=name)
            elif part.tag == "TOCTAC":
                for c in part.iter():
                    pass
                self.toctac(part)
            elif part.tag == "OMBNOS":
                for c in part:
                    if c.tag == "PART":
                        for g in c:
                            if g.tag == "PRTPAGE":
                                self.pg.marker(g.get("P", ""))
                            elif g.tag != "EAR":
                                self.node(g)
                    elif c.tag == "P":
                        self.block("p", c)
                    elif c.tag == "PRTPAGE":
                        self.pg.marker(c.get("P", ""))
            elif part.tag == "LSA":
                for c in part:
                    if c.tag == "P":
                        self.block("p", c)
                    elif c.tag == "PUBYEAR":
                        self.block("noteh", text=" ".join(plain(x) for x in c if x.tag in ("YEAR", "CFRNO", "VOLHD")))
                        for g in c:
                            if g.tag == "PRTPAGE":
                                self.pg.marker(g.get("P", ""))
                            elif g.tag == "PG":
                                for q in g.iter("PRTPAGE"):
                                    self.pg.marker(q.get("P", ""))
                            elif g.tag == "CHAPNO":
                                self.block("h", g)
                            elif g.tag == "ENTRY":
                                self.block("row", g)
                            elif g.tag in ("REG", "NOREG", "ALL"):
                                self.block("note", g)
                    elif c.tag == "PRTPAGE":
                        self.pg.marker(c.get("P", ""))
            else:
                for c in part:
                    if c.tag == "P":
                        self.block("p", c)
                    elif c.tag == "PRTPAGE":
                        self.pg.marker(c.get("P", ""))

    def toctac(self, part):
        for tn in part:
            if tn.tag == "PRTPAGE":
                self.pg.marker(tn.get("P", ""))
            elif tn.tag == "TITLENO":
                for c in tn:
                    if c.tag == "PRTPAGE":
                        self.pg.marker(c.get("P", ""))
                    elif c.tag == "HD":
                        self.block("h", c)
                    elif c.tag == "SUBTITL":
                        self.page_marks_around(c, True)
                        self.block("noteh", c)
                        self.page_marks_around(c, False)
                    elif c.tag == "CHAPNO":
                        ch = plain(c)
                        # next SUBJECT sibling
                    elif c.tag == "SUBJECT":
                        prev = None
                    elif c.tag == "RESERVED":
                        self.block("note", c)
                # pair CHAPNO + SUBJECT in order
                kids = list(tn)
                for i, c in enumerate(kids):
                    if c.tag == "CHAPNO":
                        subj = kids[i + 1] if i + 1 < len(kids) and kids[i + 1].tag == "SUBJECT" else None
                        s = plain(subj) if subj is not None else ""
                        if subj is not None:
                            self.page_marks_around(subj, True)
                        self.block("row", text=f"{plain(c)} · {s}" if s else plain(c))
                        if subj is not None:
                            self.page_marks_around(subj, False)

    def omb(self, part):
        pend = []
        for c in part:
            if c.tag == "PRTPAGE":
                self.pg.marker(c.get("P", ""))
            elif c.tag in ("CFRNO", "SECTNO"):
                pend.append(plain(c))
            elif c.tag == "SUBJECT":
                pend.append(plain(c))
            elif c.tag == "OMBNO":
                pend.append(plain(c))
            elif c.tag == "CHAPNO":
                self.block("h", c)
            elif c.tag == "ROW" or c.tag == "ENTRY":
                self.block("row", c)
        if pend:
            pass
        # generic: emit rows of CFR section -> OMB number by pairing
        rows, cur = [], []
        for c in part:
            if c.tag in ("LRH", "RRH", "PRTPAGE", "CHAPNO"):
                continue
            if c.tag == "SECTNO" and cur:
                rows.append(cur); cur = []
            cur.append(plain(c))
        if cur:
            rows.append(cur)
        for r in rows:
            r = [x for x in r if x]
            if r:
                self.block("row", text=" · ".join(r))

    # -- one volume
    def volume(self, path, vol, offset, size):
        root = ET.parse(path).getroot()
        self.stats["volumes"] += 1
        fm = root.find("FMTR")
        parts = squash(fm.findtext(".//PARTS") or "")
        revised = squash(fm.findtext(".//REVISED") or "")
        self.pg.vol = vol
        self.pg.offset = offset
        self.vol_group = f"Volume {vol} ({parts})"
        self.group = self.vol_group
        title = root.find("TITLE")
        if self.variant == "full":
            self.front_matter(fm, vol, parts, revised)
        # title page of the volume and its contents
        self.pg.front = False
        self.pg.page = 1
        ct = title.find("CFRTITLE")
        self.leading_markers(ct.find("TITLEHD"))
        head = self.heading_of(ct.find("TITLEHD"))
        if self.variant == "full":
            self.open(head, 0)
        else:
            self.open(f"Volume {vol} — {head} ({parts})", 0, before=[(f"Volume {vol}", 0)])
        for p in ct.find("TITLEHD"):
            if p.tag == "P":
                self.block("p", p)
        toc = ct.find("CFRTOC")
        if toc is not None:
            for ch in toc.findall("CHAPTI"):
                s = plain(ch.find("SUBJECT")) if ch.find("SUBJECT") is not None else ""
                if s:
                    self.block("note", text=s)
        for ch in title.findall("CHAPTER"):
            self.stats["chapters"] += 1
            ctoc = ch.find("TOC")
            if ctoc is not None:
                self.leading_markers_deep(ctoc)
                th = ctoc.find("TOCHD")
                self.open(self.heading_of(th) if th is not None else "Chapter", 0)
                self.chapter_toc(ctoc)
            for sc in ch.findall("SUBCHAP"):
                self.leading_markers(sc)
                if sc.get("TYPE") == "N" or sc.find("HD") is not None:
                    self.stats["subchapters"] += 1
                    h = self.heading_of(sc)
                    self.open(h, 0)
                for c in sc:
                    if c.tag in ("HD",):
                        continue
                    if c.tag == "RESERVED":
                        self.block("p", c)
                        continue
                    self.node(c)
        if self.variant == "full":
            self.back_matter(root.find("BMTR"))

    def leading_markers_deep(self, e):
        # markers before the first text in document order
        for x in e.iter():
            if x.tag == "PRTPAGE":
                self.pg.marker(x.get("P", ""))
            elif (x.text or "").strip():
                return

    def chapter_toc(self, toc):
        subj = None
        for c in toc:
            if c.tag == "PRTPAGE":
                self.pg.marker(c.get("P", ""))
            elif c.tag == "TOCHD":
                for g in c:
                    if g.tag == "PRTPAGE":
                        self.pg.marker(g.get("P", ""))
            elif c.tag == "SUBCHAP":
                self.block("noteh", text=self.heading_of(c))
            elif c.tag == "CHAPTI":
                for g in c:
                    if g.tag == "PT":
                        subj = plain(g)
                    elif g.tag == "SUBJECT":
                        s = plain(g)
                        pgno = g.get  # noqa
                        self.block("note", text=f"Part {subj} — {s}" if subj else s)
                        subj = None
                    elif g.tag == "RESERVED":
                        self.block("note", text=f"Part {subj} {plain(g)}" if subj else plain(g))
                        subj = None
            elif c.tag == "EDNOTE":
                self.children(c, "note")
            elif c.tag == "SUPPLPUB":
                for g in c:
                    if g.tag == "HD":
                        self.block("noteh", g)
                    elif g.tag == "P":
                        self.block("note", g)


def volume_files():
    files = list(XML.glob("CFR-2025-title26-vol*.xml"))
    return sorted(files, key=lambda p: int(re.search(r"vol(\d+)", p.name)[1]))


def volume_extent(path):
    root = ET.parse(path).getroot()
    nums = [int(p.get("P")) for part in (root.find("TITLE"), root.find("BMTR")) for p in part.iter("PRTPAGE") if p.get("P", "").isdigit()]
    return max(nums)


def download():
    if not ZIP.exists():
        req = urllib.request.Request(ZIP_URL, headers={"User-Agent": "advanced-scroll-parser/1.0"})
        with urllib.request.urlopen(req, timeout=600) as r:
            ZIP.write_bytes(r.read())
    with zipfile.ZipFile(ZIP) as z:
        bad = z.testzip()
        if bad:
            sys.exit(f"corrupt zip member {bad}")
        XML.mkdir(exist_ok=True)
        z.extractall(XML)


def assign_positions(raw, page_count):
    """Each raw section starts on a printed page; several may share one. Place each block by the
    page it is printed on, then share a page among the sections that start on it."""
    # block positions -> section start = position of its first marker (heading sits at section start)
    for s in raw:
        s["pos"] = s["start"]
    # sections must not go backwards
    for a, b in zip(raw, raw[1:]):
        if b["pos"] < a["pos"]:
            b["pos"] = a["pos"]
    i = 0
    while i < len(raw):
        j = i
        while j < len(raw) and raw[j]["pos"] == raw[i]["pos"]:
            j += 1
        base = raw[i]["pos"]
        nxt = raw[j]["pos"] if j < len(raw) else page_count
        span = min(1.0, max(0.0, nxt - base)) if j < len(raw) else min(1.0, max(0.0, page_count - base))
        sizes = [sum(pd.count_words(b["x"]) for b in s["blocks"]) + 12 for s in raw[i:j]]
        total, seen = sum(sizes), 0
        for s, n in zip(raw[i:j], sizes):
            s["pos"] = base + (seen / total * span if total else 0)
            seen += n
        i = j
    for s in raw:
        s["pos"] = min(s["pos"], page_count - 0.001)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--variant", choices=["full", "regs"], default="full")
    ap.add_argument("--out", default=None)
    args = ap.parse_args()
    t0 = time.time()
    download()
    files = volume_files()
    if len(files) != 22:
        sys.exit(f"expected 22 volumes, found {len(files)}")
    extents = [volume_extent(f) for f in files]
    sizes = [x + FRONT_PAGES for x in extents]
    page_count = sum(sizes)

    b = Builder(args.variant)
    offsets, off = [], 0
    for k, (f, size) in enumerate(zip(files, sizes)):
        offsets.append(off)
        b.volume(f, k + 1, off, size)
        off += size
    raw = [s for s in b.raw if s["blocks"] or s["heading"]]
    assign_positions(raw, page_count)

    # page labels: volume · printed page
    labels = []
    for k, size in enumerate(sizes):
        romans = ("i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x")
        labels += [f"{k + 1}·{r}" for r in romans]
        labels += [f"{k + 1}·{p}" for p in range(1, extents[k] + 1)]
    assert len(labels) == page_count

    meta = {
        "id": DOC_ID if args.variant == "full" else DOC_ID + "-regs",
        "title": "Title 26, Code of Federal Regulations — Internal Revenue (revised as of April 1, 2025)",
        "source": "U.S. Government Publishing Office, GovInfo (Code of Federal Regulations, Title 26, 2025 annual edition, 22 volumes)",
        "sourceUrl": ZIP_URL,
        "license": "Public domain (work of the U.S. Government, 17 U.S.C. § 105)",
        "pageLabeling": "Pages of the 22 printed GPO volumes, in volume order; each label is volume·printed page, with the roman front-matter pages i–x counted before page 1; places within a page are estimated",
    }
    manifest, scroll_map, index, chunks = pd.assemble(meta, raw, page_count=page_count)
    manifest["pageLabels"] = labels
    for e in scroll_map:
        e["pageLabel"] = labels[e["pageIndex"]]
    for e in index:
        e["pageLabel"] = labels[e["pageIndex"]]

    out = Path(args.out) if args.out else ROOT / "public" / "previews" / manifest["id"]
    if out.exists():
        shutil.rmtree(out)
    (out / "chunks").mkdir(parents=True)
    (out / "manifest.json").write_text(pd.dumps(manifest), encoding="utf-8")
    (out / "scroll-map.json").write_text(pd.dumps(scroll_map), encoding="utf-8")
    (out / "subsection-index.json").write_text(pd.dumps(index), encoding="utf-8")
    for cid, secs in chunks:
        (out / "chunks" / f"{cid}.json").write_text(pd.dumps({"id": cid, "sections": secs}), encoding="utf-8")

    report = {
        "variant": args.variant, "out": str(out), "pageCount": page_count,
        "volumeExtents": extents, "volumeSizes": sizes, "offsets": offsets,
        "stats": b.stats, "unknownTags": b.unknown, "seconds": round(time.time() - t0, 1),
        "zipSha256": hashlib.sha256(ZIP.read_bytes()).hexdigest(),
    }
    (CACHE / f"cfr26-report-{args.variant}.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
