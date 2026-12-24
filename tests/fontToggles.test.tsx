// @vitest-environment jsdom
/** "Retain original document font" (on by default) and "Match UI to document font" (off by default).
 *  All documents here are invented. */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import JSZip from 'jszip';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanFontName, dominantFont, fontStack, pdfFontName, tally, type FontTally } from '../src/lib/fontNames';
import { DEFAULTS, KEY, readSettings, saveSettings } from '../src/lib/settings';
import { parseFile } from '../src/parsers';
import { fontRules } from '../src/parsers/cssFonts';
import { Reader } from '../src/ui/Reader';
import { SettingsPage } from '../src/ui/SettingsPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const prose = 'This is an invented sentence about a quiet harbour and its boats. '.repeat(4);
const open = (name: string, data: BlobPart) => parseFile(new File([data], name));
const family = async (name: string, data: BlobPart) => (await open(name, data)).manifest.fontFamily;

describe('font settings', () => {
  beforeEach(() => localStorage.clear());
  it('keeps the original font and leaves the UI alone by default, also for earlier saved settings', () => {
    expect([DEFAULTS.retainOriginalFont, DEFAULTS.matchUiToDocFont]).toEqual([true, false]);
    expect(readSettings(JSON.stringify({ textSize: 3 }))).toMatchObject({ retainOriginalFont: true, matchUiToDocFont: false });
    expect(readSettings(JSON.stringify({ retainOriginalFont: 'no', matchUiToDocFont: 1 }))).toMatchObject({ retainOriginalFont: true, matchUiToDocFont: false });
    expect(readSettings(JSON.stringify({ retainOriginalFont: false, matchUiToDocFont: true }))).toMatchObject({ retainOriginalFont: false, matchUiToDocFont: true });
  });
  it('has both switches, each with a reset, and Reset all restores them', async () => {
    saveSettings({ ...DEFAULTS });
    const el = document.body.appendChild(document.createElement('div'));
    const root = createRoot(el);
    await act(async () => root.render(createElement(SettingsPage, { done: '#/' })));
    const box = (label: string) => el.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
    const button = (label: string) => el.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
    const saved = () => JSON.parse(localStorage.getItem(KEY)!);
    const retain = 'Retain original document font', match = 'Match UI to document font';
    expect([box(retain).checked, box(match).checked]).toEqual([true, false]);
    await act(async () => box(retain).click());
    await act(async () => box(match).click());
    expect(saved()).toMatchObject({ retainOriginalFont: false, matchUiToDocFont: true });
    await act(async () => button(`Reset ${retain} to default`).click());
    expect(saved()).toMatchObject({ retainOriginalFont: true, matchUiToDocFont: true });
    await act(async () => el.querySelector<HTMLButtonElement>('.set-end button')!.click());
    expect(saved()).toMatchObject({ retainOriginalFont: true, matchUiToDocFont: false });
    act(() => root.unmount()); el.remove();
  });
});

describe('font names', () => {
  it('strips PDF subset prefixes and style suffixes', () => {
    expect(cleanFontName('BCDEEE+TimesNewRomanPSMT')).toBe('TimesNewRoman');
    expect(cleanFontName('ABCDEF+Arial,BoldItalic')).toBe('Arial');
    expect(cleanFontName('Helvetica-Oblique')).toBe('Helvetica');
    expect(cleanFontName('Times New Roman')).toBe('Times New Roman');
  });
  it('maps known names to stacks and keeps the generic for others', () => {
    expect(fontStack('BCDEEE+TimesNewRomanPSMT')).toBe("'Times New Roman', Times, 'Liberation Serif', serif");
    expect(fontStack('Helvetica')).toBe("Helvetica, Arial, 'Liberation Sans', sans-serif");
    expect(fontStack('Courier')).toBe("'Courier New', Courier, 'Liberation Mono', monospace");
    expect(fontStack('Georgia, serif')).toBe('Georgia, serif');
    expect(fontStack('Calibri')).toBe('Calibri, Carlito, sans-serif');
    expect(fontStack('Harbour Grotesk, sans-serif')).toBe("'Harbour Grotesk', sans-serif");
    expect(fontStack('monospace')).toBe('monospace');
  });
  it('gives nothing for absent or unsafe values', () => {
    for (const v of [undefined, null, '', 7, {}, 'url(x)', 'a;}body{', 'inherit', 'g_d0_f1', 'x'.repeat(400)]) expect(fontStack(v)).toBeNull();
  });
  it('weighs fonts by characters, and names none when most text names none', () => {
    const t: FontTally = new Map();
    tally(t, 'Arial', 'head'); tally(t, pdfFontName('ABCDEF+TimesNewRomanPSMT', 'serif'), 'a much longer body of text');
    expect(dominantFont(t)).toBe('TimesNewRoman, serif');
    tally(t, undefined, 'x'.repeat(100));
    expect(dominantFont(t)).toBeUndefined();
    expect(pdfFontName(undefined, 'sans-serif')).toBe('sans-serif');
  });
});

