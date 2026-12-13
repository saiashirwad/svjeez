import type { SourceName } from "../../model/sound.ts";
import type {
  BassEvent,
  ClickEvent,
  CompEvent,
  DrumEvent,
  DrumPiece,
  NoteEvent,
  PadEvent,
} from "./song.ts";

/** The audio graph the page plays through: each source has a bus, and all of them meet in the master and a limiter. */
export interface Rig {
  readonly ctx: AudioContext;
  readonly master: GainNode;
  readonly buses: Readonly<Record<SourceName, GainNode>>;
  /** A second of white noise, for picks and muted strings. */
  readonly noise: AudioBuffer;
  readonly voices: Set<Voice>;
}

/** One sound in flight: what to do to it when the tab jumps, and when it is not wanted any more. */
export interface Voice {
  /** The audio time it starts at. */
  readonly start: number;
  /** Fades it out from `at`. */
  readonly fade: (at: number) => void;
  /** Cuts it off, for a voice that hasn't started or that is not wanted any more. */
  readonly drop: () => void;
}

const hz = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12);

/** Where a voice's envelope meets the bus: a fader of its own, so it can be faded whatever its envelope is doing. */
const route = (
  rig: Rig,
  bus: SourceName,
  nodes: ReadonlyArray<AudioNode>,
  sources: ReadonlyArray<AudioScheduledSourceNode>,
  envelope: GainNode,
  start: number,
  end: number,
): Voice => {
  const fader = rig.ctx.createGain();
  envelope.connect(fader);
  fader.connect(rig.buses[bus]);

  for (const source of sources) {
    source.start(start);
    source.stop(end);
  }
  const drop = () => {
    for (const source of sources) {
      source.stop(0);
    }
    for (const node of [...nodes, ...sources, envelope, fader]) {
      node.disconnect();
    }
    rig.voices.delete(voice);
  };
  const voice: Voice = {
    start,
    fade: (at) => {
      fader.gain.setTargetAtTime(0, at, 0.012);

      for (const source of sources) {
        source.stop(at + 0.1);
      }
    },
    drop,
  };
  const [first] = sources;

  if (first) {
    first.onended = drop;
  }
  rig.voices.add(voice);

  return voice;
};

const oscillator = (ctx: AudioContext, type: OscillatorType, frequency: number) => {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = frequency;

  return osc;
};

/** A plucked string: a saw and a triangle through a low-pass that closes as the note decays, and a short pick. */
export const pluck = (rig: Rig, event: NoteEvent, when: number, scale: number) => {
  const { ctx } = rig;
  const length = event.length * scale;
  const end = when + length;
  const f = hz(event.pitch);
  const envelope = ctx.createGain();
  const tone = ctx.createBiquadFilter();
  const sources: Array<AudioScheduledSourceNode> = [];
  const nodes: Array<AudioNode> = [tone];
  tone.type = "lowpass";
  tone.Q.value = 0.7;
  tone.connect(envelope);
  const tau = Math.min(1.2, 0.5 * (220 / f) ** 0.4);
  const peak = event.level;
  envelope.gain.setValueAtTime(0, when);
  envelope.gain.linearRampToValueAtTime(peak, when + (event.soft ? 0.012 : 0.004));
  envelope.gain.setTargetAtTime(0, when + 0.01, tau);
  envelope.gain.setTargetAtTime(0, end, 0.05);

  if (event.dead) {
    const click = ctx.createBufferSource();
    click.buffer = rig.noise;
    tone.type = "bandpass";
    tone.frequency.value = Math.min(4000, f * 2);
    tone.Q.value = 3;
    click.connect(tone);
    envelope.gain.cancelScheduledValues(0);
    envelope.gain.setValueAtTime(0, when);
    envelope.gain.linearRampToValueAtTime(peak * 1.6, when + 0.002);
    envelope.gain.setTargetAtTime(0, when + 0.004, 0.018);

    return route(rig, "tab", [tone], [click], envelope, when, when + 0.16);
  }
  const bright = Math.min(8000, 1500 + f * 5);
  tone.frequency.setValueAtTime(bright, when);
  tone.frequency.setTargetAtTime(Math.min(f * 1.5 + 200, bright), when + 0.005, tau * 0.6);

  const layers: ReadonlyArray<readonly [OscillatorType, number]> = event.harmonic
    ? [["sine", 1]]
    : [
        ["sawtooth", 0.55],
        ["triangle", 0.8],
      ];

  for (const [type, share] of layers) {
    const osc = oscillator(ctx, type, f);
    const mix = ctx.createGain();
    mix.gain.value = share;
    osc.connect(mix);
    mix.connect(tone);
    sources.push(osc);
    nodes.push(mix);

    if (event.bend > 0) {
      osc.frequency.setValueAtTime(f, when);
      osc.frequency.exponentialRampToValueAtTime(
        f * 2 ** (event.bend / 12),
        when + Math.min(0.25, length * 0.4),
      );
    }
    if (event.slide !== undefined) {
      osc.frequency.setValueAtTime(f, when + length * 0.6);
      osc.frequency.exponentialRampToValueAtTime(hz(event.slide), end);
    }
  }
  if (event.harmonic) {
    const bell = oscillator(ctx, "sine", f * 2.01);
    const mix = ctx.createGain();
    mix.gain.value = 0.18;
    bell.connect(mix);
    mix.connect(tone);
    sources.push(bell);
    nodes.push(mix);
  }
  if (!event.soft && !event.harmonic) {
    const pick = ctx.createBufferSource();
    const click = ctx.createBiquadFilter();
    const burst = ctx.createGain();
    pick.buffer = rig.noise;
    click.type = "bandpass";
    click.frequency.value = 3000;
    burst.gain.setValueAtTime(0.25, when);
    burst.gain.setTargetAtTime(0, when + 0.002, 0.006);
    pick.connect(click);
    click.connect(burst);
    burst.connect(envelope);
    sources.push(pick);
    nodes.push(click, burst);
  }

  return route(rig, "tab", nodes, sources, envelope, when, end + 0.5);
};

