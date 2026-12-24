/** The shared scroll engine: the handle on the right edge, the map of parts beside it, and the magnifier.
 *  See README.md for the page it expects and how the two copies are kept the same. */
export { PageDisplay } from './PageDisplay';
export { useReadingFeed, useReadingPlace, usePlace, type PlaceFeed, type ReadingPlace } from './usePageNow';
export { PAGE_DISPLAY_IDLE_MS } from './pageDisplay';
export type { ScrubSection, ScrubTarget } from './pageScrub';
export type { BookOutline, OutlineEntry } from './outline';
export { refreshReadingMarks } from './readingMarks';
export { BOOK_SCROLL_ID, bookScrollEl, pageScrollTo, pageScrollTopFor, pageScrollY } from './pageScroll';
export { BRIDGE_COST, prefetchPlan, reachPlan, REPLACE_DWELL_MS, sliceBy, slicesWithin, STREAM_MIN, STREAM_SLICE, type JumpOpts, type Reach } from './sectionReach';
export { streamQueue } from './streamQueue';
export { GATE, gateStep, type GateConfig, type GateResult, type GateSample, type GateState } from './scrollGate';
export {
  clampSensitivity, FADE_MAX, FADE_MIN, gateForSensitivity, isScrollingDefault, parseScrollingSettings, readScrollingSettings,
  SCROLLING_DEFAULTS, secondsLabel, SENSITIVITY_DEFAULT, SENSITIVITY_MAX, SENSITIVITY_MIN, SENSITIVITY_ON_SPEED, SENSITIVITY_WORDS,
  sensitivityLabel, type ScrollingSettings,
} from './scrollSettings';
export { ResetSetting, SCROLLING_LABELS, ScrollingSettingsControls, SettingHead, type ScrollingKey, type ScrollingLabels } from './ScrollingSettings';
