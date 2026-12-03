# Tab Player UI Issues

> Tracking UI and sidebar issues in `apps/tab-player`. User-reported priority items go at the top and will be addressed first, followed by selected items from the initial codebase audit.

## Priority (User-reported)

- [x] **Sidebar is too noisy; rethink the tabs**: the tab strip now leads the sidebar, Display is its own tab, and the fretboard toggle no longer crowds the header (`7cdca66e`, `8e218c44`).
- [x] **Agent: a small popup with just the connect command, and the thread only once an agent is connected**: a floating button beside the sidebar opens a popover with only the connection status, the command and Copy (`c9e3c022`, `e87f50ad`). The Agent tab keeps its thread and its own connection block, as agreed.
- [x] **Harmony tab is too bold**: the degrees-as-noise rows, the fingering, the chord/scale/guide bar and the "Open study view" button are gone; the degree chips stay, and the shapes are bigger, stacked vertically, labelled with the first fret ("3fr") instead of a Roman numeral, each a box that opens the study view (`104cf9fc`).
- [x] **Chord shapes below the neck**: the stacked shapes close the tab under a "Shapes" heading, folded away by default, the fold kept between visits (`c77d3a7d`).
- [x] **Practice: drop the preset segments; chords, bass and drums as combo boxes; no Speed (tempo is in the transport bar); no Note labels; Display its own tab** (`ac49d7cd`, `7cdca66e`).
- [x] **Tabs at the very top of the sidebar, with nothing above them** (`7cdca66e`).
- [x] **Remove the top sticky fretboard panel and its toggle** (`8e218c44`).
- [x] **Selected note: no heavy black ring, and more padding around note highlight borders** (`c9e3c022` drops the picked mark from the sidebar's score, `498d683a` gives the borders their breathing room).
- [x] **Vamp chip and passage selection controls in the transport bar, not the sidebar** (`3d174570`).

## Sidebar Layout, Overflow & Stacking

- [x] **`.takes` panel hidden behind sidebar**: `.takes` is fixed at `right: 16px; width: 280px; z-index: 10`, which is covered by an open `.side` (`z-index: 11`, `280–520px`) and clipped even by the `44px` `.side.rail`. (`7a676866`: it sits `--side-w + 16px` in, clamped to the viewport, at `z-index: 11`, under the study view.)
- [x] **`SelectionBar` clips in Practice**: `.sel` has no wrapping (`src/bar/SelectionBar.ts:18`, `src/styles/style.css:258`), clipping trailing actions (`Copy`, `Clear`) inside `.side-body { overflow-x: hidden }` at `280px` (or `340px` when `Takes` is visible). (`3d174570`: the passage bar left the Practice tab for the transport bar, so nothing sits in `.side-body` to clip.)
- [x] **Sidebar header & rail glitches** (`7a676866`: the sync text ellipsizes at half the header, the rail resets `.lead`'s margin, and the piece menu's scrim sits over the grip):
  - `SyncIndicator` (`src/bar/SyncIndicator.ts:7`) lacks `min-width: 0` / `white-space: nowrap` handling, squeezing `h2.side-title` and overflowing the `48px` `.side-head` (`src/styles/style.css:2569`).
  - `.lead` keeps `margin-right: 8px` (`src/styles/style.css:1153`) when collapsed into `.side.rail`, shifting the Library icon off-center.
  - Tail menu's `.scrim` (`z-index: 0` at `src/styles/style.css:1159`) sits beneath `.side-grip` (`z-index: 1`) and sticky sidebar footers.
- [ ] **Narrow-screen sheet z-index (`< 1000px`)**: `.side.open` uses `z-index: 16` (`src/styles/style.css:2645`), covering both `.study` (`z-index: 12`) and `.chart-panel` (`z-index: 13`), and `openStudy` (`src/app/TabPlayer.ts:504`) does not close the narrow sidebar sheet.

## Practice Tab

- [ ] **`LookEditor` JSON textarea unstyled**: `LookEditor`'s JSON `Config` `<textarea>` (`src/bar/LookEditor.ts`) is not inside `.panel`, so it misses `.panel textarea` styling (`src/styles/style.css:857`).
- [x] **Leftover `.vamp` margin**: `.vamp` still applies `margin-left: 16px` (`src/styles/style.css:1702`) even when rendered inside a Practice `.side-row` (`src/side/Practice.ts:93`). (no longer applies: `3d174570` moved the chip to the transport bar and set `margin: 0 4px`.)
- [ ] **`"Measure highlight"` wraps inside `.look-row`**: `"Measure highlight"` (`src/bar/LookEditor.ts:54`) wraps inside the `96px` label track of `.side-display .look-row` (`src/styles/style.css:2939`).
- [ ] **Unclamped Practice popovers**: `TextRow`, `History`, and `Drills` popovers lack `max-width` clamping on narrower viewports.
- [ ] **Tab switching leaves popovers open**: Switching tabs via `⌘K` can leave open Practice `<dialog>` popovers alive inside a `hidden` `.side-panel`.

## Harmony Tab & Study View

- [x] **Compact `StudyDiagrams` clipping & interactivity**: Compact `StudyDiagrams` clips Roman numerals on the left (`x0 - 18` at `src/study/StudyDiagrams.ts:126`) and sets `role="button"` (`src/study/StudyDiagrams.ts:115`) without a click handler to pin shapes. (no longer applies: `104cf9fc` replaced the compact strip with stacked chord boxes — no numeral to clip, and each box is a button onto the study view.)
- [x] **`StudyBar.compact` layout & overflow**: `StudyBar` (`src/study/StudyBar.ts:61`, `src/styles/style.css:2681`) reserves `24px` rows for empty scale/guide rows and can show duplicate chord tabs + next arrow with no overflow handling. (no longer applies: `104cf9fc` no longer renders `StudyBar` in the sidebar; only the full study view uses it.)
- [x] **`StudyNote.compact` clipping**: `StudyNote` in compact mode (`src/study/StudyNote.ts:35`, `src/styles/style.css:2742`) clips `nowrap` text and `Also at` chips at narrow sidebar widths. (no longer applies: `104cf9fc` removed `StudyNote` from the Harmony tab.)
- [x] **`studyLook.chord` bounds across measure changes**: `studyLook.chord` (`src/app/TabPlayer.ts:811`) does not reset when switching measures and can index out of bounds. (`13de5b35` uses the picked chord only while it is inside the chord list, else falls back to the note or beat's chord.)
- [ ] **Full-screen `Study` responsive alignment**: Staff overlays misalign below `1148px` width, and `.fb-tools` overlaps `.study-bar` at `<= 800px` height (`src/styles/style.css:1846`, `src/styles/style.css:2461`). (Partially fixed: `c0d9668c` moves the neck's switches clear of the bar's listen buttons on a short window; the sub-`1148px` staff-overlay alignment is not addressed.)

## Agent Tab

- [ ] **Agent replies stay muted**: `.thread-ask .agent` defaults to `color: var(--muted)` (`src/styles/style.css:1132`) and expects `[data-status="done"]` (`src/styles/style.css:1136`), which `Agent.ts` never sets on `.thread-ask` (`src/side/Agent.ts:81`).
- [ ] **Double hairline above `.side-ask`**: Selector specificity between `.side-stack > *` / `.side-agent > .side-block` and `.side-ask` creates a double border above the ask input (`src/styles/style.css:2956`, `src/styles/style.css:2993`).
- [ ] **Ask `<input>` remounts on blur**: The ask input is keyed on `model.asking ? "asking" : "idle"` (`src/side/Agent.ts:32`), causing a DOM remount when `asking` toggles on blur.
- [ ] **Offline send clears draft**: Clicking/submitting `Say` while offline clears `askText` even when sending fails.
- [ ] **Dead `model.notes` state**: `model.notes` (`src/app/state.ts:170`, `src/side/Agent.ts:21`) is wired into `Agent` rendering as unused state.

## Keyboard Shortcuts & App-wide UX

- [x] **`Product` swallows `Escape` globally**: `Product`'s document `keydown` subscription (`src/product/Product.ts:278-287`) always returns `ProductMessage.PressedEscape()` with `{ preventDefault: true }`, setting `defaultPrevented` before `TabPlayer` receives `Escape` (breaking `Esc` for `Study`, selection clear, vamp stop, take audition, and narrow sidebar). (`13de5b35` claims `Escape` only while one of the product's own surfaces is open.)
- [ ] **Global shortcuts hijack inputs/buttons**: `⌘Z` / `⇧⌘Z` / `⌘H` (or `history`) / `⌘K` run before `press.editable` (`src/app/TabPlayer.ts:176-184`), and `Space` / `Enter` can trigger focused buttons while a passage is selected. (`29c57bef`: undo and redo now yield to a focused field; History and `⌘K` stay global by design. The `Space` / `Enter` half is open.)
- [x] **`ValueChip` double-click missing focus**: `SelectField` calls `node.select()` without `node.focus()` (`src/bar/ValueChip.ts:21-23`). (`13de5b35` focuses before selecting.)
- [x] **Toasts overlap bottom transport bar**: `.toasts` is positioned at `bottom: 24px` (`src/styles/style.css:988`), overlapping the `56px` `.bar-map`. (`3d174570` pins it above the footer: `inset: auto 0 calc(var(--foot-h) + 16px)`.)
- [x] **`"N.C."` vs `"-"` mismatch in `TransportBar`**: Clicking `"Vamp on N.C."` breaks due to `"N.C."` vs `"-"` chord representation mismatch. (`3d174570` renders an `N.C.` segment as a plain span, so there is no `"Vamp on N.C."` control left to fail, and the chart's `N.C.` spans are no longer taken for `%`.) The map counts every chord mark, `"N.C."` too, and the handler (`src/app/TabPlayer.ts`) used to count only the sounding chords, so a chord after an `N.C.` in the same measure vamped the one before it: fixed by counting the same beats and toasting "No chord here" for a no-chord mark.
- [ ] **`.app.loading` hides `.side-alert`**: Initial `.app.loading` sets `visibility: hidden` (`src/styles/style.css:947`), hiding `.side-alert` if initial `DrawTab` fails.
