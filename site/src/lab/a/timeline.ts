import { required } from "../../required";
import { scannedFor } from "./source";
import type { Scanned } from "./source";

export interface Bar {
  readonly from: number;
  readonly to: number;
  readonly ease: ReadonlyArray<number> | null;
  readonly at: number;
  readonly line: number;
}

export interface Row {
  readonly cls: string;
  readonly keys: ReadonlyArray<string>;
  readonly label: string;
  readonly bars: ReadonlyArray<Bar>;
}

export interface Timeline {
  readonly duration: number;
  readonly rows: ReadonlyArray<Row>;
}

const easeOf = (timing: string): Array<number> | null => {
  if (timing === "linear") {
    return [0, 0, 1, 1];
  }
  const inside = /^cubic-bezier\((.*)\)$/.exec(timing)?.[1];

  return inside ? inside.split(",").map(Number) : null;
};

const seconds = (value: string) => (value ? Number.parseFloat(value) : Number.NaN);

const valueOf = (style: CSSStyleDeclaration) =>
  [...style]
    .flatMap((p) =>
      p === "animation-timing-function" ? [] : [`${p}:${style.getPropertyValue(p)}`],
    )
    .join(";");

interface Stop {
  readonly at: number;
  readonly value: string;
  readonly ease: string;
}

/** A row's name: its element's id with a generated tail dropped, numbered when siblings share the name. */
const baseOf = (id: string) => id.replace(/-\d+$/, "");

const keyframes = (rule: CSSRule): rule is CSSKeyframesRule => rule.type === CSSRule.KEYFRAMES_RULE;
const keyframe = (rule: CSSRule): rule is CSSKeyframeRule => rule.type === CSSRule.KEYFRAME_RULE;
const style = (rule: CSSRule): rule is CSSStyleRule => rule.type === CSSRule.STYLE_RULE;

export const readTimeline = (svg: string, scanned: ReadonlyArray<Scanned>): Timeline => {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(doc.querySelector("style")?.textContent ?? "");
  const frames = new Map<string, Array<Stop>>();
  const classes: Array<CSSStyleRule> = [];
  let shared: CSSStyleDeclaration | undefined;

  for (const rule of sheet.cssRules) {
    if (keyframes(rule)) {
      const stops = [...rule.cssRules].filter(keyframe).flatMap((k) =>
        k.keyText.split(",").map((at) => ({
          at: Number.parseFloat(at) / 100,
          value: valueOf(k.style),
          ease: k.style.animationTimingFunction,
        })),
      );

      frames.set(
        rule.name,
        stops.sort((a, b) => a.at - b.at),
      );
    } else if (style(rule)) {
      if (rule.selectorText === ".a") {
        shared = rule.style;
      } else if (rule.style.animationName) {
        classes.push(rule);
      }
    }
  }

  const duration = seconds(shared?.animationDuration ?? "") || 0;
  const rows: Array<Row> = [];

  for (const rule of classes) {
    const cls = rule.selectorText.slice(1);
    const stops = frames.get(rule.style.animationName) ?? [];
    const period = seconds(rule.style.animationDuration) || duration;

    const base = easeOf(
      rule.style.animationTimingFunction || shared?.animationTimingFunction || "",
    );

    const keys = [
      ...new Set(
        [...doc.getElementsByClassName(cls)].map((e) => e.getAttribute("data-svz-id") ?? ""),
      ),
    ].filter(Boolean);

    const key = keys[0] ?? "";
    const entry = key ? scannedFor(scanned, key) : undefined;
    const made = entry?.steps ?? [];
    const steps: Array<Omit<Bar, "from" | "to">> = [];
    const spans: Array<[number, number]> = [];

    for (let i = 0; i + 1 < stops.length; i++) {
      const a = required(stops[i]);
      const b = required(stops[i + 1]);

      if (a.value === b.value || b.at <= a.at) {
        continue;
      }
      spans.push([a.at * period, b.at * period]);
      steps.push({ ease: easeOf(a.ease) ?? base, ...(made[steps.length] ?? { at: -1, line: 0 }) });
    }

    const bars: Array<Bar> = [];

    for (let lap = 0; lap * period < duration - 1e-6; lap++) {
      spans.forEach(([from, to], i) =>
        bars.push({ from: from + lap * period, to: to + lap * period, ...required(steps[i]) }),
      );
    }
    rows.push({ cls, keys, label: key ? baseOf(key) : "?", bars });
  }

  return {
    duration,
    rows: rows.map((r) => {
      const twins = rows.filter((o) => baseOf(o.keys[0] ?? "") === baseOf(r.keys[0] ?? ""));

      return twins.length > 1 ? { ...r, label: `${r.label} ${twins.indexOf(r) + 1}` } : r;
    }),
  };
};
