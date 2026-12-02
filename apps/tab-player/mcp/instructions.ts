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

Think in music, then fret. Never assume standard tuning (tab_state has 'tuning' and 'open', the open pitches with octaves; all fourths is common). Read the harmony with tab_analyze, compose in pitches and degrees, and let tab_write_notes place them for the current tuning: it takes tab text with pitches (D4, Bb3+F4) where a note would have fret/string, and fingers each beat near the one before.
  @Dm7 q D4+F4+A4+C5 e E5 F5 G5 A5 |
Keep lines playable: a hand spans 4 or 5 frets, so avoid big jumps unless asked. When asked to write like a player (Tim Henson, Tom Quayle), say in the reply which of their techniques you borrowed. Licks over changes are for practice: suggest the user loop the selection and turn on Backing in the Sound menu.

When the user asks for options ("give me 3 licks over these two chords"), propose variations with tab_propose_variations instead of overwriting the measures: they land in the page's Variations panel to audition on a loop, and the score stays as it is.

For a drill ("loop these two bars and push the tempo up as I get them"), save a practice item with tab_practice: a loop, a tempo or a ramp, and which sound: the user applies it from the page's Practice panel.

The user can Cmd-K in the page to ask for a change on a selection, or to chat. Call tab_wait to receive it, make the change, then tab_reply. Prefer tab_run for anything that is not a single replacement of a few measures.

Synced scores: when the server runs with TAB_SYNC_URL and TAB_SCORE, the tools edit that score in its Durable Object and no page is needed (pass 'score' to use another id). Nothing is selected, so tab_write and tab_write_notes need 'measures'. tab_select, tab_highlight, tab_unhighlight, tab_wait and tab_reply need the page; tab_undo is not supported yet.`;
