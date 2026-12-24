/** Where the reader scrolls: its own frame, never the window, so the native indicator can be
 *  replaced and the reader can sit inside any page. */
export function scrollToTop(el: HTMLElement, top: number, behavior: ScrollBehavior = 'auto') {
  if (behavior === 'auto') el.scrollTop = top;
  else el.scrollTo({ top, behavior });
}

/** The offset of `child` inside the frame's scrolling content. */
export function offsetWithin(frame: HTMLElement, child: Element): number {
  return child.getBoundingClientRect().top - frame.getBoundingClientRect().top + frame.scrollTop;
}
