/**
 * The piece a new library starts with: a fusion solo in all-fourths tuning (E A D G C F), legato lines over a modern
 * changes cycle with no open strings. Every measure 4/4.
 */
export const DEMO = `# Lydian and dorian legato, stacked fourths
@key:A @Dmaj7#11 s 5/5 7/4 6/3 8/2 4/1 8/2p 4/2 6/3p 3{ s 4/3h 6/3h 7/3 } 3{ s 4/2h 6/2h 8/2 } e 4/1s 8/1~ |
@Bm11 s 8/1p 6/1 6/2 9/3p 7/3 7/4h 9/4 7/3h 3{ s 9/3 6/2h 9/2 } 3{ s 6/1h 8/1h 11/1p } e 9/1p s 8/1p 6/1 |
@Gmaj7#11 s 12/4 9/2h 13/2 13/1p 11/1 13/2p 11/2p 9/2 12/3p 11/3p 9/3 12/4p e 11/4 12/5 |
@F#7#9 s 9/5 8/4 9/3 9/2h 3{ s 12/2p 10/2p 9/2 } 3{ s 12/3p 11/3p 9/3 } s 12/4p 10/4p 8/4 10/5 12/6 9/5h 10/5 8/4 |
# Arpeggio sweep up, then outside over the turnaround
@Bm9 s 9/4h 12/4 11/3 9/2h 13/2p 11/2p 9/2 11/3 3{ s 9/2h 11/2h 13/2 } 3{ s 9/1h 11/1h 13/1 } e 13/1s 16/1~ |
@Em11 s 14/1 16/2p 14/2 16/3p 14/3h 16/3 14/2h 16/2 @A13 3{ s 13/1 16/2p 13/2 } 3{ s 14/1p 13/1 16/2p } s 13/2 16/3p 14/3p 12/3 |
@Fmaj7#11 s 8/5 10/4 9/3 11/2p 9/2p 7/2 9/3 10/4 3{ s 7/3h 9/3h 10/3 } 3{ s 7/2h 9/2h 11/2 } e 7/1h 11/1~ |
@Bbmaj7#11 s 12/1p 11/1 14/2 14/3 10/2h 12/2h 14/2 11/1h @A7#9b13 3{ s 14/1p 12/1p 10/1 } 3{ s 13/2p 12/2p 10/2 } s 12/3p 10/3 13/4p 11/4 |
@Dmaj7#11 w 5/5+7/4+6/3+8/2~ |
`;

/** All fourths, string 1 first: F C G D A E. */
export const DEMO_TUNING = [65, 60, 55, 50, 45, 40];
