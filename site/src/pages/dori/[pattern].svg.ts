import { emitSvg } from "svjeez/render";
import { stitched } from "../../../../apps/embroidery/src/work/card";
import { lampCSS } from "../../../../apps/embroidery/src/work/lamp";
import { YARNS } from "../../../../apps/embroidery/src/work/materials";
import { motifs, threads } from "../../dori";

type Design = { pattern: (typeof motifs)[number]; yarn: (typeof threads)[number] };

export const getStaticPaths = () =>
  motifs.flatMap((pattern) =>
    threads.map((yarn) => ({
      params: { pattern: `${pattern}-${yarn}` },
      props: { pattern, yarn },
    })),
  );

export const GET = ({ props: { pattern, yarn } }: { props: Design }) => {
  const card = stitched({ pattern, ...YARNS[yarn], seed: 3, weave: "khaddar" }, "quick", true);
  // Start on the finished piece. The reader can restart the needle on demand.
  const svg = emitSvg(card).replace(
    "</svg>",
    `<style>${lampCSS}
    svg { width:100%; height:100% }
    .a { animation-play-state:paused; animation-delay:-${card.duration}s }
    </style></svg>`,
  );
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml" } });
};