/** A pad: each note of the voicing as three detuned saws, through a slow low-pass, with a slow attack and release. */
export const pad = (rig: Rig, event: PadEvent, when: number, scale: number) => {
  const { ctx } = rig;
  const end = when + event.length * scale;
  const envelope = ctx.createGain();
  const tone = ctx.createBiquadFilter();
  const sources: Array<AudioScheduledSourceNode> = [];
  const attack = event.soft ? 0.15 : 0.35;
  const peak = (event.soft ? 0.6 : 1) * (0.4 / Math.sqrt(event.pitches.length * 3));
  tone.type = "lowpass";
  tone.Q.value = 0.5;
  tone.frequency.setValueAtTime(450, when);
  tone.frequency.linearRampToValueAtTime(1100, when + attack + 0.4);
  tone.connect(envelope);
  envelope.gain.setValueAtTime(0, when);
  envelope.gain.linearRampToValueAtTime(peak, when + attack);
  envelope.gain.setTargetAtTime(0, end, 0.18);

  for (const pitch of event.pitches) {
    for (const cents of [-9, 0, 9]) {
      const osc = oscillator(ctx, "sawtooth", hz(pitch));
      osc.detune.value = cents;
      osc.connect(tone);
      sources.push(osc);
    }
  }

  return route(rig, "backing", [tone], sources, envelope, when, end + 1.2);
};

/** A bass note: a triangle and its octave, low-passed, that settles after the attack. */
export const bass = (rig: Rig, event: BassEvent, when: number, scale: number) => {
  const { ctx } = rig;
  const end = when + event.length * scale;
  const envelope = ctx.createGain();
  const tone = ctx.createBiquadFilter();
  const octave = ctx.createGain();
  const f = hz(event.pitch);
  const body = oscillator(ctx, "triangle", f);
  const upper = oscillator(ctx, "sine", f * 2);
  octave.gain.value = 0.25;
  tone.type = "lowpass";
  tone.frequency.value = 600;
  body.connect(tone);
  upper.connect(octave);
  octave.connect(tone);
  tone.connect(envelope);
  envelope.gain.setValueAtTime(0, when);
  envelope.gain.linearRampToValueAtTime(0.75, when + 0.012);
  envelope.gain.setTargetAtTime(0.5, when + 0.012, 0.2);
  envelope.gain.setTargetAtTime(0, end, 0.08);

  return route(rig, "backing", [tone, octave], [body, upper], envelope, when, end + 0.6);
};

/**
 * A comping chord: each note an electric-piano voice, a sine carrier frequency-modulated by a sine at its own pitch whose
 * depth dies away quickly, so the attack is bright and the sustain mellow, through a low-pass. Two nodes a note.
 */
export const comp = (rig: Rig, event: CompEvent, when: number, scale: number) => {
  const { ctx } = rig;
  const length = event.length * scale;
  const end = when + length;
  const envelope = ctx.createGain();
  const tone = ctx.createBiquadFilter();
  const sources: Array<AudioScheduledSourceNode> = [];
  const nodes: Array<AudioNode> = [tone];
  tone.type = "lowpass";
  tone.Q.value = 0.4;
  tone.frequency.value = 2600;
  tone.connect(envelope);
  const peak = event.level * (0.5 / Math.sqrt(event.pitches.length));
  envelope.gain.setValueAtTime(0, when);
  envelope.gain.linearRampToValueAtTime(peak, when + 0.005);
  envelope.gain.setTargetAtTime(peak * 0.35, when + 0.005, 0.35);
  envelope.gain.setTargetAtTime(0, end, 0.06);

  for (const pitch of event.pitches) {
    const f = hz(pitch);
    const carrier = oscillator(ctx, "sine", f);
    const modulator = oscillator(ctx, "sine", f);
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(f * 1.6, when);
    depth.gain.setTargetAtTime(f * 0.15, when + 0.005, 0.12);
    modulator.connect(depth);
    depth.connect(carrier.frequency);
    carrier.connect(tone);
    sources.push(carrier, modulator);
    nodes.push(depth);
  }

  return route(rig, "backing", nodes, sources, envelope, when, end + 0.4);
};

