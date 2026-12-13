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
@Bbmaj7#11 s 5/2 9/3p 7/3 7/4h 8/4 5/3h 7/3h 9/3 @A7#9b13 3{ s 7/2p 5/2 8/3p } 3{ s 6/3p 5/3 8/4p } s 7/4 8/5p 6/5 9/6 |
@Dmaj7#11 w 5/5+7/4+6/3+8/2~ |
`;

/**
 * The second piece: the same changes played with triad pairs (two triads a step apart, which together spell a hexatonic
 * scale) plus chromatic approach notes. Some pairs imply other harmony: C and D over F#7#9 and Eb and F over A13 and
 * A7#9b13 sound the tritone-substitute altered dominants. Also fifth position, frets 5-9, no first string.
 */
export const DEMO_TRIADS = `# Triad pairs and chromatic approaches; every bar steps into the next
@key:A @Dmaj7#11 e r s 5/5h 9/5 e. 7/4p s 6/4h 3{ e 9/4 9/3 8/2p } s 6/2 9/3p e 7/3 |
@Bm11 q. 6/3 s 9/4p 6/4 6{ s 8/5h 9/5 7/4 6/3h 9/3p 8/3p } s 7/3p 6/3 e r |
@Gmaj7#11 s r 9/4p 5/4 5/5h e 7/5 7/4 3{ q 6/3h 9/3p 6/3 } |
@F#7#9 s 7/3 7/4 9/3p 5/3 3{ e 9/5 5/3 7/2 } s 8/4 r 9/3p 7/3p s 5/3 7/5 e 5/4 |
@Bm9 e. 9/5 s 7/4 3{ e 6/3 9/4p 6/4 } s 6/3h 9/3p e 7/3p e 6/3p s 5/3 9/4 |
@Em11 s 7/4 6/3h 9/3 r e. 7/3 s 5/4 @A13 3{ s 8/5 7/4 5/3h } 3{ s 8/3 8/4p 5/4 } e. 8/5p s 6/5 |
@Fmaj7#11 e 7/5h s 8/5 7/4h q. 9/4 3{ e 7/3p 5/3 7/4h } s 9/4p 7/4 |
@Bbmaj7#11 e 8/4 s 7/3 5/2 e 9/3 r @A7#9b13 5{ s 5/2 8/3p 5/3 8/4p 5/4h } s 7/4 8/5 e 6/4 |
@Dmaj7#11 w 5/5+7/4+6/3+8/2~ |
`;

/**
 * The third piece: modern-jazz vocabulary over the same changes. Spread maj7 and upper-structure arpeggios, melodic
 * minor arpeggios over the altered dominants (Bbmaj7#5 over F#7, Dbmaj7#5 over A7), enclosures and string skips. Fifth
 * position, no first string, and every bar steps into the next.
 */
export const DEMO_UPPER = `# Upper structures and melodic minor arpeggios
@key:A @Dmaj7#11 e r 5/5 s 7/4 6/3 8/2p 6/2 3{ e 9/3 9/4p 6/4h } e. 7/4 s 6/3 |
@Bm11 s 7/3 7/4 7/5h 9/5 e. 9/4 s 6/3h 6{ s 9/3p 7/3 7/4 9/5p 7/5p 5/5 } e 9/6 s 5/5h 7/5 |
@Gmaj7#11 e 9/5 s 7/4 6/3h e. 9/3p s 7/3 3{ q 5/4 6/2 6/3 } |
@F#7#9 s 7/3 8/4 9/5 7/4 3{ e 5/3h 9/3 8/4p } s 5/4 7/3p 5/3 7/5 e 5/4 s r 8/4 |
@Bm9 e. 7/4 s 6/3 3{ e 6/2 9/3 9/4 } e 7/3 s 7/4 9/5 e 6/3 s 9/4p 8/4 |
@Em11 e 7/4h s 9/4 7/3 e 6/2 s 9/3 9/4 @A13 s 5/3 7/4 8/5 9/6 3{ e 6/5 5/4h 8/4 } |
@Fmaj7#11 q 7/4 s r 5/3h 9/3 7/2p 3{ e 5/2 9/4p 5/4 } e. 7/3 s 9/4 |
@Bbmaj7#11 e 8/4 s 7/3 5/2h e 9/2p s 7/2 9/3 @A7#9b13 5{ s 5/2 6/3 7/4 8/5p 6/5 } s 5/4 5/3 e 6/4 |
@Dmaj7#11 w 5/5+7/4+6/3+8/2~ |
`;

/** All fourths, string 1 first: F C G D A E. */
export const DEMO_TUNING = [65, 60, 55, 50, 45, 40];
