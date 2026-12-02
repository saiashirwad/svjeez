/**
 * The piece a new library starts with: a fusion solo in all-fourths tuning (E A D G C F), legato lines over a modern
 * changes cycle. It leaves the top string alone and stays between frets 2 and 12, so it plays on a classical guitar
 * with a broken first string. Every measure 4/4.
 */
export const DEMO = `# Lydian and dorian legato, stacked fourths
@key:A @Dmaj7#11 s 5/5 7/4 6/3 8/2h 9/2p 8/2 9/3 11/4p 3{ s 9/4h 11/4h 12/4 } 3{ s 9/3h 11/3 8/2p } e 6/2s 9/2~ |
@Bm11 s 11/4p 9/4 9/5p 7/5p 5/5 5/6h 7/6 5/5h 3{ s 7/5h 9/5 7/4h } 3{ s 9/4h 11/4 9/3p } e 7/3p s 6/3p 4/3 |
@Gmaj7#11 s 5/5 7/4 6/3 6/2p 4/2 6/3p 4/3p 2/3 5/4p 4/4p 2/4 5/5p e 4/5 5/6 |
@F#7#9 s 4/4 3/3 4/2h 9/2h 3{ s 12/2p 10/2p 9/2p } 3{ s 7/2p 6/2p 4/2p } s 2/2 5/3p 3/3 5/4 7/5h 9/5h 10/5 8/4 |
# Arpeggio sweep up, then outside over the turnaround
@Bm9 s 7/6 5/5 4/4 2/3h 6/3p 4/3p 2/3 4/4 3{ s 2/3h 4/3h 6/3h } 3{ s 7/3h 9/3h 11/3 } e 11/3s 9/2~ |
@Em11 s 7/2 9/3p 7/3 9/4p 7/4h 9/4 7/3h 9/3h @A13 3{ s 11/3p 9/3 11/4 } 3{ s 12/3p 11/3p 9/3 } s 11/4p 9/4p 7/4p 5/4 |
@Fmaj7#11 s 5/6 3/5 2/4 4/3p 2/3 5/4 7/5 8/6h 3{ s 10/6h 12/6 8/5h } 3{ s 10/5h 12/5 9/4h } e 10/4 9/3~ |
@Bbmaj7#11 s 10/3p 9/3p 7/3 7/4h 8/4h 10/4h 12/4 9/3 @A7#9b13 3{ s 7/2p 5/2p 3/2 } 3{ s 6/3p 5/3p 3/3 } s 5/4p 3/4 6/5p 4/5 |
@Dmaj7#11 w 5/5+7/4+6/3+8/2~ |
`;

/** All fourths, string 1 first: F C G D A E. */
export const DEMO_TUNING = [65, 60, 55, 50, 45, 40];
