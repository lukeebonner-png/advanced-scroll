import { DEFAULTS, saveSettings, useSettings, type Settings } from '../lib/settings';

function Toggle({ label, note, checked, onChange }: { label: string; note: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <label className="row">
      <span><strong>{label}</strong><em>{note}</em></span>
      <input type="checkbox" role="switch" aria-label={label} checked={checked} onChange={e => onChange(e.target.checked)} />
    </label>
  );
}

export function SettingsPage({ back }: { back: string }) {
  const s = useSettings();
  return (
    <main className="sheet">
      <h1>Settings</h1>
      <Toggle label="Magnifying fuzz box" note="Headings and excerpts near your place, with page numbers." checked={s.magnifier} onChange={magnifier => saveSettings({ magnifier })} />
      <Toggle label="Scroll bar fuzz box" note="The grabbable handle, page indicator and division map." checked={s.scrollbar} onChange={scrollbar => saveSettings({ scrollbar })} />
      <label className="row">
        <span><strong>Text size</strong><em>{s.textSize} of 5</em></span>
        <input type="range" min={1} max={5} value={s.textSize} aria-label="Text size" onChange={e => saveSettings({ textSize: Number(e.target.value) as Settings['textSize'] })} />
      </label>
      <label className="row">
        <span><strong>Theme</strong></span>
        <select value={s.theme} aria-label="Theme" onChange={e => saveSettings({ theme: e.target.value as Settings['theme'] })}>
          <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
        </select>
      </label>
      <label className="row">
        <span><strong>Magnifier fade</strong><em>Time at rest before it fades</em></span>
        <select value={s.fadeMs} aria-label="Magnifier fade" onChange={e => saveSettings({ fadeMs: Number(e.target.value) })}>
          {[1000, 2000, 4000, 8000].map(v => <option key={v} value={v}>{v / 1000} seconds</option>)}
        </select>
      </label>
      <p className="actions">
        <button className="button" onClick={() => saveSettings(DEFAULTS)}>Reset to defaults</button>
        <a className="button primary" href={back}>Back to reading</a>
        <a className="button" href="#/">Home</a>
      </p>
    </main>
  );
}
