import { useState } from 'react';
import { detectPlatform, promptInstall, useCanPromptInstall, useStandalone, type Platform } from '../lib/install';
import { TopBar } from './TopBar';

interface Guide { id: Platform; title: string; steps: React.ReactNode[]; note?: React.ReactNode }

const GUIDES: Guide[] = [
  {
    id: 'ios', title: 'iPhone and iPad (Safari)',
    steps: [
      <>Tap the <strong>Share</strong> icon (a square with an arrow pointing up).</>,
      <>Scroll down and tap <strong>Add to Home Screen</strong>.</>,
      <>Tap <strong>Add</strong>.</>,
    ],
    note: 'If you opened this page in Chrome or Firefox on an iPhone or iPad, the steps are the same: Share, then Add to Home Screen. Safari is the most reliable.',
  },
  {
    id: 'android-chrome', title: 'Android (Chrome)',
    steps: [
      <>Tap the menu button (<strong>⋮</strong>) in the top-right corner.</>,
      <>Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>).</>,
      <>Confirm by tapping <strong>Install</strong>.</>,
    ],
  },
  {
    id: 'android-other', title: 'Android (Samsung Internet or Firefox)',
    steps: [
      <><strong>Samsung Internet:</strong> tap the menu (<strong>≡</strong>), then <strong>Add page to</strong>, then <strong>Home screen</strong>.</>,
      <><strong>Firefox:</strong> tap the menu (<strong>⋮</strong>), then <strong>Install</strong> (or <strong>Add to Home screen</strong>).</>,
    ],
  },
  {
    id: 'desktop', title: 'Computer (Chrome, Edge or Safari)',
    steps: [
      <><strong>Chrome or Edge:</strong> click the install icon at the right end of the address bar, or open the menu and choose <strong>Install Advanced Scroll</strong> (in Chrome, under <strong>Cast, save and share</strong>).</>,
      <><strong>Safari on a Mac:</strong> choose <strong>File</strong>, then <strong>Add to Dock</strong>.</>,
    ],
  },
];

/** The detected platform first, then the rest in their usual order. */
export function orderGuides(platform: Platform): Guide[] {
  return [...GUIDES.filter(g => g.id === platform), ...GUIDES.filter(g => g.id !== platform)];
}

export function InstallPage() {
  const standalone = useStandalone();
  const canPrompt = useCanPromptInstall();
  const [platform] = useState(() => detectPlatform());
  const [result, setResult] = useState<'accepted' | 'dismissed' | null>(null);
  const guides = orderGuides(platform);
  return (
    <>
      <TopBar title="Home" back="#/" backLabel="Back to Home" />
      <main className="wrap settings install">
        <h1>Install app</h1>
        <p className="set-lede">Installed, Advanced Scroll opens full screen without the browser’s bars and starts quickly from your home screen or dock. Files you open yourself still stay in your browser on this device.</p>

        {standalone || result === 'accepted' ? (
          <p className="install-note" role="status">Advanced Scroll is already installed on this device.</p>
        ) : canPrompt ? (
          <p className="install-now">
            <button type="button" className="btn solid" onClick={async () => setResult(await promptInstall() ? 'accepted' : 'dismissed')}>Install now</button>
          </p>
        ) : null}

        <section aria-labelledby="install-how">
          <h2 id="install-how">How to install</h2>
          {guides.map((g, i) => (
            <details key={g.id} className={i === 0 ? 'install-guide detected' : 'install-guide'} open={i === 0}>
              <summary>
                <span>{g.title}</span>
                {i === 0 && <span className="install-tag">Your device</span>}
              </summary>
              <ol>{g.steps.map((s, j) => <li key={j}>{s}</li>)}</ol>
              {g.note && <p className="set-hint">{g.note}</p>}
            </details>
          ))}
        </section>
      </main>
    </>
  );
}
