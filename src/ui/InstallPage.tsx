import { useState, type ReactNode } from 'react';
import { detectPlatform, promptInstall, useCanPromptInstall, useStandalone, type Platform } from '../lib/install';
import { TopBar } from './TopBar';
import {
  AndroidAppList, AndroidChromeMenu, AndroidChromeMore, AndroidInstallSheet, ChromeDesktopIcon, ChromeDesktopMenu,
  EdgeDesktopMenu, FirefoxAddPanel, FirefoxInstall, FirefoxMenuButton, IosAddSheet, IosBottomShare, IosCompact26,
  IosCompact27, IosShareMenu, IosShareSheet, IpadShare, MacFileMenu, MacShareMenu, SamsungAddPageTo,
  SamsungHomeScreen, SamsungMenuButton,
} from './InstallVisuals';

interface Step { text: ReactNode; pics?: ReactNode[] }
interface Guide { id: Platform; title: string; intro?: ReactNode; steps: Step[]; note?: ReactNode }

const GUIDES: Guide[] = [
  {
    id: 'ios', title: 'iPhone and iPad (Safari)',
    intro: 'Where the Share button lives depends on your iPhone’s iOS version and Safari layout, so find the picture that matches your screen.',
    steps: [
      { text: <>Open <strong>advanced-scroll.pages.dev</strong> in <strong>Safari</strong>.</> },
      {
        text: <>Find <strong>Share</strong> (a square with an arrow pointing up).
          <ul className="install-cases">
            <li><strong>iPhone, iOS 26:</strong> if you see <strong>•••</strong> next to the address bar, tap it, then tap <strong>Share</strong>. If you see <strong>Share</strong> directly, tap <strong>Share</strong>.</li>
            <li><strong>iPhone, iOS 27:</strong> if you see three lines on the left side of the address bar, tap them, then tap <strong>Share</strong>. If you see <strong>Share</strong> directly, tap <strong>Share</strong>.</li>
            <li><strong>iPhone, iOS 18 or earlier:</strong> tap <strong>Share</strong> in the bar at the bottom.</li>
            <li><strong>iPad:</strong> tap <strong>Share</strong> at the top.</li>
          </ul></>,
        pics: [
          <IosCompact26 key="c26" />, <IosShareMenu key="m26" caption="Then tap Share" />,
          <IosCompact27 key="c27" />, <IosShareMenu key="m27" caption="Then tap Share" />,
          <IosBottomShare key="b" caption="iPhone, Bottom or Top layout, or iOS 18" />,
          <IpadShare key="ipad" />,
        ],
      },
      {
        text: <>Find <strong>Add to Home Screen</strong>: scroll down the list. On iPad, tap <strong>•••</strong> (More) or <strong>View More</strong> first. If <strong>Add to Home Screen</strong> still isn’t there, scroll to the bottom, tap <strong>Edit Actions</strong>, and add it.</>,
        pics: [
          <IosShareSheet key="s" more="scroll" caption="iPhone: scroll down to Add to Home Screen" />,
          <IosShareSheet key="d" more="dots" caption="iPad, iPadOS 26: tap ••• first" />,
          <IosShareSheet key="v" more="view" caption="iPad, iPadOS 27: tap View More first" />,
        ],
      },
      { text: <>If you see <strong>Open as Web App</strong>, leave it turned on. Then tap <strong>Add</strong>. The icon on your Home Screen is labelled <strong>Scroll</strong>.</>, pics: [<IosAddSheet key="a" />] },
    ],
    note: <>In <strong>Chrome</strong> or <strong>Firefox</strong> on an iPhone or iPad, tap the <strong>Share</strong> icon in the address bar, then follow the last two steps.</>,
  },
  {
    id: 'android-chrome', title: 'Android (Chrome)',
    steps: [
      { text: <>Tap <strong>⋮</strong> (More) to the right of the address bar.</>, pics: [<AndroidChromeMore key="m" />] },
      { text: <>Tap <strong>Install and create shortcut</strong>. On older versions of Chrome it may say <strong>Add to Home screen</strong> or <strong>Install app</strong>.</>, pics: [<AndroidChromeMenu key="menu" />] },
      { text: <>Tap <strong>Install</strong>, then follow the prompts. <strong>Create shortcut</strong> also puts an icon on your Home screen, but it opens inside Chrome.</>, pics: [<AndroidInstallSheet key="s" />] },
      { text: <>Can’t see the icon on your Home screen? Swipe up to open your app list and look for <strong>Scroll</strong>. Press and hold it, then drag it onto your Home screen.</>, pics: [<AndroidAppList key="l" />] },
      { text: <>If <strong>Install and create shortcut</strong> is gray, the app is already installed. Look for <strong>Scroll</strong> in your app list, or in <strong>Settings</strong>, then <strong>Apps</strong>.</>, pics: [<AndroidChromeMore key="g" gray />] },
    ],
    note: <>If an <strong>Install now</strong> button appears at the top of this page, you can tap it instead.</>,
  },
  {
    id: 'android-other', title: 'Android (Samsung Internet or Firefox)',
    steps: [
      { text: <><strong>Samsung Internet:</strong> tap <strong>⋮</strong> at the right end of the bottom toolbar.</>, pics: [<SamsungMenuButton key="s1" />] },
      { text: <>Tap <strong>Add page to</strong>, then <strong>Home screen</strong>, then <strong>Add</strong>.</>, pics: [<SamsungAddPageTo key="s2" />, <SamsungHomeScreen key="s3" />] },
      { text: <><strong>Firefox:</strong> tap <strong>⋮</strong>, then <strong>Install</strong> (or <strong>Add to Home screen</strong>).</>, pics: [<FirefoxMenuButton key="f1" />, <FirefoxInstall key="f2" />] },
      { text: <>When the <strong>Add to Home screen</strong> panel appears, tap <strong>Add automatically</strong>, or drag the icon where you want it.</>, pics: [<FirefoxAddPanel key="f3" />] },
    ],
  },
  {
    id: 'desktop', title: 'Computer (Chrome, Edge or Safari)',
    steps: [
      { text: <><strong>Chrome:</strong> click the install icon at the right end of the address bar, if you see one. Or click <strong>⋮</strong>, then <strong>Cast, save, and share</strong>, then <strong>Install page as app…</strong>, then <strong>Install</strong>.</>, pics: [<ChromeDesktopIcon key="c1" />, <ChromeDesktopMenu key="c2" />] },
      { text: <><strong>Edge:</strong> click the app icon in the address bar, if you see one. Or click <strong>…</strong> (Settings and more), then <strong>More tools</strong>, then <strong>Apps</strong>, then <strong>Install this site as an app</strong>. In some versions, <strong>Apps</strong> is directly under <strong>…</strong>.</>, pics: [<EdgeDesktopMenu key="e" />] },
      { text: <><strong>Safari on a Mac</strong> (macOS 14 or later): choose <strong>File</strong>, then <strong>Add to Dock</strong>. Or click <strong>Share</strong> in the toolbar, then <strong>Add to Dock</strong>. Then click <strong>Add</strong>.</>, pics: [<MacFileMenu key="m1" />, <MacShareMenu key="m2" />] },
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
          <p className="install-welcome">Pick your device below. Each step has a picture, and the blue circle shows what to tap.</p>
          {guides.map((g, i) => (
            <details key={g.id} className={i === 0 ? 'install-guide detected' : 'install-guide'} open={i === 0}>
              <summary>
                <span>{g.title}</span>
                {i === 0 && <span className="install-tag">Your device</span>}
              </summary>
              {g.intro && <p className="install-intro">{g.intro}</p>}
              <ol className="install-steps">{g.steps.map((s, j) => (
                <li key={j}>
                  <div className="install-step-text"><div className="install-step-body">{s.text}</div></div>
                  {s.pics && <div className="install-pics">{s.pics}</div>}
                </li>
              ))}</ol>
              {g.note && <p className="set-hint">{g.note}</p>}
            </details>
          ))}
        </section>
      </main>
    </>
  );
}
