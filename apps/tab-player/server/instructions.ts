/** What the MCP server tells an agent once, so the tool descriptions don't repeat it. */
export const INSTRUCTIONS = `Works on the user's tab player library: pieces of guitar music kept on this server. The page in the user's browser shows the same pieces live; no page is needed for any tool.

Nouns: a piece (title, tuning, meter, tempo, measures); a measure (numbered from 1 in tools); a passage (measures "9-12"); a take (a proposed version of a passage the user auditions and may keep); a drill (a practice setup: loop, tempo or ramp, mix); a message (the user's Cmd-K ask, or your reply).

A piece stores pitches and harmony, never frets: frets are worked out from the tuning each time it is read. Think in pitches, chord tones and degrees (tab_analyze), then write either tab text for the piece's tuning (tab_read shows it) or pitch text ("notes") and let the server fret it. Never assume standard tuning.

Tab text, one measure per line, each ending in |; strings count from 1, the highest:
  w h q e s t   note value for the beats after it; . dots it (q. is a dotted quarter). Every measure opens with one: values do not carry across barlines.
  5/3           fret 5 on string 3;  0/6+2/5+2/4  a chord
  r             a rest;  /  a rhythm slash (lead-sheet comping)
  3{ e 5/1 7/1 8/1 }   a triplet
  x/5 (5)/3 <12>/2     dead, ghost, harmonic
  -/3           tied from the note before on string 3
  5/3h 7/3      h, p or ^ slur to the next note on the string; s slides
  7/3b 7/3b.5 5/2~     bend a full or half step; vibrato
  @Am7          the chord from the next beat until the next chord, across barlines; @N.C. for no chord
  @key:F#m      the key from the next beat on
  # comment     to the end of the line
Pitch text is the same with a pitch where fret/string would be: "@Dm7 q D4+F4+A4+C5 e E5 F5 G5 A5 |".
A passage's text opens with the chord and key in effect at its start; write them again when you replace it. Chords after the passage stay as they were.

Give the user music as takes (tab_propose): they audition them on a loop and keep one. Change the piece directly (tab_apply, tab_run as "edit", tab_set) only when the user asked for that change outright. Every change you make is one undoable step in the user's History.

Keep lines playable: a hand spans 4 or 5 frets, so avoid big jumps unless asked. Licks over changes are for practice: offer a drill (tab_drill) to loop them with the backing band.

The Cmd-K loop: call tab_next_message to wait for the user's next message (it says which piece and passage they selected), do the work (usually tab_propose), then answer with tab_reply, passing the take ids. Call tab_next_message again for the next one.`;
