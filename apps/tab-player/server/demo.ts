/**
 * The piece a new library starts with: a fusion solo in all-fourths tuning (E A D G C F), legato lines over a modern
 * changes cycle. It leaves the top string alone and sits in fifth position (frets 5-10), so it plays on a classical guitar
 * with a broken first string. Every measure 4/4.
 */
export const DEMO = `# Lydian and dorian legato, stacked fourths, all in fifth position
@key:A @Dmaj7#11 s 5/5 7/4 6/3 8/2h 9/2p 8/2 9/3p 6/3 3{ s 9/4 6/3h 7/3h } 3{ s 9/3 6/2h 8/2p } e 6/2h 9/2~ |
@Bm11 s 6/3 9/4 9/5p 7/5p 5/5 5/6h 7/6 5/5h 3{ s 7/5h 9/5 7/4h } 3{ s 9/4 6/3h 9/3p } e 7/3p s 6/3 9/4 |
@Gmaj7#11 s 5/5 7/4 6/3 6/2 9/3p 6/3 9/4p 7/4p 5/4 9/5p 7/5p 5/5 e 9/6p 5/6 |
@F#7#9 s 9/5 8/4 9/3 9/2h 3{ s 10/2p 9/2p 7/2p } 3{ s 6/2 9/3p 7/3 } s 10/4p 8/4p 7/4 10/5p 7/5h 9/5h 10/5 8/4 |
# Arpeggios up, then outside over the turnaround
@Bm9 s 7/6 5/5h 9/5 7/4 6/3 9/4p 7/4 9/5 3{ s 7/4h 9/4 6/3h } 3{ s 7/3h 9/3 6/2 } e 6/2h 9/2~ |
@Em11 s 7/2 9/3p 7/3 9/4p 7/4h 9/4 7/3h 9/3 @A13 3{ s 6/2 9/3p 6/3 } 3{ s 7/2p 6/2 9/3p } s 6/3 9/4p 7/4p 5/4 |
@Fmaj7#11 s 5/6h 8/6 7/5 9/4p 7/4p 5/4 7/5 8/6 3{ s 5/5h 7/5h 8/5 } 3{ s 5/4h 7/4h 9/4 } e 5/3h 9/3~ |
@Bbmaj7#11 s 5/2 9/3p 7/3 7/4h 8/4 5/3h 7/3h 9/3 @A7#9b13 3{ s 7/2p 5/2 8/3p } 3{ s 6/3p 5/3 8/4p } s 5/4 8/5p 6/5 9/6 |
@Dmaj7#11 w 5/5+7/4+6/3+8/2~ |
`;

/**
 * The second piece: the same changes played with triad pairs (two triads a step apart, which together spell a hexatonic
 * scale) plus chromatic approach notes. Some pairs imply other harmony: C and D over F#7#9 and Eb and F over A13 and
 * A7#9b13 sound the tritone-substitute altered dominants. Also fifth position, frets 5-9, no first string.
 */
export const DEMO_TRIADS = `# Lydian, dorian and altered triad pairs, chromatic approaches
@key:A @Dmaj7#11 3{ e 5/5h 9/5 7/4 } 3{ e 9/4p 6/4 7/5 } s 9/5 7/4 7/3h 9/3 s 8/2h 9/2p 6/2 9/3 |
@Bm11 s 6/3 9/4p 6/4 7/5 3{ e 9/5 7/4 6/3 } s 8/5h 9/5 7/4 6/3 s 9/3p 8/3p 7/3p 6/3 |
@Gmaj7#11 3{ e 9/4p 5/4 5/5 } 3{ e 7/5 7/4 6/3 } s 9/3p 6/3 7/4p 6/4 s 9/4p 5/4 7/5p 6/5 |
@F#7#9 3{ e 5/5h 9/5 7/4 } 3{ e 5/3 5/4 7/5 } s 9/5 7/4 7/3p 5/3 s 9/3p 5/3 7/4p 5/4 |
@Bm9 3{ e 9/5 7/4 6/3 } 3{ e 9/4p 6/4 7/5 } s 9/5 7/4 6/3h 9/3 s 7/3p 6/3p 5/3 9/4 |
@Em11 3{ e 5/4h 9/4 7/3 } 3{ e 6/3 7/4 7/5 } @A13 3{ e 8/5 7/4 5/3 } 3{ e 8/4p 5/4 6/5 } |
@Fmaj7#11 s 7/5h 8/5 7/4 5/3 3{ e 7/3 9/4p 5/4 } s 7/4 5/3 5/2 9/3 s 7/3p 5/3 9/4p 7/4 |
@Bbmaj7#11 3{ e 8/4 7/3 5/2 } 3{ e 9/3p 5/3 5/4 } @A7#9b13 s 8/5 7/4 5/3h 8/3 s 6/3 8/4p 5/4 9/5 |
@Dmaj7#11 w 5/5+7/4+6/3+8/2~ |
`;

/** All fourths, string 1 first: F C G D A E. */
export const DEMO_TUNING = [65, 60, 55, 50, 45, 40];
