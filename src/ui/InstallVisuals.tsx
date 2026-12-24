/**
 * Original, simplified drawings of browser controls for the install directions.
 * Each drawing shows only the strip or sheet that matters, with a slate-blue ring around the control to tap.
 * Colours come from the app's theme tokens, so the drawings follow light and dark mode.
 */
import type { ReactNode } from 'react';

type Ring = { x: number; y: number; w: number; h: number; r?: number };

function RingMark({ x, y, w, h, r = 9 }: Ring) {
  return (
    <g className="iv-ring-g">
      <rect className="iv-halo" x={x - 3} y={y - 3} width={w + 6} height={h + 6} rx={r + 3} />
      <rect className="iv-ring" x={x} y={y} width={w} height={h} rx={r} />
    </g>
  );
}

function Pic({ label, w, h, children, caption }: { label: string; w: number; h: number; children: ReactNode; caption?: string }) {
  return (
    <figure className="install-pic">
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} focusable="false" className="iv">
        <rect className="iv-frame" x={1} y={1} width={w - 2} height={h - 2} rx={12} />
        {children}
      </svg>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

/* ---------- small glyphs ---------- */
const ShareGlyph = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} className="iv-glyph">
    <path d="M-6 -3 h-2 v13 h16 v-13 h-2" fill="none" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    <path d="M0 5 V-10 M-4.5 -5.5 L0 -10 L4.5 -5.5" fill="none" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </g>
);
const Dots3 = ({ x, y, vertical = false, dim = false }: { x: number; y: number; vertical?: boolean; dim?: boolean }) => (
  <g className={dim ? 'iv-dot dim' : 'iv-dot'}>
    {[-6, 0, 6].map(d => <circle key={d} cx={vertical ? x : x + d} cy={vertical ? y + d : y} r={2} />)}
  </g>
);
const Lines3 = ({ x, y }: { x: number; y: number }) => (
  <g className="iv-glyph">
    {[-5, 0, 5].map(d => <path key={d} d={`M${x - 8} ${y + d} h16`} strokeWidth={2} strokeLinecap="round" />)}
  </g>
);
const T = ({ x, y, children, cls = '', anchor }: { x: number; y: number; children: ReactNode; cls?: string; anchor?: 'start' | 'middle' | 'end' }) => (
  <text x={x} y={y} className={`iv-t ${cls}`} textAnchor={anchor}>{children}</text>
);
const Bar = ({ x, y, w, h = 6 }: { x: number; y: number; w: number; h?: number }) => <rect className="iv-bar" x={x} y={y} width={w} height={h} rx={h / 2} />;

/* ---------- iPhone and iPad ---------- */

export function IosCompact26() {
  return (
    <Pic label="iPhone Safari in the Compact layout: the three-dot More button sits to the right of the address bar at the bottom, circled." w={320} h={112} caption="iPhone, iOS 26, Compact layout">
      <Bar x={20} y={20} w={200} /><Bar x={20} y={34} w={260} /><Bar x={20} y={48} w={150} />
      <rect className="iv-pill" x={44} y={68} width={232} height={32} rx={16} />
      <T x={160} y={89} anchor="middle" cls="muted small">advanced-scroll.pages.dev</T>
      <circle className="iv-btn" cx={294} cy={84} r={15} />
      <Dots3 x={294} y={84} />
      <RingMark x={274} y={64} w={40} h={40} r={20} />
    </Pic>
  );
}

export function IosCompact27() {
  return (
    <Pic label="iPhone Safari in iOS 27 Compact layout: the three-line Page Menu button sits on the left side of the address bar, circled." w={320} h={112} caption="iPhone, iOS 27, Compact layout">
      <Bar x={20} y={20} w={200} /><Bar x={20} y={34} w={260} /><Bar x={20} y={48} w={150} />
      <rect className="iv-pill" x={18} y={68} width={284} height={32} rx={16} />
      <Lines3 x={40} y={84} />
      <T x={172} y={89} anchor="middle" cls="muted small">advanced-scroll.pages.dev</T>
      <RingMark x={22} y={66} w={36} h={36} r={18} />
    </Pic>
  );
}

