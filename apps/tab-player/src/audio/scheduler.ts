import { eventsIn, padAt } from "./song.ts";
import type { Song, SoundEvent } from "./song.ts";

/** How far ahead of the audio clock events are handed over, in seconds. */
export const LOOKAHEAD = 0.12;
/** How far the player's time may stray from the audio's before the two are taken to have jumped apart, in seconds. */
const DRIFT = 0.12;
/** Further behind than this, the scheduler skips ahead instead of playing a burst of late events. */
const LATE = 0.25;

/** The player's clock, as the page publishes it. */
export interface Timing {
  readonly time: number;
  readonly playing: boolean;
  readonly rate: number;
  readonly loop: readonly [number, number] | null;
}

/** Where events go. `scale` turns an event's seconds on the player's clock into seconds of audio: 1 over the rate. */
export interface Sink {
  /** Plays `event` when the audio clock reaches `when`. */
  readonly play: (event: SoundEvent, when: number, scale: number) => void;
  /** Lets go of everything, sounding or not. */
  readonly silence: () => void;
  /** Drops what is scheduled and hasn't started, and lets the rest ring. */
  readonly unschedule: () => void;
}

/** The player's time `elapsed` audio seconds after `anchor`, wrapped by its loop as the player wraps it. */
const advance = (anchor: Timing, elapsed: number): number => {
  const time = anchor.time + elapsed * anchor.rate;
  const { loop } = anchor;

  return loop && time >= loop[1]
    ? loop[0] + ((time - loop[0]) % Math.max(1e-6, loop[1] - loop[0]))
    : time;
};

/**
 * Turns the player's clock into scheduled sound. `sync` hears every change of the player's state; `tick`, called every
 * few tens of milliseconds, hands over the events that fall within the lookahead, each with the audio time it plays at.
 * When the player jumps (a seek, a step, a new loop or tab), everything is dropped and scheduling starts over from where
 * the player is; a wrap of the loop, a change of tempo or the ordinary drift of frames are not jumps.
 */
export const scheduler = (sink: Sink, now: () => number) => {
  let song: Song | undefined;
  let latest: Timing | undefined;
  /** The player's state and the audio time it was last known to line up. */
  let anchor: (Timing & { readonly when: number }) | undefined;
  /** The next unscheduled moment: a time on the player's clock and the audio time it plays at. */
  let head: { time: number; when: number } | undefined;

  const stop = () => {
    anchor = undefined;
    head = undefined;
    sink.silence();
  };

  const begin = (timing: Timing, carry: boolean) => {
    const when = now();
    anchor = { ...timing, when };
    head = { time: timing.time, when };

    if (carry) {
      const pad = song && padAt(song, timing.time);

      if (pad) {
        sink.play(pad, when, 1 / timing.rate);
      }
    }
  };

  const tick = () => {
    if (!anchor || !head || !song) {
      return;
    }
    const at = now();
    const { rate, loop } = anchor;
    const scale = 1 / rate;

    if (head.when < at - LATE) {
      const skipped = advance({ ...anchor, time: head.time }, at - head.when);
      head = { time: skipped, when: at };
    }
    for (let turn = 0; turn < 64 && head.when < at + LOOKAHEAD; turn++) {
      const limit = loop ? loop[1] : song.duration;
      const end = Math.min(limit, head.time + (at + LOOKAHEAD - head.when) * rate);

      for (const event of eventsIn(song, head.time, end)) {
        sink.play(event, Math.max(at, head.when + (event.at - head.time) * scale), scale);
      }
      head = { time: end, when: head.when + (end - head.time) * scale };

      if (end < limit) {
        break;
      }
      if (!loop) {
        head = undefined;

        return;
      }
      head = { time: loop[0], when: head.when };
    }
  };

  return {
    tick,
    /** Hears the player's state. */
    sync: (timing: Timing) => {
      latest = timing;

      if (!timing.playing || !song) {
        if (anchor) {
          stop();
        }

        return;
      }
      const same =
        anchor !== undefined &&
        anchor.loop?.[0] === timing.loop?.[0] &&
        anchor.loop?.[1] === timing.loop?.[1];
      const drift = anchor
        ? Math.abs(timing.time - advance(anchor, now() - anchor.when))
        : Infinity;

      if (
        anchor &&
        same &&
        anchor.rate !== timing.rate &&
        drift <= DRIFT * Math.max(1, anchor.rate)
      ) {
        // A new tempo carries on from here: what rings on does, and what was scheduled at the old one goes.
        sink.unschedule();
        begin(timing, false);
      } else if (!anchor || !same || drift > DRIFT * Math.max(1, timing.rate)) {
        sink.silence();
        begin(timing, true);
      }
      tick();
    },
    /** Starts over from the player's state, as when the mix changes under a playing tab. */
    restart: () => {
      if (latest?.playing && song) {
        sink.silence();
        begin(latest, true);
        tick();
      }
    },
    /** Plays another song from here on. */
    load: (next: Song | undefined) => {
      song = next;

      if (latest?.playing && next) {
        sink.silence();
        begin(latest, true);
        tick();
      } else if (anchor) {
        stop();
      }
    },
  };
};
