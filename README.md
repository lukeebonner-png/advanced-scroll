# Advanced Scroll

A variable-speed scroll bar and a magnifying fuzz box for very long documents. One handle crosses 4,213 pages in a stroke; a second box walks them heading by heading. Documents are indexed by fixed rules, with no language models, either at build time or in your browser.

![The landing page with its live preview](docs/screenshots/landing.png)

![The reader with the scroll bar held and the magnifying fuzz box open](docs/screenshots/reader.png)

## Features

- **Scroll bar fuzz box.** A grabbable handle that spans the whole document, a live page number, and a soft map of the top divisions while held.
- **Magnifying fuzz box.** Headings and excerpts near your place, each with its page. It glides at its own pace as you scroll, and dragging its list moves it 1:1 under your finger and takes the document with it. It comes up for a fast scroll (or the **Magnify** button) and fades after about 2 seconds at rest.
- **Independent toggles.** Either box, both, or neither. Choices are kept in `localStorage`, with text size, theme and fade delay.
- **Chunked reading.** Only a window of sections is mounted; content loads on demand, so long documents open quickly.
- **Deterministic parsing.** The same input always gives the same index.
- **Private uploads.** Files are parsed in the browser and never leave your device.

## Quick start

Requires Node 22.22.2 or newer (and Python 3.10 or newer only to rebuild the previews).

```sh
npm install
npm run dev        # development server
npm test           # unit tests and checks of the shipped previews
npm run build      # type check and production build into dist/
npm run preview    # serve dist/

python3 scripts/parse_docs.py              # rebuild all five previews
python3 scripts/parse_docs.py federalist   # or just some
```

The parser uses only the Python standard library. It downloads its sources once into `.source-cache/`.

The build uses relative paths and hash routes, so `dist/` works from any static folder.

## Upload formats

Everything is parsed client-side.

| Format | How subsections are derived |
| --- | --- |
| `.txt` | Virtual pages of about 350 words. Headings found by rule (numbered divisions, ALL-CAPS lines, short standalone headings). A stretch with no heading is labelled with the opening sentence of its longest paragraph, truncated with `…` |
| `.pdf` | `pdfjs-dist`. Page labels kept; embedded bookmarks used when present, otherwise the plain-text rules per page |
| `.md`, `.markdown` | `#`, `##`, `###` headings |
| `.epub` | `jszip`; reading order, nav or NCX contents, and XHTML headings |
| `.html`, `.htm` | The browser's `DOMParser`; `h1`–`h6`. Scripts are never run and only text is kept |
| `.docx` | `mammoth`; Heading 1–3 styles |
| `.json` | The native schema, validated and loaded as it stands ([sample](public/sample.json)) |

**Not in v1:** scanned or image-only PDFs (they need OCR), legacy `.doc`, RTF, ODT and LaTeX.

## Preview documents

All five are public domain and ship pre-parsed in `public/previews/`.

| Document | Source | Pages | Sections | Index entries | Chunks | Size |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| King James Bible (1769, with Apocrypha) | [eBible.org](https://ebible.org/details.php?id=eng-kjv), courtesy of the CrossWire Bible Society | 1,704 | 1,379 | 3,091 | 42 | 6.7 MB |
| American Standard Version (1901) | [eBible.org](https://ebible.org/details.php?id=eng-asv) | 1,436 | 1,199 | 2,652 | 35 | 5.7 MB |
| The Federalist Papers (85 essays) | [Project Gutenberg #1404](https://www.gutenberg.org/ebooks/1404) | 550 | 208 | 617 | 9 | 1.4 MB |
| 26 U.S.C., Internal Revenue Code (2024) | [GovInfo](https://www.govinfo.gov/content/pkg/USCODE-2024-title26/html/USCODE-2024-title26.htm) | 4,213 | 3,427 | 9,086 | 142 | 31.6 MB |
| 26 U.S.C. Subtitle A, Income Taxes (2024) | [GovInfo](https://www.govinfo.gov/content/pkg/USCODE-2024-title26/html/USCODE-2024-title26-subtitleA.htm) | 2,540 | 1,642 | 4,947 | 89 | 18.9 MB |

About page numbers:

- The U.S. Code pages follow the GPO print PDF, using the page recorded for each unit in GovInfo's HTML. Positions within a page are estimated.
- The Bible and Federalist pages are virtual. Both Bibles use one page size, chosen so the King James text runs to 1,704 pages.
- A "section" is a stretch the reader loads and paints. Very long ones are split.

## Look, and the Book of Common Prayer

The typography is inspired by the Book of Common Prayer: EB Garamond (`@fontsource/eb-garamond`, bundled locally), warm book paper, a calm serif hierarchy, hairline rules and a rubric red.

**No text of the 2019 Book of Common Prayer is included.** That book and its New Coverdale Psalter are copyright © 2019 by the Anglican Church in North America, so they are intentionally left out of this MIT repository. If you are authorized to use a copy, you can load your own file in the browser.

## How it fits together

```
src/engine/
  schema.ts        document schema shared by every parser and the reader
  assemble.ts      sections -> pages, scroll map, subsection index, chunks
  text.ts          heading detection, opening sentences, ellipsis labels
  bookOutline.ts   tidies the heading outline to page level
  source.ts        loads pre-parsed previews
  pageScrub.ts     thumb position <-> place in the document
  pageRail.ts      division map beside the bar, labels kept clear of the finger
  pageLoupe.ts     magnifier layout; continuous mapping of list <-> place
  glide.ts         smoothing
  scrollGate.ts    tells a fast scroll from reading
  sectionReach.ts  extend or replace the mounted window
  streamQueue.ts   one paint job per frame
  trackReserve.ts  keeps the header height steady so the bar never shifts
  pageScroll.ts    the reader's own scrolling frame
src/parsers/       the seven browser formats
src/ui/            Reader, ScrollBarFuzzBox, Magnifier, Contents, pages
scripts/parse_docs.py   build-time parser for the previews
```

### Schema

One coordinate runs through everything: a place measured in pages, from 0 to `pageCount`. `scrollRatio` and `ratio` are that place divided by `pageCount`.

A preview is a folder:

- `manifest.json`: id, title, author, source, license, `pageCount`, `wordCount`, `sectionCount`, `entryCount`, page labelling and the chunk list
- `scroll-map.json`: one entry per section: `id`, `heading`, `label`, `pageLabel`, `pageIndex`, `scrollRatio`, `renderCost`, `chunkId`, `level`, `group`
- `subsection-index.json`: the magnifier's lines: `id`, `label`, `pageLabel`, `pageIndex`, `ratio`, `level`, `heading`
- `chunks/<id>.json`: the text, as sections of typed blocks

An uploaded `.json` file is the same thing in one object: `{ manifest, scrollMap, subsectionIndex, sections }`.

## License and attribution

Code is [MIT](LICENSE), copyright © 2026 Luke Bonner. The MIT license does not cover the preview texts, which come from the sources above:

- **King James Version:** public domain in most of the world; in the United Kingdom it is under Crown rights.
- **American Standard Version:** public domain.
- **The Federalist Papers:** public domain in the United States; transcription from Project Gutenberg with its front and back matter removed.
- **United States Code:** a work of the U.S. Government (17 U.S.C. § 105). This is not an official version.

Main packages: [EB Garamond](https://github.com/octaviopardo/EBGaramond12) (SIL Open Font License 1.1), React (MIT), PDF.js (Apache-2.0), JSZip (MIT), Mammoth (BSD-2-Clause).