export function IosShareMenu({ caption }: { caption: string }) {
  return (
    <Pic label="The small menu that opens with a Share row, circled." w={320} h={118} caption={caption}>
      <rect className="iv-sheet" x={120} y={12} width={184} height={94} rx={12} />
      {['Bookmarks', 'Share', 'Find on Page'].map((t, i) => (
        <g key={t}>
          <T x={136} y={36 + i * 30} cls={t === 'Share' ? 'strong' : ''}>{t}</T>
          {i < 2 && <path className="iv-sep" d={`M132 ${48 + i * 30} h160`} />}
        </g>
      ))}
      <ShareGlyph x={276} y={57} s={0.8} />
      <RingMark x={126} y={42} w={172} h={30} r={8} />
    </Pic>
  );
}

export function IosBottomShare({ caption }: { caption: string }) {
  return (
    <Pic label="Safari toolbar with the Share button, a square with an arrow pointing up, circled." w={320} h={104} caption={caption}>
      <Bar x={20} y={18} w={220} /><Bar x={20} y={32} w={170} />
      <rect className="iv-pill" x={60} y={50} width={200} height={26} rx={13} />
      <T x={160} y={68} anchor="middle" cls="muted small">advanced-scroll.pages.dev</T>
      <path className="iv-sep" d="M12 82 h296" />
      <path className="iv-glyph" d="M40 86 l-6 6 l6 6" fill="none" strokeWidth={2} strokeLinecap="round" />
      <path className="iv-glyph" d="M92 86 l6 6 l-6 6" fill="none" strokeWidth={2} strokeLinecap="round" />
      <ShareGlyph x={160} y={93} />
      <rect className="iv-glyph-fill" x={214} y={87} width={13} height={13} rx={2} opacity={0.55} />
      <rect className="iv-glyph-fill" x={262} y={87} width={14} height={11} rx={2} opacity={0.55} />
      <RingMark x={141} y={79} w={38} h={24} r={12} />
    </Pic>
  );
}

export function IpadShare() {
  return (
    <Pic label="iPad Safari top toolbar with the Share button, a square with an arrow pointing up, circled." w={320} h={104} caption="iPad">
      <rect className="iv-pill" x={70} y={14} width={180} height={28} rx={8} />
      <T x={160} y={33} anchor="middle" cls="muted small">advanced-scroll.pages.dev</T>
      <ShareGlyph x={272} y={29} />
      <Dots3 x={300} y={28} />
      <path className="iv-sep" d="M12 52 h296" />
      <Bar x={20} y={66} w={230} /><Bar x={20} y={82} w={180} />
      <RingMark x={254} y={10} w={36} h={36} r={18} />
    </Pic>
  );
}

export function IosShareSheet({ more, caption }: { more: 'view' | 'dots' | 'scroll'; caption: string }) {
  const rows = ['Copy', 'Add to Reading List', 'Add Bookmark'];
  return (
    <Pic label={more === 'scroll'
      ? 'The Share sheet with a list of actions; scroll down to find Add to Home Screen, circled.'
      : `The Share sheet with a ${more === 'view' ? 'View More' : 'More (three dots)'} button circled, which reveals Add to Home Screen, also circled.`} w={320} h={more === 'scroll' ? 176 : 196} caption={caption}>
      <rect className="iv-sheet" x={10} y={10} width={300} height={more === 'scroll' ? 156 : 176} rx={14} />
      <rect className="iv-bar" x={146} y={17} width={28} height={4} rx={2} />
      <T x={24} y={40} cls="strong small">advanced-scroll.pages.dev</T>
      {rows.map((t, i) => (
        <g key={t}>
          <T x={24} y={66 + i * 28} cls="muted">{t}</T>
          <path className="iv-sep" d={`M24 ${78 + i * 28} h272`} />
        </g>
      ))}
      {more !== 'scroll' && (
        <g>
          {more === 'view'
            ? <T x={24} y={150} cls="accent">View More</T>
            : <g><Dots3 x={32} y={145} /><T x={48} y={150} cls="accent">More</T></g>}
          <RingMark x={more === 'view' ? 16 : 20} y={133} w={more === 'view' ? 84 : 64} h={26} r={13} />
        </g>
      )}
      <T x={24} y={more === 'scroll' ? 150 : 178}>Add to Home Screen</T>
      <rect className="iv-glyph-fill" x={282} y={more === 'scroll' ? 139 : 167} width={13} height={13} rx={3} opacity={0.55} />
      <RingMark x={16} y={more === 'scroll' ? 133 : 161} w={288} h={26} r={8} />
    </Pic>
  );
}

