/** The slim sticky bar: a back chevron with the page's name, and one optional action. */
export function BackIcon() {
  return (
    <svg className="app-back-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M15 4.5 7.5 12l7.5 7.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TopBar({ title, back, action }: { title: string; back: string; action?: React.ReactNode }) {
  return (
    <header className="appbar">
      <div className="appbar-in">
        <a className="app-back has-title" href={back} aria-label="Back"><BackIcon /><span className="grow">{title}</span></a>
        {action}
      </div>
    </header>
  );
}