describe('what each format records', () => {
  it('HTML: body and paragraph rules, classes and inline styles', async () => {
    expect(await family('a.html', `<style>body{font-family:Georgia, serif}h1{font-family:Impact}</style><h1>Title</h1><p>${prose}</p>`)).toBe('Georgia, serif');
    expect(await family('a.html', `<style>body{font:14px/1.5 "Courier New", monospace}</style><main><p>${prose}</p></main>`)).toBe('Courier New, monospace');
    expect(await family('a.html', `<style>p{font-family:Verdana}.n{font-family:Arial}</style><p class="n">${prose}</p>`)).toBe('Arial');
    expect(await family('a.html', `<p style="font-family: Tahoma">${prose}</p>`)).toBe('Tahoma');
    expect(await family('a.html', `<style>@media print{body{font-family:Arial}}</style><p>${prose}</p>`)).toBeUndefined();
    expect([...fontRules('@font-face{font-family:X} p{color:red}')]).toEqual([]);
  });

  const docx = async (styles: string, runs: string, theme?: string) => {
    const z = new JSZip(), ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    z.file('word/document.xml', `<w:document ${ns}><w:body><w:p><w:r>${runs}<w:t>${prose}</w:t></w:r></w:p></w:body></w:document>`);
    z.file('word/styles.xml', `<w:styles ${ns}>${styles}</w:styles>`);
    if (theme) z.file('word/theme/theme1.xml', `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:themeElements><a:fontScheme><a:minorFont><a:latin typeface="${theme}"/></a:minorFont></a:fontScheme></a:themeElements></a:theme>`);
    return family('a.docx', await z.generateAsync({ type: 'arraybuffer' }));
  };
  it('DOCX: defaults, Normal, the run itself and the theme', async () => {
    const defaults = '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Cambria"/></w:rPr></w:rPrDefault></w:docDefaults>';
    const normal = '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr><w:rFonts w:ascii="Arial"/></w:rPr></w:style>';
    expect(await docx(defaults, '')).toBe('Cambria');
    expect(await docx(defaults + normal, '')).toBe('Arial');
    expect(await docx(normal, '<w:rPr><w:rFonts w:ascii="Georgia"/></w:rPr>')).toBe('Georgia');
    expect(await docx('', '<w:rPr><w:rFonts w:asciiTheme="minorHAnsi"/></w:rPr>', 'Calibri')).toBe('Calibri');
    expect(await docx('', '')).toBeUndefined();
  });

  it('EPUB: the style sheet inside the book', async () => {
    const z = new JSZip();
    z.file('META-INF/container.xml', '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="c.opf"/></rootfiles></container>');
    z.file('c.opf', '<package xmlns="http://www.idpf.org/2007/opf"><manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/><item id="s" href="s.css" media-type="text/css"/></manifest><spine><itemref idref="a"/></spine></package>');
    z.file('s.css', '.calibre { font-family: "Palatino Linotype", serif; }');
    z.file('a.xhtml', `<html><body class="calibre"><h1>One</h1><p>${prose}</p></body></html>`);
    expect(await family('a.epub', await z.generateAsync({ type: 'arraybuffer' }))).toBe('Palatino Linotype, serif');
  });

  it('JSON passes a named font through; text and Markdown have none', async () => {
    const native = JSON.parse(readFileSync('public/sample.json', 'utf8'));
    expect(await family('a.json', JSON.stringify(native))).toBeUndefined();
    native.manifest.fontFamily = 'Georgia, serif';
    expect(await family('a.json', JSON.stringify(native))).toBe('Georgia, serif');
    expect(await family('a.txt', prose)).toBeUndefined();
    expect(await family('a.md', `# One\n\n${prose}`)).toBeUndefined();
  });
});

describe('the reader in the four switch states', () => {
  afterEach(() => { saveSettings({ ...DEFAULTS }); localStorage.clear(); sessionStorage.clear(); document.body.innerHTML = ''; });
  const state = async (retain: boolean, match: boolean, html: string) => {
    window.scrollTo = () => {};
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
    saveSettings({ retainOriginalFont: retain, matchUiToDocFont: match });
    const source = await open('a.html', html);
    const el = document.body.appendChild(document.createElement('div'));
    const root = createRoot(el);
    await act(async () => root.render(createElement(Reader, { source, docId: 'upload' })));
    const r = document.documentElement;
    const seen = [r.style.getPropertyValue('--doc-font'), 'docFont' in r.dataset, 'uiFont' in r.dataset];
    expect(el.querySelector('.doc')).not.toBeNull();
    act(() => root.unmount());
    expect([r.style.getPropertyValue('--doc-font'), 'docFont' in r.dataset, 'uiFont' in r.dataset]).toEqual(['', false, false]);
    return seen;
  };
  const arial = `<style>body{font-family:Arial}</style><p>${prose}</p>`;
  const stack = "Arial, Helvetica, 'Liberation Sans', sans-serif";
  it.each([
    [false, false, ['', false, false]],
    [true, false, [stack, true, false]],
    [false, true, ['', false, false]],
    [true, true, [stack, true, true]],
  ])('retain %s, match %s', async (retain, match, expected) => {
    expect(await state(retain, match, arial)).toEqual(expected);
  });
  it('stays in EB Garamond when the file names no font', async () => {
    expect(await state(true, true, `<p>${prose}</p>`)).toEqual(['', false, false]);
  });
  it('styles the text by one attribute and the magnifier, labels and header by the other', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    expect(css).toContain('html[data-doc-font] .doc { font-family: var(--doc-font);');
    expect(css).toContain('html[data-ui-font] :is(.pdx, .appbar.bookbar, .drawer) { --book: var(--doc-font); }');
  });
});
