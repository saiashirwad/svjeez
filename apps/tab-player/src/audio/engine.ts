import { arrange } from "./band.ts";
import { audible, bandOf, sameBand } from "./settings.ts";
import { DEFAULT_SOUND } from "../../model/sound.ts";
import type { SoundSettings } from "../../model/sound.ts";
import { scheduler } from "./scheduler.ts";
import type { Sink, Timing } from "./scheduler.ts";
import type { Song, SoundEvent } from "./song.ts";
import { bass, click, comp, drum, pad, pluck, rigOf } from "./synth.ts";
import type { Rig } from "./synth.ts";

/** How often the scheduler looks ahead, in milliseconds. */
const TICK = 25;
/** The most voices sounding at once; the oldest give way. */
const VOICES = 48;

const PAUSED: Timing = { time: 0, playing: false, rate: 1, loop: null };

const voiceOf = (rig: Rig, event: SoundEvent, when: number, scale: number) => {
  switch (event.kind) {
    case "note":
      return pluck(rig, event, when, scale);
    case "pad":
      return pad(rig, event, when, scale);
    case "bass":
      return bass(rig, event, when, scale);
    case "click":
      return click(rig, event, when);
    case "comp":
      return comp(rig, event, when, scale);
    case "drum":
      return drum(rig, event, when);
  }
};

/** Which sources are on, and whether all are muted. */
const switches = (s: SoundSettings) => [s.tab.on, s.backing.on, s.click.on, s.muted].join();

/**
 * The page's sound: Web Audio, created when something first needs to be heard, driven by the player's clock. Nothing
 * runs while paused, muted or with every source off.
 */