export function IosAddSheet() {
  return (
    <Pic label="The Add to Home Screen sheet: the Open as Web App switch is turned on, and the Add button at the top right is circled." w={320} h={170} caption="Leave Open as Web App on, then tap Add">
      <rect className="iv-sheet" x={10} y={10} width={300} height={150} rx={14} />
      <T x={24} y={36} cls="accent">Cancel</T>
      <T x={160} y={36} anchor="middle" cls="strong small">Add to Home Screen</T>
      <T x={296} y={36} anchor="end" cls="accent strong">Add</T>
      <RingMark x={262} y={20} w={42} h={24} r={12} />
      <rect x={24} y={54} width={40} height={40} rx={9} fill="#1f5f8b" />
      <rect x={30} y={62} width={10} height={4} rx={2} fill="#fbf9f4" opacity={0.6} />
      <rect x={30} y={72} width={15} height={4} rx={2} fill="#fbf9f4" />
      <rect x={30} y={82} width={10} height={4} rx={2} fill="#fbf9f4" opacity={0.6} />
      <rect x={50} y={58} width={8} height={32} rx={4} fill="#fbf9f4" opacity={0.3} />
      <rect x={50} y={64} width={8} height={15} rx={4} fill="#fbf9f4" />
      <rect className="iv-field" x={74} y={58} width={222} height={32} rx={8} />
      <T x={84} y={79}>Scroll</T>
      <path className="iv-sep" d="M24 106 h272" />
      <T x={24} y={134}>Open as Web App</T>
      <rect x={252} y={118} width={44} height={26} rx={13} fill="#34a853" />
      <circle cx={283} cy={131} r={10.5} fill="#fff" />
    </Pic>
  );
}

/* ---------- Android ---------- */

export function AndroidChromeMore({ gray = false }: { gray?: boolean }) {
  return (
    <Pic label={gray
      ? 'Chrome on Android: the menu is open and Install and create shortcut is grayed out, which means the app is already installed.'
      : 'Chrome on Android: the three-dot More button to the right of the address bar is circled.'} w={320} h={gray ? 170 : 96} caption={gray ? 'Grayed out: already installed' : 'Chrome on Android'}>
      <rect className="iv-pill" x={14} y={14} width={252} height={32} rx={16} />
      <T x={30} y={35} cls="muted small">advanced-scroll.pages.dev</T>
      <Dots3 x={290} y={30} vertical />
      {!gray && <RingMark x={273} y={10} w={34} h={40} r={17} />}
      {gray && (
        <g>
          <rect className="iv-sheet" x={96} y={52} width={212} height={106} rx={10} />
          {['New tab', 'History', 'Install and create shortcut'].map((t, i) => (
            <T key={t} x={110} y={78 + i * 32} cls={i === 2 ? 'dim' : ''}>{t}</T>
          ))}
          <RingMark x={102} y={132} w={200} h={24} r={8} />
        </g>
      )}
    </Pic>
  );
}

export function AndroidChromeMenu() {
  return (
    <Pic label="Chrome menu on Android with Install and create shortcut circled." w={320} h={176} caption="Or “Add to Home screen” on older Chrome">
      <rect className="iv-pill" x={14} y={12} width={252} height={30} rx={15} />
      <T x={30} y={32} cls="muted small">advanced-scroll.pages.dev</T>
      <Dots3 x={290} y={27} vertical />
      <rect className="iv-sheet" x={84} y={48} width={224} height={118} rx={10} />
      {['New tab', 'History', 'Downloads', 'Install and create shortcut'].map((t, i) => (
        <T key={t} x={98} y={72 + i * 28} cls={i === 3 ? 'small' : ''}>{t}</T>
      ))}
      <RingMark x={90} y={144} w={212} h={22} r={7} />
    </Pic>
  );
}

export function AndroidInstallSheet() {
  return (
    <Pic label="The sheet that slides up offers Install, circled, and Create shortcut below it." w={320} h={170} caption="Choose Install for the full app">
      <Bar x={20} y={16} w={180} /><Bar x={20} y={30} w={120} />
      <rect className="iv-sheet" x={8} y={52} width={304} height={110} rx={16} />
      <rect x={24} y={68} width={34} height={34} rx={8} fill="#1f5f8b" />
      <rect x={29} y={75} width={9} height={3.5} rx={1.7} fill="#fbf9f4" opacity={0.6} />
      <rect x={29} y={83} width={13} height={3.5} rx={1.7} fill="#fbf9f4" />
      <rect x={29} y={91} width={9} height={3.5} rx={1.7} fill="#fbf9f4" opacity={0.6} />
      <rect x={46} y={71} width={7} height={28} rx={3.5} fill="#fbf9f4" opacity={0.3} />
      <rect x={46} y={76} width={7} height={13} rx={3.5} fill="#fbf9f4" />
      <T x={68} y={82} cls="strong">Advanced Scroll</T>
      <T x={68} y={98} cls="muted small">advanced-scroll.pages.dev</T>
      <path className="iv-sep" d="M24 110 h272" />
      <T x={24} y={130} cls="accent strong">Install</T>
      <T x={24} y={153} cls="accent">Create shortcut</T>
      <RingMark x={16} y={116} w={288} h={21} r={8} />
    </Pic>
  );
}

