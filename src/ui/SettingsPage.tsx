import { useId } from 'react';
import { DEFAULTS, FADE_MAX, FADE_MIN, saveSettings, secondsLabel, useSettings, type Appearance, type TextSize } from '../lib/settings';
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

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange(v: boolean): void }) {
  const id = useId();
  return (
    <label className="set-row" htmlFor={id}>
      <span className="set-row-text">
        <span className="set-label">{label}</span>
        <span className="set-hint" id={`${id}-h`}>{hint}</span>
      </span>
      <input id={id} type="checkbox" role="switch" aria-label={label} aria-describedby={`${id}-h`} checked={checked} onChange={e => onChange(e.target.checked)} />
    </label>
  );
}

/** `done` is the page Settings was opened from; `reading` is the last reading view. */
export function SettingsPage({ done, reading }: { done: string; reading: string }) {
  const s = useSettings();
  const size = (v: TextSize) => saveSettings({ textSize: v });
  return (
    <>
      <TopBar title="Settings" back={done} action={<a className="btn set-done" href={done}>Done</a>} />
      <main className="wrap settings">
        <h1>Settings</h1>
        <p className="set-lede">Saved on this device.</p>

        <section aria-labelledby="set-text">
          <h2 id="set-text">Text size</h2>
          <div className="set-text-picks" role="radiogroup" aria-label="Text size">
            <Seg name="text" value={s.textSize} options={[{ id: 'device', label: 'Match device' }]} onChange={size} />
            <Seg name="text" className="set-text-steps" value={s.textSize} options={STEPS.map(n => ({ id: n, label: String(n) }))} onChange={size} />
          </div>
          <p className="set-hint">Match device follows the text size on your phone or computer. 1 to 5 stay the same on this device. 2 is the default.</p>
        </section>

        <section aria-labelledby="set-appearance">
          <h2 id="set-appearance">Appearance</h2>
          <div role="radiogroup" aria-label="Appearance">
            <Seg name="appearance" value={s.appearance} options={APPEARANCES} onChange={appearance => saveSettings({ appearance })} />
          </div>
          <p className="set-hint">Match device follows the light or dark setting on your phone or computer. Choosing Light or Dark keeps it that way on this device only.</p>
        </section>

        <section aria-labelledby="set-scrolling">
          <h2 id="set-scrolling">Scrolling</h2>
          <Toggle label="Magnifying fuzz box" hint="Headings and excerpts near your place, with page numbers." checked={s.magnifier} onChange={magnifier => saveSettings({ magnifier })} />
          <Toggle label="Scroll bar fuzz box" hint="The grabbable handle and the map of divisions." checked={s.scrollbar} onChange={scrollbar => saveSettings({ scrollbar })} />
          <div className="set-field">
            <label className="set-range-head" htmlFor="set-fade">
              <span className="set-label">Magnifier fade</span>
              <output>{secondsLabel(s.fadeSec)}</output>
            </label>
            <input id="set-fade" className="set-range" type="range" min={FADE_MIN} max={FADE_MAX} step={1} value={s.fadeSec}
              aria-valuetext={secondsLabel(s.fadeSec)} onChange={e => saveSettings({ fadeSec: Number(e.target.value) })} />
            <p className="set-hint">How long it stays up after you stop scrolling.</p>
          </div>
        </section>

        <section className="set-end">
          <div className="set-nav">
            <a className="btn" href={reading}>Back to reading</a>
            <a className="btn" href="#/">Home</a>
          </div>
          <button type="button" className="link" onClick={() => saveSettings(DEFAULTS)}>Reset to defaults</button>
        </section>
      </main>
    </>
  );
}