export const createEngine = () => {
  let settings: SoundSettings = DEFAULT_SOUND;
  let timing: Timing = PAUSED;
  let rig: Rig | undefined;
  /** The song as the tab wrote it, before the band: `load` keeps it so a new band can re-arrange it. */
  let tune: Song | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  /** The one-bar song of the chord being vamped on, before the band, and the tempo it loops at. */
  let vamped: Song | undefined;
  let vamping: { readonly rate: number } | undefined;
  /** Ends the phrase being auditioned, while there is one: the tab's own voice is heard for as long as it lasts. */
  let auditioned: ReturnType<typeof setTimeout> | undefined;

  /** Whether a source is heard: a vamp is the backing, whatever else is switched off. */
  const heard = (source: "tab" | "backing" | "click") =>
    settings[source].on ||
    (source === "backing" && vamped !== undefined) ||
    (source === "tab" && auditioned !== undefined);

  const sink: Sink = {
    play: (event, when, scale) => {
      const source = event.kind === "note" ? "tab" : event.kind === "click" ? "click" : "backing";

      if (!rig || !heard(source)) {
        return;
      }
      voiceOf(rig, event, when, scale);

      for (const old of rig.voices) {
        if (rig.voices.size <= VOICES) {
          break;
        }
        old.drop();
      }
    },
    silence: () => {
      const at = rig?.ctx.currentTime ?? 0;

      for (const voice of rig?.voices ?? []) {
        if (voice.start > at) {
          voice.drop();
        } else {
          voice.fade(at);
        }
      }
    },
    unschedule: () => {
      const at = rig?.ctx.currentTime ?? 0;

      for (const voice of rig?.voices ?? []) {
        if (voice.start > at) {
          voice.drop();
        }
      }
    },
  };
  const plan = scheduler(sink, () => rig?.ctx.currentTime ?? 0);
  /** The vamp's own scheduler: one bar of the chord, looped by the player's own loop. */
  const loop = scheduler(sink, () => rig?.ctx.currentTime ?? 0);
  /** The phrase heard once, on its own clock. */
  const once = scheduler(sink, () => rig?.ctx.currentTime ?? 0);

  const mix = () => {
    if (!rig) {
      return;
    }
    const at = rig.ctx.currentTime;
    rig.master.gain.setTargetAtTime(settings.muted ? 0 : 0.9, at, 0.02);

    for (const name of ["tab", "backing", "click"] as const) {
      rig.buses[name].gain.setTargetAtTime(heard(name) ? settings[name].volume ** 2 : 0, at, 0.02);
    }
  };

  const refresh = () => {
    const vamp = vamped !== undefined && !settings.muted && settings.backing.volume > 0;

    const audition = auditioned !== undefined && !settings.muted;

    if ((audible(settings) && timing.playing) || vamp || audition) {
      if (!rig) {
        rig = rigOf();
        rig.ctx.onstatechange = () => {
          if (rig?.ctx.state === "running") {
            plan.restart();
            loop.restart();
            once.restart();
          }
        };
        mix();
      }
      if (rig.ctx.state === "suspended") {
        rig.ctx.resume().catch(() => undefined);
      }
      timer ??= setInterval(() => {
        plan.tick();
        loop.tick();
        once.tick();
      }, TICK);
    } else {
      clearInterval(timer);
      timer = undefined;
    }
    plan.sync(audible(settings) && timing.playing ? timing : { ...timing, playing: false });

    // The vamp starts over only when it starts or the tempo moves: syncing it again would restart the bar.
    if (vamp && vamped && rig && vamping?.rate !== timing.rate) {
      vamping = { rate: timing.rate };
      loop.sync({ time: 0, playing: true, rate: timing.rate, loop: [0, vamped.duration] });
    } else if (!vamp && vamping) {
      vamping = undefined;
      loop.sync({ time: 0, playing: false, rate: timing.rate, loop: null });
    }
  };

  return {
    /** Hears the player's state. */
    sync: (next: Timing) => {
      timing = next;
      refresh();
    },
    /** Plays this tab from here on. */
    load: (song: Song | undefined) => {
      tune = song;
      plan.load(song && arrange(song, bandOf(settings)));
    },
    /**
     * Vamps on this chord's bar: loops it, with the band, until it is undefined. A vamp already running cuts to the
     * new chord at once and starts its bar there.
     */
    vamp: (song: Song | undefined) => {
      vamped = song;
      loop.load(song && arrange(song, bandOf(settings)));
      mix();
      refresh();
    },
    /**
     * Plays this song once, from its start, over whatever is playing, whether or not the tab's own voice is on; another
     * takes over at once, and none stops it.
     */
    audition: (song: Song | undefined) => {
      clearTimeout(auditioned);
      once.sync(PAUSED);
      once.load(song);
      auditioned = song
        ? setTimeout(() => {
            auditioned = undefined;
            once.sync(PAUSED);
            mix();
            refresh();
          }, song.duration * 1000)
        : undefined;
      mix();
      refresh();

      if (song) {
        once.sync({ time: 0, playing: true, rate: 1, loop: null });
      }
    },
    /** Takes the mix: a source switched on or off starts over from the player, a volume just moves. */
    configure: (next: SoundSettings) => {
      const changed = switches(next) !== switches(settings);
      const rebanded = !sameBand(bandOf(next), bandOf(settings));
      settings = next;
      mix();
      refresh();

      if (rebanded) {
        // The band plays another arrangement: load starts the player over from where it is, when it is playing.
        loop.load(vamped && arrange(vamped, bandOf(next)));
      }
      if (rebanded && tune) {
        plan.load(arrange(tune, bandOf(next)));
      } else if (changed && timer !== undefined) {
        plan.restart();
        loop.restart();
      }
    },
    /** Lets go of the audio. */
    dispose: () => {
      clearInterval(timer);
      timer = undefined;
      plan.sync({ ...timing, playing: false });
      loop.sync({ time: 0, playing: false, rate: 1, loop: null });
      clearTimeout(auditioned);
      once.sync(PAUSED);
      rig?.ctx.close().catch(() => undefined);
      rig = undefined;
    },
  };
};
