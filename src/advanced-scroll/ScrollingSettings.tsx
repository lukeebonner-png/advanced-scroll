'use client';
/** The shared Scrolling settings controls: the magnifying fuzz box and scroll bar switches, whether
 *  fast scrolling brings the magnifier up by itself, how sensitive that trigger is, and the fade.
 *  Each app keeps its own storage and passes the current values in; every change comes back as a
 *  small patch. Labels can be overridden per app. Styled by the host's settings classes
 *  (.set-row, .set-range, .link …), which both twins already share, plus scrollSettings.css. */
import { useId, type ReactNode } from 'react';
import {
  FADE_MAX, FADE_MIN, SCROLLING_DEFAULTS, SENSITIVITY_MAX, SENSITIVITY_MIN,
  secondsLabel, sensitivityLabel, type ScrollingSettings,
} from './scrollSettings';

export type ScrollingKey = keyof ScrollingSettings;

export interface ScrollingLabels {
  magnifier: string;
  magnifierHint: string;
  scrollbar: string;
  scrollbarHint: string;
  fastAutoShow: string;
  fastAutoShowHint: string;
  sensitivity: string;
  sensitivityHint: string;
  fade: string;
  fadeHint: string;
  needsMagnifier: string;
}

export const SCROLLING_LABELS: ScrollingLabels = {
  magnifier: 'Magnifying fuzz box',
  magnifierHint: 'Headings and excerpts near your place, with page numbers.',
  scrollbar: 'Scroll bar fuzz box',
  scrollbarHint: 'The grabbable handle and the map of divisions.',
  fastAutoShow: 'Auto-show on fast scroll',
  fastAutoShowHint: 'Brings up the magnifying fuzz box when you scroll quickly, or jump with the keyboard. Off, it still comes up when you grab the scroll bar.',
  sensitivity: 'Fast-scroll sensitivity',
  sensitivityHint: 'Higher means the magnifier appears at a slower scroll; lower means you have to scroll faster. 3 is the default.',
  fade: 'Magnifier fade',
  fadeHint: 'How long it stays up after you stop scrolling.',
  needsMagnifier: 'Applies when Magnifying fuzz box is on.',
};

/** A quiet reset for one setting: a small underlined link, dimmed and disabled while it is at its default. */
export function ResetSetting({ name, atDefault, onReset, text = 'Reset to default' }: {
  /** The setting's name, for screen readers: "Reset Text size to default". */
  name: string;
  atDefault: boolean;
  onReset(): void;
  text?: string;
}) {
  return (
    <button type="button" className="link set-reset" disabled={atDefault} aria-label={`Reset ${name} to default`} onClick={onReset}>
      {text}
    </button>
  );
}

/** A heading row for a setting that is not part of Scrolling (Text size, Appearance), with its reset. */
export function SettingHead({ id, title, atDefault, onReset }: { id: string; title: string; atDefault: boolean; onReset(): void }) {
  return (
    <div className="set-head">
      <h2 id={id}>{title}</h2>
      <ResetSetting name={title} atDefault={atDefault} onReset={onReset} />
    </div>
  );
}

function Toggle({ label, hint, checked, disabled, onChange, reset }: {
  label: string; hint: ReactNode; checked: boolean; disabled?: boolean; onChange(v: boolean): void; reset?: ReactNode;
}) {
  const id = useId();
  return (
    <div className={`set-row set-ctl${disabled ? ' is-off' : ''}`}>
      <label className="set-row-text" htmlFor={id}>
        <span className="set-label">{label}</span>
        <span className="set-hint" id={`${id}-h`}>{hint}</span>
      </label>
      <input id={id} type="checkbox" role="switch" aria-label={label} aria-describedby={`${id}-h`} checked={checked} disabled={disabled}
        onChange={e => onChange(e.target.checked)} />
      {reset}
    </div>
  );
}

function Range({ label, readout, valueText, min, max, value, disabled, hint, ends, onChange, reset }: {
  label: string; readout: string; valueText: string; min: number; max: number; value: number; disabled?: boolean;
  hint: ReactNode; ends?: [string, string]; onChange(v: number): void; reset?: ReactNode;
}) {
  const id = useId();
  return (
    <div className={`set-field set-ctl${disabled ? ' is-off' : ''}`}>
      <div className="set-range-head">
        <label className="set-label" htmlFor={id}>{label}</label>
        <output htmlFor={id}>{readout}</output>
        {reset}
      </div>
      <input id={id} className="set-range" type="range" min={min} max={max} step={1} value={value} disabled={disabled}
        aria-valuetext={valueText} aria-describedby={`${id}-h`} onChange={e => onChange(Number(e.target.value))} />
      {ends && <div className="set-ends" aria-hidden="true"><span>{ends[0]}</span><span>{ends[1]}</span></div>}
      <p className="set-hint" id={`${id}-h`}>{hint}</p>
    </div>
  );
}

export function ScrollingSettingsControls({ value, onChange, labels, resets = true }: {
  value: ScrollingSettings;
  onChange(patch: Partial<ScrollingSettings>): void;
  labels?: Partial<ScrollingLabels>;
  /** Per-setting Reset to default buttons. On by default. */
  resets?: boolean;
}) {
  const L = { ...SCROLLING_LABELS, ...labels };
  const d = SCROLLING_DEFAULTS;
  const sub = !value.magnifier;
  const noteId = useId();
  const reset = (key: ScrollingKey, name: string) => resets
    ? <ResetSetting name={name} atDefault={value[key] === d[key]}
        onReset={() => onChange({ [key]: d[key] } as Partial<ScrollingSettings>)} />
    : null;
  
  return (
    <div className="set-scrolling">
      <Toggle label={L.magnifier} hint={L.magnifierHint} checked={value.magnifier} onChange={magnifier => onChange({ magnifier })} reset={reset('magnifier', L.magnifier)} />
      <Toggle label={L.scrollbar} hint={L.scrollbarHint} checked={value.scrollbar} onChange={scrollbar => onChange({ scrollbar })} reset={reset('scrollbar', L.scrollbar)} />
      <div className={`set-sub${sub ? ' is-off' : ''}`} role="group" aria-label={`${L.magnifier} options`} aria-describedby={sub ? noteId : undefined}>
        {sub && <p className="set-hint set-needs-note" id={noteId}>{L.needsMagnifier}</p>}
        <Toggle label={L.fastAutoShow} hint={L.fastAutoShowHint} checked={value.fastAutoShow} disabled={sub}
          onChange={fastAutoShow => onChange({ fastAutoShow })} reset={reset('fastAutoShow', L.fastAutoShow)} />
        <Range label={L.sensitivity} readout={sensitivityLabel(value.sensitivity)} valueText={sensitivityLabel(value.sensitivity)}
          min={SENSITIVITY_MIN} max={SENSITIVITY_MAX} value={value.sensitivity} disabled={sub} hint={L.sensitivityHint}
          ends={['Less sensitive', 'More sensitive']} onChange={sensitivity => onChange({ sensitivity })} reset={reset('sensitivity', L.sensitivity)} />
      </div>
      <Range label={L.fade} readout={secondsLabel(value.fadeSec)} valueText={secondsLabel(value.fadeSec)} min={FADE_MIN} max={FADE_MAX}
        value={value.fadeSec} hint={L.fadeHint} onChange={fadeSec => onChange({ fadeSec })} reset={reset('fadeSec', L.fade)} />
    </div>
  );
}
