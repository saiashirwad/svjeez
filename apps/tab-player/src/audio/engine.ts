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

  const sink: Sink = {
    play: (event, when, scale) => {
      const source = event.kind === "note" ? "tab" : event.kind === "click" ? "click" : "backing";

      if (!rig || !settings[source].on) {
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

  const mix = () => {
    if (!rig) {
      return;
    }
    const at = rig.ctx.currentTime;
    rig.master.gain.setTargetAtTime(settings.muted ? 0 : 0.9, at, 0.02);

    for (const name of ["tab", "backing", "click"] as const) {
      const { on, volume } = settings[name];
      rig.buses[name].gain.setTargetAtTime(on ? volume ** 2 : 0, at, 0.02);
    }
  };

  const refresh = () => {
    if (audible(settings) && timing.playing) {
      if (!rig) {
        rig = rigOf();
        rig.ctx.onstatechange = () => {
          if (rig?.ctx.state === "running") {
            plan.restart();
          }
        };
        mix();
      }
      if (rig.ctx.state === "suspended") {
        rig.ctx.resume().catch(() => undefined);
      }
      plan.sync(timing);
      timer ??= setInterval(plan.tick, TICK);
    } else {
      plan.sync({ ...timing, playing: false });
      clearInterval(timer);
      timer = undefined;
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
    /** Takes the mix: a source switched on or off starts over from the player, a volume just moves. */
    configure: (next: SoundSettings) => {
      const changed = switches(next) !== switches(settings);
      const rebanded = !sameBand(bandOf(next), bandOf(settings));
      settings = next;
      mix();
      refresh();

      if (rebanded && tune) {
        // The band plays another arrangement: load starts the player over from where it is, when it is playing.
        plan.load(arrange(tune, bandOf(next)));
      } else if (changed && timer !== undefined) {
        plan.restart();
      }
    },
    /** Lets go of the audio. */
    dispose: () => {
      clearInterval(timer);
      timer = undefined;
      plan.sync({ ...timing, playing: false });
      rig?.ctx.close().catch(() => undefined);
      rig = undefined;
    },
  };
};
