# Tab Player UI Issues

> Tracking UI and sidebar issues in `apps/tab-player`. User-reported priority items go at the top and will be addressed first, followed by selected items from the initial codebase audit.

## Priority (User-reported)

_(To be added)_

## Sidebar Layout, Overflow & Stacking

- [ ] **`.takes` panel hidden behind sidebar**: `.takes` is fixed at `right: 16px; width: 280px; z-index: 10` (`src/styles/style.css:1605`), which is covered by an open `.side` (`z-index: 11`, `280–520px`) and clipped even by the `44px` `.side.rail`.
- [ ] **`SelectionBar` clips in Practice**: `.sel` has no wrapping (`src/bar/SelectionBar.ts:18`, `src/styles/style.css:258`), clipping trailing actions (`Copy`, `Clear`) inside `.side-body { overflow-x: hidden }` at `280px` (or `340px` when `Takes` is visible).
- [ ] **Sidebar header & rail glitches**:
  - `SyncIndicator` (`src/bar/SyncIndicator.ts:7`) lacks `min-width: 0` / `white-space: nowrap` handling, squeezing `h2.side-title` and overflowing the `48px` `.side-head` (`src/styles/style.css:2569`).
  - `.lead` keeps `margin-right: 8px` (`src/styles/style.css:1153`) when collapsed into `.side.rail`, shifting the Library icon off-center.
  - Tail menu's `.scrim` (`z-index: 0` at `src/styles/style.css:1159`) sits beneath `.side-grip` (`z-index: 1`) and sticky sidebar footers.
- [ ] **Narrow-screen sheet z-index (`< 1000px`)**: `.side.open` uses `z-index: 16` (`src/styles/style.css:2645`), covering both `.study` (`z-index: 12`) and `.chart-panel` (`z-index: 13`), and `openStudy` (`src/app/TabPlayer.ts:504`) does not close the narrow sidebar sheet.

## Practice Tab

- [ ] **`LookEditor` JSON textarea unstyled**: `LookEditor`'s JSON `Config` `<textarea>` (`src/bar/LookEditor.ts`) is not inside `.panel`, so it misses `.panel textarea` styling (`src/styles/style.css:857`).
- [ ] **Leftover `.vamp` margin**: `.vamp` still applies `margin-left: 16px` (`src/styles/style.css:1702`) even when rendered inside a Practice `.side-row` (`src/side/Practice.ts:93`).
- [ ] **`"Measure highlight"` wraps inside `.look-row`**: `"Measure highlight"` (`src/bar/LookEditor.ts:54`) wraps inside the `96px` label track of `.side-display .look-row` (`src/styles/style.css:2939`).
- [ ] **Unclamped Practice popovers**: `TextRow`, `History`, and `Drills` popovers lack `max-width` clamping on narrower viewports.
- [ ] **Tab switching leaves popovers open**: Switching tabs via `⌘K` can leave open Practice `<dialog>` popovers alive inside a `hidden` `.side-panel`.

## Harmony Tab & Study View

- [ ] **Compact `StudyDiagrams` clipping & interactivity**: Compact `StudyDiagrams` clips Roman numerals on the left (`x0 - 18` at `src/study/StudyDiagrams.ts:126`) and sets `role="button"` (`src/study/StudyDiagrams.ts:115`) without a click handler to pin shapes.
- [ ] **`StudyBar.compact` layout & overflow**: `StudyBar` (`src/study/StudyBar.ts:61`, `src/styles/style.css:2681`) reserves `24px` rows for empty scale/guide rows and can show duplicate chord tabs + next arrow with no overflow handling.
- [ ] **`StudyNote.compact` clipping**: `StudyNote` in compact mode (`src/study/StudyNote.ts:35`, `src/styles/style.css:2742`) clips `nowrap` text and `Also at` chips at narrow sidebar widths.
- [ ] **`studyLook.chord` bounds across measure changes**: `studyLook.chord` (`src/app/TabPlayer.ts:811`) does not reset when switching measures and can index out of bounds.
- [ ] **Full-screen `Study` responsive alignment**: Staff overlays misalign below `1148px` width, and `.fb-tools` overlaps `.study-bar` at `<= 800px` height (`src/styles/style.css:1846`, `src/styles/style.css:2461`).

## Agent Tab

- [ ] **Agent replies stay muted**: `.thread-ask .agent` defaults to `color: var(--muted)` (`src/styles/style.css:1132`) and expects `[data-status="done"]` (`src/styles/style.css:1136`), which `Agent.ts` never sets on `.thread-ask` (`src/side/Agent.ts:81`).
- [ ] **Double hairline above `.side-ask`**: Selector specificity between `.side-stack > *` / `.side-agent > .side-block` and `.side-ask` creates a double border above the ask input (`src/styles/style.css:2956`, `src/styles/style.css:2993`).
- [ ] **Ask `<input>` remounts on blur**: The ask input is keyed on `model.asking ? "asking" : "idle"` (`src/side/Agent.ts:32`), causing a DOM remount when `asking` toggles on blur.
- [ ] **Offline send clears draft**: Clicking/submitting `Say` while offline clears `askText` even when sending fails.
- [ ] **Dead `model.notes` state**: `model.notes` (`src/app/state.ts:170`, `src/side/Agent.ts:21`) is wired into `Agent` rendering as unused state.

## Keyboard Shortcuts & App-wide UX

- [ ] **`Product` swallows `Escape` globally**: `Product`'s document `keydown` subscription (`src/product/Product.ts:278-287`) always returns `ProductMessage.PressedEscape()` with `{ preventDefault: true }`, setting `defaultPrevented` before `TabPlayer` receives `Escape` (breaking `Esc` for `Study`, selection clear, vamp stop, take audition, and narrow sidebar).
- [ ] **Global shortcuts hijack inputs/buttons**: `⌘Z` / `⇧⌘Z` / `⌘H` (or `history`) / `⌘K` run before `press.editable` (`src/app/TabPlayer.ts:176-184`), and `Space` / `Enter` can trigger focused buttons while a passage is selected.
- [ ] **`ValueChip` double-click missing focus**: `SelectField` calls `node.select()` without `node.focus()` (`src/bar/ValueChip.ts:21-23`).
- [ ] **Toasts overlap bottom transport bar**: `.toasts` is positioned at `bottom: 24px` (`src/styles/style.css:988`), overlapping the `56px` `.bar-map`.
- [ ] **`"N.C."` vs `"-"` mismatch in `TransportBar`**: Clicking `"Vamp on N.C."` breaks due to `"N.C."` vs `"-"` chord representation mismatch.
- [ ] **`.app.loading` hides `.side-alert`**: Initial `.app.loading` sets `visibility: hidden` (`src/styles/style.css:947`), hiding `.side-alert` if initial `DrawTab` fails.
