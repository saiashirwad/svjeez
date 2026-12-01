/** What the server tells a client once, so the tool descriptions don't repeat it. */
export const INSTRUCTIONS = `Drives the tab player open in the user's browser. The page is the source of truth; every tool talks to it.

Tab text: tokens separated by spaces; strings count from 1, the highest; one measure per line, each ending in |.
  w h q e s t   note value for the beats after it (whole to thirty-second); add . for a dot (q. = dotted quarter)
  5/3           fret 5 on string 3
  0/6+2/5+2/4   a chord: notes joined by +
  r             a rest          |  a barline
  3{ e 5/1 7/1 8/1 }   a tuplet: three in the time of two
  x/5 (5)/3 <12>/2    dead, ghost, harmonic
  -/3           tied from the last note on string 3
  5/3h 7/3      h, p or ^ slur to the next note on the string; s slides
  7/3b 7/3b.5 5/2~    bend a full step or a half; vibrato
  # comment     to the end of the line
  @Am7  @-      the chord in effect from the next beat on; @- ends it
  @key:F#m      the key in effect from the next beat on
  @width:1.5    a measure's width as a multiple of its natural width
A note value stays until changed and applies across barlines: write it again at the start of a measure you replace. To replace measures, send the same number of lines, each ending in |. A selection's text opens with the chord and key in effect at its first beat; edits never change the harmony after the selection.

The user can Cmd-K in the page to ask for a change on a selection, or to chat. Call tab_wait to receive it, make the change, then tab_reply. Prefer tab_run for anything that is not a single replacement of a few measures.`;
