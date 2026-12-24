/** The license, from the repository's own LICENSE file, built into the app so it reads offline. */
import license from '../../LICENSE?raw';
import { TopBar } from './TopBar';

export const LICENSE_URL = 'https://github.com/lukeebonner-png/advanced-scroll/blob/main/LICENSE';

/** The file is hard-wrapped; each paragraph is rejoined so it wraps to the screen. */
const paragraphs = license.trim().split(/\n\s*\n/).map(p => p.replace(/\s*\n\s*/g, ' '));

export function LicensePage() {
  return (
    <>
      <TopBar title="Home" back="#/" backLabel="Back to Home" />
      <main className="wrap settings license">
        <h1>License</h1>
        <div className="license-text">{paragraphs.map(p => <p key={p}>{p}</p>)}</div>
        <p className="set-hint"><a href={LICENSE_URL} target="_blank" rel="noreferrer">View the LICENSE file on GitHub</a></p>
      </main>
    </>
  );
}