export function AndroidAppList() {
  const apps = ['Chrome', 'Scroll', 'Photos', 'Maps'];
  return (
    <Pic label="The Android app list with the Scroll icon circled." w={320} h={130} caption="Swipe up to see all your apps">
      <rect className="iv-pill" x={20} y={12} width={280} height={24} rx={12} />
      <T x={34} y={29} cls="muted small">Search apps</T>
      {apps.map((a, i) => {
        const cx = 52 + i * 72;
        return (
          <g key={a}>
            {a === 'Scroll'
              ? <g><rect x={cx - 18} y={52} width={36} height={36} rx={9} fill="#1f5f8b" />
                <rect x={cx - 13} y={59} width={9} height={3.5} rx={1.7} fill="#fbf9f4" opacity={0.6} />
                <rect x={cx - 13} y={68} width={13} height={3.5} rx={1.7} fill="#fbf9f4" />
                <rect x={cx - 13} y={77} width={9} height={3.5} rx={1.7} fill="#fbf9f4" opacity={0.6} />
                <rect x={cx + 5} y={56} width={7} height={28} rx={3.5} fill="#fbf9f4" opacity={0.3} />
                <rect x={cx + 5} y={61} width={7} height={13} rx={3.5} fill="#fbf9f4" /></g>
              : <rect className="iv-appicon" x={cx - 18} y={52} width={36} height={36} rx={18} />}
            <T x={cx} y={108} anchor="middle" cls="small">{a}</T>
          </g>
        );
      })}
      <RingMark x={124 - 24} y={46} w={48} h={48} r={24} />
    </Pic>
  );
}

export function SamsungMenuButton() {
  return (
    <Pic label="Samsung Internet: the three-dot menu button at the right end of the bottom toolbar is circled." w={320} h={100} caption="Samsung Internet">
      <Bar x={20} y={16} w={220} /><Bar x={20} y={30} w={160} />
      <path className="iv-sep" d="M12 54 h296" />
      {[36, 98, 160, 222].map(x => <rect key={x} className="iv-glyph-fill" x={x - 7} y={68} width={14} height={14} rx={3} opacity={0.5} />)}
      <Dots3 x={284} y={75} vertical />
      <RingMark x={267} y={56} w={34} h={38} r={17} />
    </Pic>
  );
}

export function SamsungAddPageTo() {
  return (
    <Pic label="Samsung Internet menu with Add page to circled, below Saved pages." w={320} h={150} caption="Samsung Internet menu">
      <rect className="iv-sheet" x={70} y={10} width={238} height={130} rx={10} />
      {['Saved pages', 'Add page to', 'Downloads', 'Settings'].map((t, i) => (
        <g key={t}>
          <T x={86} y={36 + i * 30} cls={i === 1 ? 'strong' : ''}>{t}</T>
          {i === 1 && <path className="iv-glyph" d="M286 61 l5 5 l-5 5" fill="none" strokeWidth={1.8} strokeLinecap="round" />}
        </g>
      ))}
      <RingMark x={78} y={49} w={222} h={28} r={8} />
    </Pic>
  );
}

export function SamsungHomeScreen() {
  return (
    <Pic label="The Add page to list with Home screen circled." w={320} h={150} caption="Then tap Add">
      <rect className="iv-sheet" x={50} y={10} width={220} height={130} rx={10} />
      {['Bookmarks', 'Quick access', 'Home screen', 'Apps screen'].map((t, i) => (
        <T key={t} x={66} y={36 + i * 30} cls={i === 2 ? 'strong' : ''}>{t}</T>
      ))}
      <RingMark x={58} y={79} w={204} h={28} r={8} />
    </Pic>
  );
}