interface Kit {
  readonly type: BiquadFilterType;
  readonly frequency: number;
  readonly q: number;
  /** Seconds to the peak, and the decay's time constant after it. */
  readonly attack: number;
  readonly tau: number;
  readonly gain: number;
  readonly length: number;
}

/** The noise pieces of the kit: a filtered burst each; the kick is its own thing. */
const KIT: Readonly<Record<Exclude<DrumPiece, "kick">, Kit>> = {
  ride: {
    type: "bandpass",
    frequency: 7500,
    q: 0.9,
    attack: 0.001,
    tau: 0.11,
    gain: 0.5,
    length: 0.5,
  },
  hat: {
    type: "highpass",
    frequency: 8500,
    q: 0.7,
    attack: 0.001,
    tau: 0.02,
    gain: 0.5,
    length: 0.12,
  },
  stick: {
    type: "bandpass",
    frequency: 1900,
    q: 4,
    attack: 0.001,
    tau: 0.012,
    gain: 1.4,
    length: 0.1,
  },
  shaker: {
    type: "bandpass",
    frequency: 6500,
    q: 1,
    attack: 0.012,
    tau: 0.03,
    gain: 0.55,
    length: 0.18,
  },
  swish: {
    type: "bandpass",
    frequency: 3800,
    q: 0.6,
    attack: 0.04,
    tau: 0.1,
    gain: 0.5,
    length: 0.45,
  },
  tap: {
    type: "bandpass",
    frequency: 2300,
    q: 1.2,
    attack: 0.002,
    tau: 0.04,
    gain: 0.9,
    length: 0.2,
  },
};

/** A hit of the kit: a burst of noise through a filter and an envelope, or for the kick a sine that falls in pitch. */
export const drum = (rig: Rig, event: DrumEvent, when: number) => {
  const { ctx } = rig;
  const envelope = ctx.createGain();

  if (event.piece === "kick") {
    const thump = oscillator(ctx, "sine", 120);
    thump.frequency.setValueAtTime(120, when);
    thump.frequency.exponentialRampToValueAtTime(45, when + 0.09);
    thump.connect(envelope);
    envelope.gain.setValueAtTime(0, when);
    envelope.gain.linearRampToValueAtTime(event.level * 1.2, when + 0.003);
    envelope.gain.setTargetAtTime(0, when + 0.003, 0.09);

    return route(rig, "backing", [], [thump], envelope, when, when + 0.45);
  }
  const kit = KIT[event.piece];
  const burst = ctx.createBufferSource();
  const tone = ctx.createBiquadFilter();
  burst.buffer = rig.noise;
  tone.type = kit.type;
  tone.frequency.value = kit.frequency;
  tone.Q.value = kit.q;
  burst.connect(tone);
  tone.connect(envelope);
  envelope.gain.setValueAtTime(0, when);
  envelope.gain.linearRampToValueAtTime(event.level * kit.gain, when + kit.attack);
  envelope.gain.setTargetAtTime(0, when + kit.attack, kit.tau);

  return route(rig, "backing", [tone], [burst], envelope, when, when + kit.length);
};

/** A metronome tick: a short sine blip, higher on the downbeat. */
export const click = (rig: Rig, event: ClickEvent, when: number) => {
  const { ctx } = rig;
  const envelope = ctx.createGain();
  const blip = oscillator(ctx, "sine", event.accent ? 1568 : 1046);
  blip.connect(envelope);
  envelope.gain.setValueAtTime(0, when);
  envelope.gain.linearRampToValueAtTime(event.accent ? 0.7 : 0.45, when + 0.001);
  envelope.gain.setTargetAtTime(0, when + 0.001, 0.012);

  return route(rig, "click", [], [blip], envelope, when, when + 0.15);
};

/** The graph: buses into a master, through a compressor that keeps a full chord from clipping. */
export const rigOf = (): Rig => {
  const ctx = new AudioContext({ latencyHint: "interactive" });
  const master = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.ratio.value = 4;
  master.connect(limiter);
  limiter.connect(ctx.destination);
  const bus = () => {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(master);

    return gain;
  };
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const samples = noise.getChannelData(0);

  for (let i = 0; i < samples.length; i++) {
    samples[i] = Math.random() * 2 - 1;
  }

  return {
    ctx,
    master,
    buses: { tab: bus(), backing: bus(), click: bus() },
    noise,
    voices: new Set(),
  };
};
