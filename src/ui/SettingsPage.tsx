import { useEffect, useState } from 'react';
import { DEFAULTS, saveSettings, useSettings, type Appearance, type TextSize } from '../lib/settings';
import { ResetSetting, ScrollingSettingsControls } from '../advanced-scroll/ScrollingSettings';
import { getUploaded, PREVIEWS } from '../lib/documents';
import { savedPage } from '../lib/place';
import { isSavedId, savedMeta, SAVED_PREFIX } from '../lib/saved';
import { TopBar } from './TopBar';

const APPEARANCES: { id: Appearance; label: string }[] = [
  { id: 'device', label: 'Match device' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];
const STEPS = [1, 2, 3, 4, 5] as const;

function Seg<T extends string | number>({ name, value, options, onChange, className }: {
  name: string; value: T | null | string; options: { id: T; label: string }[]; onChange(v: T): void; className?: string;
}) {
  return (
    <div className={`set-seg${className ? ` ${className}` : ''}`}>
      {options.map(o => (
        <label key={String(o.id)} className={o.id === value ? 'on' : ''}>
          <input type="radio" name={name} value={String(o.id)} checked={o.id === value} onChange={() => onChange(o.id)} />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  );
}

/** A switch row, marked up as the Scrolling switches are. */
function FontSwitch({ id, label, hint, checked, atDefault, onChange, onReset }: {
  id: string; label: string; hint: string; checked: boolean; atDefault: boolean; onChange(v: boolean): void; onReset(): void;
}) {
  return (
    <div className="set-row set-ctl">
      <label className="set-row-text" htmlFor={id}>
        <span className="set-label">{label}</span>
        <span className="set-hint" id={`${id}-h`}>{hint}</span>
      </label>
      <input id={id} type="checkbox" role="switch" aria-label={label} aria-describedby={`${id}-h`} checked={checked} onChange={e => onChange(e.target.checked)} />
      <ResetSetting name={label} atDefault={atDefault} onReset={onReset} />
    </div>
  );
}

/** Where the back chevron leads: Home, or the file (and its page) Settings was opened from. */
function backTo(done: string, savedTitle?: string | null): { title: string; page?: string; file: boolean } {
  const [, route = '', id = ''] = done.split('/');
  if (route !== 'read' || !id) return { title: route === 'upload' ? 'Your own file' : 'Home', file: false };
  const docId = decodeURIComponent(id);
  if (isSavedId(docId)) return { title: savedTitle ?? 'Your file', page: `(page ${savedPage(docId).toLocaleString('en-US')})`, file: true };
  const title = docId === 'upload' ? getUploaded()?.manifest.title ?? 'Your file' : PREVIEWS.find(p => p.id === docId)?.short;
  if (!title) return { title: 'Home', file: false };
  return { title, page: `(page ${savedPage(docId).toLocaleString('en-US')})`, file: true };
}

const allDefault = (s: typeof DEFAULTS) => (Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]).every(k => s[k] === DEFAULTS[k]);

/** `done` is the page Settings was opened from. */
export function SettingsPage({ done }: { done: string }) {
  const s = useSettings();
  const size = (v: TextSize) => saveSettings({ textSize: v });
  const [, route = '', rawId = ''] = done.split('/');
  const savedId = route === 'read' && isSavedId(decodeURIComponent(rawId)) ? decodeURIComponent(rawId).slice(SAVED_PREFIX.length) : null;
  const [savedTitle, setSavedTitle] = useState<string | null>(null);
  useEffect(() => {
    if (!savedId) return;
    let live = true;
    savedMeta(savedId).then(m => { if (live) setSavedTitle(m?.title ?? null); });
    return () => { live = false; };
  }, [savedId]);
  const from = backTo(done, savedTitle);
  const label = from.page ? `${from.title} ${from.page}` : from.title;
  const fromFile = from.file;
  return (
    <>
      <TopBar title={from.title} page={from.page} back={done} backLabel={`Back to ${label}`}
        action={fromFile ? <a className="btn set-home" href="#/">Home</a> : undefined} />
      <main className="wrap settings">
        <h1>Settings</h1>
        <p className="set-lede">Saved on this device.</p>

        <section className="set-group" aria-labelledby="set-display">
          <h2 className="set-group-head" id="set-display">Display</h2>

          <div className="set-item" role="group" aria-labelledby="set-text">
            <div className="set-head">
              <span className="set-label" id="set-text">Text size</span>
              <ResetSetting name="Text size" atDefault={s.textSize === DEFAULTS.textSize} onReset={() => saveSettings({ textSize: DEFAULTS.textSize })} />
            </div>
            <div className="set-text-picks" role="radiogroup" aria-label="Text size">
              <Seg name="text" value={s.textSize} options={[{ id: 'device', label: 'Match device' }]} onChange={size} />
              <Seg name="text" className="set-text-steps" value={s.textSize} options={STEPS.map(n => ({ id: n, label: String(n) }))} onChange={size} />
            </div>
            <p className="set-hint">Match device follows the text size on your phone or computer. 1 to 5 stay the same on this device. Match device is the default.</p>
          </div>

          <div className="set-item" role="group" aria-labelledby="set-appearance">
            <div className="set-head">
              <span className="set-label" id="set-appearance">Appearance</span>
              <ResetSetting name="Appearance" atDefault={s.appearance === DEFAULTS.appearance} onReset={() => saveSettings({ appearance: DEFAULTS.appearance })} />
            </div>
            <div role="radiogroup" aria-label="Appearance">
              <Seg name="appearance" value={s.appearance} options={APPEARANCES} onChange={appearance => saveSettings({ appearance })} />
            </div>
            <p className="set-hint">Match device follows the light or dark setting on your phone or computer. Choosing Light or Dark keeps it that way on this device only.</p>
          </div>

          <FontSwitch id="set-original-font" label="Retain original document font" checked={s.retainOriginalFont}
            hint="Shows an imported document in its original font, or a close match on this device, when the PDF, EPUB, DOCX, HTML or JSON file names one. Otherwise, and when off, the text is in EB Garamond. On is the default."
            atDefault={s.retainOriginalFont === DEFAULTS.retainOriginalFont} onChange={retainOriginalFont => saveSettings({ retainOriginalFont })}
            onReset={() => saveSettings({ retainOriginalFont: DEFAULTS.retainOriginalFont })} />
          <FontSwitch id="set-match-font" label="Match UI to document font" checked={s.matchUiToDocFont}
            hint="Sets the magnifier, section labels, header and contents list in the same font as the document text. Off keeps them in EB Garamond. Off is the default."
            atDefault={s.matchUiToDocFont === DEFAULTS.matchUiToDocFont} onChange={matchUiToDocFont => saveSettings({ matchUiToDocFont })}
            onReset={() => saveSettings({ matchUiToDocFont: DEFAULTS.matchUiToDocFont })} />
        </section>

        <section className="set-group" aria-labelledby="set-scrolling">
          <h2 className="set-group-head" id="set-scrolling">Scrolling</h2>
          <ScrollingSettingsControls value={s} onChange={saveSettings} />
        </section>

        <section className="set-group" aria-labelledby="set-app">
          <h2 className="set-group-head" id="set-app">App</h2>
          <p className="set-field set-install"><a className="btn" href="#/install">Install</a></p>
          <p className="set-hint">Always available here, even if the Install button on Home is hidden.</p>
        </section>

        <section className="set-end">
          <button type="button" className="link" disabled={allDefault(s)} onClick={() => saveSettings({ ...DEFAULTS })}>Reset all to defaults</button>
        </section>
      </main>
    </>
  );
}