export function FirefoxMenuButton() {
  return (
    <Pic label="Firefox on Android: the three-dot menu button is circled." w={320} h={96} caption="Firefox on Android">
      <rect className="iv-pill" x={14} y={50} width={252} height={32} rx={10} />
      <T x={30} y={71} cls="muted small">advanced-scroll.pages.dev</T>
      <Dots3 x={290} y={66} vertical />
      <Bar x={20} y={16} w={220} /><Bar x={20} y={30} w={160} />
      <RingMark x={273} y={46} w={34} h={40} r={17} />
    </Pic>
  );
}

export function FirefoxInstall() {
  return (
    <Pic label="Firefox menu with Install circled." w={320} h={150} caption="Or “Add to Home screen”">
      <rect className="iv-sheet" x={84} y={10} width={224} height={130} rx={10} />
      {['New tab', 'Bookmarks', 'History', 'Install'].map((t, i) => (
        <T key={t} x={100} y={36 + i * 30} cls={i === 3 ? 'strong' : ''}>{t}</T>
      ))}
      <RingMark x={92} y={109} w={208} h={28} r={8} />
    </Pic>
  );
}

export function FirefoxAddPanel() {
  return (
    <Pic label="The Add to Home Screen panel with Add automatically circled." w={320} h={150} caption="Add automatically, or drag the icon">
      <Bar x={20} y={16} w={160} />
      <rect className="iv-sheet" x={8} y={44} width={304} height={98} rx={14} />
      <T x={24} y={70} cls="strong">Add to Home screen</T>
      <rect x={24} y={84} width={30} height={30} rx={8} fill="#1f5f8b" />
      <T x={64} y={104}>Scroll</T>
      <T x={296} y={128} anchor="end" cls="accent strong">Add automatically</T>
      <RingMark x={176} y={112} w={128} h={24} r={12} />
    </Pic>
  );
}

/* ---------- Computer ---------- */

function DesktopBar({ browser, right }: { browser: 'chrome' | 'edge' | 'safari'; right: ReactNode }) {
  return (
    <g>
      <rect className="iv-toolbar" x={1} y={1} width={318} height={40} rx={12} />
      <rect className="iv-toolbar" x={1} y={28} width={318} height={13} />
      {[14, 28, 42].map(x => <circle key={x} className="iv-appicon" cx={x} cy={20} r={4.5} />)}
      {browser === 'safari'
        ? <><rect className="iv-pill" x={90} y={9} width={150} height={22} rx={6} /><T x={165} y={24} anchor="middle" cls="muted small">advanced-scroll.pages.dev</T></>
        : <><rect className="iv-pill" x={58} y={9} width={196} height={22} rx={11} /><T x={72} y={24} cls="muted small">advanced-scroll.pages.dev</T></>}
      {right}
    </g>
  );
}

export function ChromeDesktopIcon() {
  return (
    <Pic label="Chrome on a computer: the Install icon at the right end of the address bar is circled." w={320} h={84} caption="Chrome: the Install icon, if shown">
      <DesktopBar browser="chrome" right={<g>
        <path className="iv-glyph" d="M262 14 v8 m-4 -3 l4 4 l4 -4 M256 27 h12" fill="none" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
        <Dots3 x={298} y={20} vertical />
      </g>} />
      <Bar x={20} y={54} w={220} /><Bar x={20} y={68} w={160} />
      <RingMark x={246} y={8} w={32} h={26} r={8} />
    </Pic>
  );
}

export function ChromeDesktopMenu() {
  return (
    <Pic label="Chrome menu: Cast, save, and share is circled, and its submenu, shown underneath, has Install page as app circled." w={320} h={262} caption="Chrome: ⋮ → Cast, save, and share → Install page as app…">
      <DesktopBar browser="chrome" right={<Dots3 x={298} y={20} vertical />} />
      <rect className="iv-sheet" x={118} y={44} width={194} height={112} rx={8} />
      {['History', 'Downloads', 'Cast, save, and share', 'Settings'].map((t, i) => (
        <g key={t}>
          <T x={130} y={66 + i * 26} cls={i === 2 ? 'small strong' : 'small'}>{t}</T>
          {i === 2 && <path className="iv-glyph" d="M296 109 l4 4 l-4 4" fill="none" strokeWidth={1.6} strokeLinecap="round" />}
        </g>
      ))}
      <RingMark x={124} y={106} w={182} h={24} r={7} />
      <path className="iv-glyph" d="M160 156 v10 m-4 -4 l4 4 l4 -4" fill="none" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      <rect className="iv-sheet" x={60} y={170} width={200} height={84} rx={8} />
      {['Cast…', 'Install page as app…', 'Create shortcut…'].map((t, i) => (
        <T key={t} x={74} y={192 + i * 26} cls={i === 1 ? 'small strong' : 'small'}>{t}</T>
      ))}
      <RingMark x={66} y={206} w={188} h={24} r={7} />
    </Pic>
  );
}

