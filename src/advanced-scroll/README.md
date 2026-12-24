# advanced-scroll

The scroll engine: the handle on the right edge, the map of parts beside it, and the magnifier.
It lives in two repositories as byte-for-byte twins:

- `com-home-toggles/src/advanced-scroll/` (Common Prayer)
- `advanced-scroll/src/advanced-scroll/` (the Advanced Scroll demo)

Edit one copy, copy the whole folder over the other, and check:

```sh
diff -ru /workspace/com-home-toggles/src/advanced-scroll /workspace/advanced-scroll/src/advanced-scroll
```

No output means they match. Run both apps' tests, typecheck and build after any change.
Nothing here may import from outside this folder (React only), and no document text belongs in it:
one of the repositories is public.

## What the app supplies

- `<PageDisplay>` with `titles`, `scrub` (sections and their page spans, in order, not overlapping),
  `reading` (a `PlaceFeed`, from `useReadingFeed`) and `onJump`. The rest of the props are optional
  (`fitBand` holds the blue to the current part, shared with no neighbouring title).
- A scrolling frame `#book-scroll.book-scroll` under `html.book-bar-hidden`. Every element between
  `body` and the frame has to pass the screen height down (`height: 100%`), or the page never scrolls.
- Sticky header `.appbar` (add `.bookbar` for the reading header). `data-fixed-height` on it says its
  height never changes, so the engine skips re-measuring the space it reserves. `[data-book-part]`
  receives the current title.
- Text: `section.book[id="sec-<id>"]` with a `.pg[data-page]` mark wherever a page starts.
- CSS tokens: `--paper --ink --ink-2 --rule --app --book --book-size --measure`.
- `engine.css`, imported after the app's own stylesheet.
