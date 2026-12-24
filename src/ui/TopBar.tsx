/** The slim sticky bar: a back chevron with the page's name, and one optional action. */
export function BackIcon() {
  return (
    <svg className="app-back-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M15 4.5 7.5 12l7.5 7.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** `page`, when given, follows the title and never shrinks, so the title alone takes the ellipsis. */
export function TopBar({ title, back, action, backLabel = 'Back', page }: { title: string; back: string; action?: React.ReactNode; backLabel?: string; page?: string }) {
  return (
    <header className="appbar">
      <div className="appbar-in">
        <a className="app-back has-title" href={back} aria-label={backLabel}><BackIcon /><span className="grow">{title}</span>{page && <>{" "}<span className="app-back-page">{page}</span></>}</a>
        {action}
      </div>
    </header>
  );
}
