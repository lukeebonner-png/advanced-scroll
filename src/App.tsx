/** Hash routes, so the built site works from any static folder. */
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_PREVIEW } from './lib/documents';
import { Landing } from './ui/Landing';
import { ReaderPage } from './ui/ReaderPage';
import { SettingsPage } from './ui/SettingsPage';
import { UploadPage } from './ui/UploadPage';

const LAST = 'advanced-scroll:reading';
const lastReading = () => { try { return sessionStorage.getItem(LAST); } catch { return null; } };

export function App() {
  const [hash, setHash] = useState(location.hash);
  const opened = useRef('#/');
  const reading = useRef(lastReading() ?? `#/read/${DEFAULT_PREVIEW}`);
  useEffect(() => {
    const on = () => {
      // marks entries made inside the app, so the reader's back chevron never leaves the site
      history.replaceState({ app: true }, '');
      setHash(location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const [, page = '', id = ''] = hash.split('/');
  if (page !== 'settings') opened.current = hash || '#/';
  if (page === 'read' && id) {
    reading.current = hash;
    try { sessionStorage.setItem(LAST, hash); } catch { /* private mode */ }
    return <ReaderPage id={decodeURIComponent(id)} />;
  }
  if (page === 'upload') return <UploadPage />;
  if (page === 'settings') return <SettingsPage done={opened.current} reading={reading.current} />;
  return <Landing />;
}
