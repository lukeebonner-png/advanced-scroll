import { useEffect, useRef, useState } from 'react';

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

type ShareNav = Pick<Navigator, 'share' | 'canShare'> | undefined;
export type ShareOutcome = 'shared' | 'cancelled' | 'copied' | 'failed';

/**
 * Share like a native app: the system share sheet (Web Share API) when the browser has one,
 * otherwise copy the link. Closing the share sheet is not an error and copies nothing.
 */
export async function shareOrCopy(data: ShareData & { url: string }, nav: ShareNav = typeof navigator === 'undefined' ? undefined : navigator, copy: (t: string) => Promise<boolean> = copyText): Promise<ShareOutcome> {
  const canNative = typeof nav?.share === 'function' && (typeof nav.canShare !== 'function' || nav.canShare(data));
  if (canNative) {
    try {
      await nav!.share!(data);
      return 'shared';
    } catch (e) {
      if ((e as { name?: string } | null)?.name === 'AbortError') return 'cancelled';
      // NotAllowedError, a busy share sheet, etc.: fall back to copying the link.
    }
  }
  return (await copy(data.url)) ? 'copied' : 'failed';
}

/** The Home screen's address without a trailing "#/" (hash routes), e.g. https://advanced-scroll.pages.dev/. */
export function homeShareUrl(loc: Pick<Location, 'origin' | 'pathname' | 'search'> = window.location): string {
  return loc.origin + loc.pathname + loc.search;
}

function LucideShare2() {
  return (
    /* Lucide “share-2”, ISC License, Copyright (c) 2026 Lucide Icons and Contributors */
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <line x1="8.59" x2="15.42" y1="13.51" y2="17.49" />
      <line x1="15.41" x2="8.59" y1="6.51" y2="10.49" />
    </svg>
  );
}

/** The GitHub mark (Octicons “mark-github”, MIT License, Copyright (c) GitHub Inc.). */
function GitHubMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.27-.01-1.17-.02-2.12-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.79 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.12 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14 0 1.54-.01 2.79-.01 3.17 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

/** Common Prayer's live Share button: an outlined pill that opens the share sheet, or copies the link. */
export function ShareButton() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function onClick() {
    const url = homeShareUrl();
    if ((await shareOrCopy({ title: 'Advanced Scroll', url })) !== 'copied') return;
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1800);
  }

  return (
    <section className="share-foot" aria-label="Share and GitHub">
      <div className="share-row">
        <button type="button" className="share-btn pill-outline" onClick={onClick} aria-label="Share">
          <LucideShare2 />
          <span>Share</span>
        </button>
        <a className="share-btn github-link pill-outline" href="https://github.com/lukeebonner-png/advanced-scroll" target="_blank" rel="noopener noreferrer" aria-label="GitHub" title="GitHub">
          <GitHubMark />
          <span>GitHub</span>
        </a>
      </div>
      <span className={`share-copied${copied ? ' on' : ''}`} aria-live="polite">{copied ? 'Link copied' : ''}</span>
    </section>
  );
}
