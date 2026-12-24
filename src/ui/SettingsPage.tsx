import { useEffect, useState } from 'react';
import { DEFAULTS, saveSettings, useSettings, type Appearance, type TextSize } from '../lib/settings';
import { ScrollingSettingsControls, SettingHead } from '../advanced-scroll/ScrollingSettings';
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

        <section aria-labelledby="set-text">
          <SettingHead id="set-text" title="Text size" atDefault={s.textSize === DEFAULTS.textSize} onReset={() => saveSettings({ textSize: DEFAULTS.textSize })} />
          <div className="set-text-picks" role="radiogroup" aria-label="Text size">
            <Seg name="text" value={s.textSize} options={[{ id: 'device', label: 'Match device' }]} onChange={size} />
            <Seg name="text" className="set-text-steps" value={s.textSize} options={STEPS.map(n => ({ id: n, label: String(n) }))} onChange={size} />
          </div>
          <p className="set-hint">Match device follows the text size on your phone or computer. 1 to 5 stay the same on this device. Match device is the default.</p>
        </section>

        <section aria-labelledby="set-appearance">
          <SettingHead id="set-appearance" title="Appearance" atDefault={s.appearance === DEFAULTS.appearance} onReset={() => saveSettings({ appearance: DEFAULTS.appearance })} />
          <div role="radiogroup" aria-label="Appearance">
            <Seg name="appearance" value={s.appearance} options={APPEARANCES} onChange={appearance => saveSettings({ appearance })} />
          </div>
          <p className="set-hint">Match device follows the light or dark setting on your phone or computer. Choosing Light or Dark keeps it that way on this device only.</p>
        </section>

        <section aria-labelledby="set-scrolling">
          <h2 id="set-scrolling">Scrolling</h2>
          <ScrollingSettingsControls value={s} onChange={saveSettings} />
        </section>

        <section className="set-end">
          <button type="button" className="link" disabled={allDefault(s)} onClick={() => saveSettings({ ...DEFAULTS })}>Reset all to defaults</button>
        </section>
      </main>
    </>
  );
}
