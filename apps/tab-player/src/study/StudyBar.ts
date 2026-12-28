import type { Html } from "@effect/ui/html";
import type { Chord } from "@svjeez/tab";
import { TabPlayerMessage } from "../app/state.ts";
import type { Phrase } from "../audio/phrase.ts";
import { Icon } from "../ui/icons.ts";
import type { IconName } from "../ui/icons.ts";
import { ChordSymbol } from "./ChordSymbol.ts";
import type { Candidate, GuideLine } from "./harmony.ts";
import { spellingOf } from "./harmony.ts";
import { chordText } from "../doc/score.ts";

type H = Html.H<TabPlayerMessage>;

const capital = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

/**
 * The chord the study view is on, in one row: its symbol (a tab each when the measures change chord), its tones as
 * degree pills that mark their notes while hovered and stay marked when clicked, the scales to hear it in, the guide
 * tones to the next chord, and buttons that play the chord, the scale and the guide line.
 */
export const StudyBar = (
  h: H,
  options: {
    /** The measures' chords in order, which one is picked and which one is playing. */
    readonly chords: ReadonlyArray<{
      readonly chord: Chord;
      readonly picked: boolean;
      readonly playing: boolean;
    }>;
    readonly chord: Chord | undefined;
    readonly marked: ReadonlySet<string>;
    readonly scales: ReadonlyArray<Candidate>;
    readonly scale: Candidate | undefined;
    readonly guides: ReadonlyArray<GuideLine>;
    readonly guide: string | null;
    /** The chord after, shown beside the chord in the compact form. */
    readonly after?: Chord | undefined;
    /** The sidebar's form: the rows stacked, the scales on one line. */
    readonly compact?: boolean;
    readonly phrases: {
      readonly chord: Phrase;
      readonly scale: Phrase;
      readonly guide: Phrase;
    };
  },
) => {
  const { chords, chord, marked, scales, scale, guides, guide, phrases, after, compact } = options;
  const listen = (label: string, icon: IconName, phrase: Phrase) =>
    h.button
      .class("ib")
      .attrs({
        type: "button",
        title: label,
        "aria-label": label,
        disabled: phrase.length === 0 ? "" : undefined,
      })
      .on("click", TabPlayerMessage.ClickedStudyListen({ phrase }))
      .children(Icon(h, icon));

  return h.section
    .class("study-bar", compact === true && "compact")
    .attrs({ "aria-label": "Harmony" })
    .children(
      h.div.class("sb-chords").children(
        chords.map(({ chord: each, picked, playing }, index) =>
          chords.length === 1
            ? h.span.class("sb-chord").key(`c${index}`).children(ChordSymbol(h, each.name))
            : h.button
                .class("sb-chord", "tab", playing && "playing")
                .key(`c${index}`)
                .attrs({ type: "button", "aria-pressed": String(picked) })
                .on("click", TabPlayerMessage.ClickedStudyChord({ index }))
                .children(ChordSymbol(h, each.name)),
        ),
        compact === true &&
          after &&
          h.span.class("sb-next").children("→ ", ChordSymbol(h, after.name)),
      ),
      chord &&
        h.div.class("sb-group", "pills").children(
          spellingOf(chord).map(({ name, degree, role }) =>
            h.button
              .class("pill", role, degree === "R" && "root", marked.has(degree) && "on")
              .key(degree)
              .attrs({
                type: "button",
                "aria-pressed": String(marked.has(degree)),
                title: `${degree} · ${name}`,
              })
              .on("mouseenter", TabPlayerMessage.HoveredStudyDegree({ degree }))
              .on("mouseleave", TabPlayerMessage.HoveredStudyDegree({ degree: null }))
              .on("click", TabPlayerMessage.ClickedStudyDegree({ degree }))
              .children(h.b.children(degree), h.span.children(chordText(name))),
          ),
        ),
      scales.length > 0 &&
        h.div.class("sb-group", "scale").children(
          h.span.class("label").children("Scale"),
          scales.length === 1
            ? h.span.class("sb-scale").children(capital(scales[0]?.name ?? ""))
            : h.div
                .class("seg")
                .attrs({ role: "group", "aria-label": "Scale" })
                .children(
                  scales.map((each) =>
                    h.button
                      .class("seg-item")
                      .key(each.name)
                      .attrs({
                        type: "button",
                        "aria-pressed": String(each === scale),
                        title: each.implied
                          ? "The line plays a note only this scale has"
                          : undefined,
                      })
                      .on("click", TabPlayerMessage.ClickedStudyScale({ name: each.name }))
                      .children(
                        capital(each.name),
                        each.implied &&
                          h.i.class("implied").attrs({ "aria-label": "implied by the line" }),
                      ),
                  ),
                ),
        ),
      guides.length > 0 &&
        h.div.class("sb-group", "guides").children(
          h.span.class("label").children("Guide tones"),
          guides.map(({ tone, fromName, toName }) =>
            h.span
              .class("guide", guide === tone && "on")
              .key(tone)
              .attrs({ tabindex: "0" })
              .on("mouseenter", TabPlayerMessage.HoveredStudyGuide({ tone }))
              .on("mouseleave", TabPlayerMessage.HoveredStudyGuide({ tone: null }))
              .on("focus", TabPlayerMessage.HoveredStudyGuide({ tone }))
              .on("blur", TabPlayerMessage.HoveredStudyGuide({ tone: null }))
              .children(h.i.children(tone), ` ${chordText(fromName)} → ${chordText(toName)}`),
          ),
        ),
      h.div
        .class("sb-group", "listen")
        .children(
          listen("Hear the chord", "listenChord", phrases.chord),
          listen("Hear the scale", "listenScale", phrases.scale),
          listen("Hear the guide tones", "listenGuide", phrases.guide),
        ),
    );
};