export function EdgeDesktopMenu() {
  return (
    <Pic label="Edge menu: More tools is circled; below it the More tools submenu has Apps circled; below that the Apps submenu has Install this site as an app circled." w={320} h={318} caption="Edge: … → More tools → Apps → Install this site as an app">
      <DesktopBar browser="edge" right={<Dots3 x={298} y={20} />} />
      <rect className="iv-sheet" x={126} y={44} width={186} height={86} rx={8} />
      {['Favorites', 'More tools', 'Settings'].map((t, i) => (
        <g key={t}>
          <T x={138} y={66 + i * 26} cls={i === 1 ? 'small strong' : 'small'}>{t}</T>
          {i === 1 && <path className="iv-glyph" d="M296 83 l4 4 l-4 4" fill="none" strokeWidth={1.6} strokeLinecap="round" />}
        </g>
      ))}
      <RingMark x={132} y={80} w={174} h={24} r={7} />
      <path className="iv-glyph" d="M160 130 v10 m-4 -4 l4 4 l4 -4" fill="none" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      <rect className="iv-sheet" x={76} y={144} width={170} height={60} rx={8} />
      {['Apps', 'Extensions'].map((t, i) => (
        <T key={t} x={88} y={166 + i * 26} cls={i === 0 ? 'small strong' : 'small'}>{t}</T>
      ))}
      <RingMark x={82} y={150} w={158} h={24} r={7} />
      <path className="iv-glyph" d="M160 204 v10 m-4 -4 l4 4 l4 -4" fill="none" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      <rect className="iv-sheet" x={40} y={218} width={240} height={88} rx={8} />
      {['Install this site as an app', 'Create shortcut', 'Manage apps'].map((t, i) => (
        <T key={t} x={52} y={240 + i * 26} cls={i === 0 ? 'small strong' : 'small'}>{t}</T>
      ))}
      <RingMark x={46} y={224} w={228} h={24} r={7} />
    </Pic>
  );
}

export function MacFileMenu() {
  return (
    <Pic label="Safari on a Mac: the File menu in the menu bar is circled, and Add to Dock is circled inside it." w={320} h={190} caption="Safari on a Mac: File → Add to Dock">
      <rect className="iv-toolbar" x={1} y={1} width={318} height={28} rx={12} />
      <rect className="iv-toolbar" x={1} y={18} width={318} height={11} />
      {[['File', 52], ['Edit', 86], ['View', 122], ['History', 164]].map(([t, x]) => <T key={t as string} x={x as number} y={20} cls={t === 'File' ? 'small strong' : 'small'}>{t}</T>)}
      <RingMark x={42} y={5} w={30} h={20} r={6} />
      <rect className="iv-sheet" x={40} y={32} width={170} height={148} rx={8} />
      {['New Window', 'New Tab', 'Open File…', 'Add to Dock…', 'Close Window'].map((t, i) => (
        <T key={t} x={54} y={56 + i * 28} cls={i === 3 ? 'small strong' : 'small'}>{t}</T>
      ))}
      <RingMark x={46} y={124} w={158} h={26} r={7} />
    </Pic>
  );
}

export function MacShareMenu() {
  return (
    <Pic label="Safari on a Mac: the Share button in the toolbar is circled, and Add to Dock is circled in its menu." w={320} h={176} caption="Or: Share → Add to Dock">
      <DesktopBar browser="safari" right={<ShareGlyph x={290} y={21} s={0.9} />} />
      <RingMark x={274} y={6} w={32} h={28} r={8} />
      <rect className="iv-sheet" x={150} y={40} width={162} height={126} rx={8} />
      {['Mail', 'Messages', 'Add to Dock…', 'Add Bookmark…'].map((t, i) => (
        <T key={t} x={164} y={64 + i * 30} cls={i === 2 ? 'small strong' : 'small'}>{t}</T>
      ))}
      <RingMark x={156} y={108} w={150} h={26} r={7} />
    </Pic>
  );
}
