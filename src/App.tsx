/** Hash routes, so the built site works from any static folder. */
import { useEffect, useRef, useState } from 'react';
import { Landing } from './ui/Landing';
import { ReaderPage } from './ui/ReaderPage';
import { SettingsPage } from './ui/SettingsPage';
import { UploadPage } from './ui/UploadPage';
import { InstallPage } from './ui/InstallPage';
import { LicensePage } from './ui/LicensePage';
import { UrlLimitsPage } from './ui/UrlLimitsPage';

export function App() {
  const [hash, setHash] = useState(location.hash);
  const opened = useRef('#/');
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
    return <ReaderPage id={decodeURIComponent(id)} />;
  }
  if (page === 'upload') return <UploadPage />;
  if (page === 'settings') return <SettingsPage done={opened.current} />;
  if (page === 'install') return <InstallPage />;
  if (page === 'license') return <LicensePage />;
  if (page === 'url-limits') return <UrlLimitsPage />;
  return <Landing />;
}
